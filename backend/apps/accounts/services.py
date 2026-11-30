from __future__ import annotations

import hmac
import logging
import re
from datetime import date
from typing import TYPE_CHECKING, Any

from django.db import transaction
from django.utils import timezone

from common.cache import make_cache_key
from common.exceptions import NotFoundError, PermissionDeniedError, ValidationError

from . import otp as otp_service
from .constants import CUSTOMER_EDITABLE_FIELDS
from .exceptions import (
    AccountBlockedError,
    AccountInactiveError,
    OTPExpiredError,
    OTPInvalidError,
)
from .models import Customer, CustomerAddress, CustomerNote, CustomerNotification
from .tasks import send_otp_sms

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
def request_otp(*, phone: str) -> int:
    """Generate OTP, store in Redis, dispatch SMS task. Return TTL seconds."""
    normalized = normalize_phone(phone)

    code = otp_service.generate_code()
    ttl = otp_service.store_otp(phone=normalized, code=code)

    send_otp_sms.delay(normalized, code)

    logger.info("OTP dispatched for %s", normalized)
    return ttl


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
) -> Customer:
    try:
        customer = Customer.objects.select_for_update().get(pk=customer_id)
    except Customer.DoesNotExist:
        raise NotFoundError(
            message="مشتری یافت نشد.",
            code="CUSTOMER_NOT_FOUND",
        )

    for field in data:
        if field not in CUSTOMER_EDITABLE_FIELDS:
            raise ValidationError(
                message=f"فیلد قابل ویرایش نیست: {field}",
                details={field: "این فیلد قابل ویرایش نیست."},
            )
        setattr(customer, field, data[field])

    customer.save(update_fields=list(data.keys()) + ["updated_at"])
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