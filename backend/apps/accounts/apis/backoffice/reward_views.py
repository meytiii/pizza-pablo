from __future__ import annotations

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import status
from common.pagination import DefaultLimitOffsetPagination
from rest_framework.request import Request
from rest_framework.response import Response

from apps.accounts import selectors, services
from common.audit import get_client_ip
from common.openapi import pagination_parameters
from common.permissions import IsManagerOnly
from common.serializers import ErrorEnvelopeSerializer
from common.views import BackofficeAPIView

from .serializers import (
    CustomerRewardSerializer,
    RewardAssignResponseSerializer,
    RewardAssignSerializer,
    RewardTemplateListResponseSerializer,
    RewardTemplateSerializer,
)


class RewardTemplateListCreateView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]
    @extend_schema(
        tags=["Backoffice — Rewards"],
        operation_id="backoffice_reward_templates_list",
        summary="List reward templates",
        parameters=[
            OpenApiParameter("search", OpenApiTypes.STR),
            OpenApiParameter("is_active", OpenApiTypes.BOOL),
            *pagination_parameters(),
        ],
        responses={
            200: RewardTemplateListResponseSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        search = request.query_params.get("search")
        is_active_param = request.query_params.get("is_active")
        is_active: bool | None = None
        if is_active_param is not None:
            is_active = is_active_param.lower() in {"1", "true", "yes"}

        qs = selectors.list_reward_templates(
            is_active=is_active, search=search
        )
        paginator = DefaultLimitOffsetPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(
            RewardTemplateSerializer(page, many=True).data
        )

    @extend_schema(
        tags=["Backoffice — Rewards"],
        operation_id="backoffice_reward_templates_create",
        summary="Create a reward template",
        request=RewardTemplateSerializer,
        responses={
            201: RewardTemplateSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = RewardTemplateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        template = services.create_reward_template(
            data=dict(serializer.validated_data)
        )
        return Response(
            RewardTemplateSerializer(template).data,
            status=status.HTTP_201_CREATED,
        )


class RewardTemplateDetailView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]
    @extend_schema(
        tags=["Backoffice — Rewards"],
        operation_id="backoffice_reward_templates_detail",
        summary="Retrieve a reward template",
        responses={
            200: RewardTemplateSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request, pk: int) -> Response:
        template = selectors.get_reward_template(pk)
        return Response(RewardTemplateSerializer(template).data)

    @extend_schema(
        tags=["Backoffice — Rewards"],
        operation_id="backoffice_reward_templates_update",
        summary="Update a reward template",
        request=RewardTemplateSerializer,
        responses={
            200: RewardTemplateSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def patch(self, request: Request, pk: int) -> Response:
        serializer = RewardTemplateSerializer(
            data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        template = services.update_reward_template(
            template_id=pk, data=dict(serializer.validated_data)
        )
        return Response(RewardTemplateSerializer(template).data)

    @extend_schema(
        tags=["Backoffice — Rewards"],
        operation_id="backoffice_reward_templates_delete",
        summary="Soft-delete a reward template",
        responses={
            204: OpenApiResponse(description="Template deleted."),
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def delete(self, request: Request, pk: int) -> Response:
        services.delete_reward_template(template_id=pk)
        return Response(status=status.HTTP_204_NO_CONTENT)


class RewardAssignView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]
    @extend_schema(
        tags=["Backoffice — Rewards"],
        operation_id="backoffice_rewards_assign",
        summary="Assign a reward template to customers",
        request=RewardAssignSerializer,
        responses={
            201: RewardAssignResponseSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = RewardAssignSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        created = services.assign_reward_template(
            template_id=serializer.validated_data["template_id"],
            assigned_by=request.user,
            customer_ids=serializer.validated_data.get("customer_ids"),
            filters=serializer.validated_data.get("filters"),
            duration_days=serializer.validated_data.get("duration_days"),
            max_uses=serializer.validated_data.get("max_uses"),
            send_sms=serializer.validated_data.get("send_sms", False),
            ip_address=get_client_ip(request._request),
        )
        return Response(
            {
                "created_count": len(created),
                "valid_until": created[0].valid_until,
            },
            status=status.HTTP_201_CREATED,
        )


class CustomerRewardRevokeView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]
    @extend_schema(
        tags=["Backoffice — Rewards"],
        operation_id="backoffice_customer_rewards_revoke",
        summary="Revoke an assigned reward",
        request=None,
        responses={
            200: CustomerRewardSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        reward = services.revoke_customer_reward(
            reward_id=pk,
            actor=request.user,
            ip_address=get_client_ip(request._request),
        )
        return Response(CustomerRewardSerializer(reward).data)
