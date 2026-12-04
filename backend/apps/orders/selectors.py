from __future__ import annotations

from datetime import date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from django.db.models import Avg, Count, Prefetch, Q, QuerySet, Sum, Value
from django.db.models.functions import Coalesce, ExtractHour, TruncDate, TruncMonth
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime

from apps.accounts.models import CustomerNote
from apps.catalog.models import Product
from common.exceptions import ValidationError

from .exceptions import (
    ExpenseNotFoundError,
    OrderNotFoundError,
    PromoCodeNotFoundError,
    ShiftNotFoundError,
)
from .models import (
    CashShift,
    Expense,
    Order,
    OrderItem,
    OrderItemAddOn,
    PromoCode,
)

TEHRAN_TZ = ZoneInfo("Asia/Tehran")

#: Money was captured: still held, pending refund, or already refunded.
REPORTING_PAYMENT_STATUSES = (
    Order.PaymentStatus.PAID,
    Order.PaymentStatus.AWAITING_REFUND,
    Order.PaymentStatus.REFUNDED,
)
#: Captured and not refunded; used for AOV and product sales.
NON_REFUNDED_PAYMENT_STATUSES = (
    Order.PaymentStatus.PAID,
    Order.PaymentStatus.AWAITING_REFUND,
)


def _customer_notes_prefetch() -> Prefetch:
    """Prefetch CRM notes so the POS/receipt payload has no N+1 queries."""
    return Prefetch(
        "customer__notes",
        queryset=CustomerNote.objects.select_related("author").order_by(
            "-created_at"
        ),
    )


def _with_details() -> QuerySet[Order]:
    return Order.objects.select_related(
        "customer", "created_by_staff", "delivery_address", "refunded_by"
    ).prefetch_related(
        Prefetch(
            "items",
            queryset=OrderItem.objects.prefetch_related(
                Prefetch("addons", queryset=OrderItemAddOn.objects.all())
            ),
        ),
        _customer_notes_prefetch(),
    )


def get_order_for_customer(order_id: int, customer_id: int) -> Order:
    try:
        return _with_details().get(pk=order_id, customer_id=customer_id)
    except Order.DoesNotExist:
        raise OrderNotFoundError()


def list_orders_for_customer(customer_id: int) -> QuerySet[Order]:
    return Order.objects.filter(customer_id=customer_id).order_by("-created_at")


def get_cancellation_status_info(order: Order) -> dict[str, Any]:
    """Compute the customer-facing cancellation/refund state of an order."""
    can_request_cancellation = (
        order.payment_status == Order.PaymentStatus.PAID
        and order.status in {Order.Status.PROCESSING, Order.Status.READY}
        and not order.cancellation_requested
        and not order.cancellation_rejected
    )

    if order.payment_status == Order.PaymentStatus.REFUNDED:
        state = "APPROVED_REFUNDED"
        message = "مبلغ سفارش به حساب شما بازگردانده شد."
    elif order.payment_status == Order.PaymentStatus.AWAITING_REFUND:
        state = "APPROVED_AWAITING_REFUND"
        message = (
            "سفارش لغو شده و مبلغ آن در صف بازپرداخت کارت‌به‌کارت قرار دارد."
        )
    elif order.status == Order.Status.COMPLETED:
        state = "REJECTED_OR_COMPLETED"
        message = "سفارش تکمیل شده است و درخواست لغو آن قابل اعمال نیست."
    elif order.cancellation_requested:
        if order.status in {Order.Status.PROCESSING, Order.Status.READY}:
            state = "REQUESTED_PENDING_REVIEW"
            message = (
                "درخواست لغو شما ثبت شده و در انتظار بررسی مدیر رستوران است."
            )
        else:
            state = "REJECTED_OR_COMPLETED"
            message = (
                "سفارش تکمیل شده است و درخواست لغو آن قابل اعمال نیست."
            )
    elif order.cancellation_rejected:
        state = "REJECTED"
        message = (
            "درخواست لغو سفارش شما تأیید نشد، زیرا آماده‌سازی سفارش "
            "آغاز شده است."
        )
        if order.cancellation_rejection_reason:
            message = f"{message} دلیل: {order.cancellation_rejection_reason}"
    else:
        state = "NONE"
        message = (
            "در صورت نیاز می‌توانید درخواست لغو سفارش را ثبت کنید."
            if can_request_cancellation
            else "در وضعیت فعلی امکان درخواست لغو وجود ندارد."
        )

    return {
        "can_request_cancellation": can_request_cancellation,
        "state": state,
        "message": message,
    }


def get_order_backoffice(order_id: int) -> Order:
    try:
        return _with_details().get(pk=order_id)
    except Order.DoesNotExist:
        raise OrderNotFoundError()


def _parse_tehran_bound(
    value: Any,
    *,
    field: str,
    is_upper: bool,
) -> tuple[datetime, bool] | None:
    """
    Resolve an order-list date filter to an aware datetime in Tehran time.

    A date-only upper bound is exclusive at the start of the *next* Tehran
    day, so the whole end date is included. A full datetime keeps its exact
    value and is compared inclusively (``lte`` for the upper bound).
    """
    if value is None or value == "":
        return None

    if isinstance(value, datetime):
        bound = value
        if timezone.is_naive(bound):
            bound = timezone.make_aware(bound, TEHRAN_TZ)
        return bound, False

    parsed_date: date | None = None
    if isinstance(value, date):
        parsed_date = value
    else:
        raw = str(value).strip()
        # ``parse_date`` first: Django's ``parse_datetime`` also accepts a
        # date-only ISO string and would silently lose the inclusive-day rule.
        parsed_date = parse_date(raw)
        if parsed_date is None:
            parsed_datetime = parse_datetime(raw)
            if parsed_datetime is not None:
                if timezone.is_naive(parsed_datetime):
                    parsed_datetime = timezone.make_aware(
                        parsed_datetime, TEHRAN_TZ
                    )
                return parsed_datetime, False

    if parsed_date is None:
        raise ValidationError(
            message=(
                "قالب تاریخ نامعتبر است. از قالب YYYY-MM-DD استفاده کنید."
            ),
            code="VALIDATION_ERROR",
            details={field: value},
        )

    target_date = parsed_date + timedelta(days=1) if is_upper else parsed_date
    bound = timezone.make_aware(
        datetime.combine(target_date, time.min), TEHRAN_TZ
    )
    return bound, is_upper


def list_orders_backoffice(
    *,
    status: str | None = None,
    payment_status: str | None = None,
    delivery_type: str | None = None,
    payment_method: str | None = None,
    search: str | None = None,
    date_from: Any = None,
    date_to: Any = None,
    customer_id: int | None = None,
    cancellation_requested: bool | None = None,
    is_printed: bool | None = None,
) -> QuerySet[Order]:
    qs = (
        Order.objects.select_related(
            "customer", "created_by_staff", "delivery_address"
        ).order_by("-created_at")
    )
    if status:
        qs = qs.filter(status=status)
    if payment_status:
        qs = qs.filter(payment_status=payment_status)
    if delivery_type:
        qs = qs.filter(delivery_type=delivery_type)
    if payment_method:
        qs = qs.filter(payment_method=payment_method)
    if search:
        qs = qs.filter(
            Q(daily_number__icontains=search)
            | Q(customer__phone__icontains=search)
            | Q(customer__full_name__icontains=search)
            | Q(customer__subscription_code__icontains=search)
            | Q(guest_phone__icontains=search)
            | Q(guest_name__icontains=search)
        )
    if customer_id is not None:
        qs = qs.filter(customer_id=customer_id)
    if cancellation_requested is not None:
        qs = qs.filter(cancellation_requested=cancellation_requested)
    if is_printed is not None:
        qs = qs.filter(is_printed=is_printed)

    start = _parse_tehran_bound(date_from, field="date_from", is_upper=False)
    if start is not None:
        start_at, exclusive = start
        lookup = "created_at__gt" if exclusive else "created_at__gte"
        qs = qs.filter(**{lookup: start_at})

    end = _parse_tehran_bound(date_to, field="date_to", is_upper=True)
    if end is not None:
        end_at, exclusive = end
        lookup = "created_at__lt" if exclusive else "created_at__lte"
        qs = qs.filter(**{lookup: end_at})

    return qs


def get_live_orders() -> QuerySet[Order]:
    """PROCESSING + READY orders sorted by expected_ready_at (for Live POS)."""
    return (
        _with_details()
        .filter(status__in=[Order.Status.PROCESSING, Order.Status.READY])
        .order_by("expected_ready_at", "created_at")
    )


def _receipt_items(
    order: Order,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Build kitchen (no prices) and customer (priced) receipt lines."""
    kitchen_items: list[dict[str, Any]] = []
    customer_items: list[dict[str, Any]] = []

    for item in order.items.all():
        addons = list(item.addons.all())
        kitchen_items.append(
            {
                "name": item.product_name_snapshot,
                "quantity": item.quantity,
                "is_reward_item": item.is_reward_item,
                "addons": [
                    {
                        "addon_name": addon.addon_name_snapshot,
                        "quantity": addon.quantity,
                    }
                    for addon in addons
                ],
            }
        )
        customer_items.append(
            {
                "name": item.product_name_snapshot,
                "quantity": item.quantity,
                "unit_price": item.unit_price_snapshot,
                "addons_total": item.addons_total,
                "line_total": item.line_total,
                "is_reward_item": item.is_reward_item,
                "addons": [
                    {
                        "addon_name": addon.addon_name_snapshot,
                        "quantity": addon.quantity,
                        "unit_price": addon.unit_price_snapshot,
                        "line_total": addon.line_total,
                    }
                    for addon in addons
                ],
            }
        )

    return kitchen_items, customer_items


def get_order_receipt(order_id: int) -> dict[str, Any]:
    """Return the dual-receipt payload (kitchen ticket + customer receipt)."""
    try:
        order = (
            Order.objects.select_related(
                "customer", "created_by_staff", "delivery_address"
            )
            .prefetch_related(
                Prefetch(
                    "items",
                    queryset=OrderItem.objects.prefetch_related(
                        Prefetch(
                            "addons", queryset=OrderItemAddOn.objects.all()
                        )
                    ),
                )
            )
            .get(pk=order_id)
        )
    except Order.DoesNotExist:
        raise OrderNotFoundError()

    customer_phone = (
        order.customer.phone if order.customer_id else order.guest_phone
    )
    customer_name = (
        (order.customer.full_name or "")
        if order.customer_id
        else order.guest_name
    ) or order.guest_name
    subscription_code = (
        order.customer.subscription_code if order.customer_id else None
    )

    kitchen_items, customer_items = _receipt_items(order)

    return {
        "order_id": order.pk,
        "daily_number": order.daily_number,
        "delivery_type": order.delivery_type,
        "payment_method": order.payment_method,
        "customer_phone": customer_phone,
        "customer_name": customer_name,
        "customer_subscription_code": subscription_code,
        "paid_at": order.paid_at,
        "kitchen_ticket": {
            "daily_number": order.daily_number,
            "order_id": order.pk,
            "delivery_type": order.delivery_type,
            "paid_at": order.paid_at,
            "notes_to_kitchen": order.notes_to_kitchen,
            "items": kitchen_items,
        },
        "customer_receipt": {
            "daily_number": order.daily_number,
            "order_id": order.pk,
            "delivery_type": order.delivery_type,
            "payment_method": order.payment_method,
            "customer_phone": customer_phone,
            "customer_subscription_code": subscription_code,
            "delivery_address_snapshot": order.delivery_address_snapshot,
            "items": customer_items,
            "subtotal": order.subtotal,
            "delivery_fee": order.delivery_fee,
            "packaging_fee": order.packaging_fee,
            "promo_code_snapshot": order.promo_code_snapshot,
            "discount_amount": order.discount_amount,
            "reward_title_snapshot": order.reward_title_snapshot,
            "reward_discount_amount": order.reward_discount_amount,
            "total_amount": order.total_amount,
            "paid_at": order.paid_at,
        },
    }


# ---------------------------------------------------------------------------
# Promo codes (Backoffice)
# ---------------------------------------------------------------------------
def _promo_usage_count_annotation() -> Count:
    return Count(
        "usages",
        filter=Q(usages__deleted_at__isnull=True),
    )


def list_promo_codes(
    *,
    search: str | None = None,
    is_active: bool | None = None,
) -> QuerySet[PromoCode]:
    """List promo codes with a non-deleted usage count annotation."""
    qs = PromoCode.objects.annotate(
        usage_count=_promo_usage_count_annotation()
    ).order_by("-created_at")
    if search:
        qs = qs.filter(code__icontains=search.strip())
    if is_active is not None:
        qs = qs.filter(is_active=is_active)
    return qs


def get_promo_code(promo_code_id: int) -> PromoCode:
    try:
        return PromoCode.objects.annotate(
            usage_count=_promo_usage_count_annotation()
        ).get(pk=promo_code_id)
    except PromoCode.DoesNotExist:
        raise PromoCodeNotFoundError()


# ---------------------------------------------------------------------------
# Expenses (Backoffice)
# ---------------------------------------------------------------------------
def _validate_expense_date_range(
    date_from: date | None, date_to: date | None
) -> None:
    if date_from is not None and date_to is not None and date_from > date_to:
        raise ValidationError(
            message="تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.",
            code="INVALID_DATE_RANGE",
            details={"date_from": date_from, "date_to": date_to},
        )


def list_expenses(
    *,
    category: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str | None = None,
) -> QuerySet[Expense]:
    """List live expenses ordered by expense date, newest first."""
    _validate_expense_date_range(date_from, date_to)

    qs = Expense.objects.select_related("recorded_by").order_by(
        "-expense_date", "-created_at", "-id"
    )
    if category:
        qs = qs.filter(category=category)
    if date_from is not None:
        qs = qs.filter(expense_date__gte=date_from)
    if date_to is not None:
        qs = qs.filter(expense_date__lte=date_to)
    if search:
        term = search.strip()
        if term:
            qs = qs.filter(Q(title__icontains=term) | Q(notes__icontains=term))
    return qs


def get_expense(expense_id: int) -> Expense:
    try:
        return Expense.objects.select_related("recorded_by").get(
            pk=expense_id
        )
    except Expense.DoesNotExist:
        raise ExpenseNotFoundError()


def get_expense_total_amount(qs: QuerySet[Expense]) -> int:
    """Sum the amount of an already-filtered expense queryset."""
    return int(qs.aggregate(total=Coalesce(Sum("amount"), Value(0)))["total"])


# ---------------------------------------------------------------------------
# Sales analytics (Backoffice)
# ---------------------------------------------------------------------------
def _resolve_date_range(
    period: str,
    date_from: date | None,
    date_to: date | None,
) -> tuple[date, date]:
    today = timezone.localdate()

    if period == "custom" or date_from is not None or date_to is not None:
        if date_from is None or date_to is None:
            raise ValidationError(
                message="برای بازه دلخواه، تاریخ شروع و پایان الزامی است.",
                code="INVALID_DATE_RANGE",
                details={
                    "date_from": date_from,
                    "date_to": date_to,
                },
            )
        if date_from > date_to:
            raise ValidationError(
                message="تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.",
                code="INVALID_DATE_RANGE",
                details={
                    "date_from": date_from,
                    "date_to": date_to,
                },
            )
        return date_from, date_to

    if period == "today":
        return today, today
    if period == "7d":
        return today - timedelta(days=6), today
    if period == "30d":
        return today - timedelta(days=29), today

    raise ValidationError(
        message="بازه زمانی نامعتبر است.",
        code="INVALID_PERIOD",
        details={"period": period},
    )


def _range_bounds(start: date, end: date) -> tuple[datetime, datetime]:
    start_dt = timezone.make_aware(
        datetime.combine(start, time.min), TEHRAN_TZ
    )
    end_dt = timezone.make_aware(
        datetime.combine(end + timedelta(days=1), time.min), TEHRAN_TZ
    )
    return start_dt, end_dt


def get_sales_analytics(
    period: str = "7d",
    date_from: date | None = None,
    date_to: date | None = None,
) -> dict[str, Any]:
    """Aggregate paid-order KPIs, product performance and time breakdowns."""
    start_date, end_date = _resolve_date_range(period, date_from, date_to)
    start_dt, end_dt = _range_bounds(start_date, end_date)

    paid_orders = Order.objects.filter(
        payment_status__in=REPORTING_PAYMENT_STATUSES,
        created_at__gte=start_dt,
        created_at__lt=end_dt,
    )
    non_refunded_orders = paid_orders.filter(
        payment_status__in=NON_REFUNDED_PAYMENT_STATUSES
    )

    totals = paid_orders.aggregate(
        gross_sales=Coalesce(Sum("total_amount"), Value(0)),
        refunded_count=Count(
            "id",
            filter=Q(payment_status=Order.PaymentStatus.REFUNDED),
        ),
        refunded_amount=Coalesce(
            Sum(
                "total_amount",
                filter=Q(payment_status=Order.PaymentStatus.REFUNDED),
            ),
            Value(0),
        ),
        total_delivery_fees=Coalesce(Sum("delivery_fee"), Value(0)),
        total_packaging_fees=Coalesce(Sum("packaging_fee"), Value(0)),
        total_discounts=Coalesce(Sum("discount_amount"), Value(0)),
    )

    paid_orders_count = non_refunded_orders.count()
    average_order_value = (
        non_refunded_orders.aggregate(value=Avg("total_amount"))["value"]
        or 0
    )

    top_products = list(
        OrderItem.objects.filter(order__in=non_refunded_orders)
        .values("product_id", "product__name")
        .annotate(
            quantity=Sum("quantity"),
            revenue=Sum("line_total"),
        )
        .order_by("-quantity", "product__name")[:10]
    )

    least_selling_products = list(
        Product.objects.filter(
            status=Product.Status.AVAILABLE,
            category__is_active=True,
            category__deleted_at__isnull=True,
        )
        .annotate(
            quantity_sold=Coalesce(
                Sum(
                    "order_items__quantity",
                    filter=Q(order_items__order__in=non_refunded_orders),
                ),
                Value(0),
            )
        )
        .values("id", "name", "quantity_sold")
        .order_by("quantity_sold", "name")[:5]
    )

    peak_rows = (
        paid_orders.annotate(hour=ExtractHour("created_at", tzinfo=TEHRAN_TZ))
        .values("hour")
        .annotate(
            order_count=Count("id"),
            revenue=Sum("total_amount"),
        )
        .order_by("hour")
    )
    peak_by_hour = {
        row["hour"]: row for row in peak_rows if row["hour"] is not None
    }
    peak_hours = [
        {
            "hour": hour,
            "order_count": peak_by_hour.get(hour, {}).get("order_count", 0),
            "revenue": peak_by_hour.get(hour, {}).get("revenue", 0) or 0,
        }
        for hour in range(24)
    ]

    daily_rows = (
        paid_orders.annotate(day=TruncDate("created_at", tzinfo=TEHRAN_TZ))
        .values("day")
        .annotate(
            order_count=Count("id"),
            gross=Coalesce(Sum("total_amount"), Value(0)),
            refunded=Coalesce(
                Sum(
                    "total_amount",
                    filter=Q(payment_status=Order.PaymentStatus.REFUNDED),
                ),
                Value(0),
            ),
        )
        .order_by("day")
    )
    daily_by_date = {row["day"]: row for row in daily_rows}

    daily_trend: list[dict[str, Any]] = []
    current = start_date
    while current <= end_date:
        row = daily_by_date.get(current, {})
        daily_trend.append(
            {
                "date": current.isoformat(),
                "order_count": row.get("order_count", 0),
                "revenue": (row.get("gross", 0) or 0)
                - (row.get("refunded", 0) or 0),
            }
        )
        current += timedelta(days=1)

    gross_sales = int(totals["gross_sales"] or 0)
    refunded_amount = int(totals["refunded_amount"] or 0)

    return {
        "period": period,
        "date_from": start_date.isoformat(),
        "date_to": end_date.isoformat(),
        "gross_sales": gross_sales,
        "refunded_count": int(totals["refunded_count"] or 0),
        "refunded_amount": refunded_amount,
        "net_sales": gross_sales - refunded_amount,
        "paid_orders_count": paid_orders_count,
        "average_order_value": int(round(average_order_value)),
        "total_delivery_fees": int(totals["total_delivery_fees"] or 0),
        "total_packaging_fees": int(totals["total_packaging_fees"] or 0),
        "total_discounts": int(totals["total_discounts"] or 0),
        "top_products": [
            {
                "product_id": row["product_id"],
                "product_name": row["product__name"],
                "quantity": row["quantity"],
                "revenue": row["revenue"],
            }
            for row in top_products
        ],
        "least_selling_products": least_selling_products,
        "peak_hours": peak_hours,
        "daily_trend": daily_trend,
    }


# ---------------------------------------------------------------------------
# Daily shift / financial reconciliation
# ---------------------------------------------------------------------------
def _reconciliation_order_row(order: Order) -> dict[str, Any]:
    return {
        "id": order.pk,
        "daily_number": order.daily_number,
        "customer_phone": (
            order.customer.phone if order.customer_id else order.guest_phone
        ),
        "total_amount": order.total_amount,
        "status": order.status,
        "payment_status": order.payment_status,
        "refund_card_number": order.refund_card_number,
        "refund_tracking_code": order.refund_tracking_code,
        "refunded_by_phone": (
            order.refunded_by.phone if order.refunded_by_id else None
        ),
        "refunded_at": order.refunded_at,
        "canceled_at": order.canceled_at,
    }


def get_daily_reconciliation(target_date: date | None = None) -> dict[str, Any]:
    """Shift report: same-day collections, same-day refunds and open queues.

    Collections are keyed on ``paid_at`` and refunds on ``refunded_at``, both
    bounded to the requested Tehran day, so an order paid yesterday but
    refunded today appears only in today's refund leg. Pending refunds are a
    live system-wide queue regardless of date.
    """
    day = target_date or timezone.localdate(timezone=TEHRAN_TZ)
    start_dt, end_dt = _range_bounds(day, day)

    paid_today = Order.objects.filter(
        paid_at__gte=start_dt,
        paid_at__lt=end_dt,
        deleted_at__isnull=True,
    )
    collected = paid_today.aggregate(
        total=Sum("total_amount"),
        subtotal=Sum("subtotal"),
        delivery_fee=Sum("delivery_fee"),
        packaging_fee=Sum("packaging_fee"),
        promo_discount=Sum("discount_amount"),
        reward_discount=Sum("reward_discount_amount"),
    )

    refunded_today = (
        Order.objects.select_related("customer", "refunded_by")
        .filter(
            refunded_at__gte=start_dt,
            refunded_at__lt=end_dt,
            deleted_at__isnull=True,
        )
        .order_by("-refunded_at", "-id")
    )
    refunded_rows = [_reconciliation_order_row(order) for order in refunded_today]
    refunded_amount = sum(row["total_amount"] for row in refunded_rows)

    awaiting_refund = (
        Order.objects.select_related("customer", "refunded_by")
        .filter(
            payment_status=Order.PaymentStatus.AWAITING_REFUND,
            deleted_at__isnull=True,
        )
        .order_by("canceled_at", "id")
    )
    awaiting_rows = [_reconciliation_order_row(order) for order in awaiting_refund]

    collected_amount = int(collected["total"] or 0)

    method_breakdown: dict[str, dict[str, int]] = {
        method: {"count": 0, "amount": 0}
        for method in Order.PaymentMethod.values
    }
    method_rows = paid_today.values("payment_method").annotate(
        count=Count("id"),
        amount=Coalesce(Sum("total_amount"), Value(0)),
    )
    for row in method_rows:
        method = row["payment_method"]
        if method in method_breakdown:
            method_breakdown[method] = {
                "count": int(row["count"] or 0),
                "amount": int(row["amount"] or 0),
            }

    expenses_today = Expense.objects.filter(expense_date=day)
    expenses_today_totals = expenses_today.aggregate(
        count=Count("id"),
        amount=Coalesce(Sum("amount"), Value(0)),
    )
    expenses_today_amount = int(expenses_today_totals["amount"] or 0)

    return {
        "date": day,
        "collected_today_count": paid_today.count(),
        "collected_today_amount": collected_amount,
        "collected_breakdown": {
            "subtotal": int(collected["subtotal"] or 0),
            "delivery_fee": int(collected["delivery_fee"] or 0),
            "packaging_fee": int(collected["packaging_fee"] or 0),
            "promo_discount": int(collected["promo_discount"] or 0),
            "reward_discount": int(collected["reward_discount"] or 0),
        },
        "by_payment_method": method_breakdown,
        "refunded_today_count": len(refunded_rows),
        "refunded_today_amount": refunded_amount,
        "refunded_orders": refunded_rows,
        "net_today_amount": collected_amount - refunded_amount,
        "expenses_today_count": int(expenses_today_totals["count"] or 0),
        "expenses_today_amount": expenses_today_amount,
        "net_operating_balance": (
            collected_amount - refunded_amount - expenses_today_amount
        ),
        "awaiting_refund_count": len(awaiting_rows),
        "awaiting_refund_total_amount": sum(
            row["total_amount"] for row in awaiting_rows
        ),
        "awaiting_refund_orders": awaiting_rows,
        "unpaid_canceled_today_count": Order.objects.filter(
            created_at__gte=start_dt,
            created_at__lt=end_dt,
            status=Order.Status.CANCELED,
            payment_status=Order.PaymentStatus.UNPAID,
            deleted_at__isnull=True,
        ).count(),
    }


# ---------------------------------------------------------------------------
# Period profit & loss
# ---------------------------------------------------------------------------
def get_profit_loss(
    period: str = "7d",
    date_from: date | None = None,
    date_to: date | None = None,
) -> dict[str, Any]:
    """Revenue, refunds and operating expenses for a Tehran date range.

    Revenue is keyed on ``paid_at`` and refunds on ``refunded_at``, while
    expenses use ``expense_date``. ``net_profit`` is signed: a negative value
    means the period closed at a loss.
    """
    start_date, end_date = _resolve_date_range(period, date_from, date_to)
    start_dt, end_dt = _range_bounds(start_date, end_date)

    paid_orders = Order.objects.filter(
        paid_at__gte=start_dt,
        paid_at__lt=end_dt,
        deleted_at__isnull=True,
    )
    revenue_totals = paid_orders.aggregate(
        gross_revenue=Coalesce(Sum("total_amount"), Value(0)),
        subtotal=Coalesce(Sum("subtotal"), Value(0)),
        delivery_fees=Coalesce(Sum("delivery_fee"), Value(0)),
        packaging_fees=Coalesce(Sum("packaging_fee"), Value(0)),
        promo_discounts=Coalesce(Sum("discount_amount"), Value(0)),
        reward_discounts=Coalesce(Sum("reward_discount_amount"), Value(0)),
    )

    revenue_by_method: dict[str, dict[str, int]] = {
        method: {"count": 0, "amount": 0}
        for method in Order.PaymentMethod.values
    }
    method_rows = paid_orders.values("payment_method").annotate(
        count=Count("id"),
        amount=Coalesce(Sum("total_amount"), Value(0)),
    )
    for row in method_rows:
        method = row["payment_method"]
        if method in revenue_by_method:
            revenue_by_method[method] = {
                "count": int(row["count"] or 0),
                "amount": int(row["amount"] or 0),
            }

    refund_totals = Order.objects.filter(
        refunded_at__gte=start_dt,
        refunded_at__lt=end_dt,
        deleted_at__isnull=True,
    ).aggregate(
        count=Count("id"),
        amount=Coalesce(Sum("total_amount"), Value(0)),
    )

    expenses = Expense.objects.filter(
        expense_date__gte=start_date,
        expense_date__lte=end_date,
    )
    expense_totals = expenses.aggregate(
        total=Coalesce(Sum("amount"), Value(0)),
    )

    expenses_by_category: dict[str, dict[str, int]] = {
        category: {"count": 0, "amount": 0}
        for category in Expense.Category.values
    }
    category_rows = expenses.values("category").annotate(
        count=Count("id"),
        amount=Coalesce(Sum("amount"), Value(0)),
    )
    for row in category_rows:
        category = row["category"]
        if category in expenses_by_category:
            expenses_by_category[category] = {
                "count": int(row["count"] or 0),
                "amount": int(row["amount"] or 0),
            }

    gross_revenue = int(revenue_totals["gross_revenue"] or 0)
    refunded_amount = int(refund_totals["amount"] or 0)
    total_expenses = int(expense_totals["total"] or 0)
    net_revenue = gross_revenue - refunded_amount

    return {
        "period": period,
        "date_from": start_date.isoformat(),
        "date_to": end_date.isoformat(),
        "gross_revenue": gross_revenue,
        "revenue_by_payment_method": revenue_by_method,
        "refunded_count": int(refund_totals["count"] or 0),
        "refunded_amount": refunded_amount,
        "net_revenue": net_revenue,
        "breakdown": {
            "subtotal": int(revenue_totals["subtotal"] or 0),
            "delivery_fees": int(revenue_totals["delivery_fees"] or 0),
            "packaging_fees": int(revenue_totals["packaging_fees"] or 0),
            "promo_discounts": int(revenue_totals["promo_discounts"] or 0),
            "reward_discounts": int(revenue_totals["reward_discounts"] or 0),
        },
        "total_expenses": total_expenses,
        "expenses_by_category": expenses_by_category,
        "net_profit": net_revenue - total_expenses,
    }


# ---------------------------------------------------------------------------
# Cash drawer shifts
# ---------------------------------------------------------------------------
def get_active_cash_shift() -> CashShift | None:
    """Return the single open shift, if any."""
    return (
        CashShift.objects.select_related("opened_by", "closed_by")
        .filter(status=CashShift.Status.OPEN)
        .first()
    )


def get_cash_shift(shift_id: int) -> CashShift:
    try:
        return CashShift.objects.select_related(
            "opened_by", "closed_by"
        ).get(pk=shift_id)
    except CashShift.DoesNotExist:
        raise ShiftNotFoundError()


def list_cash_shifts(
    *,
    status: str | None = None,
    date_from: Any = None,
    date_to: Any = None,
) -> QuerySet[CashShift]:
    """List shifts newest first, filtered by status and opened_at date."""
    qs = CashShift.objects.select_related(
        "opened_by", "closed_by"
    ).order_by("-opened_at", "-id")
    if status:
        qs = qs.filter(status=status)

    start = _parse_tehran_bound(date_from, field="date_from", is_upper=False)
    if start is not None:
        start_at, exclusive = start
        lookup = "opened_at__gt" if exclusive else "opened_at__gte"
        qs = qs.filter(**{lookup: start_at})

    end = _parse_tehran_bound(date_to, field="date_to", is_upper=True)
    if end is not None:
        end_at, exclusive = end
        lookup = "opened_at__lt" if exclusive else "opened_at__lte"
        qs = qs.filter(**{lookup: end_at})
    return qs


def get_shift_sales_totals(
    *, opened_at: datetime, closed_at: datetime
) -> dict[str, int]:
    """Payment-method totals for orders captured inside a shift window."""
    totals = {
        Order.PaymentMethod.CASH: 0,
        Order.PaymentMethod.CARD_POS: 0,
        Order.PaymentMethod.ONLINE: 0,
    }
    shift_orders = Order.objects.filter(
        paid_at__gte=opened_at,
        paid_at__lte=closed_at,
        payment_status__in=REPORTING_PAYMENT_STATUSES,
        deleted_at__isnull=True,
    )
    rows = shift_orders.values("payment_method").annotate(
        amount=Coalesce(Sum("total_amount"), Value(0)),
    )
    for row in rows:
        method = row["payment_method"]
        if method in totals:
            totals[method] = int(row["amount"] or 0)

    return {
        "cash": totals[Order.PaymentMethod.CASH],
        "card_pos": totals[Order.PaymentMethod.CARD_POS],
        "online": totals[Order.PaymentMethod.ONLINE],
        "paid_orders_count": shift_orders.count(),
    }


def get_current_shift_status() -> dict[str, Any] | None:
    """Live Z-report preview for the open shift, or ``None`` if closed."""
    shift = get_active_cash_shift()
    if shift is None:
        return None

    totals = get_shift_sales_totals(
        opened_at=shift.opened_at, closed_at=timezone.now()
    )
    return {
        "id": shift.pk,
        "status": shift.status,
        "opened_by_phone": shift.opened_by.phone,
        "opened_by_name": shift.opened_by.full_name,
        "opened_at": shift.opened_at,
        "opening_float": shift.opening_float,
        "running_cash_sales": totals["cash"],
        "running_expected_cash": shift.opening_float + totals["cash"],
        "running_card_pos_sales": totals["card_pos"],
        "running_online_sales": totals["online"],
        "paid_orders_count": totals["paid_orders_count"],
    }


# ---------------------------------------------------------------------------
# Profit & loss time series
# ---------------------------------------------------------------------------
def _add_months(value: date, months: int) -> date:
    """Shift a first-of-month date by a number of calendar months."""
    month_index = (value.year * 12 + value.month - 1) + months
    return date(month_index // 12, month_index % 12 + 1, 1)


def _month_label(value: Any) -> str:
    if isinstance(value, datetime):
        if timezone.is_aware(value):
            value = timezone.localtime(value, TEHRAN_TZ)
        return value.strftime("%Y-%m")
    return value.strftime("%Y-%m")


def _resolve_series_daily_range(
    period: str, date_from: date | None, date_to: date | None
) -> tuple[date, date]:
    start_date, end_date = _resolve_date_range(period, date_from, date_to)
    if (end_date - start_date).days + 1 > 90:
        raise ValidationError(
            message=(
                "بازه گزارش روزانه نمی‌تواند بیش از ۹۰ روز باشد."
            ),
            code="INVALID_DATE_RANGE",
            details={
                "date_from": start_date,
                "date_to": end_date,
                "max_days": 90,
            },
        )
    return start_date, end_date


def _bucket_range(
    *, granularity: str, months: int, period: str,
    date_from: date | None, date_to: date | None,
) -> tuple[date, date, list[tuple[str, date, date]]]:
    """Resolve the reported range and its zero-fillable buckets."""
    today = timezone.localdate(timezone=TEHRAN_TZ)

    if granularity == "monthly":
        if months < 1 or months > 24:
            raise ValidationError(
                message="تعداد ماه‌ها باید بین ۱ تا ۲۴ باشد.",
                code="INVALID_MONTHS",
                details={"months": months},
            )
        first_month = _add_months(today.replace(day=1), -(months - 1))
        buckets: list[tuple[str, date, date]] = []
        for offset in range(months):
            start = _add_months(first_month, offset)
            end = _add_months(start, 1) - timedelta(days=1)
            buckets.append((_month_label(start), start, end))
        return first_month, today, buckets

    if granularity == "daily":
        start_date, end_date = _resolve_series_daily_range(
            period, date_from, date_to
        )
        buckets = []
        current = start_date
        while current <= end_date:
            buckets.append((current.isoformat(), current, current))
            current += timedelta(days=1)
        return start_date, end_date, buckets

    raise ValidationError(
        message="نوع بازه گزارش نامعتبر است.",
        code="INVALID_GRANULARITY",
        details={"granularity": granularity},
    )


def _series_gross_rows(
    *, granularity: str, start_dt: datetime, end_dt: datetime
) -> dict[str, tuple[int, int]]:
    """Paid revenue and order count keyed by Tehran day or month."""
    trunc = TruncMonth if granularity == "monthly" else TruncDate
    rows = (
        Order.objects.filter(
            paid_at__gte=start_dt,
            paid_at__lt=end_dt,
            deleted_at__isnull=True,
        )
        .annotate(bucket=trunc("paid_at", tzinfo=TEHRAN_TZ))
        .values("bucket")
        .annotate(
            gross=Coalesce(Sum("total_amount"), Value(0)),
            count=Count("id"),
        )
    )
    result: dict[str, tuple[int, int]] = {}
    for row in rows:
        if row["bucket"] is None:
            continue
        key = (
            _month_label(row["bucket"])
            if granularity == "monthly"
            else row["bucket"].isoformat()
        )
        result[key] = (int(row["gross"] or 0), int(row["count"] or 0))
    return result


def _series_refund_rows(
    *, granularity: str, start_dt: datetime, end_dt: datetime
) -> dict[str, int]:
    """Refunded amounts keyed by the Tehran day/month of ``refunded_at``."""
    trunc = TruncMonth if granularity == "monthly" else TruncDate
    rows = (
        Order.objects.filter(
            refunded_at__gte=start_dt,
            refunded_at__lt=end_dt,
            deleted_at__isnull=True,
        )
        .annotate(bucket=trunc("refunded_at", tzinfo=TEHRAN_TZ))
        .values("bucket")
        .annotate(
            refunded=Coalesce(Sum("total_amount"), Value(0)),
        )
    )
    result: dict[str, int] = {}
    for row in rows:
        if row["bucket"] is None:
            continue
        key = (
            _month_label(row["bucket"])
            if granularity == "monthly"
            else row["bucket"].isoformat()
        )
        result[key] = int(row["refunded"] or 0)
    return result


def _series_expense_rows(
    *, granularity: str, start_date: date, end_date: date
) -> dict[str, int]:
    """Expense amounts keyed by expense day or calendar month."""
    qs = Expense.objects.filter(
        expense_date__gte=start_date,
        expense_date__lte=end_date,
    )
    if granularity == "monthly":
        rows = (
            qs.annotate(bucket=TruncMonth("expense_date"))
            .values("bucket")
            .annotate(total=Coalesce(Sum("amount"), Value(0)))
        )
        result: dict[str, int] = {}
        for row in rows:
            if row["bucket"] is None:
                continue
            result[_month_label(row["bucket"])] = int(row["total"] or 0)
        return result

    rows = (
        qs.values("expense_date")
        .annotate(total=Coalesce(Sum("amount"), Value(0)))
    )
    return {
        row["expense_date"].isoformat(): int(row["total"] or 0)
        for row in rows
        if row["expense_date"] is not None
    }


def get_profit_loss_series(
    *,
    granularity: str = "monthly",
    months: int = 6,
    period: str = "30d",
    date_from: date | None = None,
    date_to: date | None = None,
) -> dict[str, Any]:
    """Zero-filled P&L buckets for monthly or daily chart series.

    Revenue follows ``paid_at`` and refunds follow ``refunded_at``; expenses
    use ``expense_date``. All monetary values are signed integer Toman.
    """
    start_date, end_date, buckets = _bucket_range(
        granularity=granularity,
        months=months,
        period=period,
        date_from=date_from,
        date_to=date_to,
    )
    start_dt, end_dt = _range_bounds(start_date, end_date)
    gross_by_bucket = _series_gross_rows(
        granularity=granularity, start_dt=start_dt, end_dt=end_dt
    )
    refunds_by_bucket = _series_refund_rows(
        granularity=granularity, start_dt=start_dt, end_dt=end_dt
    )
    expenses_by_bucket = _series_expense_rows(
        granularity=granularity,
        start_date=start_date,
        end_date=end_date,
    )

    series: list[dict[str, Any]] = []
    total_gross = 0
    total_refunded = 0
    total_expenses = 0
    total_orders = 0
    for label, bucket_start, bucket_end in buckets:
        gross, order_count = gross_by_bucket.get(label, (0, 0))
        refunded = refunds_by_bucket.get(label, 0)
        expenses = expenses_by_bucket.get(label, 0)
        net_revenue = gross - refunded
        series.append(
            {
                "label": label,
                "date_from": bucket_start.isoformat(),
                "date_to": bucket_end.isoformat(),
                "gross_revenue": gross,
                "refunded_amount": refunded,
                "net_revenue": net_revenue,
                "total_expenses": expenses,
                "net_profit": net_revenue - expenses,
                "orders_count": order_count,
            }
        )
        total_gross += gross
        total_refunded += refunded
        total_expenses += expenses
        total_orders += order_count

    total_net_revenue = total_gross - total_refunded
    return {
        "granularity": granularity,
        "date_from": start_date.isoformat(),
        "date_to": end_date.isoformat(),
        "summary": {
            "gross_revenue": total_gross,
            "refunded_amount": total_refunded,
            "net_revenue": total_net_revenue,
            "total_expenses": total_expenses,
            "net_profit": total_net_revenue - total_expenses,
            "orders_count": total_orders,
        },
        "series": series,
    }