from __future__ import annotations

from django.urls import path

from .views import ExpenseDetailView, ExpenseListCreateView

urlpatterns = [
    path("", ExpenseListCreateView.as_view(), name="backoffice-expenses"),
    path(
        "<int:pk>/",
        ExpenseDetailView.as_view(),
        name="backoffice-expense-detail",
    ),
]
