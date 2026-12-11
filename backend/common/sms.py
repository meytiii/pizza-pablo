from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request

from django.conf import settings

from common.exceptions import BusinessException
from common.utils import mask_phone

logger = logging.getLogger(__name__)

SMS_IR_BULK_URL = "https://api.sms.ir/v1/send/bulk"

#: Outbound socket timeout in seconds. A slow provider must never pin a worker.
SMS_IR_TIMEOUT_SECONDS = 10

#: Bounded retry policy shared by the Celery SMS tasks.
SMS_MAX_RETRIES = 3
SMS_RETRY_BASE_SECONDS = 5
SMS_RETRY_MAX_SECONDS = 60


class SmsTransientError(Exception):
    """A delivery failure that is safe to retry (network / 5xx / 429)."""


class SmsConfigurationError(BusinessException):
    """Production is missing the sms.ir credentials needed for delivery."""

    default_code = "SMS_NOT_CONFIGURED"
    default_message = "سرویس پیامک پیکربندی نشده است."
    status_code = 503


def is_sms_sandboxed() -> bool:
    """True when SMS credentials are absent (development sandbox)."""
    api_key = getattr(settings, "SMS_IR_API_KEY", "") or ""
    sender = getattr(settings, "SMS_IR_SENDER", "") or ""
    return not api_key or not sender


def ensure_sms_configured() -> None:
    """Fail before promising an OTP when production cannot send SMS.

    Development keeps the sandbox behaviour (message contents are never
    logged, but the flow succeeds and the view exposes ``dev_code``). In
    production a missing API key or sender line is a deployment error, so the
    caller receives a 503 instead of a false "code sent" response.
    """
    if getattr(settings, "DEBUG", False):
        return
    if is_sms_sandboxed():
        raise SmsConfigurationError()


def sms_retry_countdown(retries: int) -> int:
    """Exponential backoff (5s, 10s, 20s...) capped at the maximum."""
    return min(SMS_RETRY_BASE_SECONDS * (2 ** max(retries, 0)), SMS_RETRY_MAX_SECONDS)


def send_sms(*, phone: str, message: str) -> bool:
    """
    Send a single SMS via sms.ir bulk endpoint.

    Returns True if the SMS was accepted by the provider (or, in development
    when credentials are absent, the sandbox accepts it without delivery).
    Returns False for permanent rejections (4xx payload errors, provider
    refusal), which must NOT be retried. Raises ``SmsTransientError`` for
    network failures, timeouts, HTTP 429 and 5xx responses, which are safe to
    retry, and ``SmsConfigurationError`` in production when credentials are
    missing.
    """
    api_key = getattr(settings, "SMS_IR_API_KEY", "") or ""
    sender = getattr(settings, "SMS_IR_SENDER", "") or ""

    if not api_key or not sender:
        if getattr(settings, "DEBUG", False):
            # Sandbox: the code is delivered through the OTP endpoint's
            # debug response, never through logs (the body is a live secret).
            logger.warning(
                "SMS_IR credentials are missing; SMS delivery sandboxed. "
                "phone=%s message_length=%s",
                mask_phone(phone),
                len(message),
            )
            return True
        raise SmsConfigurationError()

    payload = {
        "lineNumber": sender,
        "messageText": message,
        "mobiles": [phone],
        "sendDateTime": None,
    }

    request = urllib.request.Request(
        SMS_IR_BULK_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "x-api-key": api_key,
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(
            request, timeout=SMS_IR_TIMEOUT_SECONDS
        ) as response:
            body = response.read().decode("utf-8")
            data = json.loads(body)
            if data.get("status") == 1:
                return True
            logger.error("sms.ir rejected SMS: %s", body)
            return False
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        logger.error(
            "sms.ir returned HTTP %s for phone=%s: %s",
            exc.code,
            mask_phone(phone),
            body,
        )
        # 429 and 5xx are transient; other 4xx mean the payload is invalid.
        if exc.code == 429 or 500 <= exc.code < 600:
            raise SmsTransientError(
                f"sms.ir transient HTTP error {exc.code}"
            ) from exc
        return False
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.warning(
            "sms.ir network failure for phone=%s: %s",
            mask_phone(phone),
            exc,
        )
        raise SmsTransientError("sms.ir network failure") from exc
    except ValueError as exc:
        # Non-JSON body: provider/proxy misbehaviour is worth another attempt.
        logger.error(
            "sms.ir returned a non-JSON response for phone=%s",
            mask_phone(phone),
        )
        raise SmsTransientError("sms.ir invalid response") from exc