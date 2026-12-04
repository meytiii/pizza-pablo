from __future__ import annotations

from django.urls import path

from .views import (
    DailyReconciliationView,
    ExpensesCsvExportView,
    OrdersCsvExportView,
    ProfitLossSeriesView,
    ProfitLossView,
)

urlpatterns = [
    path(
        "daily-reconciliation/",
        DailyReconciliationView.as_view(),
        name="backoffice-reports-daily-reconciliation",
    ),
    path(
        "profit-loss/series/",
        ProfitLossSeriesView.as_view(),
        name="backoffice-reports-profit-loss-series",
    ),
    path(
        "profit-loss/",
        ProfitLossView.as_view(),
        name="backoffice-reports-profit-loss",
    ),
    path(
        "export/orders.csv",
        OrdersCsvExportView.as_view(),
        name="backoffice-reports-export-orders",
    ),
    path(
        "export/expenses.csv",
        ExpensesCsvExportView.as_view(),
        name="backoffice-reports-export-expenses",
    ),
]
