from __future__ import annotations

from django.urls import path

from .reward_views import (
    CustomerRewardRevokeView,
    RewardAssignView,
    RewardTemplateDetailView,
    RewardTemplateListCreateView,
)

urlpatterns = [
    path(
        "reward-templates/",
        RewardTemplateListCreateView.as_view(),
        name="backoffice-reward-templates",
    ),
    path(
        "reward-templates/<int:pk>/",
        RewardTemplateDetailView.as_view(),
        name="backoffice-reward-template-detail",
    ),
    path(
        "rewards/assign/",
        RewardAssignView.as_view(),
        name="backoffice-rewards-assign",
    ),
    path(
        "customer-rewards/<int:pk>/revoke/",
        CustomerRewardRevokeView.as_view(),
        name="backoffice-customer-reward-revoke",
    ),
]
