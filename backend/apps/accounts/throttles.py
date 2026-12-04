from __future__ import annotations

import re
from typing import Any

from rest_framework.request import Request
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

#: Persian and Arabic-Indic digits are valid user input in Iran; without this
#: translation `\D` would keep them and every spelling would get its own
#: throttle bucket, defeating the OTP/login brute-force limits.
_DIGIT_TRANSLATION = str.maketrans(
    "۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩",
    "01234567890123456789",
)


def normalize_throttle_phone(raw: Any) -> str:
    """Canonicalize a phone number for rate-limit keys (never raises)."""
    digits = re.sub(r"\D", "", str(raw or "").translate(_DIGIT_TRANSLATION))
    if digits.startswith("0098"):
        digits = digits[4:]
    elif digits.startswith("98") and len(digits) == 12:
        digits = digits[2:]
    if len(digits) == 10 and digits.startswith("9"):
        digits = "0" + digits
    return digits


def _request_phone(request: Request) -> str:
    try:
        payload = request.data or {}
    except Exception:  # noqa: BLE001 - malformed body fails later in the view
        return ""
    return normalize_throttle_phone(payload.get("phone", ""))


class _BasePhoneThrottle(SimpleRateThrottle):
    """Per-normalized-phone bucket shared across every client IP."""

    def get_cache_key(self, request: Request, view: APIView) -> str | None:
        if request.method != "POST":
            return None
        phone = _request_phone(request)
        if not phone:
            return None
        return self.cache_format % {"scope": self.scope, "ident": phone}


class _BaseIPThrottle(SimpleRateThrottle):
    """Per-IP bucket so rotating phone numbers cannot evade the limit."""

    def get_cache_key(self, request: Request, view: APIView) -> str | None:
        if request.method != "POST":
            return None
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }


class OTPRequestThrottle(_BasePhoneThrottle):
    scope = "otp_request"


class OTPRequestIPThrottle(_BaseIPThrottle):
    scope = "otp_request_ip"


class OTPVerifyThrottle(_BasePhoneThrottle):
    scope = "otp_verify"


class OTPVerifyIPThrottle(_BaseIPThrottle):
    scope = "otp_verify_ip"


class StaffLoginThrottle(_BasePhoneThrottle):
    scope = "staff_login"


class StaffLoginIPThrottle(_BaseIPThrottle):
    scope = "staff_login_ip"