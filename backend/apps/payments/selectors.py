from __future__ import annotations

from typing import Any

from django.db.models import QuerySet

from apps.orders.models import Order
from common.exceptions import NotFoundError

from .models import Payment


def get_payment_by_authority(authority: str) -> Payment:
    try:
        return Payment.objects.select_related("order").get(authority=authority)
    except Payment.DoesNotExist:
        raise NotFoundError(
            message="تراکنش مورد نظر یافت نشد.",
            code="PAYMENT_NOT_FOUND",
        )


def get_pending_payment_for_order(order_id: int) -> Payment | None:
    return (
        Payment.objects.filter(
            order_id=order_id, status=Payment.Status.PENDING
        )
        .order_by("-created_at")
        .first()
    )


def list_order_payments_backoffice(order_id: int) -> QuerySet[Payment]:
    """Backoffice payment history; 404 when the order itself is missing."""
    if not Order.objects.filter(pk=order_id).exists():
        raise NotFoundError(
            code="ORDER_NOT_FOUND",
            message="سفارش مورد نظر یافت نشد.",
        )
    return (
        Payment.objects.select_related("order__customer")
        .filter(order_id=order_id)
        .order_by("-created_at")
    )


def list_payments_needing_reverify() -> QuerySet[Payment]:
    """Payments that are old enough and still PENDING (network failure mid-verify).

    Only payments of orders that can still be paid are returned. Without this
    scope the beat task would keep re-verifying payments whose order was
    already auto-canceled after the payment deadline, forever.
    """
    from datetime import timedelta

    from django.utils import timezone

    cutoff = timezone.now() - timedelta(minutes=3)
    return Payment.objects.filter(
        status=Payment.Status.PENDING,
        created_at__lt=cutoff,
        order__status=Order.Status.PENDING_PAYMENT,
    )