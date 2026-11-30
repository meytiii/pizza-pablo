from __future__ import annotations

from django.urls import path

from .reward_views import CustomerRewardListView

urlpatterns = [
    path("", CustomerRewardListView.as_view(), name="storefront-rewards"),
]
