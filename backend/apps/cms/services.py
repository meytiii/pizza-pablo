from __future__ import annotations

import logging
from io import BytesIO
from pathlib import Path
from typing import TYPE_CHECKING, Any

from django.core.cache import cache
from django.core.files.base import ContentFile
from django.db import transaction
from PIL import Image

from common.audit import field_diff, record_audit_log
from common.cache import make_cache_key

from .constants import ALLOWED_SITE_SECTION_KEYS
from .exceptions import InvalidSiteSectionKeyError
from .models import MediaAsset, RestaurantSettings, SiteSection
from .selectors import (
    ALL_SITE_SECTIONS_CACHE_KEY,
    SETTINGS_CACHE_KEY,
    _site_section_cache_key,
)

if TYPE_CHECKING:
    from apps.accounts.models import Customer

logger = logging.getLogger(__name__)

_WEBP_QUALITY = 85


# ---------------------------------------------------------------------------
# RestaurantSettings
# ---------------------------------------------------------------------------
_EDITABLE_SETTINGS_FIELDS: frozenset[str] = frozenset(
    {
        "open_time",
        "close_time",
        "is_temporarily_closed",
        "in_zone_delivery_fee",
        "out_zone_delivery_fee",
        "min_delivery_order_amount",
        "packaging_fee",
        "prep_time_buffer_minutes",
        "support_phone",
        "subscription_min_orders",
    }
)


def _json_safe(value: Any) -> Any:
    """Coerce ``time``/``date`` values so JSONField accepts them."""
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


@transaction.atomic
def update_restaurant_settings(
    *,
    data: dict[str, Any],
    actor: "Customer | None" = None,
    ip_address: str | None = None,
) -> RestaurantSettings:
    """Update the singleton settings; validate then persist."""
    if not data:
        # Never assume the seeded row exists (old databases, manual restores).
        instance, _ = RestaurantSettings.objects.get_or_create(pk=1)
        return instance

    for field in data:
        if field not in _EDITABLE_SETTINGS_FIELDS:
            raise InvalidSiteSectionKeyError(
                message=f"فیلد قابل ویرایش نیست: {field}",
                details={field: "این فیلد قابل ویرایش نیست."},
            )

    RestaurantSettings.objects.get_or_create(pk=1)
    instance = RestaurantSettings.objects.select_for_update().get(pk=1)

    changes: dict[str, Any] = {}
    for field, value in data.items():
        old_value = getattr(instance, field)
        if old_value != value:
            changes[field] = {
                "old": _json_safe(old_value),
                "new": _json_safe(value),
            }
        setattr(instance, field, value)

    if instance.open_time == instance.close_time:
        raise InvalidSiteSectionKeyError(
            message="زمان باز و بسته شدن نمی‌تواند یکسان باشد.",
            details={"close_time": "زمان بسته شدن نباید با زمان باز شدن برابر باشد."},
        )

    update_fields = list(data.keys())
    if "updated_at" not in update_fields:
        update_fields.append("updated_at")
    instance.save(update_fields=update_fields)

    if changes:
        record_audit_log(
            actor=actor,
            action="SETTINGS_UPDATED",
            target_type="RestaurantSettings",
            target_id=instance.pk,
            summary=(
                "به‌روزرسانی تنظیمات رستوران "
                f"({', '.join(sorted(changes))})"
            ),
            changes=changes,
            ip_address=ip_address,
        )

    transaction.on_commit(lambda: cache.delete(SETTINGS_CACHE_KEY))
    return instance


# ---------------------------------------------------------------------------
# SiteSection
# ---------------------------------------------------------------------------
@transaction.atomic
def upsert_site_section(*, key: str, content: dict[str, Any]) -> SiteSection:
    """Create or replace a CMS section, then invalidate its caches."""
    if key not in ALLOWED_SITE_SECTION_KEYS:
        raise InvalidSiteSectionKeyError(
            message=f"کلید بخش نامعتبر است: {key}",
            details={"key": f"'{key}' مجاز نیست."},
        )

    section, _ = SiteSection.objects.update_or_create(
        key=key,
        defaults={"content": content},
    )

    transaction.on_commit(lambda: cache.delete(_site_section_cache_key(key)))
    transaction.on_commit(lambda: cache.delete(ALL_SITE_SECTIONS_CACHE_KEY))
    return section


# ---------------------------------------------------------------------------
# MediaAsset
# ---------------------------------------------------------------------------
def _convert_to_webp(image_field: Any, quality: int = _WEBP_QUALITY) -> ContentFile:
    """Return a ContentFile holding the WebP version of an ImageField file."""
    image_field.open()
    try:
        image = Image.open(image_field)
        if image.mode not in ("RGB", "RGBA"):
            image = image.convert("RGBA")

        buffer = BytesIO()
        image.save(buffer, format="WEBP", quality=quality)
        buffer.seek(0)

        original_name = Path(image_field.name).name
        webp_name = f"{Path(original_name).stem}.webp"
        return ContentFile(buffer.getvalue(), name=webp_name)
    finally:
        image_field.close()


_MEDIA_ASSET_AUDIT_FIELDS: tuple[str, ...] = ("title", "alt_text")


@transaction.atomic
def create_media_asset(
    *,
    kind: str,
    file: Any,
    title: str = "",
    alt_text: str = "",
    actor: "Customer | None" = None,
    ip_address: str | None = None,
) -> MediaAsset:
    """Create a MediaAsset, generate the WebP version and audit the upload."""
    asset = MediaAsset(kind=kind, title=title, alt_text=alt_text)
    asset.file = file
    asset.save()

    try:
        webp_content = _convert_to_webp(asset.file)
        asset.webp_file.save(webp_content.name, webp_content, save=False)
        asset.save(update_fields=["webp_file", "updated_at"])
    except Exception:  # noqa: BLE001 - conversion is best-effort
        logger.warning(
            "WebP conversion failed for media asset %s; original file kept.",
            asset.pk,
            exc_info=True,
        )

    record_audit_log(
        actor=actor,
        action="MEDIA_ASSET_CREATED",
        target_type="MediaAsset",
        target_id=asset.pk,
        summary=f"بارگذاری رسانه «{asset.title or asset.file.name}» ({kind})",
        changes={
            "kind": asset.kind,
            "title": asset.title,
            "alt_text": asset.alt_text,
            "file": asset.file.name,
        },
        ip_address=ip_address,
    )
    return asset


@transaction.atomic
def soft_delete_media_asset(
    *,
    asset_id: int,
    actor: "Customer | None" = None,
    ip_address: str | None = None,
) -> None:
    """Soft-delete a MediaAsset (idempotent) and audit the mutation."""
    asset = (
        MediaAsset.objects.select_for_update().filter(pk=asset_id).first()
    )
    if asset is None:
        return

    asset.soft_delete()
    record_audit_log(
        actor=actor,
        action="MEDIA_ASSET_DELETED",
        target_type="MediaAsset",
        target_id=asset.pk,
        summary=f"حذف رسانه «{asset.title or asset.file.name}»",
        changes={"deleted": {"old": False, "new": True}},
        ip_address=ip_address,
    )


@transaction.atomic
def update_media_asset(
    *,
    asset_id: int,
    data: dict[str, Any],
    actor: "Customer | None" = None,
    ip_address: str | None = None,
) -> MediaAsset:
    from common.exceptions import NotFoundError

    try:
        asset = MediaAsset.objects.select_for_update().get(pk=asset_id)
    except MediaAsset.DoesNotExist:
        raise NotFoundError(
            message="رسانه یافت نشد.",
            code="MEDIA_ASSET_NOT_FOUND",
        )

    changes = field_diff(asset, data, _MEDIA_ASSET_AUDIT_FIELDS)

    for field, value in data.items():
        if field in _MEDIA_ASSET_AUDIT_FIELDS:
            setattr(asset, field, value)

    if changes:
        asset.save(update_fields=list(changes.keys()) + ["updated_at"])
        record_audit_log(
            actor=actor,
            action="MEDIA_ASSET_UPDATED",
            target_type="MediaAsset",
            target_id=asset.pk,
            summary=(
                f"به‌روزرسانی رسانه «{asset.title or asset.file.name}» "
                f"({', '.join(sorted(changes))})"
            ),
            changes=changes,
            ip_address=ip_address,
        )
    return asset