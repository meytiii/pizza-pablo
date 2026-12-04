from __future__ import annotations

from django.http import HttpRequest, JsonResponse
from django.urls import include, path


def backoffice_root(request: HttpRequest) -> JsonResponse:
    return JsonResponse(
        {"success": True, "data": {"message": "Backoffice API placeholder"}}
    )


urlpatterns = [
    path("", backoffice_root, name="backoffice-root"),
    path("cms/", include("apps.cms.apis.backoffice.urls")),
    path("catalog/", include("apps.catalog.apis.backoffice.urls")),
    path("orders/", include("apps.orders.apis.backoffice.urls")),
    path("expenses/", include("apps.orders.apis.backoffice.expense_urls")),
    path("shifts/", include("apps.orders.apis.backoffice.shifts_urls")),
    path(
        "promo-codes/",
        include("apps.orders.apis.backoffice.promo_urls"),
    ),
    path(
        "analytics/",
        include("apps.orders.apis.backoffice.analytics_urls"),
    ),
    path(
        "reports/",
        include("apps.orders.apis.backoffice.report_urls"),
    ),
    # Accounts owns /auth/..., /crm/customers/... and /customers/... itself.
    path("", include("apps.accounts.apis.backoffice.urls")),
    path(
        "",
        include("apps.accounts.apis.backoffice.reward_urls"),
    ),
    # Payments exposes /orders/<order_id>/payments/ (nested under orders).
    path("", include("apps.payments.apis.backoffice.urls")),
]