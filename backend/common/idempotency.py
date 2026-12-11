from __future__ import annotations

import hashlib
import json
import logging
import uuid
from typing import Any

from django.conf import settings
from redis.exceptions import RedisError

from common.exceptions import ConflictError, ValidationError
from common.redis_client import get_redis

logger = logging.getLogger(__name__)

IDEMPOTENCY_HEADER = "Idempotency-Key"
MAX_KEY_LENGTH = 128
KEY_PREFIX = "fastfood:idempotency"
TTL_SECONDS = 24 * 60 * 60

_STATE_IN_PROGRESS = "in_progress"
_STATE_DONE = "done"


def _hash_payload(payload: Any) -> str:
    serialized = json.dumps(
        payload, sort_keys=True, default=str, ensure_ascii=True
    )
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


class IdempotencyGuard:
    """Optional ``Idempotency-Key`` support for order-creating endpoints.

    A request is scoped by ``(actor_id, endpoint, key)``. The first request
    reserves the key, stores the serialized 201 body, and later replays return
    that exact body. A replay with a different payload is a 409. When the
    header is absent (``begin`` returns ``None``) callers keep their original
    behaviour unchanged.
    """

    def __init__(
        self,
        *,
        actor_id: int,
        endpoint: str,
        key: str,
        payload: Any,
    ) -> None:
        self.actor_id = actor_id
        self.endpoint = endpoint
        self.key = key
        self.payload_hash = _hash_payload(payload)
        self.owner = uuid.uuid4().hex
        key_hash = hashlib.sha256(key.encode("utf-8")).hexdigest()
        self.redis_key = f"{KEY_PREFIX}:{endpoint}:{actor_id}:{key_hash}"
        self.cached_body: dict[str, Any] | None = None

    @classmethod
    def begin(
        cls, request: Any, *, endpoint: str
    ) -> IdempotencyGuard | None:
        """Return a guard when the request carries an ``Idempotency-Key``."""
        raw_key = (request.headers.get(IDEMPOTENCY_HEADER) or "").strip()
        if not raw_key:
            return None
        if len(raw_key) > MAX_KEY_LENGTH:
            raise ValidationError(
                message="طول Idempotency-Key بیش از حد مجاز است.",
                code="IDEMPOTENCY_KEY_TOO_LONG",
                details={"max_length": MAX_KEY_LENGTH},
            )

        guard = cls(
            actor_id=request.user.pk,
            endpoint=endpoint,
            key=raw_key,
            payload=request.data,
        )
        guard.cached_body = guard._reserve()
        return guard

    def _conflict(self, message: str) -> ConflictError:
        return ConflictError(message=message, code="IDEMPOTENCY_CONFLICT")

    def _read_existing(self, raw: str) -> dict[str, Any] | None:
        try:
            record = json.loads(raw)
        except (TypeError, ValueError):
            # A corrupt value must not block order creation.
            return None

        if record.get("payload_hash") != self.payload_hash:
            raise self._conflict(
                "این Idempotency-Key قبلاً با داده‌های متفاوتی استفاده شده است."
            )
        if record.get("state") == _STATE_DONE:
            body = record.get("body")
            return body if isinstance(body, dict) else None
        raise self._conflict("درخواست مشابه در حال پردازش است؛ دوباره تلاش کنید.")

    def _reserve(self) -> dict[str, Any] | None:
        ttl = int(getattr(settings, "IDEMPOTENCY_TTL_SECONDS", TTL_SECONDS))
        try:
            redis = get_redis()
            raw = redis.get(self.redis_key)
            if raw:
                return self._read_existing(raw)

            reserved = redis.set(
                self.redis_key,
                json.dumps(
                    {
                        "state": _STATE_IN_PROGRESS,
                        "payload_hash": self.payload_hash,
                        "owner": self.owner,
                    }
                ),
                nx=True,
                ex=ttl,
            )
            if reserved:
                return None

            raw = redis.get(self.redis_key)
            if raw:
                return self._read_existing(raw)
            raise self._conflict(
                "درخواست مشابه در حال پردازش است؛ دوباره تلاش کنید."
            )
        except (RedisError, OSError, ValueError):
            logger.warning(
                "Idempotency store unavailable; proceeding without replay "
                "protection for %s.",
                self.endpoint,
                exc_info=True,
            )
            return None

    def store(self, body: dict[str, Any]) -> None:
        """Persist the serialized 201 response for later replays."""
        ttl = int(getattr(settings, "IDEMPOTENCY_TTL_SECONDS", TTL_SECONDS))
        try:
            get_redis().set(
                self.redis_key,
                json.dumps(
                    {
                        "state": _STATE_DONE,
                        "payload_hash": self.payload_hash,
                        "owner": self.owner,
                        "body": body,
                    }
                ),
                ex=ttl,
            )
        except (RedisError, OSError, ValueError):
            logger.warning(
                "Could not persist idempotency response for %s.",
                self.endpoint,
                exc_info=True,
            )

    def release(self) -> None:
        """Drop the in-progress reservation after a failed request."""
        try:
            redis = get_redis()
            raw = redis.get(self.redis_key)
            if not raw:
                return
            record = json.loads(raw)
            if record.get("owner") == self.owner:
                redis.delete(self.redis_key)
        except (RedisError, OSError, ValueError):
            logger.debug(
                "Could not release idempotency key for %s.",
                self.endpoint,
                exc_info=True,
            )
