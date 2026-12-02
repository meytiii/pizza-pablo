from __future__ import annotations

from common.exceptions import BusinessException, PermissionDeniedError, ValidationError


class OTPExpiredError(ValidationError):
    default_code = "OTP_EXPIRED"
    default_message = "کد تایید منقضی شده است. لطفاً کد جدید دریافت کنید."
    status_code = 400


class OTPInvalidError(ValidationError):
    default_code = "OTP_INVALID"
    default_message = "کد تایید نادرست است."
    status_code = 400


class AccountBlockedError(PermissionDeniedError):
    default_code = "ACCOUNT_BLOCKED"
    default_message = "حساب کاربری شما مسدود شده است. لطفاً با پشتیبانی تماس بگیرید."
    status_code = 403


class AccountInactiveError(PermissionDeniedError):
    default_code = "ACCOUNT_INACTIVE"
    default_message = "حساب کاربری شما فعال نیست."
    status_code = 403


class NotStaffError(PermissionDeniedError):
    default_code = "NOT_STAFF"
    default_message = "دسترسی فقط برای کارکنان مجاز است."
    status_code = 403


class InvalidCredentialsError(BusinessException):
    default_code = "INVALID_CREDENTIALS"
    default_message = "شماره یا رمز عبور نامعتبر است."
    status_code = 401


class SelfModificationForbidden(PermissionDeniedError):
    default_code = "SELF_MODIFICATION_FORBIDDEN"
    default_message = (
        "شما نمی‌توانید نقش یا وضعیت حساب کارمندی خودتان را تغییر دهید."
    )
    status_code = 403


class LastManagerProtected(ValidationError):
    default_code = "LAST_MANAGER_PROTECTED"
    default_message = (
        "امکان غیرفعال‌سازی، مسدودسازی یا تغییر نقش آخرین مدیر فعال وجود ندارد."
    )
    status_code = 422