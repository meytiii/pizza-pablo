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
from common.permissions import IsManagerOnly, IsStaffUser
from common.serializers import ErrorEnvelopeSerializer
from common.views import BackofficeAPIView

from .serializers import (
    AuditLogListResponseSerializer,
    AuditLogQuerySerializer,
    AuditLogSerializer,
    ChangePasswordSerializer,
    StaffCreateSerializer,
    StaffListResponseSerializer,
    StaffListSerializer,
    StaffPasswordResetSerializer,
    StaffUpdateSerializer,
)


class StaffListCreateView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Staff"],
        operation_id="backoffice_staff_list",
        summary="List staff accounts",
        parameters=pagination_parameters(),
        responses={
            200: StaffListResponseSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        qs = selectors.list_staff_accounts()
        paginator = DefaultLimitOffsetPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(
            StaffListSerializer(page, many=True).data
        )

    @extend_schema(
        tags=["Backoffice — Staff"],
        operation_id="backoffice_staff_create",
        summary="Create a staff account",
        request=StaffCreateSerializer,
        responses={
            201: StaffListSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = StaffCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        staff = services.create_staff_account(
            phone=serializer.validated_data["phone"],
            full_name=serializer.validated_data.get("full_name", ""),
            password=serializer.validated_data["password"],
            staff_role=serializer.validated_data["staff_role"],
            confirm_promotion=serializer.validated_data["confirm_promotion"],
            actor=request.user,
            ip_address=get_client_ip(request._request),
        )
        return Response(
            StaffListSerializer(staff).data,
            status=status.HTTP_201_CREATED,
        )


class StaffDetailView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Staff"],
        operation_id="backoffice_staff_update",
        summary="Update a staff member's role or status",
        request=StaffUpdateSerializer,
        responses={
            200: StaffListSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def patch(self, request: Request, pk: int) -> Response:
        serializer = StaffUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        staff = services.update_staff_account(
            staff_id=pk,
            data=dict(serializer.validated_data),
            actor=request.user,
            ip_address=get_client_ip(request._request),
        )
        return Response(StaffListSerializer(staff).data)


class StaffPasswordResetView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Staff"],
        operation_id="backoffice_staff_reset_password",
        summary="Reset a staff member's password",
        request=StaffPasswordResetSerializer,
        responses={
            204: OpenApiResponse(description="Password reset."),
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        serializer = StaffPasswordResetSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.reset_staff_password(
            staff_id=pk,
            new_password=serializer.validated_data["new_password"],
            actor=request.user,
            ip_address=get_client_ip(request._request),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChangePasswordView(BackofficeAPIView):
    permission_classes = [IsStaffUser]

    @extend_schema(
        tags=["Backoffice — Auth"],
        operation_id="backoffice_auth_change_password",
        summary="Change the logged-in staff member's own password",
        request=ChangePasswordSerializer,
        responses={
            204: OpenApiResponse(description="Password changed."),
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.change_staff_password(
            staff=request.user,
            current_password=serializer.validated_data["current_password"],
            new_password=serializer.validated_data["new_password"],
            ip_address=get_client_ip(request._request),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class AuditLogListView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Audit"],
        operation_id="backoffice_audit_logs_list",
        summary="List sensitive-operation audit entries",
        parameters=[
            OpenApiParameter("action", OpenApiTypes.STR),
            OpenApiParameter("target_type", OpenApiTypes.STR),
            OpenApiParameter("target_id", OpenApiTypes.STR),
            OpenApiParameter("actor_id", OpenApiTypes.INT),
            OpenApiParameter(
                "date_from",
                OpenApiTypes.DATE,
                description="Inclusive lower bound (Tehran date).",
            ),
            OpenApiParameter(
                "date_to",
                OpenApiTypes.DATE,
                description="Inclusive upper bound (Tehran date).",
            ),
            *pagination_parameters(),
        ],
        responses={
            200: AuditLogListResponseSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        query = AuditLogQuerySerializer(data=request.query_params.dict())
        query.is_valid(raise_exception=True)
        data = dict(query.validated_data)
        qs = selectors.list_audit_logs(
            action=data.get("action") or None,
            target_type=data.get("target_type") or None,
            target_id=data.get("target_id") or None,
            actor_id=data.get("actor_id"),
            date_from=data.get("date_from"),
            date_to=data.get("date_to"),
        )
        paginator = DefaultLimitOffsetPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(
            AuditLogSerializer(page, many=True).data
        )
