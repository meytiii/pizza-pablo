from __future__ import annotations

import logging
from typing import Any

from celery import shared_task

from common.sms import (
    SMS_MAX_RETRIES,
    SmsTransientError,
    send_sms,
    sms_retry_countdown,
)

logger = logging.getLogger(__name__)


def _deliver(task: Any, *, phone: str, message: str) -> bool:
    """Send one SMS, retrying transient provider failures with backoff."""
    try:
        return send_sms(phone=phone, message=message)
    except SmsTransientError as exc:
        raise task.retry(
            exc=exc,
            countdown=sms_retry_countdown(task.request.retries),
        )


@shared_task(
    bind=True,
    max_retries=SMS_MAX_RETRIES,
    name="apps.accounts.tasks.send_otp_sms",
)
def send_otp_sms(self: Any, phone: str, code: str) -> bool:
    message = (
        f"کد تایید شما: {code}\n"
        f"این کد ۲ دقیقه اعتبار دارد.\n"
        f"اگر این درخواست را شما نداده‌اید، نادیده بگیرید."
    )
    return _deliver(self, phone=phone, message=message)


@shared_task(
    bind=True,
    max_retries=SMS_MAX_RETRIES,
    name="apps.accounts.tasks.send_reward_assigned_sms",
)
def send_reward_assigned_sms(
    self: Any, phone: str, reward_title: str, valid_until: str
) -> bool:
    message = (
        f"جایزه «{reward_title}» برای شما فعال شد.\n"
        f"مهلت استفاده تا {valid_until} است."
    )
    return _deliver(self, phone=phone, message=message)