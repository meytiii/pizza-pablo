from __future__ import annotations

import logging
from datetime import datetime, timedelta
from typing import Any

from django.db import IntegrityError, transaction
from django.db.models import Max, Prefetch
from django.utils import timezone
from redis.exceptions import RedisError

from apps.accounts.models import (
    Customer,
    CustomerAddress,
    CustomerReward,
    CustomerRewardUsage,
    RewardTemplate,
)
from apps.accounts.selectors import get_customer_reward
from apps.accounts.services import (
    create_customer_notification,
    maybe_issue_subscription_code,
    normalize_phone,
    set_default_address,
)
from apps.catalog.models import Product, ProductAddOn
from apps.cms.selectors import get_restaurant_settings
from common.audit import record_audit_log
from common.exceptions import (
    ConflictError,
    NotFoundError,
    OrderStateError,
    ValidationError,
)
from common.redis_client import get_redis

from .exceptions import OrderNotFoundError
from .models import (
    CashShift,
    Expense,
    Order,
    OrderItem,
    OrderItemAddOn,
    PromoCode,
    PromoCodeUsage,
    normalize_promo_code,
)
from .selectors import get_shift_sales_totals
from .sse import publish_order_event
from .tasks import (
    send_order_ready_sms,
    send_order_registered_sms,
    send_prep_time_changed_sms,
)

logger = logging.getLogger(__name__)

PAYMENT_TIMEOUT_MINUTES = 15
MAX_DAILY_NUMBER_RETRIES = 10
POS_PAYMENT_METHODS = (
    Order.PaymentMethod.CASH,
    Order.PaymentMethod.CARD_POS,
)
EXPENSE_EDITABLE_FIELDS = (
    "title",
    "category",
    "amount",
    "expense_date",
    "notes",
)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------
def _resolve_address(
    customer: Customer, address_id: int | None
) -> CustomerAddress | None:
    if not address_id:
        return None
    try:
        return CustomerAddress.objects.get(pk=address_id, customer=customer)
    except CustomerAddress.DoesNotExist:
        raise NotFoundError(
            message="آدرس یافت نشد.",
            code="ADDRESS_NOT_FOUND",
        )


def _ensure_restaurant_is_open() -> None:
    settings_obj = get_restaurant_settings()
    if not settings_obj.is_open():
        from common.exceptions import RestaurantClosedError

        raise RestaurantClosedError()


def _price_order_items(
    raw_items: list[dict[str, Any]],
) -> tuple[int, dict[int, int], list[dict[str, Any]]]:
    """
    Validate a cart and price it without writing any rows.

    Returns ``(subtotal, line totals by product, priced lines)``. Checkout and
    the read-only reward preview share this function, so they can never
    disagree about prices or add-on rules.

    Each `addons[i].quantity` is the per-line total number of add-on units.
    Bounds are `0 <= quantity <= ProductAddOn.max_quantity` (per line).
    """
    if not raw_items:
        raise ValidationError(
            message="سبد خرید خالی است.",
            details={"items": "حداقل یک آیتم لازم است."},
        )

    product_ids = [item["product_id"] for item in raw_items]
    products = {
        p.pk: p
        for p in Product.objects.select_related("category").filter(
            pk__in=product_ids
        )
    }

    missing = sorted(set(product_ids) - set(products.keys()))
    if missing:
        raise ValidationError(
            message="برخی محصولات یافت نشدند.",
            details={"missing_product_ids": missing},
        )

    for product in products.values():
        if product.status == Product.Status.HIDDEN:
            raise ValidationError(
                message=f"محصول «{product.name}» در دسترس نیست.",
                details={"product_id": product.pk},
            )
        if product.status != Product.Status.AVAILABLE:
            raise ValidationError(
                message=f"محصول «{product.name}» در حال حاضر موجود نیست.",
                details={"product_id": product.pk, "status": product.status},
            )
        if not product.category.is_active:
            raise ValidationError(
                message=f"دسته‌بندی محصول «{product.name}» غیرفعال است.",
                details={"product_id": product.pk},
            )

    product_addon_links: dict[int, dict[int, ProductAddOn]] = {}
    for product_id in products:
        links = ProductAddOn.objects.select_related("addon").filter(
            product_id=product_id
        )
        product_addon_links[product_id] = {link.addon_id: link for link in links}

    subtotal = 0
    product_totals: dict[int, int] = {}
    priced_lines: list[dict[str, Any]] = []

    for raw_item in raw_items:
        product = products[raw_item["product_id"]]
        quantity = int(raw_item["quantity"])
        if quantity <= 0:
            raise ValidationError(
                message="تعداد محصول باید بزرگ‌تر از صفر باشد.",
                details={"product_id": product.pk},
            )

        addon_sum = 0
        priced_addons: list[dict[str, Any]] = []
        for raw_addon in raw_item.get("addons", []) or []:
            addon_id = int(raw_addon["addon_id"])
            addon_quantity = int(raw_addon["quantity"])

            link = product_addon_links[product.pk].get(addon_id)
            if link is None:
                raise ValidationError(
                    message=f"افزودنی برای محصول «{product.name}» تعریف نشده است.",
                    details={"product_id": product.pk, "addon_id": addon_id},
                )
            addon = link.addon
            if not addon.is_available:
                raise ValidationError(
                    message=f"افزودنی «{addon.name}» در حال حاضر موجود نیست.",
                    details={"addon_id": addon.pk},
                )
            if addon_quantity < 0 or addon_quantity > link.max_quantity:
                raise ValidationError(
                    message=f"تعداد افزودنی «{addon.name}» نامعتبر است.",
                    details={
                        "addon_id": addon.pk,
                        "min_quantity": link.min_quantity,
                        "max_quantity": link.max_quantity,
                        "provided": addon_quantity,
                    },
                )
            if addon_quantity == 0:
                continue

            addon_line = addon_quantity * addon.price
            addon_sum += addon_line
            priced_addons.append(
                {
                    "addon": addon,
                    "quantity": addon_quantity,
                    "line_total": addon_line,
                }
            )

        line_total = (product.price * quantity) + addon_sum
        subtotal += line_total
        product_totals[product.pk] = (
            product_totals.get(product.pk, 0) + line_total
        )
        priced_lines.append(
            {
                "product": product,
                "quantity": quantity,
                "unit_price": product.price,
                "addons_total": addon_sum,
                "line_total": line_total,
                "addons": priced_addons,
            }
        )

    return subtotal, product_totals, priced_lines


def _persist_order_items(
    order: Order, priced_lines: list[dict[str, Any]]
) -> None:
    """Write the OrderItem/OrderItemAddOn rows for an already-priced cart."""
    for line in priced_lines:
        product = line["product"]
        item = OrderItem.objects.create(
            order=order,
            product=product,
            product_name_snapshot=product.name,
            unit_price_snapshot=line["unit_price"],
            quantity=line["quantity"],
            addons_total=line["addons_total"],
            line_total=line["line_total"],
        )
        for priced_addon in line["addons"]:
            addon = priced_addon["addon"]
            OrderItemAddOn.objects.create(
                order_item=item,
                addon=addon,
                addon_name_snapshot=addon.name,
                unit_price_snapshot=addon.price,
                quantity=priced_addon["quantity"],
                line_total=priced_addon["line_total"],
            )


def _compute_prep_time(
    raw_items: list[dict[str, Any]],
    product_by_id: dict[int, Product],
    extra_products: list[Product] | None = None,
) -> int:
    max_prep = 0
    for raw_item in raw_items:
        product = product_by_id.get(raw_item["product_id"])
        if product is not None:
            max_prep = max(max_prep, product.prep_time_minutes)

    for product in extra_products or []:
        max_prep = max(max_prep, product.prep_time_minutes)

    buffer = get_restaurant_settings().prep_time_buffer_minutes
    return max_prep + buffer


# ---------------------------------------------------------------------------
# Customer rewards (checkout)
# ---------------------------------------------------------------------------
def _lock_customer_reward(
    *, customer: Customer, customer_reward_id: int | None
) -> CustomerReward | None:
    """Lock the reward row so usage limits survive concurrent checkouts."""
    if not customer_reward_id:
        return None

    try:
        # Only the reward row is locked. ``target_product`` is nullable, and
        # PostgreSQL rejects FOR UPDATE on the nullable side of an outer join,
        # so the template/product graph is loaded lazily afterwards.
        return CustomerReward.objects.select_for_update().get(
            pk=customer_reward_id, customer=customer
        )
    except CustomerReward.DoesNotExist:
        raise NotFoundError(
            message="جایزه یافت نشد.",
            code="REWARD_NOT_FOUND",
        )


def _reward_free_product(reward: CustomerReward) -> Product:
    """Return the free product after checking it is still orderable."""
    template = reward.template
    product = template.target_product
    if product is None or product.deleted_at is not None:
        raise ValidationError(
            message="محصول جایزه در حال حاضر در دسترس نیست.",
            code="REWARD_PRODUCT_UNAVAILABLE",
        )
    if product.status != Product.Status.AVAILABLE:
        raise ValidationError(
            message=f"محصول جایزه «{product.name}» در حال حاضر موجود نیست.",
            code="REWARD_PRODUCT_UNAVAILABLE",
            details={"product_id": product.pk, "status": product.status},
        )
    if product.category.deleted_at is not None or not product.category.is_active:
        raise ValidationError(
            message=f"دسته‌بندی محصول جایزه «{product.name}» غیرفعال است.",
            code="REWARD_PRODUCT_UNAVAILABLE",
            details={"product_id": product.pk},
        )
    return product


def _validate_customer_reward(
    *,
    reward: CustomerReward,
    subtotal: int,
    delivery_type: str,
    product_totals: dict[int, int],
) -> None:
    """Validate ownership-independent eligibility rules for checkout."""
    template = reward.template
    now = timezone.now()

    if not reward.is_active or not template.is_active or template.deleted_at:
        raise ValidationError(
            message="این جایزه در حال حاضر فعال نیست.",
            code="REWARD_INACTIVE",
            details={"customer_reward_id": reward.pk},
        )
    if now < reward.valid_from:
        raise ValidationError(
            message="زمان استفاده از این جایزه هنوز شروع نشده است.",
            code="REWARD_NOT_STARTED",
            details={"customer_reward_id": reward.pk},
        )
    if now > reward.valid_until:
        raise ValidationError(
            message="این جایزه منقضی شده است.",
            code="REWARD_EXPIRED",
            details={"customer_reward_id": reward.pk},
        )
    if reward.max_uses is not None and reward.uses_count >= reward.max_uses:
        raise ValidationError(
            message="سهمیه استفاده از این جایزه تکمیل شده است.",
            code="REWARD_USES_EXHAUSTED",
            details={"customer_reward_id": reward.pk},
        )
    if subtotal < template.min_order_amount:
        raise ValidationError(
            message=(
                "حداقل مبلغ سفارش برای استفاده از این جایزه "
                f"{template.min_order_amount:,} تومان است."
            ),
            code="REWARD_MIN_ORDER",
            details={
                "min_order_amount": template.min_order_amount,
                "subtotal": subtotal,
            },
        )

    if template.reward_type == RewardTemplate.RewardType.FREE_DELIVERY:
        if delivery_type != Order.DeliveryType.DELIVERY:
            raise ValidationError(
                message=(
                    "این جایزه فقط برای سفارش‌های ارسال (Delivery) قابل "
                    "استفاده است."
                ),
                code="REWARD_DELIVERY_ONLY",
                details={"delivery_type": delivery_type},
            )

    if template.reward_type == RewardTemplate.RewardType.PRODUCT_DISCOUNT:
        if template.target_product_id not in product_totals:
            raise ValidationError(
                message=(
                    "محصول هدف این جایزه در سبد خرید شما وجود ندارد."
                ),
                code="REWARD_PRODUCT_NOT_IN_CART",
                details={"product_id": template.target_product_id},
            )

    if template.reward_type == RewardTemplate.RewardType.FREE_PRODUCT:
        _reward_free_product(reward)


def _compute_reward_discount(
    *,
    reward: CustomerReward,
    subtotal: int,
    promo_discount: int,
    product_totals: dict[int, int],
) -> int:
    """Return the toman discount for the reward after the promo discount."""
    template = reward.template
    eligible = max(0, subtotal - promo_discount)

    if template.reward_type == RewardTemplate.RewardType.PERCENTAGE_DISCOUNT:
        amount = eligible * template.discount_value // 100
        if template.max_discount_amount is not None:
            amount = min(amount, template.max_discount_amount)
    elif template.reward_type == RewardTemplate.RewardType.FIXED_DISCOUNT:
        amount = template.discount_value
    elif template.reward_type == RewardTemplate.RewardType.PRODUCT_DISCOUNT:
        line_total = product_totals.get(template.target_product_id or 0, 0)
        if template.discount_type == RewardTemplate.DiscountType.PERCENTAGE:
            amount = line_total * template.discount_value // 100
        else:
            amount = template.discount_value
        if template.max_discount_amount is not None:
            amount = min(amount, template.max_discount_amount)
        amount = min(amount, line_total)
    else:
        # FREE_DELIVERY is expressed in the delivery fee; FREE_PRODUCT adds a
        # zero-priced line, so neither reduces the items subtotal.
        amount = 0

    return max(0, min(amount, eligible))


def _reward_delivery_discount(
    *, reward: CustomerReward | None, delivery_fee: int
) -> int:
    if (
        reward is not None
        and reward.template.reward_type
        == RewardTemplate.RewardType.FREE_DELIVERY
    ):
        return delivery_fee
    return 0


# ---------------------------------------------------------------------------
# Promo codes
# ---------------------------------------------------------------------------
def _validate_promo_window(promo: PromoCode) -> None:
    """Reject inactive or out-of-window codes with a Persian message."""
    if not promo.is_active:
        raise ValidationError(
            message="این کد تخفیف فعال نیست.",
            code="PROMO_CODE_INACTIVE",
            details={"code": promo.code},
        )

    now = timezone.now()
    if promo.valid_from is not None and now < promo.valid_from:
        raise ValidationError(
            message="زمان استفاده از این کد تخفیف هنوز شروع نشده است.",
            code="PROMO_CODE_NOT_STARTED",
            details={"code": promo.code},
        )
    if promo.valid_until is not None and now > promo.valid_until:
        raise ValidationError(
            message="این کد تخفیف منقضی شده است.",
            code="PROMO_CODE_EXPIRED",
            details={"code": promo.code},
        )


def _get_promo_code(raw_code: str | None) -> PromoCode | None:
    """Fetch an existing promo code and validate its active window."""
    normalized = normalize_promo_code(raw_code or "")
    if not normalized:
        return None

    try:
        promo = PromoCode.objects.get(code=normalized)
    except PromoCode.DoesNotExist:
        raise ValidationError(
            message="کد تخفیف یافت نشد.",
            code="PROMO_CODE_NOT_FOUND",
            details={"code": normalized},
        )

    _validate_promo_window(promo)
    return promo


def _lock_promo_code(raw_code: str | None) -> PromoCode | None:
    """Lock the promo row so concurrent checkouts cannot exceed usage limits."""
    normalized = normalize_promo_code(raw_code or "")
    if not normalized:
        return None

    try:
        promo = PromoCode.objects.select_for_update().get(code=normalized)
    except PromoCode.DoesNotExist:
        raise ValidationError(
            message="کد تخفیف یافت نشد.",
            code="PROMO_CODE_NOT_FOUND",
            details={"code": normalized},
        )

    _validate_promo_window(promo)
    return promo


def _promo_discount_amount(
    *,
    customer: Customer,
    promo: PromoCode,
    subtotal: int,
) -> int:
    """Validate eligibility and return the discount in toman."""
    if subtotal < promo.min_order_amount:
        raise ValidationError(
            message=(
                "حداقل مبلغ سفارش برای استفاده از این کد تخفیف "
                f"{promo.min_order_amount:,} تومان است."
            ),
            code="PROMO_CODE_MIN_ORDER",
            details={
                "min_order_amount": promo.min_order_amount,
                "subtotal": subtotal,
            },
        )

    # Unpaid cancellations soft-delete their usage row, so every alive row
    # still represents a consumed use (including paid orders later canceled).
    usages = PromoCodeUsage.objects.filter(promo_code=promo)

    if promo.max_total_uses is not None:
        if usages.count() >= promo.max_total_uses:
            raise ValidationError(
                message="ظرفیت استفاده از این کد تخفیف تکمیل شده است.",
                code="PROMO_CODE_TOTAL_LIMIT",
                details={"code": promo.code},
            )

    if usages.filter(customer=customer).count() >= promo.max_uses_per_customer:
        raise ValidationError(
            message="شما به سقف استفاده از این کد تخفیف رسیده‌اید.",
            code="PROMO_CODE_CUSTOMER_LIMIT",
            details={"code": promo.code},
        )

    if promo.first_order_only:
        # ``paid_at`` also covers orders that were later canceled or refunded.
        has_paid_order = Order.objects.filter(
            customer=customer,
            paid_at__isnull=False,
        ).exists()
        if has_paid_order:
            raise ValidationError(
                message="این کد تخفیف فقط برای اولین سفارش قابل استفاده است.",
                code="PROMO_CODE_FIRST_ORDER_ONLY",
                details={"code": promo.code},
            )

    if promo.discount_type == PromoCode.DiscountType.PERCENTAGE:
        discount = subtotal * promo.discount_value // 100
        if promo.max_discount_amount is not None:
            discount = min(discount, promo.max_discount_amount)
    else:
        discount = promo.discount_value

    return max(0, min(discount, subtotal))


def validate_promo_code(
    *,
    customer: Customer,
    code: str,
    subtotal: int,
) -> dict[str, Any]:
    """Validate a code for checkout and return the resulting discount."""
    promo = _get_promo_code(code)
    assert promo is not None

    discount = _promo_discount_amount(
        customer=customer,
        promo=promo,
        subtotal=subtotal,
    )
    return {
        "code": promo.code,
        "discount_type": promo.discount_type,
        "discount_value": promo.discount_value,
        "discount_amount": discount,
        "subtotal": subtotal,
        "discounted_subtotal": subtotal - discount,
    }


# ---------------------------------------------------------------------------
# Order creation
# ---------------------------------------------------------------------------
@transaction.atomic
def create_order(
    *,
    customer: Customer,
    delivery_type: str,
    address_id: int | None,
    items: list[dict[str, Any]],
    notes_to_kitchen: str = "",
    promo_code: str | None = None,
    customer_reward_id: int | None = None,
) -> Order:
    _ensure_restaurant_is_open()

    if delivery_type not in {
        Order.DeliveryType.PICKUP,
        Order.DeliveryType.DELIVERY,
    }:
        raise ValidationError(
            message="نوع تحویل نامعتبر است.",
            details={"delivery_type": delivery_type},
        )

    address = _resolve_address(customer, address_id)

    if delivery_type == Order.DeliveryType.DELIVERY and address is None:
        raise ValidationError(
            message="برای ارسال، انتخاب آدرس الزامی است.",
            details={"address_id": "این فیلد برای سفارش ارسالی الزامی است."},
        )

    settings_obj = get_restaurant_settings()
    if delivery_type == Order.DeliveryType.DELIVERY:
        assert address is not None
        delivery_fee = (
            settings_obj.out_zone_delivery_fee
            if address.is_out_of_zone
            else settings_obj.in_zone_delivery_fee
        )
        # Selecting an address for an order makes it the customer's default.
        set_default_address(customer=customer, address_id=address.pk)
    else:
        delivery_fee = 0

    packaging_fee = settings_obj.packaging_fee

    # Lock before any order rows are written so two simultaneous checkouts
    # cannot both consume the final use of a limited code or reward.
    promo = _lock_promo_code(promo_code)
    reward = _lock_customer_reward(
        customer=customer, customer_reward_id=customer_reward_id
    )

    # Price the cart before writing anything: validation errors leave no rows.
    subtotal, product_totals, priced_lines = _price_order_items(items)

    min_delivery_amount = settings_obj.min_delivery_order_amount
    if (
        delivery_type == Order.DeliveryType.DELIVERY
        and subtotal < min_delivery_amount
    ):
        raise ValidationError(
            message=(
                "حداقل مبلغ سفارش برای ارسال "
                f"{min_delivery_amount} تومان است."
            ),
            code="MIN_DELIVERY_ORDER_AMOUNT",
            details={
                "min_delivery_order_amount": min_delivery_amount,
                "subtotal": subtotal,
            },
        )

    promo_discount = 0
    if promo is not None:
        promo_discount = _promo_discount_amount(
            customer=customer,
            promo=promo,
            subtotal=subtotal,
        )

    reward_discount = 0
    delivery_discount = 0
    free_product: Product | None = None
    free_item_snapshot = ""
    if reward is not None:
        _validate_customer_reward(
            reward=reward,
            subtotal=subtotal,
            delivery_type=delivery_type,
            product_totals=product_totals,
        )
        delivery_discount = _reward_delivery_discount(
            reward=reward, delivery_fee=delivery_fee
        )
        delivery_fee -= delivery_discount
        reward_discount = _compute_reward_discount(
            reward=reward,
            subtotal=subtotal,
            promo_discount=promo_discount,
            product_totals=product_totals,
        )
        if reward.template.reward_type == RewardTemplate.RewardType.FREE_PRODUCT:
            free_product = _reward_free_product(reward)
            free_item_snapshot = (
                f"{free_product.name} x{reward.template.free_quantity}"
            )

    product_by_id = {
        p.pk: p
        for p in Product.objects.filter(pk__in=[i["product_id"] for i in items])
    }
    prep_time = _compute_prep_time(
        items,
        product_by_id,
        [free_product] if free_product is not None else None,
    )

    total_amount = (
        max(0, subtotal - promo_discount - reward_discount)
        + delivery_fee
        + packaging_fee
    )

    now = timezone.now()
    order = Order.objects.create(
        customer=customer,
        delivery_type=delivery_type,
        delivery_address=address,
        delivery_address_snapshot=(address.address_text if address else ""),
        delivery_recipient_name=(address.recipient_name if address else ""),
        delivery_recipient_phone=(address.recipient_phone if address else ""),
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        packaging_fee=packaging_fee,
        promo_code_snapshot=(promo.code if promo is not None else ""),
        discount_amount=promo_discount,
        reward_title_snapshot=(
            reward.template.title if reward is not None else ""
        ),
        reward_discount_amount=reward_discount,
        total_amount=total_amount,
        notes_to_kitchen=notes_to_kitchen or "",
        prep_time_minutes=prep_time,
        status=Order.Status.PENDING_PAYMENT,
        payment_status=Order.PaymentStatus.UNPAID,
        expires_at=now + timedelta(minutes=PAYMENT_TIMEOUT_MINUTES),
    )

    _persist_order_items(order, priced_lines)

    if free_product is not None and reward is not None:
        # A zero-priced line so the gift is visible and printable in the kitchen.
        OrderItem.objects.create(
            order=order,
            product=free_product,
            product_name_snapshot=(
                f"{free_product.name} (جایزه اشتراک)"
            ),
            unit_price_snapshot=0,
            quantity=reward.template.free_quantity,
            addons_total=0,
            line_total=0,
            is_reward_item=True,
        )

    if promo is not None:
        PromoCodeUsage.objects.create(
            promo_code=promo,
            customer=customer,
            order=order,
            discount_amount=promo_discount,
        )

    if reward is not None:
        CustomerRewardUsage.objects.create(
            customer_reward=reward,
            order=order,
            discount_amount=reward_discount,
            delivery_discount_amount=delivery_discount,
            free_item_snapshot=free_item_snapshot,
        )
        reward.uses_count += 1
        reward.save(update_fields=["uses_count", "updated_at"])

    logger.info(
        "Order %s created (customer=%s total=%s prep=%s reward=%s)",
        order.pk,
        customer.pk,
        order.total_amount,
        prep_time,
        reward.pk if reward is not None else None,
    )
    return order


# ---------------------------------------------------------------------------
# Cashier POS order creation
# ---------------------------------------------------------------------------
def _validate_pos_delivery_type(delivery_type: str) -> None:
    if delivery_type not in {
        Order.DeliveryType.DINE_IN,
        Order.DeliveryType.PICKUP,
        Order.DeliveryType.DELIVERY,
    }:
        raise ValidationError(
            message="نوع تحویل نامعتبر است.",
            details={"delivery_type": delivery_type},
        )


def _validate_pos_payment_method(payment_method: str) -> None:
    if payment_method not in POS_PAYMENT_METHODS:
        raise ValidationError(
            message=(
                "برای سفارش حضوری فقط پرداخت نقدی یا کارت‌خوان مجاز است."
            ),
            code="VALIDATION_ERROR",
            details={"payment_method": payment_method},
        )


def _resolve_pos_customer(
    *,
    customer_phone: str | None,
    promo_code: str | None,
    customer_reward_id: int | None,
) -> tuple[Customer | None, str]:
    """Resolve or create the POS customer, or return an anonymous walk-in."""
    raw_phone = (customer_phone or "").strip()
    if not raw_phone:
        if promo_code or customer_reward_id:
            raise ValidationError(
                message=(
                    "استفاده از کد تخفیف یا جایزه برای سفارش بدون مشتری "
                    "امکان‌پذیر نیست."
                ),
                code="CUSTOMER_REQUIRED_FOR_BENEFIT",
                details={
                    "customer_phone": "برای استفاده از تخفیف الزامی است."
                },
            )
        return None, ""

    phone = normalize_phone(raw_phone)
    customer, _ = Customer.objects.get_or_create(phone=phone)
    if customer.is_blocked:
        raise ValidationError(
            message="حساب کاربری این مشتری مسدود شده است.",
            code="ACCOUNT_BLOCKED",
            details={"customer_phone": phone},
        )
    return customer, phone


def _resolve_pos_delivery(
    *,
    customer: Customer | None,
    delivery_type: str,
    address_id: int | None,
    delivery_address_text: str,
    guest_name: str,
    guest_phone: str,
    is_out_of_zone: bool,
) -> tuple[CustomerAddress | None, str, str, str, bool]:
    """Return address, snapshot, recipient and zone for a POS order."""
    if delivery_type != Order.DeliveryType.DELIVERY:
        return None, "", "", "", False

    address: CustomerAddress | None = None
    if address_id is not None:
        if customer is None:
            raise ValidationError(
                message="برای انتخاب آدرس، ابتدا شماره مشتری را وارد کنید.",
                details={"address_id": "بدون مشتری قابل استفاده نیست."},
            )
        address = _resolve_address(customer, address_id)

    if address is not None:
        recipient_name = address.recipient_name or guest_name
        recipient_phone = (
            address.recipient_phone
            or guest_phone
            or (customer.phone if customer is not None else "")
        )
        return (
            address,
            address.address_text,
            recipient_name,
            recipient_phone,
            address.is_out_of_zone,
        )

    snapshot = (delivery_address_text or "").strip()
    if not snapshot:
        raise ValidationError(
            message="برای سفارش ارسالی، آدرس یا متن آدرس الزامی است.",
            details={"delivery_address_text": "این فیلد الزامی است."},
        )

    recipient_name = guest_name or (
        customer.full_name if customer is not None else ""
    )
    recipient_phone = guest_phone or (
        customer.phone if customer is not None else ""
    )
    return None, snapshot, recipient_name, recipient_phone, bool(is_out_of_zone)


def _pos_fees(
    *, delivery_type: str, is_out_of_zone: bool
) -> tuple[int, int]:
    """Return ``(delivery_fee, packaging_fee)`` for a POS order."""
    settings_obj = get_restaurant_settings()

    if delivery_type == Order.DeliveryType.DINE_IN:
        return 0, 0
    if delivery_type == Order.DeliveryType.PICKUP:
        return 0, settings_obj.packaging_fee

    delivery_fee = (
        settings_obj.out_zone_delivery_fee
        if is_out_of_zone
        else settings_obj.in_zone_delivery_fee
    )
    return delivery_fee, settings_obj.packaging_fee


def _persist_pos_benefits(
    *,
    order: Order,
    customer: Customer,
    promo: PromoCode | None,
    promo_discount: int,
    reward: CustomerReward | None,
    reward_discount: int,
    delivery_discount: int,
    free_product: Product | None,
    free_item_snapshot: str,
) -> None:
    """Reuse the checkout rules for POS promo codes and customer rewards."""
    if free_product is not None and reward is not None:
        OrderItem.objects.create(
            order=order,
            product=free_product,
            product_name_snapshot=f"{free_product.name} (جایزه اشتراک)",
            unit_price_snapshot=0,
            quantity=reward.template.free_quantity,
            addons_total=0,
            line_total=0,
            is_reward_item=True,
        )

    if promo is not None:
        PromoCodeUsage.objects.create(
            promo_code=promo,
            customer=customer,
            order=order,
            discount_amount=promo_discount,
        )

    if reward is not None:
        CustomerRewardUsage.objects.create(
            customer_reward=reward,
            order=order,
            discount_amount=reward_discount,
            delivery_discount_amount=delivery_discount,
            free_item_snapshot=free_item_snapshot,
        )
        reward.uses_count += 1
        reward.save(update_fields=["uses_count", "updated_at"])


@transaction.atomic
def create_pos_order(
    *,
    staff: Customer,
    delivery_type: str,
    payment_method: str,
    items: list[dict[str, Any]],
    customer_phone: str | None = None,
    guest_name: str = "",
    guest_phone: str = "",
    delivery_address_text: str = "",
    address_id: int | None = None,
    is_out_of_zone: bool = False,
    notes_to_kitchen: str = "",
    promo_code: str | None = None,
    customer_reward_id: int | None = None,
    ip_address: str | None = None,
) -> Order:
    """Create an already-paid POS order (cash or in-person card terminal).

    POS orders bypass store hours and the minimum delivery amount: the
    cashier is physically present and has collected the money. The order is
    created directly in ``PROCESSING``/``PAID`` with a daily number so the
    kitchen monitor updates immediately.
    """
    _validate_pos_delivery_type(delivery_type)
    _validate_pos_payment_method(payment_method)

    # Price the cart before writing any rows; validation errors leave no data.
    subtotal, product_totals, priced_lines = _price_order_items(items)

    customer, _ = _resolve_pos_customer(
        customer_phone=customer_phone,
        promo_code=promo_code,
        customer_reward_id=customer_reward_id,
    )

    cleaned_guest_name = (guest_name or "").strip()[:120]
    raw_guest_phone = (guest_phone or "").strip()
    stored_guest_phone = (
        normalize_phone(raw_guest_phone) if raw_guest_phone else ""
    )
    if customer is not None:
        # A resolved customer already carries the phone for the receipt.
        stored_guest_phone = ""

    address, address_snapshot, recipient_name, recipient_phone, zone = (
        _resolve_pos_delivery(
            customer=customer,
            delivery_type=delivery_type,
            address_id=address_id,
            delivery_address_text=delivery_address_text,
            guest_name=cleaned_guest_name,
            guest_phone=stored_guest_phone,
            is_out_of_zone=is_out_of_zone,
        )
    )

    delivery_fee, packaging_fee = _pos_fees(
        delivery_type=delivery_type, is_out_of_zone=zone
    )

    # Lock benefit rows before writing so concurrent cashiers cannot exceed
    # a limited promo/reward quota. Anonymous orders cannot use benefits.
    promo: PromoCode | None = None
    reward: CustomerReward | None = None
    if customer is not None:
        promo = _lock_promo_code(promo_code)
        reward = _lock_customer_reward(
            customer=customer, customer_reward_id=customer_reward_id
        )

    promo_discount = 0
    if promo is not None and customer is not None:
        promo_discount = _promo_discount_amount(
            customer=customer,
            promo=promo,
            subtotal=subtotal,
        )

    reward_discount = 0
    delivery_discount = 0
    free_product: Product | None = None
    free_item_snapshot = ""
    if reward is not None:
        _validate_customer_reward(
            reward=reward,
            subtotal=subtotal,
            delivery_type=delivery_type,
            product_totals=product_totals,
        )
        delivery_discount = _reward_delivery_discount(
            reward=reward, delivery_fee=delivery_fee
        )
        delivery_fee -= delivery_discount
        reward_discount = _compute_reward_discount(
            reward=reward,
            subtotal=subtotal,
            promo_discount=promo_discount,
            product_totals=product_totals,
        )
        if reward.template.reward_type == RewardTemplate.RewardType.FREE_PRODUCT:
            free_product = _reward_free_product(reward)
            free_item_snapshot = (
                f"{free_product.name} x{reward.template.free_quantity}"
            )

    product_by_id = {
        p.pk: p
        for p in Product.objects.filter(pk__in=[i["product_id"] for i in items])
    }
    prep_time = _compute_prep_time(
        items,
        product_by_id,
        [free_product] if free_product is not None else None,
    )

    total_amount = (
        max(0, subtotal - promo_discount - reward_discount)
        + delivery_fee
        + packaging_fee
    )

    now = timezone.now()
    order = Order.objects.create(
        customer=customer,
        created_by_staff=staff,
        guest_phone=stored_guest_phone,
        guest_name=cleaned_guest_name,
        delivery_type=delivery_type,
        payment_method=payment_method,
        delivery_address=address,
        delivery_address_snapshot=address_snapshot,
        delivery_recipient_name=recipient_name[:128],
        delivery_recipient_phone=recipient_phone[:15],
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        packaging_fee=packaging_fee,
        promo_code_snapshot=(promo.code if promo is not None else ""),
        discount_amount=promo_discount,
        reward_title_snapshot=(
            reward.template.title if reward is not None else ""
        ),
        reward_discount_amount=reward_discount,
        total_amount=total_amount,
        notes_to_kitchen=notes_to_kitchen or "",
        prep_time_minutes=prep_time,
        status=Order.Status.PROCESSING,
        payment_status=Order.PaymentStatus.PAID,
        paid_at=now,
        expected_ready_at=now + timedelta(minutes=prep_time),
    )

    _persist_order_items(order, priced_lines)

    if customer is not None and (promo is not None or reward is not None):
        _persist_pos_benefits(
            order=order,
            customer=customer,
            promo=promo,
            promo_discount=promo_discount,
            reward=reward,
            reward_discount=reward_discount,
            delivery_discount=delivery_discount,
            free_product=free_product,
            free_item_snapshot=free_item_snapshot,
        )

    _assign_daily_number(order)

    if customer is not None:
        create_customer_notification(
            customer=customer,
            kind="ORDER_PAID",
            title="پرداخت سفارش در محل ثبت شد",
            message=(
                f"سفارش شما با شماره روزانه "
                f"{order.daily_number or order.pk} ثبت و به آشپزخانه "
                "ارسال شد."
            ),
            order=order,
        )
        # The freshly paid order counts towards the VIP threshold; this is
        # idempotent for customers who already hold a code.
        maybe_issue_subscription_code(customer=customer)

    record_audit_log(
        actor=staff,
        action="POS_ORDER_CREATED",
        target_type="Order",
        target_id=order.pk,
        summary=(
            f"ثبت سفارش حضوری #{order.daily_number or order.pk} "
            f"(مبلغ {order.total_amount} تومان، {payment_method})"
        ),
        changes={
            "delivery_type": delivery_type,
            "payment_method": payment_method,
            "total_amount": order.total_amount,
            "customer_phone": (
                customer.phone if customer is not None else stored_guest_phone
            ),
        },
        ip_address=ip_address,
    )

    # ``publish_order_event`` fans out to both the POS and order channels.
    transaction.on_commit(
        lambda: publish_order_event(order, "order.created_or_paid")
    )

    logger.info(
        "POS order %s created by staff %s (customer=%s total=%s payment=%s)",
        order.pk,
        staff.pk,
        customer.pk if customer is not None else None,
        order.total_amount,
        payment_method,
    )
    return order


# ---------------------------------------------------------------------------
# Reward preview (read-only)
# ---------------------------------------------------------------------------
def preview_customer_reward(
    *,
    customer: Customer,
    customer_reward_id: int,
    delivery_type: str,
    items: list[dict[str, Any]],
    address_id: int | None = None,
    promo_code: str | None = None,
) -> dict[str, Any]:
    """Price a cart with a reward applied without creating any rows."""
    if delivery_type not in {
        Order.DeliveryType.PICKUP,
        Order.DeliveryType.DELIVERY,
    }:
        raise ValidationError(
            message="نوع تحویل نامعتبر است.",
            details={"delivery_type": delivery_type},
        )

    settings_obj = get_restaurant_settings()
    delivery_fee_estimated = False

    if delivery_type == Order.DeliveryType.DELIVERY:
        address = _resolve_address(customer, address_id) if address_id else None
        if address is None:
            delivery_fee = settings_obj.in_zone_delivery_fee
            delivery_fee_estimated = True
        else:
            delivery_fee = (
                settings_obj.out_zone_delivery_fee
                if address.is_out_of_zone
                else settings_obj.in_zone_delivery_fee
            )
    else:
        delivery_fee = 0

    subtotal, product_totals, _ = _price_order_items(items)

    promo_discount = 0
    promo = _get_promo_code(promo_code)
    if promo is not None:
        promo_discount = _promo_discount_amount(
            customer=customer,
            promo=promo,
            subtotal=subtotal,
        )

    reward = get_customer_reward(customer.pk, customer_reward_id)
    _validate_customer_reward(
        reward=reward,
        subtotal=subtotal,
        delivery_type=delivery_type,
        product_totals=product_totals,
    )

    delivery_discount = _reward_delivery_discount(
        reward=reward, delivery_fee=delivery_fee
    )
    reward_discount = _compute_reward_discount(
        reward=reward,
        subtotal=subtotal,
        promo_discount=promo_discount,
        product_totals=product_totals,
    )

    free_item: dict[str, Any] | None = None
    if reward.template.reward_type == RewardTemplate.RewardType.FREE_PRODUCT:
        product = _reward_free_product(reward)
        free_item = {
            "product_id": product.pk,
            "name": f"{product.name} (جایزه اشتراک)",
            "quantity": reward.template.free_quantity,
            "unit_price": 0,
            "line_total": 0,
        }

    final_delivery_fee = delivery_fee - delivery_discount
    total_amount = (
        max(0, subtotal - promo_discount - reward_discount)
        + final_delivery_fee
        + settings_obj.packaging_fee
    )

    return {
        "customer_reward_id": reward.pk,
        "title": reward.template.title,
        "reward_type": reward.template.reward_type,
        "subtotal": subtotal,
        "promo_discount": promo_discount,
        "reward_discount": reward_discount,
        "delivery_discount_amount": delivery_discount,
        "delivery_fee": final_delivery_fee,
        "delivery_fee_estimated": delivery_fee_estimated,
        "packaging_fee": settings_obj.packaging_fee,
        "total_amount": total_amount,
        "free_item": free_item,
    }


# ---------------------------------------------------------------------------
# Payment success (called by Phase 6 payment verification)
# ---------------------------------------------------------------------------
def _next_daily_number_from_db(today: Any) -> int:
    """Database fallback used when Redis is unavailable (e.g. fresh dev box)."""
    latest = Order.objects.filter(daily_number_date=today).aggregate(
        latest=Max("daily_number")
    )["latest"]
    return (latest or 0) + 1


def _assign_daily_number(order: Order) -> None:
    """
    Assign the per-day order number, tolerating a missing Redis instance.

    Redis is preferred (atomic ``INCR``), but a payment must not roll back just
    because the cache server is down: the database ``MAX(daily_number)`` is a
    safe fallback for a single-location restaurant. Each save runs in its own
    savepoint, so an ``IntegrityError`` from a concurrent duplicate does not
    poison the outer transaction and the retry loop can actually retry.
    """
    today = timezone.localdate()
    key = f"order_seq:{today.isoformat()}"

    try:
        redis = get_redis()
    except (RedisError, OSError, ValueError):
        redis = None
        logger.warning(
            "Redis client unavailable; falling back to DB daily numbering.",
            exc_info=True,
        )

    for attempt in range(1, MAX_DAILY_NUMBER_RETRIES + 1):
        if redis is not None:
            try:
                number = int(redis.incr(key))
                if number == 1:
                    redis.expire(key, 60 * 60 * 48)
            except (RedisError, OSError, ValueError):
                logger.warning(
                    "Redis daily-number counter unavailable; using DB fallback.",
                    exc_info=True,
                )
                redis = None
                number = _next_daily_number_from_db(today)
        else:
            number = _next_daily_number_from_db(today)

        order.daily_number = number
        order.daily_number_date = today
        try:
            with transaction.atomic():
                order.save(
                    update_fields=[
                        "daily_number",
                        "daily_number_date",
                        "updated_at",
                    ]
                )
            return
        except IntegrityError:
            logger.warning(
                "Daily number collision for order %s (number=%s attempt=%s); retrying.",
                order.pk,
                number,
                attempt,
            )
            continue

    raise RuntimeError(
        f"Could not assign daily_number for order {order.pk} after "
        f"{MAX_DAILY_NUMBER_RETRIES} attempts."
    )


@transaction.atomic
def mark_order_paid(*, order_id: int, paid_at: Any = None) -> Order:
    """Transition PENDING_PAYMENT -> PROCESSING with daily_number assignment."""
    try:
        order = Order.objects.select_for_update().get(pk=order_id)
    except Order.DoesNotExist:
        raise OrderNotFoundError()

    if order.status != Order.Status.PENDING_PAYMENT:
        from common.exceptions import OrderStateError

        raise OrderStateError(
            message="سفارش در وضعیت مناسب برای پرداخت نیست.",
            details={"status": order.status},
        )

    now = paid_at or timezone.now()

    order.paid_at = now
    order.status = Order.Status.PROCESSING
    order.payment_status = Order.PaymentStatus.PAID
    order.expected_ready_at = now + timedelta(minutes=order.prep_time_minutes)
    order.is_printed = False
    order.save(
        update_fields=[
            "paid_at",
            "status",
            "payment_status",
            "expected_ready_at",
            "is_printed",
            "updated_at",
        ]
    )

    _assign_daily_number(order)

    transaction.on_commit(lambda: send_order_registered_sms.delay(order.pk))

    logger.info(
        "Order %s marked PAID (daily_number=%s)", order.pk, order.daily_number
    )
    return order


def revalidate_order_for_payment(order: Order) -> None:
    """
    Called by Phase 6 before retrying Zarinpal: ensure restaurant open,
    products AVAILABLE, add-ons available.
    """
    _ensure_restaurant_is_open()

    for item in order.items.select_related("product").all():
        if item.product.status != Product.Status.AVAILABLE:
            raise ValidationError(
                message=f"محصول «{item.product_name_snapshot}» دیگر موجود نیست.",
                details={"product_id": item.product.pk},
            )

    for item in order.items.all():
        for addon_row in item.addons.select_related("addon").all():
            if not addon_row.addon.is_available:
                raise ValidationError(
                    message=f"افزودنی «{addon_row.addon_name_snapshot}» دیگر موجود نیست.",
                    details={"addon_id": addon_row.addon.pk},
                )


# ---------------------------------------------------------------------------
# Manager-driven transitions
# ---------------------------------------------------------------------------
@transaction.atomic
def mark_order_ready(*, order_id: int) -> Order:
    try:
        order = Order.objects.select_for_update().get(pk=order_id)
    except Order.DoesNotExist:
        raise OrderNotFoundError()

    if order.status != Order.Status.PROCESSING:
        from common.exceptions import OrderStateError

        raise OrderStateError(
            message="سفارش در وضعیت پردازش نیست.",
            details={"status": order.status},
        )

    order.status = Order.Status.READY
    order.save(update_fields=["status", "updated_at"])

    if order.customer_id is not None:
        create_customer_notification(
            customer=order.customer,
            kind="ORDER_READY",
            title="سفارش شما آماده است",
            message="سفارش شما آماده تحویل/ارسال است.",
            order=order,
        )

    transaction.on_commit(lambda: send_order_ready_sms.delay(order.pk))
    transaction.on_commit(
        lambda: publish_order_event(order, "order.status_changed")
    )
    return order


@transaction.atomic
def mark_order_completed(*, order_id: int) -> Order:
    try:
        order = Order.objects.select_for_update().get(pk=order_id)
    except Order.DoesNotExist:
        raise OrderNotFoundError()

    if order.status != Order.Status.READY:
        from common.exceptions import OrderStateError

        raise OrderStateError(
            message="سفارش در وضعیت آماده نیست.",
            details={"status": order.status},
        )

    order.status = Order.Status.COMPLETED
    order.save(update_fields=["status", "updated_at"])

    transaction.on_commit(
        lambda: publish_order_event(order, "order.status_changed")
    )
    return order


@transaction.atomic
def cancel_order_by_manager(
    *,
    order_id: int,
    manager: Customer,
    reason: str = "",
    ip_address: str | None = None,
) -> Order:
    from common.exceptions import OrderStateError

    try:
        order = Order.objects.select_for_update().get(pk=order_id)
    except Order.DoesNotExist:
        raise OrderNotFoundError()

    if order.status in {Order.Status.CANCELED, Order.Status.COMPLETED}:
        raise OrderStateError(
            message="این سفارش قابل لغو نیست.",
            details={"status": order.status},
        )
    if order.payment_status == Order.PaymentStatus.AWAITING_REFUND:
        raise OrderStateError(
            message="این سفارش قبلاً لغو شده و در انتظار بازگشت وجه است."
        )
    if order.payment_status == Order.PaymentStatus.REFUNDED:
        raise OrderStateError(message="این سفارش قبلاً بازپرداخت شده است.")

    previous_status = order.status
    previous_payment_status = order.payment_status

    order.status = Order.Status.CANCELED
    order.canceled_at = timezone.now()
    order.canceled_by = manager
    order.cancellation_reason = reason or ""

    if order.payment_status == Order.PaymentStatus.UNPAID:
        _release_promo_usage(order)
        _release_reward_usage(order)
    elif order.payment_status == Order.PaymentStatus.PAID:
        order.payment_status = Order.PaymentStatus.AWAITING_REFUND

    order.save(
        update_fields=[
            "status",
            "canceled_at",
            "canceled_by",
            "cancellation_reason",
            "payment_status",
            "updated_at",
        ]
    )

    if (
        order.payment_status == Order.PaymentStatus.AWAITING_REFUND
        and order.customer_id is not None
    ):
        create_customer_notification(
            customer=order.customer,
            kind="ORDER_CANCELED",
            title="سفارش شما لغو شد",
            message=(
                "سفارش شما توسط رستوران لغو شد و مبلغ آن در صف "
                "بازپرداخت قرار دارد."
            ),
            order=order,
        )

    record_audit_log(
        actor=manager,
        action="ORDER_CANCELED",
        target_type="Order",
        target_id=order.pk,
        summary=(
            f"لغو سفارش #{order.daily_number or order.pk} "
            f"(مبلغ {order.total_amount} تومان)"
        ),
        changes={
            "status": {"old": previous_status, "new": order.status},
            "payment_status": {
                "old": previous_payment_status,
                "new": order.payment_status,
            },
            "reason": reason or "",
        },
        ip_address=ip_address,
    )

    transaction.on_commit(
        lambda: publish_order_event(order, "order.status_changed")
    )
    return order


@transaction.atomic
def request_cancellation(
    *,
    customer: Customer,
    order_id: int,
    reason: str = "",
) -> Order:
    """
    Let a customer ask the manager to cancel their own paid order.

    Only PAID orders that are still PROCESSING or READY are eligible, and a
    request can be recorded once. The manager still performs the actual
    cancellation (and any manual refund).
    """
    from common.exceptions import OrderStateError

    try:
        order = Order.objects.select_for_update().get(
            pk=order_id, customer=customer
        )
    except Order.DoesNotExist:
        raise OrderNotFoundError()

    if order.payment_status != Order.PaymentStatus.PAID:
        raise OrderStateError(
            message="فقط سفارش‌های پرداخت‌شده قابل درخواست لغو هستند.",
            details={"payment_status": order.payment_status},
        )
    if order.status not in {Order.Status.PROCESSING, Order.Status.READY}:
        raise OrderStateError(
            message="در وضعیت فعلی سفارش امکان درخواست لغو وجود ندارد.",
            details={"status": order.status},
        )
    if order.cancellation_requested:
        raise OrderStateError(
            message="درخواست لغو این سفارش قبلاً ثبت شده است.",
            details={"order_id": order.pk},
        )
    if order.cancellation_rejected:
        raise OrderStateError(
            message="درخواست لغو این سفارش قبلاً رد شده است.",
            details={"order_id": order.pk},
        )

    order.cancellation_requested = True
    order.cancellation_request_reason = (reason or "").strip()
    order.cancellation_requested_at = timezone.now()
    order.save(
        update_fields=[
            "cancellation_requested",
            "cancellation_request_reason",
            "cancellation_requested_at",
            "updated_at",
        ]
    )
    transaction.on_commit(
        lambda: publish_order_event(order, "order.cancellation_requested")
    )
    return order


@transaction.atomic
def reject_cancellation_request(
    *,
    order_id: int,
    reason: str = "",
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> Order:
    """
    Manager rejects a customer's pending cancellation request.

    Only a PAID order that is still being prepared (PROCESSING/READY) can have
    a pending request. The customer is notified in-app and the rejection is
    broadcast on both the POS and the per-order SSE channels.
    """
    from common.exceptions import OrderStateError

    try:
        order = Order.objects.select_for_update().get(pk=order_id)
    except Order.DoesNotExist:
        raise OrderNotFoundError()

    if not order.cancellation_requested:
        raise OrderStateError(
            message="این سفارش درخواست لغو فعالی ندارد.",
            details={"order_id": order.pk},
        )
    if order.payment_status != Order.PaymentStatus.PAID:
        raise OrderStateError(
            message="فقط سفارش‌های پرداخت‌شده قابل بررسی هستند.",
            details={"payment_status": order.payment_status},
        )
    if order.status not in {Order.Status.PROCESSING, Order.Status.READY}:
        raise OrderStateError(
            message="در وضعیت فعلی سفارش امکان رد درخواست لغو وجود ندارد.",
            details={"status": order.status},
        )

    cleaned_reason = (reason or "").strip()[:255]
    order.cancellation_requested = False
    order.cancellation_rejected = True
    order.cancellation_rejection_reason = cleaned_reason
    order.save(
        update_fields=[
            "cancellation_requested",
            "cancellation_rejected",
            "cancellation_rejection_reason",
            "updated_at",
        ]
    )

    message = (
        "درخواست لغو سفارش شما تأیید نشد، زیرا آماده‌سازی سفارش آغاز شده "
        "است."
    )
    if cleaned_reason:
        message = f"{message} دلیل: {cleaned_reason}"

    if order.customer_id is not None:
        create_customer_notification(
            customer=order.customer,
            kind="SYSTEM",
            title="درخواست لغو سفارش تأیید نشد",
            message=message,
            order=order,
        )

    record_audit_log(
        actor=actor,
        action="ORDER_CANCELLATION_REJECTED",
        target_type="Order",
        target_id=order.pk,
        summary=(
            f"رد درخواست لغو سفارش #{order.daily_number or order.pk}"
        ),
        changes={
            "cancellation_requested": {"old": True, "new": False},
            "cancellation_rejected": {"old": False, "new": True},
            "reason": cleaned_reason,
        },
        ip_address=ip_address,
    )

    transaction.on_commit(
        lambda: publish_order_event(order, "order.cancellation_rejected")
    )
    return order


def _release_promo_usage(order: Order) -> None:
    """Soft-delete the usage row so an unpaid cancellation restores the quota."""
    try:
        usage = order.promo_usage
    except PromoCodeUsage.DoesNotExist:
        return
    if usage.deleted_at is None:
        usage.delete()


def _release_reward_usage(order: Order) -> None:
    """Return a reward use when an unpaid order is canceled.

    The customer must not lose a limited-use reward because the payment
    failed. The usage row is soft-deleted and ``uses_count`` is decremented,
    floored at zero, under a row lock so concurrent cancellations are safe.
    """
    try:
        usage = order.reward_usage
    except CustomerRewardUsage.DoesNotExist:
        return
    if usage.deleted_at is not None:
        return

    reward = CustomerReward.objects.select_for_update().get(
        pk=usage.customer_reward_id
    )
    usage.delete()
    if reward.uses_count > 0:
        reward.uses_count -= 1
        reward.save(update_fields=["uses_count", "updated_at"])


def _reconcile_payment_before_cancel(order_id: int) -> bool:
    """Verify an in-flight payment before an expired order is canceled.

    A customer who pays at minute 14 but loses the browser callback must not
    lose the order. The outbound verification runs *before* the cancellation
    lock so the gateway call never holds a row lock.

    Returns True when the order was paid (or already is), meaning it must not
    be canceled.
    """
    from apps.payments import services as payment_services
    from apps.payments.models import Payment

    payments = (
        Payment.objects.filter(order_id=order_id)
        .exclude(status__in=[Payment.Status.FAILED, Payment.Status.CANCELED])
        .order_by("-created_at")
    )
    for payment in payments:
        if payment.status == Payment.Status.SUCCEEDED:
            order = Order.objects.get(pk=order_id)
            if order.status == Order.Status.PENDING_PAYMENT:
                try:
                    mark_order_paid(
                        order_id=order_id, paid_at=payment.verified_at
                    )
                except OrderStateError:
                    pass
            return True

        if payment.status != Payment.Status.PENDING or not payment.authority:
            continue
        try:
            verified = payment_services.verify_payment(
                authority=payment.authority, status="OK", allow_pending=True
            )
        except Exception:
            logger.warning(
                "Pre-cancel verification failed for payment %s; "
                "falling back to cancel.",
                payment.pk,
                exc_info=True,
            )
            continue
        if verified.status == Payment.Status.SUCCEEDED:
            return True
    return False


def _cancel_expired_order_safely(order_id: int, now: datetime) -> bool:
    """Cancel one expired order under a short, non-blocking row lock."""
    from apps.payments.models import Payment

    with transaction.atomic():
        try:
            order = Order.objects.select_for_update(skip_locked=True).get(
                pk=order_id,
                status=Order.Status.PENDING_PAYMENT,
                expires_at__lt=now,
            )
        except Order.DoesNotExist:
            # Already canceled/paid, or locked by an active verification.
            return False

        # A payment may have succeeded between the pre-cancel check and this
        # lock; never cancel an order that is actually paid.
        if Payment.objects.filter(
            order_id=order_id, status=Payment.Status.SUCCEEDED
        ).exists():
            return False

        order.status = Order.Status.CANCELED
        order.canceled_at = now
        order.cancellation_reason = "auto: payment timeout"
        order.save(
            update_fields=[
                "status",
                "canceled_at",
                "cancellation_reason",
                "updated_at",
            ]
        )
        _release_promo_usage(order)
        _release_reward_usage(order)
        transaction.on_commit(
            lambda order=order: publish_order_event(
                order, "order.status_changed"
            )
        )
    return True


def cancel_expired_unpaid_orders() -> int:
    """Cancel orders whose payment window closed without a confirmed payment.

    Each order is reconciled first (a successful or in-flight payment keeps
    it alive), then locked with ``skip_locked`` so this beat task never blocks
    behind an active payment verification.
    """
    now = timezone.now()
    expired_ids = list(
        Order.objects.filter(
            status=Order.Status.PENDING_PAYMENT,
            expires_at__lt=now,
        ).values_list("pk", flat=True)
    )

    canceled = 0
    for order_id in expired_ids:
        if _reconcile_payment_before_cancel(order_id):
            continue
        if _cancel_expired_order_safely(order_id, now):
            canceled += 1
    return canceled


@transaction.atomic
def record_refund(
    *,
    order_id: int,
    manager: Customer,
    card_number: str,
    tracking_code: str,
    ip_address: str | None = None,
) -> Order:
    from common.exceptions import OrderStateError

    try:
        order = Order.objects.select_for_update().get(pk=order_id)
    except Order.DoesNotExist:
        raise OrderNotFoundError()

    if order.payment_status != Order.PaymentStatus.AWAITING_REFUND:
        raise OrderStateError(
            message="این سفارش در وضعیت انتظار بازگشت وجه نیست.",
            details={"payment_status": order.payment_status},
        )

    order.payment_status = Order.PaymentStatus.REFUNDED
    order.refund_card_number = card_number
    order.refund_tracking_code = tracking_code
    order.refunded_at = timezone.now()
    order.refunded_by = manager
    order.save(
        update_fields=[
            "payment_status",
            "refund_card_number",
            "refund_tracking_code",
            "refunded_at",
            "refunded_by",
            "updated_at",
        ]
    )

    if order.customer_id is not None:
        create_customer_notification(
            customer=order.customer,
            kind="ORDER_REFUNDED",
            title="بازپرداخت انجام شد",
            message=(
                "مبلغ سفارش شما بازپرداخت شد. "
                f"کد پیگیری: {tracking_code}"
            ),
            order=order,
        )

    record_audit_log(
        actor=manager,
        action="ORDER_REFUNDED",
        target_type="Order",
        target_id=order.pk,
        summary=(
            f"بازپرداخت سفارش #{order.daily_number or order.pk} "
            f"(مبلغ {order.total_amount} تومان) - کد پیگیری {tracking_code}"
        ),
        changes={
            "payment_status": {
                "old": "AWAITING_REFUND",
                "new": order.payment_status,
            },
            "tracking_code": tracking_code,
        },
        ip_address=ip_address,
    )
    return order


@transaction.atomic
def update_prep_time(
    *,
    order_id: int,
    new_prep_time_minutes: int,
) -> Order:
    from common.exceptions import OrderStateError

    if new_prep_time_minutes <= 0:
        raise ValidationError(
            message="زمان آماده‌سازی باید بزرگ‌تر از صفر باشد.",
            details={"prep_time_minutes": new_prep_time_minutes},
        )

    try:
        order = Order.objects.select_for_update().get(pk=order_id)
    except Order.DoesNotExist:
        raise OrderNotFoundError()

    if order.status not in {Order.Status.PROCESSING, Order.Status.READY}:
        raise OrderStateError(
            message="فقط سفارش‌های در حال پردازش یا آماده قابل ویرایش هستند.",
            details={"status": order.status},
        )
    if order.paid_at is None:
        raise OrderStateError(message="سفارش پرداخت نشده است.")

    order.prep_time_minutes = new_prep_time_minutes
    order.expected_ready_at = order.paid_at + timedelta(minutes=new_prep_time_minutes)
    order.save(
        update_fields=["prep_time_minutes", "expected_ready_at", "updated_at"]
    )

    if order.customer_id is not None:
        create_customer_notification(
            customer=order.customer,
            kind="ORDER_PREP_TIME_CHANGED",
            title="زمان آماده‌سازی به‌روزرسانی شد",
            message=(
                f"زمان آماده‌سازی سفارش شما به "
                f"{new_prep_time_minutes} دقیقه تغییر کرد."
            ),
            order=order,
        )

    transaction.on_commit(
        lambda: send_prep_time_changed_sms.delay(order.pk, new_prep_time_minutes)
    )
    transaction.on_commit(
        lambda: publish_order_event(order, "order.prep_time_updated")
    )
    return order


@transaction.atomic
def mark_order_printed(*, order_id: int) -> Order:
    try:
        order = Order.objects.select_for_update().get(pk=order_id)
    except Order.DoesNotExist:
        raise OrderNotFoundError()

    if order.is_printed:
        return order

    order.is_printed = True
    order.printed_at = timezone.now()
    order.save(update_fields=["is_printed", "printed_at", "updated_at"])
    return order


# ---------------------------------------------------------------------------
# Promo code administration (Backoffice)
# ---------------------------------------------------------------------------
PROMO_EDITABLE_FIELDS = (
    "code",
    "discount_type",
    "discount_value",
    "max_discount_amount",
    "min_order_amount",
    "valid_from",
    "valid_until",
    "max_total_uses",
    "max_uses_per_customer",
    "first_order_only",
    "is_active",
)


def _apply_promo_data(promo: PromoCode, data: dict[str, Any]) -> None:
    for field in PROMO_EDITABLE_FIELDS:
        if field in data:
            setattr(promo, field, data[field])
    promo.code = normalize_promo_code(promo.code)


def _validate_promo_instance(promo: PromoCode) -> None:
    if not promo.code:
        raise ValidationError(
            message="وارد کردن کد تخفیف الزامی است.",
            details={"code": "این فیلد الزامی است."},
        )

    if promo.discount_type not in PromoCode.DiscountType.values:
        raise ValidationError(
            message="نوع تخفیف نامعتبر است.",
            details={"discount_type": promo.discount_type},
        )

    if promo.discount_type == PromoCode.DiscountType.PERCENTAGE:
        if promo.discount_value is None or not 1 <= promo.discount_value <= 100:
            raise ValidationError(
                message="درصد تخفیف باید بین ۱ تا ۱۰۰ باشد.",
                details={"discount_value": promo.discount_value},
            )
    elif promo.discount_value is None or promo.discount_value <= 0:
        raise ValidationError(
            message="مبلغ تخفیف باید بزرگ‌تر از صفر باشد.",
            details={"discount_value": promo.discount_value},
        )

    if (
        promo.valid_from is not None
        and promo.valid_until is not None
        and promo.valid_until <= promo.valid_from
    ):
        raise ValidationError(
            message="زمان پایان اعتبار باید بعد از زمان شروع باشد.",
            details={
                "valid_from": promo.valid_from,
                "valid_until": promo.valid_until,
            },
        )


@transaction.atomic
def create_promo_code(
    *,
    data: dict[str, Any],
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> PromoCode:
    promo = PromoCode()
    _apply_promo_data(promo, data)
    _validate_promo_instance(promo)

    if PromoCode.objects.filter(code=promo.code).exists():
        raise ValidationError(
            message="کد تخفیف تکراری است.",
            code="PROMO_CODE_DUPLICATE",
            details={"code": promo.code},
        )

    try:
        with transaction.atomic():
            promo.save()
    except IntegrityError:
        raise ValidationError(
            message="کد تخفیف تکراری است.",
            code="PROMO_CODE_DUPLICATE",
            details={"code": promo.code},
        )

    record_audit_log(
        actor=actor,
        action="PROMO_CODE_CHANGED",
        target_type="PromoCode",
        target_id=promo.pk,
        summary=f"ایجاد کد تخفیف {promo.code}",
        changes={
            "code": promo.code,
            "discount_type": promo.discount_type,
            "discount_value": promo.discount_value,
            "is_active": promo.is_active,
        },
        ip_address=ip_address,
    )
    return promo


@transaction.atomic
def update_promo_code(
    *,
    promo_code_id: int,
    data: dict[str, Any],
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> PromoCode:
    try:
        promo = PromoCode.objects.select_for_update().get(pk=promo_code_id)
    except PromoCode.DoesNotExist:
        from .exceptions import PromoCodeNotFoundError

        raise PromoCodeNotFoundError()

    before = {
        field: getattr(promo, field) for field in PROMO_EDITABLE_FIELDS
    }

    _apply_promo_data(promo, data)
    _validate_promo_instance(promo)

    if (
        PromoCode.objects.filter(code=promo.code)
        .exclude(pk=promo.pk)
        .exists()
    ):
        raise ValidationError(
            message="کد تخفیف تکراری است.",
            code="PROMO_CODE_DUPLICATE",
            details={"code": promo.code},
        )

    try:
        with transaction.atomic():
            promo.save()
    except IntegrityError:
        raise ValidationError(
            message="کد تخفیف تکراری است.",
            code="PROMO_CODE_DUPLICATE",
            details={"code": promo.code},
        )

    changes = {
        field: {"old": before[field], "new": getattr(promo, field)}
        for field in PROMO_EDITABLE_FIELDS
        if before[field] != getattr(promo, field)
    }
    if changes:
        record_audit_log(
            actor=actor,
            action="PROMO_CODE_CHANGED",
            target_type="PromoCode",
            target_id=promo.pk,
            summary=f"ویرایش کد تخفیف {promo.code}",
            changes=changes,
            ip_address=ip_address,
        )
    return promo


@transaction.atomic
def delete_promo_code(
    *,
    promo_code_id: int,
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> None:
    try:
        promo = PromoCode.objects.select_for_update().get(pk=promo_code_id)
    except PromoCode.DoesNotExist:
        from .exceptions import PromoCodeNotFoundError

        raise PromoCodeNotFoundError()
    promo_code = promo.code
    promo_id = promo.pk
    promo.delete()

    record_audit_log(
        actor=actor,
        action="PROMO_CODE_CHANGED",
        target_type="PromoCode",
        target_id=promo_id,
        summary=f"حذف کد تخفیف {promo_code}",
        changes={"deleted": {"old": False, "new": True}},
        ip_address=ip_address,
    )


# ---------------------------------------------------------------------------
# Daily expenses (Backoffice)
# ---------------------------------------------------------------------------
def _apply_expense_data(
    expense: Expense, data: dict[str, Any]
) -> None:
    """Copy validated fields onto an expense without saving it."""
    for field in EXPENSE_EDITABLE_FIELDS:
        if field in data:
            setattr(expense, field, data[field])

    expense.title = (expense.title or "").strip()
    expense.notes = (expense.notes or "").strip()


def _validate_expense_instance(expense: Expense) -> None:
    if not expense.title:
        raise ValidationError(
            message="عنوان هزینه الزامی است.",
            code="VALIDATION_ERROR",
            details={"title": "این فیلد الزامی است."},
        )
    if expense.category not in Expense.Category.values:
        raise ValidationError(
            message="دسته‌بندی هزینه نامعتبر است.",
            code="VALIDATION_ERROR",
            details={"category": expense.category},
        )
    if expense.amount is None or int(expense.amount) < 1:
        raise ValidationError(
            message="مبلغ هزینه باید حداقل ۱ تومان باشد.",
            code="VALIDATION_ERROR",
            details={"amount": expense.amount},
        )


def _expense_snapshot(expense: Expense) -> dict[str, Any]:
    return {
        field: getattr(expense, field) for field in EXPENSE_EDITABLE_FIELDS
    }


@transaction.atomic
def create_expense(
    *,
    data: dict[str, Any],
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> Expense:
    expense = Expense(recorded_by=actor)
    _apply_expense_data(expense, data)
    _validate_expense_instance(expense)
    expense.save()

    record_audit_log(
        actor=actor,
        action="EXPENSE_CREATED",
        target_type="Expense",
        target_id=expense.pk,
        summary=(
            f"ثبت هزینه «{expense.title}» به مبلغ {expense.amount} تومان"
        ),
        changes=_expense_snapshot(expense),
        ip_address=ip_address,
    )
    logger.info(
        "Expense %s created by %s (amount=%s category=%s)",
        expense.pk,
        actor.pk if actor is not None else None,
        expense.amount,
        expense.category,
    )
    return expense


@transaction.atomic
def update_expense(
    *,
    expense_id: int,
    data: dict[str, Any],
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> Expense:
    try:
        expense = Expense.objects.select_for_update().get(pk=expense_id)
    except Expense.DoesNotExist:
        from .exceptions import ExpenseNotFoundError

        raise ExpenseNotFoundError()

    before = _expense_snapshot(expense)
    _apply_expense_data(expense, data)
    _validate_expense_instance(expense)
    expense.save()

    changes = {
        field: {"old": before[field], "new": getattr(expense, field)}
        for field in EXPENSE_EDITABLE_FIELDS
        if before[field] != getattr(expense, field)
    }
    if changes:
        record_audit_log(
            actor=actor,
            action="EXPENSE_UPDATED",
            target_type="Expense",
            target_id=expense.pk,
            summary=f"ویرایش هزینه «{expense.title}»",
            changes=changes,
            ip_address=ip_address,
        )
    return expense


@transaction.atomic
def delete_expense(
    *,
    expense_id: int,
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> None:
    try:
        expense = Expense.objects.select_for_update().get(pk=expense_id)
    except Expense.DoesNotExist:
        from .exceptions import ExpenseNotFoundError

        raise ExpenseNotFoundError()

    title = expense.title
    amount = expense.amount
    expense_id_value = expense.pk
    expense.soft_delete()

    record_audit_log(
        actor=actor,
        action="EXPENSE_DELETED",
        target_type="Expense",
        target_id=expense_id_value,
        summary=f"حذف هزینه «{title}» به مبلغ {amount} تومان",
        changes={"deleted": {"old": False, "new": True}},
        ip_address=ip_address,
    )


# ---------------------------------------------------------------------------
# Cash drawer shifts (Backoffice)
# ---------------------------------------------------------------------------
def _validate_shift_count(*, value: int, field: str) -> None:
    if value < 0:
        raise ValidationError(
            message="مبلغ شمارش‌شده نمی‌تواند منفی باشد.",
            code="VALIDATION_ERROR",
            details={field: value},
        )


@transaction.atomic
def open_cash_shift(
    *,
    actor: Customer,
    opening_float: int = 0,
    ip_address: str | None = None,
) -> CashShift:
    """Open the single active cash-drawer shift."""
    _validate_shift_count(value=opening_float, field="opening_float")

    already_open_message = (
        "در حال حاضر یک شیفت باز وجود دارد. ابتدا شیفت فعلی را ببندید."
    )
    if CashShift.objects.filter(status=CashShift.Status.OPEN).exists():
        raise ConflictError(
            message=already_open_message,
            code="SHIFT_ALREADY_OPEN",
        )

    try:
        # A nested atomic block acts as a savepoint, so losing the race with
        # another cashier leaves the outer transaction usable.
        with transaction.atomic():
            shift = CashShift.objects.create(
                opened_by=actor,
                opened_at=timezone.now(),
                opening_float=opening_float,
                status=CashShift.Status.OPEN,
            )
    except IntegrityError:
        raise ConflictError(
            message=already_open_message,
            code="SHIFT_ALREADY_OPEN",
        )

    record_audit_log(
        actor=actor,
        action="SHIFT_OPENED",
        target_type="CashShift",
        target_id=shift.pk,
        summary=f"باز کردن شیفت صندوق با تنخواه {opening_float} تومان",
        changes={"opening_float": opening_float},
        ip_address=ip_address,
    )
    logger.info(
        "Cash shift %s opened by %s (opening_float=%s)",
        shift.pk,
        actor.pk,
        opening_float,
    )
    return shift


@transaction.atomic
def close_cash_shift(
    *,
    actor: Customer,
    actual_cash_counted: int,
    actual_card_pos_counted: int,
    closing_notes: str = "",
    ip_address: str | None = None,
) -> CashShift:
    """Close the active shift and store its Z-report and discrepancies."""
    _validate_shift_count(
        value=actual_cash_counted, field="actual_cash_counted"
    )
    _validate_shift_count(
        value=actual_card_pos_counted, field="actual_card_pos_counted"
    )

    shift = (
        CashShift.objects.select_for_update()
        .filter(status=CashShift.Status.OPEN)
        .order_by("opened_at")
        .first()
    )
    if shift is None:
        raise ConflictError(
            message="هیچ شیفت بازی برای بستن وجود ندارد.",
            code="NO_OPEN_SHIFT",
        )

    closed_at = timezone.now()
    totals = get_shift_sales_totals(
        opened_at=shift.opened_at, closed_at=closed_at
    )
    expected_cash = shift.opening_float + totals["cash"]
    expected_card_pos = totals["card_pos"]
    cash_discrepancy = actual_cash_counted - expected_cash
    card_pos_discrepancy = actual_card_pos_counted - expected_card_pos

    shift.status = CashShift.Status.CLOSED
    shift.closed_by = actor
    shift.closed_at = closed_at
    shift.expected_cash = expected_cash
    shift.expected_card_pos = expected_card_pos
    shift.online_sales_total = totals["online"]
    shift.actual_cash_counted = actual_cash_counted
    shift.actual_card_pos_counted = actual_card_pos_counted
    shift.cash_discrepancy = cash_discrepancy
    shift.card_pos_discrepancy = card_pos_discrepancy
    shift.closing_notes = (closing_notes or "").strip()
    shift.save(
        update_fields=[
            "status",
            "closed_by",
            "closed_at",
            "expected_cash",
            "expected_card_pos",
            "online_sales_total",
            "actual_cash_counted",
            "actual_card_pos_counted",
            "cash_discrepancy",
            "card_pos_discrepancy",
            "closing_notes",
            "updated_at",
        ]
    )

    record_audit_log(
        actor=actor,
        action="SHIFT_CLOSED",
        target_type="CashShift",
        target_id=shift.pk,
        summary=(
            f"بستن شیفت صندوق #{shift.pk} "
            f"(کسری/اضافی نقد: {cash_discrepancy} تومان)"
        ),
        changes={
            "expected_cash": expected_cash,
            "expected_card_pos": expected_card_pos,
            "online_sales_total": totals["online"],
            "actual_cash_counted": actual_cash_counted,
            "actual_card_pos_counted": actual_card_pos_counted,
            "cash_discrepancy": cash_discrepancy,
            "card_pos_discrepancy": card_pos_discrepancy,
        },
        ip_address=ip_address,
    )
    logger.info(
        "Cash shift %s closed by %s (cash_discrepancy=%s "
        "card_pos_discrepancy=%s)",
        shift.pk,
        actor.pk,
        cash_discrepancy,
        card_pos_discrepancy,
    )
    return shift


# ---------------------------------------------------------------------------
# One-click reorder
# ---------------------------------------------------------------------------
def _warn(warnings: list[str], message: str) -> None:
    if message not in warnings:
        warnings.append(message)


def prepare_reorder_payload(
    customer: Customer,
    order_id: int,
) -> dict[str, Any]:
    """
    Rebuild a cart from a past order against the current catalog.

    Unavailable products/add-ons are dropped with a Persian warning, add-on
    quantities are clamped to the current maximum, and price changes are
    reported so the customer never gets a surprise at checkout.
    """
    try:
        order = (
            Order.objects.select_related("customer")
            .prefetch_related(
                Prefetch(
                    "items",
                    queryset=OrderItem.objects.select_related(
                        "product__category"
                    ).prefetch_related(
                        Prefetch(
                            "addons",
                            queryset=OrderItemAddOn.objects.select_related(
                                "addon"
                            ),
                        )
                    ),
                )
            )
            .get(pk=order_id, customer=customer)
        )
    except Order.DoesNotExist:
        raise OrderNotFoundError()

    product_ids = [item.product_id for item in order.items.all()]
    links_by_product: dict[int, dict[int, ProductAddOn]] = {}
    for link in ProductAddOn.objects.filter(product_id__in=product_ids):
        links_by_product.setdefault(link.product_id, {})[link.addon_id] = link

    items: list[dict[str, Any]] = []
    warnings: list[str] = []

    for order_item in order.items.all():
        product = order_item.product
        if (
            product.deleted_at is not None
            or product.status != Product.Status.AVAILABLE
        ):
            _warn(
                warnings,
                f"محصول «{order_item.product_name_snapshot}» در حال حاضر "
                "موجود نیست و از سبد حذف شد.",
            )
            continue

        category = product.category
        if category.deleted_at is not None or not category.is_active:
            _warn(
                warnings,
                f"دسته‌بندی محصول «{order_item.product_name_snapshot}» غیرفعال "
                "است و محصول از سبد حذف شد.",
            )
            continue

        if product.price != order_item.unit_price_snapshot:
            _warn(
                warnings,
                f"قیمت محصول «{product.name}» تغییر کرده است.",
            )

        addon_lines: list[dict[str, Any]] = []
        addons_total = 0
        links = links_by_product.get(product.pk, {})

        for order_addon in order_item.addons.all():
            addon = order_addon.addon
            link = links.get(addon.pk)
            if (
                addon.deleted_at is not None
                or not addon.is_available
                or link is None
            ):
                _warn(
                    warnings,
                    f"افزودنی «{order_addon.addon_name_snapshot}» برای محصول "
                    f"«{product.name}» در دسترس نیست و حذف شد.",
                )
                continue

            quantity = order_addon.quantity
            if quantity > link.max_quantity:
                quantity = link.max_quantity
                _warn(
                    warnings,
                    f"تعداد افزودنی «{addon.name}» به حداکثر مجاز "
                    f"({link.max_quantity}) کاهش یافت.",
                )
            if quantity <= 0:
                continue

            if addon.price != order_addon.unit_price_snapshot:
                _warn(
                    warnings,
                    f"قیمت افزودنی «{addon.name}» تغییر کرده است.",
                )

            line_total = quantity * addon.price
            addons_total += line_total
            addon_lines.append(
                {
                    "addon_id": addon.pk,
                    "name": addon.name,
                    "quantity": quantity,
                    "unit_price": addon.price,
                    "line_total": line_total,
                }
            )

        line_total = (product.price * order_item.quantity) + addons_total
        items.append(
            {
                "product_id": product.pk,
                "name": product.name,
                "quantity": order_item.quantity,
                "unit_price": product.price,
                "addons": addon_lines,
                "line_total": line_total,
            }
        )

    return {"items": items, "warnings": warnings}