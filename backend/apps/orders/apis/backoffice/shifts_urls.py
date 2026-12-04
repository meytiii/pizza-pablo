from __future__ import annotations

from django.urls import path

from .views import (
    ShiftCloseView,
    ShiftCurrentView,
    ShiftDetailView,
    ShiftListView,
    ShiftOpenView,
)

urlpatterns = [
    path("", ShiftListView.as_view(), name="backoffice-shifts"),
    path("open/", ShiftOpenView.as_view(), name="backoffice-shifts-open"),
    path(
        "current/",
        ShiftCurrentView.as_view(),
        name="backoffice-shifts-current",
    ),
    path("close/", ShiftCloseView.as_view(), name="backoffice-shifts-close"),
    path(
        "<int:pk>/",
        ShiftDetailView.as_view(),
        name="backoffice-shift-detail",
    ),
]
