"""Redis Pub/Sub helpers for the real-time kitchen and order-tracking streams.

The HTTP layer only formats Server-Sent Events; all payload construction and
Redis access lives here so the polling endpoints and the streaming endpoints
always describe an order with the same fields.
"""

from __future__ import annotations

import json
import logging
import time
import uuid
from collections.abc import Iterator
from typing import Any

from django.conf import settings
from django.http import StreamingHttpResponse
from django.utils import timezone
from redis.exceptions import RedisError

from common.exceptions import BusinessException
from common.redis_client import get_redis

from .models import Order

logger = logging.getLogger(__name__)

POS_CHANNEL = "fastfood:sse:pos"
ORDER_CHANNEL_PREFIX = "fastfood:sse:order:"
CONNECTION_KEY_PREFIX = "fastfood:sse:connections:"
KEEPALIVE_SECONDS = 15
POLL_TIMEOUT_SECONDS = 1.0
DEFAULT_MAX_DURATION_SECONDS = 300
DEFAULT_MAX_CONNECTIONS_PER_USER = 5
DEFAULT_CONNECTION_TTL_SECONDS = 360


class SSEConnectionLimitExceeded(BusinessException):
    """A user already holds the maximum number of concurrent SSE streams."""

    default_code = "SSE_CONNECTION_LIMIT"
    default_message = "تعداد اتصال‌های هم‌زمان شما بیش از حد مجاز است."
    status_code = 429


def _max_duration_seconds() -> int:
    return int(
        getattr(
            settings,
            "SSE_MAX_DURATION_SECONDS",
            DEFAULT_MAX_DURATION_SECONDS,
        )
    )


def acquire_sse_connection(connection_key: str) -> str | None:
    """Reserve one concurrent stream slot for ``connection_key``.

    A Redis sorted set of live connection tokens provides TTL cleanup: tokens
    whose score (expiry epoch) has passed are dropped on every acquire. When
    Redis is unreachable the guard fails open — the stream itself will fail
    to subscribe anyway, and a broken cache must not take the kitchen down.
    """
    limit = int(
        getattr(
            settings,
            "SSE_MAX_CONNECTIONS_PER_USER",
            DEFAULT_MAX_CONNECTIONS_PER_USER,
        )
    )
    ttl = int(
        getattr(
            settings,
            "SSE_CONNECTION_TTL_SECONDS",
            DEFAULT_CONNECTION_TTL_SECONDS,
        )
    )
    redis_key = f"{CONNECTION_KEY_PREFIX}{connection_key}"
    now = time.time()
    try:
        redis = get_redis()
        redis.zremrangebyscore(redis_key, 0, now)
        if redis.zcard(redis_key) >= limit:
            raise SSEConnectionLimitExceeded()
        token = uuid.uuid4().hex
        redis.zadd(redis_key, {token: now + ttl})
        redis.expire(redis_key, ttl)
        return f"{redis_key}|{token}"
    except SSEConnectionLimitExceeded:
        raise
    except (RedisError, OSError, ValueError):
        logger.warning(
            "Could not reserve SSE slot for %s; continuing without guard.",
            connection_key,
            exc_info=True,
        )
        return None


def release_sse_connection(handle: str | None) -> None:
    """Release a slot reserved by :func:`acquire_sse_connection`."""
    if not handle:
        return
    try:
        redis_key, token = handle.rsplit("|", 1)
        get_redis().zrem(redis_key, token)
    except (RedisError, OSError, ValueError):
        logger.debug("Could not release SSE slot %s.", handle, exc_info=True)


def order_channel(order_id: int) -> str:
    """Return the per-order tracking channel name."""
    return f"{ORDER_CHANNEL_PREFIX}{order_id}"


def build_order_event(
    order: Order,
    event_type: str,
    *,
    timestamp: Any = None,
) -> dict[str, Any]:
    """Build the JSON-serializable payload shared by both SSE channels."""
    return {
        "event_type": event_type,
        "order_id": order.pk,
        "daily_number": order.daily_number,
        "status": order.status,
        "payment_status": order.payment_status,
        "expected_ready_at": (
            order.expected_ready_at.isoformat()
            if order.expected_ready_at
            else None
        ),
        "cancellation_requested": order.cancellation_requested,
        "timestamp": (timestamp or timezone.now()).isoformat(),
    }


def publish_order_event(order: Order, event_type: str) -> None:
    """
    Publish an order event to the kitchen and per-order channels.

    Redis outages must never break an order transition, so this is best-effort:
    the polling endpoints remain the fallback when no subscriber is reachable.
    """
    payload = json.dumps(build_order_event(order, event_type))
    try:
        redis = get_redis()
        redis.publish(POS_CHANNEL, payload)
        redis.publish(order_channel(order.pk), payload)
    except (RedisError, OSError, ValueError):
        logger.warning(
            "Could not publish SSE event %s for order %s.",
            event_type,
            order.pk,
            exc_info=True,
        )


def publish_notification_event(notification: Any) -> None:
    """Publish a customer notification to that order's tracking channel."""
    if notification.order_id is None:
        return

    payload = json.dumps(
        {
            "event_type": "notification.created",
            "notification_id": notification.pk,
            "kind": notification.kind,
            "title": notification.title,
            "message": notification.message,
            "order_id": notification.order_id,
            "is_read": notification.is_read,
            "created_at": notification.created_at.isoformat(),
            "timestamp": timezone.now().isoformat(),
        }
    )
    try:
        get_redis().publish(order_channel(notification.order_id), payload)
    except (RedisError, OSError, ValueError):
        logger.warning(
            "Could not publish notification %s for order %s.",
            notification.pk,
            notification.order_id,
            exc_info=True,
        )


def make_sse_response(
    channels: list[str], connection_key: str | None = None
) -> StreamingHttpResponse:
    """Build the standard no-cache SSE response for the given channels.

    When ``connection_key`` is provided, one concurrent-stream slot is
    reserved for that user and released when the generator closes. Exceeding
    the per-user limit raises ``SSEConnectionLimitExceeded`` (HTTP 429).
    """
    handle = (
        acquire_sse_connection(connection_key)
        if connection_key is not None
        else None
    )
    response = StreamingHttpResponse(
        event_stream(channels, connection_handle=handle),
        content_type="text/event-stream",
    )
    response["Cache-Control"] = "no-cache"
    response["X-Accel-Buffering"] = "no"
    return response


def event_stream(
    channels: list[str], connection_handle: str | None = None
) -> Iterator[str]:
    """
    Yield SSE frames for the given Redis channels.

    The stream lifetime is bounded by ``SSE_MAX_DURATION_SECONDS`` so a client
    that never disconnects cannot pin a Gunicorn thread forever; the browser
    ``EventSource`` reconnects automatically on close. A comment frame is
    emitted every ``KEEPALIVE_SECONDS`` so reverse proxies do not close an
    idle connection. The pub/sub connection and any reserved connection slot
    are always released in the ``finally`` block.
    """
    try:
        pubsub = get_redis().pubsub()
        pubsub.subscribe(*channels)
        # Flush headers immediately so EventSource fires `open` without
        # waiting for the first keepalive frame.
        yield ": connected\n\n"
    except (RedisError, OSError, ValueError):
        logger.warning("Could not subscribe to SSE channels %s.", channels, exc_info=True)
        release_sse_connection(connection_handle)
        yield ": error\n\n"
        return

    deadline = time.monotonic() + _max_duration_seconds()
    try:
        last_ping = time.monotonic()
        while True:
            if time.monotonic() >= deadline:
                # Closing lets EventSource reconnect with a fresh slot.
                yield ": reconnect\n\n"
                return

            message = pubsub.get_message(
                ignore_subscribe_messages=True,
                timeout=POLL_TIMEOUT_SECONDS,
            )
            if message is not None:
                data = message.get("data")
                if isinstance(data, bytes):
                    data = data.decode("utf-8")
                if data:
                    event_type = _extract_event_type(data)
                    yield f"event: {event_type}\ndata: {data}\n\n"
                    last_ping = time.monotonic()

            if time.monotonic() - last_ping >= KEEPALIVE_SECONDS:
                yield ": ping\n\n"
                last_ping = time.monotonic()
    finally:
        release_sse_connection(connection_handle)
        try:
            pubsub.unsubscribe(*channels)
            pubsub.close()
        except (RedisError, OSError, ValueError):
            logger.debug("Error while closing SSE pubsub.", exc_info=True)


def _extract_event_type(data: str) -> str:
    """Read the named SSE event from the payload, falling back to ``message``."""
    try:
        parsed = json.loads(data)
    except (TypeError, ValueError):
        return "message"
    if isinstance(parsed, dict) and parsed.get("event_type"):
        return str(parsed["event_type"])
    return "message"
