from __future__ import annotations

from django.urls import path

from .staff_views import (
    AuditLogListView,
    ChangePasswordView,
    StaffDetailView,
    StaffListCreateView,
    StaffPasswordResetView,
)
from .views import (
    CustomerDetailView,
    CustomerIssueSubscriptionView,
    CustomerListView,
    LegacyCustomerListView,
    CustomerNoteDetailView,
    CustomerNoteListCreateView,
    CustomerRewardListView,
    StaffLoginView,
    StaffLogoutView,
    StaffMeView,
    backoffice_csrf_view,
)

urlpatterns = [
    # Auth
    path("auth/csrf/", backoffice_csrf_view, name="backoffice-auth-csrf"),
    path("auth/login/", StaffLoginView.as_view(), name="backoffice-auth-login"),
    path("auth/logout/", StaffLogoutView.as_view(), name="backoffice-auth-logout"),
    path("auth/me/", StaffMeView.as_view(), name="backoffice-auth-me"),
    path(
        "auth/change-password/",
        ChangePasswordView.as_view(),
        name="backoffice-auth-change-password",
    ),

    # Staff management (manager only)
    path("staff/", StaffListCreateView.as_view(), name="backoffice-staff"),
    path(
        "staff/<int:pk>/",
        StaffDetailView.as_view(),
        name="backoffice-staff-detail",
    ),
    path(
        "staff/<int:pk>/reset-password/",
        StaffPasswordResetView.as_view(),
        name="backoffice-staff-reset-password",
    ),

    # Audit trail (manager only)
    path(
        "audit-logs/",
        AuditLogListView.as_view(),
        name="backoffice-audit-logs",
    ),

    # CRM (mounted at /api/v1/backoffice/ — see config/api_urls_backoffice.py)
    path(
        "crm/customers/",
        LegacyCustomerListView.as_view(),
        name="backoffice-customers",
    ),
    path(
        "crm/customers/<int:pk>/",
        CustomerDetailView.as_view(),
        name="backoffice-customer-detail",
    ),
    path(
        "crm/customers/<int:pk>/notes/",
        CustomerNoteListCreateView.as_view(),
        name="backoffice-customer-notes",
    ),
    path(
        "crm/customers/<int:pk>/notes/<int:note_id>/",
        CustomerNoteDetailView.as_view(),
        name="backoffice-customer-note-detail",
    ),
    # Canonical CRM paths requested by the rewards feature. ``crm/customers/``
    # above is kept for the existing frontend and both point at the same views.
    path(
        "customers/",
        CustomerListView.as_view(),
        name="backoffice-customers-canonical",
    ),
    path(
        "customers/<int:pk>/issue-subscription/",
        CustomerIssueSubscriptionView.as_view(),
        name="backoffice-customer-issue-subscription",
    ),
    path(
        "customers/<int:pk>/rewards/",
        CustomerRewardListView.as_view(),
        name="backoffice-customer-rewards",
    ),
]