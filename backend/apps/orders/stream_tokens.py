"""Short-lived signed tokens for browser EventSource order tracking.

Native browser ``EventSource`` cannot attach an ``Authorization`` header, so
the frontend first obtains this token over an authenticated JWT request and
then opens the stream with ``?stream_token=...``. The token is bound to both
the customer and the order and expires quickly.
"""

from __future__ import annotations

from django.core.signing import BadSignature, SignatureExpired, TimestampSigner

#: Stream tokens are intentionally short-lived; opening a stream takes seconds.
STREAM_TOKEN_MAX_AGE_SECONDS = 300
_STREAM_TOKEN_SALT = "orders.order-tracking-stream"


def _signer() -> TimestampSigner:
    return TimestampSigner(salt=_STREAM_TOKEN_SALT)


def make_stream_token(*, customer_id: int, order_id: int) -> str:
    """Sign a token that grants read-only tracking access to one order."""
    return _signer().sign(f"{customer_id}:{order_id}")


def read_stream_token(
    token: str,
    *,
    order_id: int,
    max_age: int = STREAM_TOKEN_MAX_AGE_SECONDS,
) -> int | None:
    """
    Validate a stream token and return its customer id.

    Returns ``None`` for a missing, expired, tampered or order-mismatched
    token so the caller can fall back to the standard authentication error.
    """
    if not token:
        return None
    try:
        payload = _signer().unsign(token, max_age=max_age)
    except (BadSignature, SignatureExpired):
        return None

    try:
        customer_raw, order_raw = payload.split(":", 1)
        customer_id = int(customer_raw)
        token_order_id = int(order_raw)
    except (TypeError, ValueError):
        return None

    if token_order_id != order_id:
        return None
    return customer_id
