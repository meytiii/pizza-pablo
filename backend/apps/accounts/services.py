from __future__ import annotations

import hmac
import logging
import re
from datetime import date, timedelta
from typing import TYPE_CHECKING, Any

from django.contrib.auth import SESSION_KEY
from django.contrib.auth.password_validation import validate_password
from django.contrib.sessions.models import Session
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from common.audit import record_audit_log
from common.cache import make_cache_key
from common.exceptions import NotFoundError, PermissionDeniedError, ValidationError
from common.sms import ensure_sms_configured
from common.utils import mask_phone

from . import otp as otp_service
from .constants import CUSTOMER_EDITABLE_FIELDS
from .exceptions import (
    AccountBlockedError,
    AccountInactiveError,
    LastManagerProtected,
    OTPExpiredError,
    OTPInvalidError,
    SelfModificationForbidden,
)
from .models import (
    Customer,
    CustomerAddress,
    CustomerNote,
    CustomerNotification,
    CustomerReward,
    RewardTemplate,
)
from .tasks import send_otp_sms, send_reward_assigned_sms

if TYPE_CHECKING:
    from apps.orders.models import Order

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Phone normalization
# ---------------------------------------------------------------------------
def normalize_phone(phone: str) -> str:
    if not phone:
        raise ValidationError(
            message="شماره موبایل الزامی است.",
            details={"phone": "این فیلد الزامی است."},
        )

    digits = re.sub(r"\D", "", str(phone))

    if digits.startswith("0098"):
        digits = digits[4:]
    elif digits.startswith("98") and len(digits) == 12:
        digits = digits[2:]
    if len(digits) == 10 and digits.startswith("9"):
        digits = "0" + digits

    if len(digits) != 11 or not digits.startswith("09"):
        raise ValidationError(
            message="فرمت شماره موبایل نامعتبر است.",
            details={"phone": "شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود."},
        )
    return digits


# ---------------------------------------------------------------------------
# OTP flow
# ---------------------------------------------------------------------------
def _dispatch_otp(*, phone: str) -> tuple[str, int]:
    """Generate and store an OTP, then dispatch the SMS task."""
    normalized = normalize_phone(phone)
    # Production must never accept an OTP request it cannot deliver.
    ensure_sms_configured()

    code = otp_service.generate_code()
    ttl = otp_service.store_otp(phone=normalized, code=code)

    send_otp_sms.delay(normalized, code)

    logger.info("OTP dispatched for %s", mask_phone(normalized))
    return code, ttl


def request_otp(*, phone: str) -> int:
    """Generate OTP, store in Redis, dispatch SMS task. Return TTL seconds."""
    _, ttl = _dispatch_otp(phone=phone)
    return ttl


def request_otp_with_code(*, phone: str) -> tuple[int, str]:
    """
    Dispatch an OTP and also return its code.

    Only for the storefront view's sandbox/debug response; production code
    must use :func:`request_otp` so the code never leaves the SMS channel.
    """
    code, ttl = _dispatch_otp(phone=phone)
    return ttl, code


def verify_otp(*, phone: str, code: str) -> Customer:
    """
    Validate OTP, get-or-create customer, block inactive/blocked accounts.

    No Django session is created: the caller issues JWTs only.
    """
    normalized = normalize_phone(phone)

    stored = otp_service.get_otp_code(phone=normalized)
    if stored is None:
        raise OTPExpiredError()

    if not hmac.compare_digest(stored, code or ""):
        raise OTPInvalidError()

    otp_service.delete_otp(phone=normalized)

    customer, created = Customer.objects.get_or_create(phone=normalized)
    if created:
        customer.set_unusable_password()
        customer.save(update_fields=["password"])

    if customer.is_blocked:
        raise AccountBlockedError()
    if not customer.is_active:
        raise AccountInactiveError()

    return customer


# ---------------------------------------------------------------------------
# Customer addresses
# ---------------------------------------------------------------------------
MAX_CUSTOMER_ADDRESSES = 4

ADDRESS_LIMIT_MESSAGE = (
    "شما حداکثر می‌توانید ۴ آدرس ثبت کنید. برای افزودن آدرس جدید، ابتدا یکی "
    "از آدرس‌های قبلی را ویرایش یا حذف کنید."
)


def _make_address_default(
    *, customer: Customer, address: CustomerAddress
) -> None:
    """Make ``address`` the only default address of ``customer``."""
    CustomerAddress.objects.filter(
        customer=customer, is_default=True
    ).exclude(pk=address.pk).update(
        is_default=False, updated_at=timezone.now()
    )
    if not address.is_default:
        address.is_default = True
        address.save(update_fields=["is_default", "updated_at"])


@transaction.atomic
def create_address(
    *,
    customer: Customer,
    data: dict[str, Any],
    replace_address_id: int | None = None,
) -> CustomerAddress:
    """
    Create an address, or replace an existing one when the limit is reached.

    The most recently added address always becomes the customer's default.
    If ``replace_address_id`` is provided, that address is atomically updated
    with the new data instead of creating a fifth address.
    """
    if replace_address_id is not None:
        try:
            address = CustomerAddress.objects.select_for_update().get(
                pk=replace_address_id, customer=customer
            )
        except CustomerAddress.DoesNotExist:
            raise NotFoundError(
                message="آدرس یافت نشد.",
                code="ADDRESS_NOT_FOUND",
            )

        for field, value in data.items():
            if field == "is_default":
                continue
            setattr(address, field, value)
        address.save(update_fields=list(data.keys()) + ["updated_at"])
        _make_address_default(customer=customer, address=address)
        return address

    if CustomerAddress.objects.filter(customer=customer).count() >= MAX_CUSTOMER_ADDRESSES:
        raise ValidationError(
            message=ADDRESS_LIMIT_MESSAGE,
            code="ADDRESS_LIMIT_REACHED",
            details={"addresses": ADDRESS_LIMIT_MESSAGE},
        )

    data = {k: v for k, v in data.items() if k != "is_default"}
    CustomerAddress.objects.filter(customer=customer, is_default=True).update(
        is_default=False, updated_at=timezone.now()
    )
    return CustomerAddress.objects.create(
        customer=customer, is_default=True, **data
    )


@transaction.atomic
def update_address(
    *,
    customer: Customer,
    address_id: int,
    data: dict[str, Any],
) -> CustomerAddress:
    try:
        address = CustomerAddress.objects.select_for_update().get(
            pk=address_id, customer=customer
        )
    except CustomerAddress.DoesNotExist:
        raise NotFoundError(
            message="آدرس یافت نشد.",
            code="ADDRESS_NOT_FOUND",
        )

    data = {k: v for k, v in data.items() if k != "replace_address_id"}
    if data.get("is_default") is True:
        _make_address_default(customer=customer, address=address)
        data = {k: v for k, v in data.items() if k != "is_default"}

    if data:
        for field, value in data.items():
            setattr(address, field, value)
        address.save(update_fields=list(data.keys()) + ["updated_at"])

    return address


@transaction.atomic
def set_default_address(
    *, customer: Customer, address_id: int
) -> CustomerAddress:
    """Select an address as the customer's default (used by orders too)."""
    try:
        address = CustomerAddress.objects.select_for_update().get(
            pk=address_id, customer=customer
        )
    except CustomerAddress.DoesNotExist:
        raise NotFoundError(
            message="آدرس یافت نشد.",
            code="ADDRESS_NOT_FOUND",
        )

    _make_address_default(customer=customer, address=address)
    return address


@transaction.atomic
def delete_address(*, customer: Customer, address_id: int) -> None:
    try:
        address = CustomerAddress.objects.get(pk=address_id, customer=customer)
    except CustomerAddress.DoesNotExist:
        raise NotFoundError(
            message="آدرس یافت نشد.",
            code="ADDRESS_NOT_FOUND",
        )
    address.soft_delete()


# ---------------------------------------------------------------------------
# Customer profile
# ---------------------------------------------------------------------------
@transaction.atomic
def update_customer_profile(
    customer: Customer,
    full_name: str | None = None,
    birth_date: date | None = None,
) -> Customer:
    """Update the customer-editable profile fields.

    ``phone`` stays read-only. A provided ``full_name`` must not be blank and
    ``birth_date`` may not be in the future. A ``None`` value means the field
    was not provided and is left unchanged.
    """
    locked = Customer.objects.select_for_update().get(pk=customer.pk)
    update_fields: list[str] = []

    if full_name is not None:
        cleaned = full_name.strip()
        if not cleaned:
            raise ValidationError(
                message="نام و نام خانوادگی نمی‌تواند خالی باشد.",
                details={"full_name": "این فیلد نمی‌تواند خالی باشد."},
            )
        locked.full_name = cleaned
        update_fields.append("full_name")

    if birth_date is not None:
        if birth_date > timezone.localdate():
            raise ValidationError(
                message="تاریخ تولد نمی‌تواند در آینده باشد.",
                details={"birth_date": "تاریخ تولد نمی‌تواند در آینده باشد."},
            )
        locked.birth_date = birth_date
        update_fields.append("birth_date")

    if update_fields:
        update_fields.append("updated_at")
        locked.save(update_fields=update_fields)

    return locked


# ---------------------------------------------------------------------------
# In-app notifications
# ---------------------------------------------------------------------------
def _publish_notification_event(notification: CustomerNotification) -> None:
    """Best-effort SSE fan-out; order notifications use the order channel."""
    if notification.order_id is None:
        return

    from apps.orders.sse import publish_notification_event

    publish_notification_event(notification)


def create_customer_notification(
    *,
    customer: Customer,
    kind: str,
    title: str,
    message: str,
    order: "Order | None" = None,
) -> CustomerNotification:
    """Persist an in-app notification and publish it after the transaction."""
    notification = CustomerNotification.objects.create(
        customer=customer,
        kind=kind,
        title=title,
        message=message,
        order=order,
    )
    transaction.on_commit(
        lambda: _publish_notification_event(notification)
    )
    return notification


@transaction.atomic
def mark_notification_read(
    *, customer: Customer, notification_id: int
) -> CustomerNotification:
    try:
        notification = CustomerNotification.objects.select_for_update().get(
            pk=notification_id, customer=customer
        )
    except CustomerNotification.DoesNotExist:
        raise NotFoundError(
            message="اعلان یافت نشد.",
            code="NOTIFICATION_NOT_FOUND",
        )

    if not notification.is_read:
        notification.is_read = True
        notification.read_at = timezone.now()
        notification.save(update_fields=["is_read", "read_at", "updated_at"])

    return notification


@transaction.atomic
def mark_all_notifications_read(*, customer: Customer) -> int:
    """Mark every unread notification of the customer as read."""
    now = timezone.now()
    return CustomerNotification.objects.filter(
        customer=customer, is_read=False
    ).update(is_read=True, read_at=now, updated_at=now)


# ---------------------------------------------------------------------------
# Customer CRM
# ---------------------------------------------------------------------------
@transaction.atomic
def update_customer(
    *,
    customer_id: int,
    data: dict[str, Any],
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> Customer:
    try:
        customer = Customer.objects.select_for_update().get(pk=customer_id)
    except Customer.DoesNotExist:
        raise NotFoundError(
            message="مشتری یافت نشد.",
            code="CUSTOMER_NOT_FOUND",
        )

    if (customer.is_staff or customer.is_superuser) and {
        "is_blocked",
        "is_active",
    } & set(data):
        raise ValidationError(
            message=(
                "تغییر وضعیت مسدودی یا فعال‌بودن حساب‌های کارکنان از طریق "
                "CRM مجاز نیست."
            ),
            code="STAFF_ACCOUNT_PROTECTED",
            details={
                "customer_id": "حساب کارکنان از طریق CRM قابل مسدودسازی نیست."
            },
        )

    changes: dict[str, Any] = {}
    for field in data:
        if field not in CUSTOMER_EDITABLE_FIELDS:
            raise ValidationError(
                message=f"فیلد قابل ویرایش نیست: {field}",
                details={field: "این فیلد قابل ویرایش نیست."},
            )
        old_value = getattr(customer, field)
        if old_value != data[field]:
            changes[field] = {"old": old_value, "new": data[field]}
        setattr(customer, field, data[field])

    customer.save(update_fields=list(data.keys()) + ["updated_at"])

    if changes and {"is_blocked", "is_active"} & set(changes):
        record_audit_log(
            actor=actor,
            action="CUSTOMER_BLOCK_CHANGED",
            target_type="Customer",
            target_id=customer.pk,
            summary=(
                f"تغییر وضعیت حساب مشتری {customer.phone}: "
                f"مسدود={customer.is_blocked}، فعال={customer.is_active}"
            ),
            changes=changes,
            ip_address=ip_address,
        )
    return customer


def create_customer_note(
    *,
    author: Customer,
    customer_id: int,
    text: str,
) -> CustomerNote:
    if not customer_id:
        raise ValidationError(
            message="شناسه‌ی مشتری الزامی است.",
            details={"customer_id": "این فیلد الزامی است."},
        )
    try:
        customer = Customer.objects.get(pk=customer_id)
    except Customer.DoesNotExist:
        raise NotFoundError(
            message="مشتری یافت نشد.",
            code="CUSTOMER_NOT_FOUND",
        )

    cleaned = (text or "").strip()
    if not cleaned:
        raise ValidationError(
            message="متن یادداشت خالی است.",
            details={"text": "این فیلد الزامی است."},
        )

    return CustomerNote.objects.create(
        customer=customer,
        author=author,
        text=cleaned,
    )


@transaction.atomic
def delete_customer_note(*, customer_id: int, note_id: int) -> None:
    try:
        note = CustomerNote.objects.get(pk=note_id, customer_id=customer_id)
    except CustomerNote.DoesNotExist:
        raise NotFoundError(
            message="یادداشت یافت نشد.",
            code="NOTE_NOT_FOUND",
        )
    note.soft_delete()


@transaction.atomic
def staff_login(*, phone: str, password: str) -> Customer:
    """
    Password-based staff login.

    - Normalizes phone; wrong format → InvalidCredentialsError.
    - Wrong phone/password → InvalidCredentialsError (no info leak).
    - Blocked/inactive/non-staff → raises their specific errors.
    """
    from .exceptions import (
        AccountBlockedError,
        AccountInactiveError,
        InvalidCredentialsError,
        NotStaffError,
    )

    try:
        normalized = normalize_phone(phone)
    except ValidationError:
        raise InvalidCredentialsError()

    try:
        customer = Customer.objects.select_for_update().get(phone=normalized)
    except Customer.DoesNotExist:
        raise InvalidCredentialsError()

    if customer.is_blocked:
        raise AccountBlockedError()
    if not customer.is_active:
        raise AccountInactiveError()
    if not customer.is_staff:
        raise NotStaffError()
    if not customer.check_password(password or ""):
        raise InvalidCredentialsError()

    customer.last_login = timezone.now()
    customer.save(update_fields=["last_login"])

    return customer


# ---------------------------------------------------------------------------
# VIP subscription codes
# ---------------------------------------------------------------------------
SUBSCRIPTION_CODE_PREFIX = "VIP-"
SUBSCRIPTION_START_NUMBER = 1001
_MAX_SUBSCRIPTION_CODE_ATTEMPTS = 5


def _next_subscription_number() -> int:
    """Return the next sequential number after the highest issued code."""
    codes = Customer.objects.filter(
        subscription_code__startswith=SUBSCRIPTION_CODE_PREFIX
    ).values_list("subscription_code", flat=True)

    highest = SUBSCRIPTION_START_NUMBER - 1
    for code in codes:
        try:
            number = int(code[len(SUBSCRIPTION_CODE_PREFIX) :])
        except (TypeError, ValueError):
            continue
        highest = max(highest, number)
    return highest + 1


def _assign_subscription_code(
    *, customer: Customer
) -> tuple[Customer, bool]:
    """Assign the next code to a locked customer row.

    Returns ``(customer, created)``. The ``RestaurantSettings`` row is used as
    a cross-process mutex, so two concurrent payments can never read the same
    highest code, and the code is re-checked after locking so a concurrent
    issuance is never overwritten. The retry loop additionally tolerates a
    code colliding with a row created outside this function (manual SQL).
    """
    from apps.cms.models import RestaurantSettings

    RestaurantSettings.objects.get_or_create(pk=1)
    RestaurantSettings.objects.select_for_update().get(pk=1)

    locked = Customer.objects.select_for_update().get(pk=customer.pk)
    if locked.subscription_code:
        return locked, False

    now = timezone.now()

    for _ in range(_MAX_SUBSCRIPTION_CODE_ATTEMPTS):
        code = f"{SUBSCRIPTION_CODE_PREFIX}{_next_subscription_number()}"
        try:
            with transaction.atomic():
                locked.subscription_code = code
                locked.subscription_issued_at = now
                locked.save(
                    update_fields=[
                        "subscription_code",
                        "subscription_issued_at",
                        "updated_at",
                    ]
                )
            return locked, True
        except IntegrityError:
            logger.warning(
                "Subscription code %s collided for customer %s; retrying.",
                code,
                locked.pk,
            )

    raise RuntimeError(
        f"Could not assign a subscription code for customer {locked.pk}."
    )


def _notify_subscription_issued(*, customer: Customer, code: str) -> None:
    create_customer_notification(
        customer=customer,
        kind="SYSTEM",
        title="دریافت کد اشتراک ویژه",
        message=(
            f"تبریک! کد اشتراک شما {code} صادر شد و از این پس می‌توانید "
            "از تشویقی‌های ویژه بهره‌مند شوید."
        ),
    )


@transaction.atomic
def maybe_issue_subscription_code(*, customer: Customer) -> Customer | None:
    """Issue a VIP code once the paid-order threshold is reached.

    Called after a successful payment. Returns ``None`` when the customer
    already has a code, the feature is disabled with ``0``, or the threshold
    has not been reached yet.
    """
    from apps.cms.selectors import get_restaurant_settings
    from apps.orders.models import Order

    settings_obj = get_restaurant_settings()
    minimum = settings_obj.subscription_min_orders
    if minimum <= 0:
        return None

    if Customer.objects.filter(
        pk=customer.pk, subscription_code__isnull=False
    ).exclude(subscription_code="").exists():
        return None

    paid_orders_count = Order.objects.filter(
        customer_id=customer.pk,
        payment_status__in=[
            Order.PaymentStatus.PAID,
            Order.PaymentStatus.AWAITING_REFUND,
        ],
        deleted_at__isnull=True,
    ).count()
    if paid_orders_count < minimum:
        return None

    issued, created = _assign_subscription_code(customer=customer)
    if not created:
        # A concurrent payment already issued the code; do not notify twice.
        return None
    assert issued.subscription_code is not None
    _notify_subscription_issued(
        customer=issued, code=issued.subscription_code
    )
    logger.info(
        "Subscription %s issued to customer %s after %s paid orders.",
        issued.subscription_code,
        issued.pk,
        paid_orders_count,
    )
    return issued


@transaction.atomic
def issue_subscription_code(*, customer_id: int) -> Customer:
    """Manually issue a subscription code from the backoffice."""
    try:
        customer = Customer.objects.select_for_update().get(pk=customer_id)
    except Customer.DoesNotExist:
        raise NotFoundError(
            message="مشتری یافت نشد.",
            code="CUSTOMER_NOT_FOUND",
        )

    if customer.subscription_code:
        raise ValidationError(
            message="برای این مشتری قبلاً کد اشتراک صادر شده است.",
            code="SUBSCRIPTION_ALREADY_ISSUED",
            details={"subscription_code": customer.subscription_code},
        )

    issued, created = _assign_subscription_code(customer=customer)
    if not created:
        raise ValidationError(
            message="برای این مشتری قبلاً کد اشتراک صادر شده است.",
            code="SUBSCRIPTION_ALREADY_ISSUED",
            details={"subscription_code": issued.subscription_code},
        )
    assert issued.subscription_code is not None
    _notify_subscription_issued(
        customer=issued, code=issued.subscription_code
    )
    return issued


# ---------------------------------------------------------------------------
# Reward templates (Backoffice)
# ---------------------------------------------------------------------------
REWARD_TEMPLATE_EDITABLE_FIELDS: tuple[str, ...] = (
    "title",
    "description",
    "reward_type",
    "discount_type",
    "discount_value",
    "max_discount_amount",
    "target_product",
    "free_quantity",
    "min_order_amount",
    "default_duration_days",
    "default_max_uses",
    "is_active",
)


def _validate_reward_template(template: RewardTemplate) -> None:
    """Business validation shared by create and update."""
    if not (template.title or "").strip():
        raise ValidationError(
            message="عنوان جایزه الزامی است.",
            details={"title": "این فیلد الزامی است."},
        )

    if template.reward_type not in RewardTemplate.RewardType.values:
        raise ValidationError(
            message="نوع جایزه نامعتبر است.",
            details={"reward_type": template.reward_type},
        )

    if template.default_duration_days < 1:
        raise ValidationError(
            message="مدت اعتبار جایزه باید حداقل یک روز باشد.",
            details={"default_duration_days": template.default_duration_days},
        )

    if template.default_max_uses is not None and template.default_max_uses < 1:
        raise ValidationError(
            message="حداکثر تعداد استفاده باید حداقل یک باشد.",
            details={"default_max_uses": template.default_max_uses},
        )

    if template.reward_type == RewardTemplate.RewardType.PERCENTAGE_DISCOUNT:
        if not 1 <= template.discount_value <= 100:
            raise ValidationError(
                message="درصد تخفیف باید بین ۱ تا ۱۰۰ باشد.",
                details={"discount_value": template.discount_value},
            )
    elif template.reward_type == RewardTemplate.RewardType.FIXED_DISCOUNT:
        if template.discount_value < 1:
            raise ValidationError(
                message="مبلغ تخفیف باید بزرگ‌تر از صفر باشد.",
                details={"discount_value": template.discount_value},
            )
    elif template.reward_type == RewardTemplate.RewardType.PRODUCT_DISCOUNT:
        if template.target_product_id is None:
            raise ValidationError(
                message="برای تخفیف محصول، انتخاب محصول هدف الزامی است.",
                details={"target_product": "این فیلد الزامی است."},
            )
        if template.discount_type == RewardTemplate.DiscountType.PERCENTAGE:
            if not 1 <= template.discount_value <= 100:
                raise ValidationError(
                    message="درصد تخفیف محصول باید بین ۱ تا ۱۰۰ باشد.",
                    details={"discount_value": template.discount_value},
                )
        elif template.discount_value < 1:
            raise ValidationError(
                message="مبلغ تخفیف محصول باید بزرگ‌تر از صفر باشد.",
                details={"discount_value": template.discount_value},
            )
    elif template.reward_type == RewardTemplate.RewardType.FREE_PRODUCT:
        if template.target_product_id is None:
            raise ValidationError(
                message="برای جایزه محصول رایگان، انتخاب محصول الزامی است.",
                details={"target_product": "این فیلد الزامی است."},
            )
        if template.free_quantity < 1:
            raise ValidationError(
                message="تعداد محصول رایگان باید حداقل یک باشد.",
                details={"free_quantity": template.free_quantity},
            )


@transaction.atomic
def create_reward_template(*, data: dict[str, Any]) -> RewardTemplate:
    template = RewardTemplate()
    for field in REWARD_TEMPLATE_EDITABLE_FIELDS:
        if field in data:
            setattr(template, field, data[field])
    _validate_reward_template(template)
    template.save()
    return template


@transaction.atomic
def update_reward_template(
    *, template_id: int, data: dict[str, Any]
) -> RewardTemplate:
    try:
        template = RewardTemplate.objects.select_for_update().get(pk=template_id)
    except RewardTemplate.DoesNotExist:
        raise NotFoundError(
            message="قالب جایزه یافت نشد.",
            code="REWARD_TEMPLATE_NOT_FOUND",
        )

    for field in REWARD_TEMPLATE_EDITABLE_FIELDS:
        if field in data:
            setattr(template, field, data[field])
    _validate_reward_template(template)
    template.save()
    return template


@transaction.atomic
def delete_reward_template(*, template_id: int) -> None:
    try:
        template = RewardTemplate.objects.select_for_update().get(pk=template_id)
    except RewardTemplate.DoesNotExist:
        raise NotFoundError(
            message="قالب جایزه یافت نشد.",
            code="REWARD_TEMPLATE_NOT_FOUND",
        )
    template.soft_delete()


# ---------------------------------------------------------------------------
# Assigning / revoking rewards
# ---------------------------------------------------------------------------
def _resolve_reward_customers(
    *,
    customer_ids: list[int] | None,
    filters: dict[str, Any] | None,
) -> list[Customer]:
    from . import selectors

    if customer_ids:
        return list(Customer.objects.filter(pk__in=customer_ids))
    if filters:
        return list(selectors.list_customers(**filters))
    raise ValidationError(
        message="برای اعطای جایزه، حداقل یک مشتری یا فیلتر انتخاب کنید.",
        details={"customer_ids": "این فیلد یا فیلترهای مشتری الزامی است."},
    )


@transaction.atomic
def assign_reward_template(
    *,
    template_id: int,
    assigned_by: Customer | None = None,
    customer_ids: list[int] | None = None,
    filters: dict[str, Any] | None = None,
    duration_days: int | None = None,
    max_uses: int | None = None,
    send_sms: bool = False,
    ip_address: str | None = None,
) -> list[CustomerReward]:
    """Assign a reward to many customers, with notification and optional SMS."""
    try:
        template = RewardTemplate.objects.get(pk=template_id)
    except RewardTemplate.DoesNotExist:
        raise NotFoundError(
            message="قالب جایزه یافت نشد.",
            code="REWARD_TEMPLATE_NOT_FOUND",
        )

    if not template.is_active:
        raise ValidationError(
            message="این قالب جایزه غیرفعال است.",
            code="REWARD_TEMPLATE_INACTIVE",
            details={"template_id": template.pk},
        )

    days = duration_days or template.default_duration_days
    if days < 1:
        raise ValidationError(
            message="مدت اعتبار جایزه باید حداقل یک روز باشد.",
            details={"duration_days": days},
        )

    uses = max_uses if max_uses is not None else template.default_max_uses
    if uses is not None and uses < 1:
        raise ValidationError(
            message="حداکثر تعداد استفاده باید حداقل یک باشد.",
            details={"max_uses": uses},
        )

    customers = _resolve_reward_customers(
        customer_ids=customer_ids, filters=filters
    )
    if not customers:
        raise ValidationError(
            message="هیچ مشتری‌ای با این شرایط یافت نشد.",
            code="REWARD_NO_CUSTOMERS",
        )

    now = timezone.now()
    valid_until = now + timedelta(days=days)

    created: list[CustomerReward] = []
    for customer in customers:
        reward = CustomerReward.objects.create(
            customer=customer,
            template=template,
            assigned_by=assigned_by,
            valid_from=now,
            valid_until=valid_until,
            max_uses=uses,
            is_active=True,
        )
        created.append(reward)

        create_customer_notification(
            customer=customer,
            kind="PROMO",
            title=f"جایزه ویژه: {template.title}",
            message=(
                f"جایزه «{template.title}» برای شما فعال شد. "
                f"مهلت استفاده تا {valid_until:%Y-%m-%d} است."
            ),
        )

        if send_sms:
            phone = customer.phone
            title = template.title
            deadline = valid_until.strftime("%Y-%m-%d")
            transaction.on_commit(
                lambda phone=phone, title=title, deadline=deadline: (
                    send_reward_assigned_sms.delay(phone, title, deadline)
                )
            )

    record_audit_log(
        actor=assigned_by,
        action="REWARD_ASSIGNED",
        target_type="RewardTemplate",
        target_id=template.pk,
        summary=(
            f"اعطای جایزه «{template.title}» به {len(created)} مشتری"
        ),
        changes={
            "customer_ids": [reward.customer_id for reward in created],
            "count": len(created),
            "valid_until": valid_until.isoformat(),
            "max_uses": uses,
        },
        ip_address=ip_address,
    )

    logger.info(
        "Reward template %s assigned to %s customers.",
        template.pk,
        len(created),
    )
    return created


@transaction.atomic
def revoke_customer_reward(
    *,
    reward_id: int,
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> CustomerReward:
    """Deactivate an assigned reward (idempotent)."""
    try:
        reward = CustomerReward.objects.select_for_update().get(pk=reward_id)
    except CustomerReward.DoesNotExist:
        raise NotFoundError(
            message="جایزه یافت نشد.",
            code="REWARD_NOT_FOUND",
        )

    if reward.is_active:
        reward.is_active = False
        reward.save(update_fields=["is_active", "updated_at"])
        record_audit_log(
            actor=actor,
            action="REWARD_REVOKED",
            target_type="CustomerReward",
            target_id=reward.pk,
            summary=(
                f"لغو جایزه «{reward.template.title}» برای مشتری "
                f"{reward.customer.phone}"
            ),
            changes={"is_active": {"old": True, "new": False}},
            ip_address=ip_address,
        )
    return reward


# ---------------------------------------------------------------------------
# Staff management (Backoffice)
# ---------------------------------------------------------------------------
STAFF_UPDATE_FIELDS: frozenset[str] = frozenset(
    {"full_name", "staff_role", "is_active", "is_blocked"}
)
_PRIVILEGED_STAFF_FIELDS: frozenset[str] = frozenset(
    {"staff_role", "is_active", "is_blocked"}
)


def _validate_password_strength(password: str) -> None:
    if not password or len(password) < 8:
        raise ValidationError(
            message="رمز عبور باید حداقل ۸ کاراکتر باشد.",
            code="WEAK_PASSWORD",
            details={"password": "رمز عبور باید حداقل ۸ کاراکتر باشد."},
        )
    try:
        validate_password(password)
    except DjangoValidationError as exc:
        raise ValidationError(
            message="رمز عبور انتخابی به اندازه کافی قوی نیست.",
            code="WEAK_PASSWORD",
            details={"password": list(exc.messages)},
        )


def _validate_staff_role(role: str) -> str:
    if role not in Customer.StaffRole.values:
        raise ValidationError(
            message="نقش کارمند نامعتبر است.",
            code="INVALID_STAFF_ROLE",
            details={"staff_role": role},
        )
    return role


def _invalidate_staff_sessions(staff_id: int) -> None:
    """Delete every live Django session that belongs to ``staff_id``.

    Session rows store the user id inside the encoded payload, so each row is
    decoded; malformed or foreign sessions are skipped.
    """
    now = timezone.now()
    for session in Session.objects.filter(expire_date__gte=now):
        try:
            payload = session.get_decoded()
        except Exception:  # corrupt/legacy session payload
            continue
        if payload.get(SESSION_KEY) == str(staff_id):
            session.delete()


def _is_effective_manager(staff: Customer) -> bool:
    return staff.is_superuser or staff.staff_role == Customer.StaffRole.MANAGER


def _would_remove_last_manager(
    *, staff: Customer, new_role: str, new_active: bool, new_blocked: bool
) -> bool:
    """True when the change would leave no usable manager behind."""
    if not _is_effective_manager(staff):
        return False
    still_manager = (
        (staff.is_superuser or new_role == Customer.StaffRole.MANAGER)
        and new_active
        and not new_blocked
    )
    if still_manager:
        return False
    return not (
        Customer.objects.filter(
            is_staff=True, is_active=True, is_blocked=False
        )
        .exclude(pk=staff.pk)
        .filter(
            Q(is_superuser=True) | Q(staff_role=Customer.StaffRole.MANAGER)
        )
        .exists()
    )


@transaction.atomic
def create_staff_account(
    *,
    phone: str,
    password: str,
    staff_role: str = Customer.StaffRole.MANAGER,
    full_name: str = "",
    confirm_promotion: bool = False,
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> Customer:
    """Create a staff account, or promote a customer after explicit consent."""
    normalized = normalize_phone(phone)
    role = _validate_staff_role(staff_role)
    _validate_password_strength(password)
    cleaned_name = (full_name or "").strip()

    existing = Customer.objects.filter(phone=normalized).first()
    if existing is not None:
        if existing.is_staff:
            raise ValidationError(
                message="این شماره قبلاً به عنوان کارمند ثبت شده است.",
                code="STAFF_ALREADY_EXISTS",
                details={"phone": normalized},
            )
        if not confirm_promotion:
            raise ValidationError(
                message=(
                    "این شماره متعلق به یک مشتری است. برای ارتقا به کارمند، "
                    "تأیید صریح لازم است."
                ),
                code="STAFF_PROMOTION_REQUIRES_CONFIRMATION",
                details={"phone": normalized},
            )
        staff = existing
        promoted = True
    else:
        staff = Customer(phone=normalized)
        promoted = False

    staff.full_name = cleaned_name or staff.full_name
    staff.staff_role = role
    staff.is_staff = True
    staff.is_active = True
    staff.is_blocked = False
    staff.set_password(password)
    staff.save()

    record_audit_log(
        actor=actor,
        action="STAFF_CREATED",
        target_type="Staff",
        target_id=staff.pk,
        summary=(
            f"{'ارتقای حساب مشتری' if promoted else 'ایجاد حساب کارمند'} "
            f"{staff.phone} با نقش {staff.get_staff_role_display()}"
        ),
        changes={
            "phone": normalized,
            "staff_role": role,
            "promoted": promoted,
        },
        ip_address=ip_address,
    )
    return staff


@transaction.atomic
def update_staff_account(
    *,
    staff_id: int,
    data: dict[str, Any],
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> Customer:
    """Update a staff member, enforcing self and last-manager protections."""
    try:
        staff = Customer.objects.select_for_update().get(
            pk=staff_id, is_staff=True
        )
    except Customer.DoesNotExist:
        raise NotFoundError(
            message="حساب کارمند یافت نشد.",
            code="STAFF_NOT_FOUND",
        )

    unknown = sorted(set(data) - STAFF_UPDATE_FIELDS)
    if unknown:
        raise ValidationError(
            message=f"فیلد قابل ویرایش نیست: {unknown[0]}",
            details={unknown[0]: "این فیلد قابل ویرایش نیست."},
        )
    if not data:
        return staff

    if "staff_role" in data:
        _validate_staff_role(data["staff_role"])

    changes: dict[str, Any] = {}
    for field, value in data.items():
        old_value = getattr(staff, field)
        if old_value != value:
            changes[field] = {"old": old_value, "new": value}

    if not changes:
        return staff

    if (
        actor is not None
        and actor.pk == staff.pk
        and set(changes) & _PRIVILEGED_STAFF_FIELDS
    ):
        raise SelfModificationForbidden()

    new_role = data.get("staff_role", staff.staff_role)
    new_active = data.get("is_active", staff.is_active)
    new_blocked = data.get("is_blocked", staff.is_blocked)

    if _would_remove_last_manager(
        staff=staff,
        new_role=new_role,
        new_active=new_active,
        new_blocked=new_blocked,
    ):
        raise LastManagerProtected()

    for field, value in data.items():
        setattr(staff, field, value)

    staff.save(update_fields=list(data.keys()) + ["updated_at"])

    if not staff.is_active or staff.is_blocked:
        _invalidate_staff_sessions(staff.pk)

    record_audit_log(
        actor=actor,
        action="STAFF_UPDATED",
        target_type="Staff",
        target_id=staff.pk,
        summary=f"به‌روزرسانی حساب کارمند {staff.phone}",
        changes=changes,
        ip_address=ip_address,
    )
    return staff


@transaction.atomic
def reset_staff_password(
    *,
    staff_id: int,
    new_password: str,
    actor: Customer | None = None,
    ip_address: str | None = None,
) -> Customer:
    """Manager-initiated password reset for another staff account."""
    try:
        staff = Customer.objects.select_for_update().get(
            pk=staff_id, is_staff=True
        )
    except Customer.DoesNotExist:
        raise NotFoundError(
            message="حساب کارمند یافت نشد.",
            code="STAFF_NOT_FOUND",
        )

    _validate_password_strength(new_password)
    staff.set_password(new_password)
    staff.save(update_fields=["password", "updated_at"])
    _invalidate_staff_sessions(staff.pk)

    record_audit_log(
        actor=actor,
        action="STAFF_PASSWORD_RESET",
        target_type="Staff",
        target_id=staff.pk,
        summary=f"بازنشانی رمز عبور کارمند {staff.phone}",
        changes={},
        ip_address=ip_address,
    )
    return staff


@transaction.atomic
def change_staff_password(
    *,
    staff: Customer,
    current_password: str,
    new_password: str,
    ip_address: str | None = None,
) -> Customer:
    """Self-service password change; the current password must be verified."""
    locked = Customer.objects.select_for_update().get(pk=staff.pk)

    if not locked.check_password(current_password or ""):
        raise ValidationError(
            message="رمز عبور فعلی صحیح نیست.",
            code="CURRENT_PASSWORD_INVALID",
            details={"current_password": "رمز عبور فعلی صحیح نیست."},
        )
    if current_password == new_password:
        raise ValidationError(
            message="رمز عبور جدید باید با رمز فعلی متفاوت باشد.",
            code="PASSWORD_UNCHANGED",
            details={"new_password": "رمز عبور جدید تکراری است."},
        )

    _validate_password_strength(new_password)
    locked.set_password(new_password)
    locked.save(update_fields=["password", "updated_at"])

    record_audit_log(
        actor=locked,
        action="STAFF_PASSWORD_CHANGED",
        target_type="Staff",
        target_id=locked.pk,
        summary=f"تغییر رمز عبور توسط کارمند {locked.phone}",
        changes={},
        ip_address=ip_address,
    )
    return locked