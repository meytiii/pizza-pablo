"""Shared validation for image uploads (catalog and CMS).

Django's ``ImageField`` already opens the file with Pillow, but it accepts
every format Pillow supports (BMP, TIFF, GIF, ...). These validators add an
explicit allow-list of extensions/MIME types, a hard size cap and a second
Pillow ``verify()`` pass so a mislabelled or crafted file is rejected before
it reaches storage.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from PIL import Image
from rest_framework import serializers

MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024

ALLOWED_IMAGE_EXTENSIONS: frozenset[str] = frozenset(
    {".jpg", ".jpeg", ".png", ".webp"}
)
ALLOWED_IMAGE_CONTENT_TYPES: frozenset[str] = frozenset(
    {"image/jpeg", "image/jpg", "image/png", "image/webp"}
)
_ALLOWED_PIL_FORMATS: frozenset[str] = frozenset({"JPEG", "PNG", "WEBP"})

SIZE_ERROR = "حجم فایل نباید بیش از ۱۰ مگابایت باشد."
EXTENSION_ERROR = "فرمت فایل مجاز نیست. فقط JPG، PNG یا WebP پذیرفته می‌شود."
CONTENT_TYPE_ERROR = "نوع محتوای فایل باید تصویر (JPEG/PNG/WebP) باشد."
INVALID_IMAGE_ERROR = "فایل آپلودشده یک تصویر معتبر نیست."


def validate_image_upload(value: Any) -> Any:
    """Validate size, extension, MIME type and image integrity.

    Raises ``rest_framework.serializers.ValidationError`` with a Persian
    message so the standard error envelope is preserved. The file pointer is
    always reset to the beginning before returning.
    """
    if value.size > MAX_IMAGE_SIZE_BYTES:
        raise serializers.ValidationError(SIZE_ERROR)

    name = str(getattr(value, "name", "") or "")
    extension = Path(name).suffix.lower()
    if extension not in ALLOWED_IMAGE_EXTENSIONS:
        raise serializers.ValidationError(EXTENSION_ERROR)

    content_type = getattr(value, "content_type", None)
    if content_type and content_type not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise serializers.ValidationError(CONTENT_TYPE_ERROR)

    try:
        value.seek(0)
        with Image.open(value) as image:
            image_format = image.format
            image.verify()
    except Exception as exc:  # noqa: BLE001 - any decode failure is invalid
        raise serializers.ValidationError(INVALID_IMAGE_ERROR) from exc
    finally:
        value.seek(0)

    if image_format not in _ALLOWED_PIL_FORMATS:
        raise serializers.ValidationError(EXTENSION_ERROR)

    return value
