from __future__ import annotations

import ipaddress
from datetime import date, datetime, time
from decimal import Decimal
from typing import Any, Iterable, Mapping
from uuid import UUID

from django.http import HttpRequest

from apps.accounts.models import AuditLog


def get_client_ip(request: HttpRequest) -> str | None:
    """Return the originating IP, honouring a reverse proxy's X-Forwarded-For."""
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    candidates: list[str] = []
    if forwarded:
        candidates.append(forwarded.split(",")[0].strip())
    candidates.append(request.META.get("REMOTE_ADDR") or "")

    for candidate in candidates:
        if not candidate:
            continue
        try:
            return str(ipaddress.ip_address(candidate))
        except ValueError:
            continue
    return None


def _json_safe(value: Any) -> Any:
    """Recursively convert values that ``json.dumps`` cannot encode."""
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, dict):
        return {str(key): _json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [_json_safe(item) for item in value]
    return str(value)


def field_diff(
    instance: Any,
    data: Mapping[str, Any],
    fields: Iterable[str],
) -> dict[str, Any]:
    """Build the ``{field: {"old": ..., "new": ...}}`` audit payload."""
    changes: dict[str, Any] = {}
    for field in fields:
        if field in data and getattr(instance, field) != data[field]:
            changes[field] = {"old": getattr(instance, field), "new": data[field]}
    return changes


def record_audit_log(
    *,
    actor: Any,
    action: str,
    target_type: str,
    target_id: Any,
    summary: str,
    changes: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    """Persist one audit entry for a sensitive Backoffice operation.

    ``actor`` may be ``None`` for system-triggered actions; the phone snapshot
    keeps the entry readable even if the account is later removed.
    """
    return AuditLog.objects.create(
        actor=actor if getattr(actor, "pk", None) else None,
        actor_phone_snapshot=getattr(actor, "phone", "") or "",
        action=action,
        target_type=target_type,
        target_id=str(target_id),
        summary=summary[:255],
        changes=_json_safe(changes or {}),
        ip_address=ip_address,
    )
