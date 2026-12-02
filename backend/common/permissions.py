from __future__ import annotations

from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.views import APIView


class IsStaffUser(BasePermission):
    """Allow access only to authenticated, active, non-blocked staff."""

    message = "دسترسی فقط برای کارکنان مجاز است."

    def has_permission(self, request: Request, view: APIView) -> bool:
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and getattr(user, "is_staff", False)
            and getattr(user, "is_active", False)
            and not getattr(user, "is_blocked", False)
        )


class IsActiveCustomer(BasePermission):
    """Allow only authenticated, active, non-blocked Storefront customers."""

    message = "حساب کاربری شما فعال نیست."

    def has_permission(self, request: Request, view: APIView) -> bool:
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and not getattr(user, "is_blocked", False)
        )