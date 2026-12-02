from __future__ import annotations

from rest_framework.permissions import SAFE_METHODS, BasePermission
from rest_framework.request import Request
from rest_framework.views import APIView

#: Keep in sync with ``Customer.StaffRole``. Kept as plain strings here so the
#: shared permission module never imports application models at startup.
STAFF_ROLE_KITCHEN = "KITCHEN"
STAFF_ROLE_CASHIER = "CASHIER"
STAFF_ROLE_MANAGER = "MANAGER"

_ROLE_RANK = {
    STAFF_ROLE_KITCHEN: 1,
    STAFF_ROLE_CASHIER: 2,
    STAFF_ROLE_MANAGER: 3,
}
_VALID_ROLES = frozenset(_ROLE_RANK)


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


def effective_staff_role(user: object) -> str | None:
    """Resolve the effective role; a superuser is always a manager."""
    if not getattr(user, "is_authenticated", False):
        return None
    if getattr(user, "is_superuser", False):
        return STAFF_ROLE_MANAGER
    role = getattr(user, "staff_role", None)
    if role not in _VALID_ROLES:
        # Fail closed: an unknown stored role gets the least privilege.
        return STAFF_ROLE_KITCHEN
    return role


class _HasStaffRole(IsStaffUser):
    """Base class for role-gated permissions (baseline staff checks included)."""

    minimum_role: str = STAFF_ROLE_MANAGER
    message = "شما دسترسی لازم برای این عملیات را ندارید."

    def has_permission(self, request: Request, view: APIView) -> bool:
        if not super().has_permission(request, view):
            return False
        role = effective_staff_role(request.user)
        return bool(role) and _ROLE_RANK[role] >= _ROLE_RANK[self.minimum_role]


class IsKitchenOrAbove(_HasStaffRole):
    minimum_role = STAFF_ROLE_KITCHEN


class IsCashierOrAbove(_HasStaffRole):
    minimum_role = STAFF_ROLE_CASHIER


class IsManagerOnly(_HasStaffRole):
    minimum_role = STAFF_ROLE_MANAGER


class IsManagerOrCashierReadOnly(IsStaffUser):
    """Cashier and above may read; only managers may write."""

    message = "شما دسترسی لازم برای این عملیات را ندارید."

    def has_permission(self, request: Request, view: APIView) -> bool:
        if not super().has_permission(request, view):
            return False
        role = effective_staff_role(request.user)
        if request.method in SAFE_METHODS:
            return bool(role) and _ROLE_RANK[role] >= _ROLE_RANK[STAFF_ROLE_CASHIER]
        return role == STAFF_ROLE_MANAGER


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