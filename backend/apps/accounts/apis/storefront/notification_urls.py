from __future__ import annotations

from django.urls import path

from .views import (
    NotificationListView,
    NotificationReadAllView,
    NotificationReadView,
    NotificationUnreadCountView,
)

urlpatterns = [
    path("", NotificationListView.as_view(), name="storefront-notifications"),
    path(
        "unread-count/",
        NotificationUnreadCountView.as_view(),
        name="storefront-notifications-unread-count",
    ),
    path(
        "read-all/",
        NotificationReadAllView.as_view(),
        name="storefront-notifications-read-all",
    ),
    path(
        "<int:pk>/read/",
        NotificationReadView.as_view(),
        name="storefront-notification-read",
    ),
]
