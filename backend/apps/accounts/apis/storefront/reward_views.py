from __future__ import annotations

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.request import Request
from rest_framework.response import Response

from apps.accounts import selectors
from common.serializers import ErrorEnvelopeSerializer
from common.views import StorefrontAPIView

from .serializers import (
    CustomerRewardStorefrontSerializer,
    RewardListQuerySerializer,
)


class CustomerRewardListView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Rewards"],
        operation_id="storefront_rewards_list",
        summary="List the customer's rewards",
        parameters=[
            OpenApiParameter(
                "status",
                OpenApiTypes.STR,
                enum=["available", "all"],
                description=(
                    "``available`` (default) returns only currently usable "
                    "rewards; ``all`` includes expired/used history."
                ),
            )
        ],
        responses={
            200: CustomerRewardStorefrontSerializer(many=True),
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        query = RewardListQuerySerializer(data=request.query_params.dict())
        query.is_valid(raise_exception=True)
        rewards = selectors.list_customer_rewards(
            request.user.pk,
            status=query.validated_data.get("status", "available"),
        )
        return Response(
            CustomerRewardStorefrontSerializer(rewards, many=True).data
        )
