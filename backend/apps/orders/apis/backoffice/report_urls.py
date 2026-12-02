from __future__ import annotations

from django.urls import path

from .views import DailyReconciliationView

urlpatterns = [
    path(
        "daily-reconciliation/",
        DailyReconciliationView.as_view(),
        name="backoffice-reports-daily-reconciliation",
    ),
]
