from __future__ import annotations

from functools import lru_cache

import redis
from django.conf import settings


@lru_cache(maxsize=1)
def get_redis() -> redis.Redis:
    """Return a shared Redis client using the same URL as the cache backend."""
    return redis.from_url(
        settings.REDIS_URL,
        decode_responses=True,
        # Keep every Redis call bounded: a hung server must never pin a
        # Gunicorn worker thread (or a Celery worker) indefinitely.
        socket_timeout=getattr(settings, "REDIS_SOCKET_TIMEOUT", 2.0),
        socket_connect_timeout=getattr(
            settings, "REDIS_SOCKET_CONNECT_TIMEOUT", 2.0
        ),
        retry_on_timeout=True,
    )