from __future__ import annotations

from typing import Any

from drf_spectacular.contrib.rest_framework_simplejwt import SimpleJWTScheme
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication


class OptionalJWTAuthentication(JWTAuthentication):
    """
    JWT authentication that never rejects a request.

    Used by ``AllowAny`` endpoints that personalize when a valid token is
    present (for example the order-tracking SSE stream). An expired,
    tampered or blacklisted token is treated as an anonymous request instead
    of returning ``401``; the endpoint's own permission rule then decides
    whether anonymous access is acceptable.
    """

    def authenticate(self, request: Any) -> tuple[Any, Any] | None:
        try:
            return super().authenticate(request)
        except AuthenticationFailed:
            return None


class OptionalJWTAuthenticationScheme(SimpleJWTScheme):
    """Document the optional JWT scheme exactly like the standard one."""

    target_class = "common.authentication.OptionalJWTAuthentication"
