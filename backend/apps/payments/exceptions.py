from __future__ import annotations

from common.exceptions import PaymentError


class ZarinpalRequestError(PaymentError):
    default_code = "ZARINPAL_REQUEST_FAILED"
    default_message = "ایجاد تراکنش در درگاه پرداخت با خطا مواجه شد."


class ZarinpalVerifyError(PaymentError):
    default_code = "ZARINPAL_VERIFY_FAILED"
    default_message = "تأیید پرداخت در درگاه با خطا مواجه شد."


class PaymentAlreadyVerifiedError(PaymentError):
    default_code = "PAYMENT_ALREADY_VERIFIED"
    default_message = "این تراکنش قبلاً تأیید شده است."
    status_code = 409


class PaymentNotVerifiableError(PaymentError):
    default_code = "PAYMENT_NOT_VERIFIABLE"
    default_message = "این تراکنش در وضعیت قابل تأیید نیست."
    status_code = 409


class PaymentPendingError(PaymentError):
    """The gateway has not seen a completed payment yet (still pending)."""

    default_code = "PAYMENT_PENDING"
    default_message = (
        "پرداخت هنوز تکمیل نشده است. اگر مبلغ کسر شده، لطفاً چند دقیقه بعد "
        "دوباره بررسی کنید."
    )
    status_code = 409


class PaymentFailedError(PaymentError):
    """A callback that could not be verified and has no frontend to redirect to."""

    default_code = "PAYMENT_FAILED"
    default_message = "پرداخت ناموفق بود. در صورت کسر مبلغ، مبلغ تا ۷۲ ساعت آینده بازگردانده می‌شود."
    status_code = 402