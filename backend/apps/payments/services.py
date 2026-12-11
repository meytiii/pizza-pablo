from __future__ import annotations

import logging
from typing import Any

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.accounts.services import (
    create_customer_notification,
    maybe_issue_subscription_code,
)
from apps.orders.models import Order
from apps.orders.services import mark_order_paid, revalidate_order_for_payment
from apps.orders.sse import publish_order_event
from common.exceptions import NotFoundError, OrderStateError

from .exceptions import (
    PaymentAlreadyVerifiedError,
    PaymentNotVerifiableError,
    PaymentPendingError,
    ZarinpalRequestError,
    ZarinpalVerifyError,
)
from .models import Payment
from .selectors import get_payment_by_authority
from .zarinpal import ZarinpalClient

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Initiate payment
# ---------------------------------------------------------------------------
def start_payment_for_order(*, order: Order) -> dict[str, Any]:
    """Create a Payment row and return the gateway redirect URL."""
    if order.status != Order.Status.PENDING_PAYMENT:
        raise OrderStateError(
            message="سفارش در وضعیت قابل پرداخت نیست.",
            details={"status": order.status},
        )
    if order.payment_status != Order.PaymentStatus.UNPAID:
        raise OrderStateError(
            message="این سفارش قبلاً پرداخت شده است.",
        )
    if order.expires_at and timezone.now() > order.expires_at:
        raise OrderStateError(
            message="مهلت پرداخت این سفارش به پایان رسیده است.",
        )

    revalidate_order_for_payment(order)

    client = ZarinpalClient()
    description = f"پرداخت سفارش #{order.pk}"

    try:
        gateway_data = client.request_payment(
            amount=order.total_amount,
            description=description,
        )
    except ZarinpalRequestError:
        logger.exception("Zarinpal request failed for order %s", order.pk)
        raise

    authority = gateway_data.get("authority")
    if not authority:
        raise ZarinpalRequestError(
            message="پاسخ درگاه فاقد شناسه تراکنش است.",
        )

    try:
        Payment.objects.create(
            order=order,
            amount=order.total_amount,
            status=Payment.Status.PENDING,
            authority=authority,
        )
    except IntegrityError:
        logger.warning(
            "Duplicate authority %s for order %s; treating as idempotent.",
            authority,
            order.pk,
        )

    return {
        "payment_url": client.build_redirect_url(authority),
        "authority": authority,
        "amount": order.total_amount,
    }


# ---------------------------------------------------------------------------
# Verify callback
# ---------------------------------------------------------------------------
#: Zarinpal verify codes that mean "the customer has not completed the
#: payment yet" (or the gateway is temporarily unable to answer) instead of a
#: definitive rejection. Within the order's payment window these are NOT
#: terminal: the payment stays PENDING so a slow customer is never locked out.
PENDING_GATEWAY_CODES = frozenset({-51, -52})


def _gateway_error_code(exc: ZarinpalVerifyError) -> int | None:
    details = exc.details
    if isinstance(details, dict):
        code = details.get("zarinpal_code")
        return code if isinstance(code, int) else None
    return None


def _is_within_payment_window(order: Order) -> bool:
    """True while the customer may still complete this order's payment."""
    if order.status != Order.Status.PENDING_PAYMENT:
        return False
    return order.expires_at is None or timezone.now() <= order.expires_at


def _fetch_payment(authority: str) -> Payment:
    try:
        return Payment.objects.select_related("order").get(authority=authority)
    except Payment.DoesNotExist:
        raise NotFoundError(
            message="تراکنش یافت نشد.",
            code="PAYMENT_NOT_FOUND",
        )


def _record_gateway_pending(
    *, payment_id: int, code: int | None
) -> Payment:
    """Persist the gateway's non-terminal answer without changing status."""
    with transaction.atomic():
        payment = (
            Payment.objects.select_for_update()
            .select_related("order")
            .get(pk=payment_id)
        )
        if payment.status == Payment.Status.SUCCEEDED:
            return payment
        payment.gateway_response_code = code
        payment.gateway_response_message = "gateway: payment not completed yet"
        payment.save(
            update_fields=[
                "gateway_response_code",
                "gateway_response_message",
                "updated_at",
            ]
        )
        return payment


def _mark_payment_failed(
    *, payment_id: int, message: str, code: int | None = None
) -> Payment:
    """Mark a payment FAILED idempotently, never overriding a success."""
    with transaction.atomic():
        payment = (
            Payment.objects.select_for_update()
            .select_related("order")
            .get(pk=payment_id)
        )
        if payment.status in {
            Payment.Status.SUCCEEDED,
            Payment.Status.FAILED,
            Payment.Status.CANCELED,
        }:
            return payment
        payment.status = Payment.Status.FAILED
        payment.failed_at = timezone.now()
        payment.gateway_response_message = message
        payment.gateway_response_code = code
        payment.save(
            update_fields=[
                "status",
                "failed_at",
                "gateway_response_message",
                "gateway_response_code",
                "updated_at",
            ]
        )
        return payment


def _pay_order(order_id: int, paid_at: Any) -> tuple[Order, bool]:
    """Transition the order, tolerating a concurrent successful payment."""
    try:
        return mark_order_paid(order_id=order_id, paid_at=paid_at), True
    except OrderStateError:
        order = Order.objects.get(pk=order_id)
        if order.payment_status != Order.PaymentStatus.PAID:
            raise
        return order, False


def _persist_verified_payment(
    *, payment_id: int, verify_data: dict[str, Any]
) -> Payment:
    """Re-check under a short row lock and persist a successful verification."""
    with transaction.atomic():
        payment = (
            Payment.objects.select_for_update()
            .select_related("order")
            .get(pk=payment_id)
        )
        if payment.status == Payment.Status.SUCCEEDED:
            return payment
        if payment.status in {Payment.Status.FAILED, Payment.Status.CANCELED}:
            raise PaymentNotVerifiableError(
                message="این تراکنش در وضعیت قابل تأیید نیست.",
                details={"status": payment.status},
            )

        verified_at = timezone.now()
        payment.status = Payment.Status.SUCCEEDED
        payment.ref_id = str(verify_data.get("ref_id", ""))
        payment.gateway_response_code = verify_data.get("code")
        payment.gateway_response_message = "verified"
        payment.verified_at = verified_at
        payment.save(
            update_fields=[
                "status",
                "ref_id",
                "gateway_response_code",
                "gateway_response_message",
                "verified_at",
                "updated_at",
            ]
        )

        order, newly_paid = _pay_order(payment.order_id, verified_at)
        if newly_paid and order.customer_id is not None:
            create_customer_notification(
                customer=order.customer,
                kind="ORDER_PAID",
                title="پرداخت سفارش موفق بود",
                message=(
                    f"سفارش شما با شماره روزانه "
                    f"{order.daily_number or order.pk} ثبت و به آشپزخانه "
                    "ارسال شد."
                ),
                order=order,
            )
            # A paid order may push the customer over the VIP threshold. This
            # is idempotent: customers who already hold a code are untouched.
            maybe_issue_subscription_code(customer=order.customer)
        # Publish only after the payment/order transaction commits.
        transaction.on_commit(
            lambda: publish_order_event(order, "order.created_or_paid")
        )

    logger.info(
        "Payment %s verified (ref_id=%s) for order %s",
        payment.pk,
        payment.ref_id,
        payment.order_id,
    )
    return payment


def verify_payment(
    *, authority: str, status: str, allow_pending: bool = False
) -> Payment:
    """
    Idempotent verification with the outbound gateway call *outside* any row
    lock (a 15s HTTP timeout must never block a `Payment`/`Order` row).

    1. Read the payment and short-circuit terminal states.
    2. Call Zarinpal verify with no transaction open.
    3. Re-lock the payment row briefly and persist the outcome.

    ``allow_pending`` controls what happens when the gateway says the customer
    has not paid yet but the order is still inside its payment window: the
    background re-verify task passes ``True`` and keeps the payment PENDING,
    while the browser callback treats it as a failure.
    """
    payment = _fetch_payment(authority)

    if payment.status == Payment.Status.SUCCEEDED:
        logger.info(
            "Payment %s already succeeded; returning idempotently.", payment.pk
        )
        return payment

    if payment.status in {Payment.Status.FAILED, Payment.Status.CANCELED}:
        raise PaymentNotVerifiableError(
            message="این تراکنش در وضعیت قابل تأیید نیست.",
            details={"status": payment.status},
        )

    if status != "OK":
        return _mark_payment_failed(
            payment_id=payment.pk,
            message=f"callback status={status}",
        )

    # The slow network call happens with no transaction and no row lock held.
    client = ZarinpalClient()
    try:
        verify_data = client.verify_payment(
            amount=payment.amount,
            authority=payment.authority,
        )
    except ZarinpalVerifyError as exc:
        code = _gateway_error_code(exc)
        if code in PENDING_GATEWAY_CODES and _is_within_payment_window(
            payment.order
        ):
            pending = _record_gateway_pending(
                payment_id=payment.pk, code=code
            )
            logger.info(
                "Payment %s is still pending at the gateway (code=%s); "
                "keeping PENDING.",
                payment.pk,
                code,
            )
            if allow_pending:
                return pending
            raise PaymentPendingError(
                details={"zarinpal_code": code}
            ) from exc
        _mark_payment_failed(
            payment_id=payment.pk,
            message=str(exc.details),
            code=code,
        )
        raise

    return _persist_verified_payment(
        payment_id=payment.pk, verify_data=verify_data
    )


# ---------------------------------------------------------------------------
# Retry
# ---------------------------------------------------------------------------
def retry_payment(*, order_id: int) -> dict[str, Any]:
    order = Order.objects.get(pk=order_id)
    if order.status != Order.Status.PENDING_PAYMENT:
        raise OrderStateError(
            message="سفارش در وضعیت قابل پرداخت مجدد نیست.",
            details={"status": order.status},
        )
    if order.expires_at and timezone.now() > order.expires_at:
        raise OrderStateError(
            message="مهلت پرداخت این سفارش به پایان رسیده است.",
        )
    return start_payment_for_order(order=order)


# ---------------------------------------------------------------------------
# Re-verify pending payments (Celery task)
# ---------------------------------------------------------------------------
def reverify_pending_payments() -> int:
    from .selectors import list_payments_needing_reverify

    count = 0
    for payment in list_payments_needing_reverify():
        try:
            verify_payment(
                authority=payment.authority, status="OK", allow_pending=True
            )
            count += 1
        except Exception:
            logger.warning(
                "Re-verify failed for payment %s; will retry next cycle.",
                payment.pk,
                exc_info=True,
            )
    return count