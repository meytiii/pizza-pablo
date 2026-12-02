from __future__ import annotations

from datetime import date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from django.apps import apps as django_apps
from django.db.models import (
    Count,
    DurationField,
    ExpressionWrapper,
    F,
    FloatField,
    IntegerField,
    Max,
    Min,
    OuterRef,
    Q,
    QuerySet,
    Subquery,
    Sum,
    Value,
)
from django.db.models.functions import Coalesce, Extract, Greatest, Now, NullIf
from django.utils import timezone

from common.exceptions import NotFoundError

from .models import (
    AuditLog,
    Customer,
    CustomerAddress,
    CustomerNote,
    CustomerNotification,
    CustomerReward,
    RewardTemplate,
)

TEHRAN_TZ = ZoneInfo("Asia/Tehran")

#: Captured money that was not refunded: counts for spend/order KPIs.
NON_REFUNDED_PAYMENT_STATUSES = ("PAID", "AWAITING_REFUND")
#: Average Gregorian month in seconds, used for the monthly order rate.
_SECONDS_PER_MONTH = 2_629_746.0


def get_customer_by_id(customer_id: int) -> Customer:
    try:
        return Customer.objects.get(pk=customer_id)
    except Customer.DoesNotExist:
        raise NotFoundError(
            message="مشتری یافت نشد.",
            code="CUSTOMER_NOT_FOUND",
        )


# ---------------------------------------------------------------------------
# CRM annotations
# ---------------------------------------------------------------------------
def _paid_orders_q() -> Q:
    return Q(
        orders__payment_status__in=NON_REFUNDED_PAYMENT_STATUSES,
        orders__deleted_at__isnull=True,
    )


def _usable_rewards_q(now: Any) -> Q:
    return (
        Q(
            is_active=True,
            template__is_active=True,
            template__deleted_at__isnull=True,
            valid_from__lte=now,
            valid_until__gte=now,
        )
        & (Q(max_uses__isnull=True) | Q(uses_count__lt=F("max_uses")))
    )


def _active_rewards_count_subquery(now: Any) -> Subquery:
    return Subquery(
        CustomerReward.objects.filter(
            _usable_rewards_q(now),
            customer=OuterRef("pk"),
        )
        .order_by()
        .values("customer")
        .annotate(total=Count("id"))
        .values("total")[:1],
        output_field=IntegerField(),
    )


def _base_customer_queryset(*, now: Any) -> QuerySet[Customer]:
    """Annotate paid-order KPIs and usable rewards in one query (no N+1)."""
    paid = _paid_orders_q()
    first_paid_at = Coalesce(Min("orders__paid_at", filter=paid), F("date_joined"))
    age = ExpressionWrapper(Now() - first_paid_at, output_field=DurationField())
    months_active = Greatest(
        ExpressionWrapper(
            Extract(age, "epoch") / _SECONDS_PER_MONTH,
            output_field=FloatField(),
        ),
        Value(1.0, output_field=FloatField()),
    )

    average_order_value = ExpressionWrapper(
        F("total_spent") * 1.0 / NullIf(F("paid_orders_count"), 0),
        output_field=FloatField(),
    )

    return (
        Customer.objects.annotate(
            paid_orders_count=Count("orders", filter=paid, distinct=True),
            total_spent=Coalesce(
                Sum("orders__total_amount", filter=paid),
                Value(0, output_field=IntegerField()),
            ),
            first_paid_at=first_paid_at,
            last_paid_at=Max("orders__paid_at", filter=paid),
            months_active=months_active,
        )
        .annotate(
            avg_orders_per_month=ExpressionWrapper(
                F("paid_orders_count") * 1.0 / F("months_active"),
                output_field=FloatField(),
            ),
            average_order_value=Coalesce(
                average_order_value,
                Value(0.0, output_field=FloatField()),
            ),
            active_rewards_count=Coalesce(
                _active_rewards_count_subquery(now),
                Value(0, output_field=IntegerField()),
            ),
        )
    )


def list_customers(
    *,
    search: str | None = None,
    is_blocked: bool | None = None,
    has_subscription: bool | None = None,
    min_orders: int | None = None,
    max_orders: int | None = None,
    min_total_spent: int | None = None,
    min_avg_orders_per_month: float | None = None,
    min_aov: int | None = None,
    product_id: int | None = None,
    min_product_purchases: int | None = None,
    inactive_days: int | None = None,
) -> QuerySet[Customer]:
    """Return the backoffice customer list filtered by CRM segments.

    Staff/superuser accounts are excluded: they are operators, not restaurant
    customers, and the CRM must not be able to lock them out.
    """
    now = timezone.now()
    qs = (
        _base_customer_queryset(now=now)
        .filter(is_staff=False, is_superuser=False)
        .order_by("-created_at")
    )

    if search:
        term = search.strip()
        # ``icontains`` covers both ``VIP-1002`` and the numeric-only ``1002``.
        qs = qs.filter(
            Q(phone__icontains=term)
            | Q(full_name__icontains=term)
            | Q(subscription_code__icontains=term)
        )

    if is_blocked is not None:
        qs = qs.filter(is_blocked=is_blocked)

    if has_subscription is not None:
        if has_subscription:
            qs = qs.filter(subscription_code__isnull=False).exclude(
                subscription_code=""
            )
        else:
            qs = qs.filter(
                Q(subscription_code__isnull=True) | Q(subscription_code="")
            )

    if min_orders is not None:
        qs = qs.filter(paid_orders_count__gte=min_orders)
    if max_orders is not None:
        qs = qs.filter(paid_orders_count__lte=max_orders)

    if min_total_spent is not None:
        qs = qs.filter(
            paid_orders_count__gt=0, total_spent__gte=min_total_spent
        )

    if min_aov is not None:
        qs = qs.filter(
            paid_orders_count__gt=0, average_order_value__gte=min_aov
        )

    if min_avg_orders_per_month is not None:
        qs = qs.filter(
            paid_orders_count__gt=0,
            avg_orders_per_month__gte=min_avg_orders_per_month,
        )

    if product_id is not None:
        threshold = min_product_purchases or 1
        purchased = (
            django_apps.get_model("orders", "OrderItem")
            .objects.filter(
                product_id=product_id,
                order__payment_status__in=NON_REFUNDED_PAYMENT_STATUSES,
                order__deleted_at__isnull=True,
            )
            .values("order__customer_id")
            .annotate(total=Count("order_id", distinct=True))
            .filter(total__gte=threshold)
            .values("order__customer_id")
        )
        qs = qs.filter(pk__in=Subquery(purchased))

    if inactive_days is not None:
        cutoff = now - timedelta(days=inactive_days)
        qs = qs.filter(last_paid_at__isnull=False, last_paid_at__lt=cutoff)

    return qs


def models_q_phone_or_name(search: str) -> Any:
    return (
        Q(phone__icontains=search)
        | Q(full_name__icontains=search)
        | Q(subscription_code__icontains=search)
    )


def list_addresses_for_customer(customer: Customer) -> list[CustomerAddress]:
    return list(
        CustomerAddress.objects.filter(customer=customer).order_by(
            "-is_default", "-created_at"
        )
    )


def get_address_for_customer(customer: Customer, address_id: int) -> CustomerAddress:
    try:
        return CustomerAddress.objects.get(pk=address_id, customer=customer)
    except CustomerAddress.DoesNotExist:
        raise NotFoundError(message="آدرس یافت نشد.", code="ADDRESS_NOT_FOUND")


def list_notifications_for_customer(
    customer_id: int,
    *,
    is_read: bool | None = None,
) -> QuerySet[CustomerNotification]:
    """Return the customer's notifications, newest first."""
    qs = CustomerNotification.objects.filter(customer_id=customer_id)
    if is_read is not None:
        qs = qs.filter(is_read=is_read)
    return qs.order_by("-created_at")


def count_unread_notifications(customer_id: int) -> int:
    return CustomerNotification.objects.filter(
        customer_id=customer_id, is_read=False
    ).count()


def get_notification_for_customer(
    customer_id: int, notification_id: int
) -> CustomerNotification:
    try:
        return CustomerNotification.objects.get(
            pk=notification_id, customer_id=customer_id
        )
    except CustomerNotification.DoesNotExist:
        raise NotFoundError(
            message="اعلان یافت نشد.",
            code="NOTIFICATION_NOT_FOUND",
        )


def list_customer_notes(customer_id: int) -> list[CustomerNote]:
    return list(
        CustomerNote.objects.filter(customer_id=customer_id)
        .select_related("author")
        .order_by("-created_at")
    )


def get_customer_note(customer_id: int, note_id: int) -> CustomerNote:
    try:
        return CustomerNote.objects.get(pk=note_id, customer_id=customer_id)
    except CustomerNote.DoesNotExist:
        raise NotFoundError(
            message="یادداشت یافت نشد.",
            code="NOTE_NOT_FOUND",
        )


# ---------------------------------------------------------------------------
# Customer 360 statistics
# ---------------------------------------------------------------------------
def get_order_stats_for_customer(customer: Customer) -> dict[str, Any]:
    """Aggregate order KPIs for Customer 360."""
    try:
        Order = django_apps.get_model("orders", "Order")
    except LookupError:
        return {
            "orders_count": 0,
            "completed_orders_count": 0,
            "lifetime_value": 0,
            "paid_orders_count": 0,
            "total_spent": 0,
            "avg_orders_per_month": 0.0,
            "last_order_at": None,
        }

    base_qs = Order.objects.filter(customer=customer, deleted_at__isnull=True)
    orders_count = base_qs.count()
    completed_orders_count = base_qs.filter(status="COMPLETED").count()

    paid_qs = base_qs.filter(payment_status__in=NON_REFUNDED_PAYMENT_STATUSES)
    paid_orders_count = paid_qs.count()
    total_spent = paid_qs.aggregate(total=Sum("total_amount"))["total"] or 0

    first_paid_at = (
        paid_qs.order_by("paid_at").values_list("paid_at", flat=True).first()
    )
    start = first_paid_at or customer.date_joined
    elapsed = max((timezone.now() - start).total_seconds(), 0)
    months = max(elapsed / _SECONDS_PER_MONTH, 1.0)
    avg_orders_per_month = round(paid_orders_count / months, 2)

    last = base_qs.order_by("-created_at").values("created_at").first()
    last_order_at = last["created_at"] if last else None

    return {
        "orders_count": orders_count,
        "completed_orders_count": completed_orders_count,
        "lifetime_value": total_spent,
        "paid_orders_count": paid_orders_count,
        "total_spent": total_spent,
        "avg_orders_per_month": avg_orders_per_month,
        "last_order_at": last_order_at,
    }


def count_active_rewards(customer_id: int) -> int:
    return CustomerReward.objects.filter(
        _usable_rewards_q(timezone.now()),
        customer_id=customer_id,
    ).count()


def list_recent_orders_for_customer(
    customer_id: int, *, limit: int = 10
) -> list[Any]:
    """Latest non-deleted orders for the Customer 360 panel (no N+1)."""
    try:
        Order = django_apps.get_model("orders", "Order")
    except LookupError:
        return []
    return list(
        Order.objects.filter(customer_id=customer_id)
        .only(
            "id",
            "daily_number",
            "status",
            "payment_status",
            "delivery_type",
            "total_amount",
            "created_at",
        )
        .order_by("-created_at")[:limit]
    )


def get_customer_360(customer_id: int) -> dict[str, Any]:
    customer = get_customer_by_id(customer_id)
    addresses = list_addresses_for_customer(customer)
    notes = list_customer_notes(customer_id)

    return {
        "customer": customer,
        "addresses": addresses,
        "notes": notes,
        "recent_orders": list_recent_orders_for_customer(customer_id),
        "active_rewards_count": count_active_rewards(customer_id),
        **get_order_stats_for_customer(customer),
    }


# ---------------------------------------------------------------------------
# Reward templates & customer rewards
# ---------------------------------------------------------------------------
def list_reward_templates(
    *,
    is_active: bool | None = None,
    search: str | None = None,
) -> QuerySet[RewardTemplate]:
    qs = RewardTemplate.objects.select_related("target_product").order_by(
        "-created_at"
    )
    if is_active is not None:
        qs = qs.filter(is_active=is_active)
    if search:
        qs = qs.filter(title__icontains=search.strip())
    return qs


def get_reward_template(template_id: int) -> RewardTemplate:
    try:
        return RewardTemplate.objects.select_related("target_product").get(
            pk=template_id
        )
    except RewardTemplate.DoesNotExist:
        raise NotFoundError(
            message="قالب جایزه یافت نشد.",
            code="REWARD_TEMPLATE_NOT_FOUND",
        )


def get_customer_reward(customer_id: int, reward_id: int) -> CustomerReward:
    try:
        return (
            CustomerReward.objects.select_related(
                "template", "template__target_product"
            )
            .get(pk=reward_id, customer_id=customer_id)
        )
    except CustomerReward.DoesNotExist:
        raise NotFoundError(
            message="جایزه یافت نشد.",
            code="REWARD_NOT_FOUND",
        )


def get_customer_reward_by_id(reward_id: int) -> CustomerReward:
    try:
        return CustomerReward.objects.select_related(
            "template", "template__target_product", "customer"
        ).get(pk=reward_id)
    except CustomerReward.DoesNotExist:
        raise NotFoundError(
            message="جایزه یافت نشد.",
            code="REWARD_NOT_FOUND",
        )


def is_reward_usable(reward: CustomerReward, *, now: Any = None) -> bool:
    current = now or timezone.now()
    return bool(
        reward.is_active
        and reward.template.is_active
        and reward.template.deleted_at is None
        and reward.valid_from <= current <= reward.valid_until
        and (reward.max_uses is None or reward.uses_count < reward.max_uses)
    )


def get_reward_state(reward: CustomerReward) -> str:
    """Return ``AVAILABLE``/``EXPIRED``/``USED``/``INACTIVE`` for the UI."""
    now = timezone.now()
    if (
        not reward.is_active
        or not reward.template.is_active
        or reward.template.deleted_at is not None
    ):
        return "INACTIVE"
    if now < reward.valid_from:
        return "NOT_STARTED"
    if now > reward.valid_until:
        return "EXPIRED"
    if reward.max_uses is not None and reward.uses_count >= reward.max_uses:
        return "USED"
    return "AVAILABLE"


def list_customer_rewards(
    customer_id: int,
    *,
    status: str = "available",
) -> QuerySet[CustomerReward]:
    """List a customer's rewards; ``available`` filters to usable ones."""
    qs = CustomerReward.objects.select_related(
        "template", "template__target_product"
    ).filter(customer_id=customer_id)
    if status != "all":
        qs = qs.filter(_usable_rewards_q(timezone.now()))
    return qs.order_by("-created_at")


def list_rewards_for_customer_backoffice(
    customer_id: int,
) -> QuerySet[CustomerReward]:
    return list_customer_rewards(customer_id, status="all")


# ---------------------------------------------------------------------------
# Staff management
# ---------------------------------------------------------------------------
def list_staff_accounts(*, search: str | None = None) -> QuerySet[Customer]:
    qs = Customer.objects.filter(is_staff=True)
    if search:
        qs = qs.filter(Q(phone__icontains=search) | Q(full_name__icontains=search))
    return qs.order_by("-date_joined", "-id")


def get_staff_account(staff_id: int) -> Customer:
    try:
        return Customer.objects.get(pk=staff_id, is_staff=True)
    except Customer.DoesNotExist:
        raise NotFoundError(
            message="حساب کارمند یافت نشد.",
            code="STAFF_NOT_FOUND",
        )


# ---------------------------------------------------------------------------
# Audit log
# ---------------------------------------------------------------------------
def list_audit_logs(
    *,
    action: str | None = None,
    target_type: str | None = None,
    target_id: str | None = None,
    actor_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> QuerySet[AuditLog]:
    """Newest-first audit entries, with inclusive Tehran-date bounds."""
    qs = AuditLog.objects.select_related("actor")
    if action:
        qs = qs.filter(action=action)
    if target_type:
        qs = qs.filter(target_type=target_type)
    if target_id:
        qs = qs.filter(target_id=target_id)
    if actor_id is not None:
        qs = qs.filter(actor_id=actor_id)
    if date_from is not None:
        qs = qs.filter(
            created_at__gte=datetime.combine(
                date_from, time.min, tzinfo=TEHRAN_TZ
            )
        )
    if date_to is not None:
        qs = qs.filter(
            created_at__lt=datetime.combine(
                date_to + timedelta(days=1), time.min, tzinfo=TEHRAN_TZ
            )
        )
    return qs.order_by("-created_at", "-id")
