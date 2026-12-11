from __future__ import annotations


def mask_phone(phone: str) -> str:
    """Mask the middle digits of a phone number for safe log output.

    ``09123456789`` becomes ``0912***6789``. Values too short to mask are
    fully redacted so a partial PII leak never slips through.
    """
    value = (phone or "").strip()
    if len(value) < 8:
        return "***"
    return f"{value[:4]}***{value[-4:]}"
