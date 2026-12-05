from __future__ import annotations

import logging
import re
from typing import Any

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

from common.exceptions import BusinessException

logger = logging.getLogger(__name__)

#: Matches Arabic/Persian letters so a Persian validation message can be
#: preferred over DRF's English defaults (e.g. "This field is required.").
_PERSIAN_LETTER_RE = re.compile(r"[\u0600-\u06FF]")


def _error_response(
    *,
    code: str,
    message: str,
    details: Any,
    status_code: int,
) -> Response:
    return Response(
        {
            "success": False,
            "error": {
                "code": code,
                "message": message,
                "details": details,
            },
        },
        status=status_code,
    )


def _collect_errors(
    value: Any, key: str, flattened: dict[str, list[str]]
) -> None:
    """Flatten one DRF error node into ``{key: [messages]}``."""
    if isinstance(value, dict):
        for child_key, child_value in value.items():
            child_path = f"{key}.{child_key}" if key else str(child_key)
            _collect_errors(child_value, child_path, flattened)
    elif isinstance(value, list):
        for item in value:
            if isinstance(item, dict):
                # e.g. ``{"items": [{"product_id": ["invalid"]}]}``
                for child_key, child_value in item.items():
                    child_path = f"{key}.{child_key}" if key else str(child_key)
                    _collect_errors(child_value, child_path, flattened)
            else:
                flattened.setdefault(key, []).append(str(item))
    else:
        flattened.setdefault(key, []).append(str(value))


def _flatten_validation_details(detail: Any) -> dict[str, list[str]]:
    """Return field-keyed errors whose every value is a ``list[str]``."""
    flattened: dict[str, list[str]] = {}
    if isinstance(detail, dict):
        for field, messages in detail.items():
            _collect_errors(messages, str(field), flattened)
    else:
        _collect_errors(detail, "non_field_errors", flattened)
    return flattened


def _first_persian_message(flattened: dict[str, list[str]]) -> str | None:
    for messages in flattened.values():
        for message in messages:
            if _PERSIAN_LETTER_RE.search(message):
                return message
    return None


def custom_exception_handler(exc: Exception, context: dict[str, Any]) -> Response:
    if isinstance(exc, BusinessException):
        return _error_response(
            code=exc.code,
            message=exc.message,
            details=exc.details,
            status_code=exc.status_code,
        )

    if isinstance(exc, DjangoValidationError):
        details = getattr(exc, "message_dict", None)
        if details is None:
            details = list(exc.messages)
        return _error_response(
            code="VALIDATION_ERROR",
            message="داده‌های ورودی نامعتبر است.",
            details=details,
            status_code=422,
        )

    if isinstance(exc, DRFValidationError):
        details = _flatten_validation_details(exc.detail)
        return _error_response(
            code=getattr(exc, "default_code", "invalid").upper(),
            message=_first_persian_message(details) or "درخواست نامعتبر است.",
            details=details,
            status_code=400,
        )

    response = drf_exception_handler(exc, context)
    if response is not None:
        code = getattr(exc, "default_code", "API_ERROR").upper()
        return _error_response(
            code=code,
            message="درخواست نامعتبر است.",
            details=response.data,
            status_code=response.status_code,
        )

    logger.exception("Unhandled exception", exc_info=exc)
    return _error_response(
        code="INTERNAL_ERROR",
        message="خطای داخلی سرور رخ داده است.",
        details=None,
        status_code=500,
    )