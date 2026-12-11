from __future__ import annotations

from typing import Any

from django.http import HttpResponse
from django.utils.dateparse import parse_date
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import status
from common.pagination import DefaultLimitOffsetPagination
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView
from common.views import BackofficeAPIView

from apps.orders import csv_exports, selectors, services
from apps.orders.models import CashShift, Expense, Order
from apps.orders.sse import POS_CHANNEL, make_sse_response
from common.audit import get_client_ip
from common.exceptions import ValidationError
from common.idempotency import IdempotencyGuard
from common.openapi import pagination_parameters
from common.renderers import ServerSentEventsRenderer
from common.permissions import (
    IsCashierOrAbove,
    IsKitchenOrAbove,
    IsManagerOnly,
)
from common.serializers import ErrorEnvelopeSerializer

from .serializers import (
    CancelOrderSerializer,
    LiveOrderSerializer,
    OrderDetailBackofficeSerializer,
    OrderListBackofficeSerializer,
    OrderReceiptSerializer,
    BackofficeOrderListResponseSerializer,
    PosOrderCreateSerializer,
    PrepTimeUpdateSerializer,
    PromoCodeListResponseSerializer,
    PromoCodeSerializer,
    RejectCancellationSerializer,
    RecordRefundSerializer,
    SalesAnalyticsQuerySerializer,
    SalesAnalyticsSerializer,
    DailyReconciliationSerializer,
    ExpenseListQuerySerializer,
    ExpenseListResponseSerializer,
    ExpenseSerializer,
    ProfitLossQuerySerializer,
    ProfitLossSeriesQuerySerializer,
    ProfitLossSeriesSerializer,
    ProfitLossSerializer,
    CurrentShiftResponseSerializer,
    ShiftCloseSerializer,
    ShiftListResponseSerializer,
    ShiftOpenSerializer,
    ShiftSerializer,
)


def _parse_bool(value: str | None) -> bool | None:
    if value is None or value == "":
        return None
    normalized = value.strip().lower()
    if normalized in {"1", "true", "yes"}:
        return True
    if normalized in {"0", "false", "no"}:
        return False
    return None


def _parse_int(value: str | None, *, field: str) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        raise ValidationError(
            message=f"مقدار {field} باید عدد صحیح باشد.",
            code="VALIDATION_ERROR",
            details={field: value},
        )


def _csv_response(content: str, *, filename: str) -> HttpResponse:
    response = HttpResponse(content, content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    return response


class OrderListView(BackofficeAPIView):
    permission_classes = [IsCashierOrAbove]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_orders_list",
        summary="List orders with filters",
        parameters=[
            OpenApiParameter(
                "status",
                OpenApiTypes.STR,
                enum=[choice for choice, _ in Order.Status.choices],
            ),
            OpenApiParameter(
                "payment_status",
                OpenApiTypes.STR,
                enum=[choice for choice, _ in Order.PaymentStatus.choices],
            ),
            OpenApiParameter(
                "delivery_type",
                OpenApiTypes.STR,
                enum=[choice for choice, _ in Order.DeliveryType.choices],
            ),
            OpenApiParameter(
                "payment_method",
                OpenApiTypes.STR,
                enum=[choice for choice, _ in Order.PaymentMethod.choices],
            ),
            OpenApiParameter(
                "search",
                OpenApiTypes.STR,
                description="Order number, customer phone or name.",
            ),
            OpenApiParameter(
                "date_from",
                OpenApiTypes.DATE,
                description="Inclusive lower bound (ISO date, Tehran time).",
            ),
            OpenApiParameter(
                "date_to",
                OpenApiTypes.DATE,
                description=(
                    "Inclusive upper bound (ISO date, Tehran time); the whole "
                    "end date is included."
                ),
            ),
            OpenApiParameter(
                "customer_id",
                OpenApiTypes.INT,
                description="Exact customer id filter.",
            ),
            OpenApiParameter(
                "cancellation_requested",
                OpenApiTypes.BOOL,
                description="Filter orders awaiting a cancellation decision.",
            ),
            OpenApiParameter(
                "is_printed",
                OpenApiTypes.BOOL,
                description="Filter by receipt printing status.",
            ),
            *pagination_parameters(),
        ],
        responses={
            200: BackofficeOrderListResponseSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        qs = selectors.list_orders_backoffice(
            status=request.query_params.get("status"),
            payment_status=request.query_params.get("payment_status"),
            delivery_type=request.query_params.get("delivery_type"),
            payment_method=request.query_params.get("payment_method"),
            search=request.query_params.get("search"),
            date_from=request.query_params.get("date_from"),
            date_to=request.query_params.get("date_to"),
            customer_id=_parse_int(
                request.query_params.get("customer_id"),
                field="customer_id",
            ),
            cancellation_requested=_parse_bool(
                request.query_params.get("cancellation_requested")
            ),
            is_printed=_parse_bool(request.query_params.get("is_printed")),
        )
        paginator = DefaultLimitOffsetPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(
            OrderListBackofficeSerializer(page, many=True).data
        )


class PosOrderCreateView(BackofficeAPIView):
    permission_classes = [IsCashierOrAbove]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_orders_pos_create",
        summary="Create a paid walk-in/phone POS order",
        request=PosOrderCreateSerializer,
        responses={
            201: OrderDetailBackofficeSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = PosOrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        guard = IdempotencyGuard.begin(
            request, endpoint="backoffice.orders.pos.create"
        )
        if guard is not None and guard.cached_body is not None:
            return Response(
                guard.cached_body, status=status.HTTP_201_CREATED
            )

        try:
            order = services.create_pos_order(
                staff=request.user,
                delivery_type=data["delivery_type"],
                payment_method=data["payment_method"],
                items=list(data["items"]),
                customer_phone=data.get("customer_phone") or None,
                guest_name=data.get("guest_name", ""),
                guest_phone=data.get("guest_phone", ""),
                delivery_address_text=data.get("delivery_address_text", ""),
                address_id=data.get("address_id"),
                is_out_of_zone=data.get("is_out_of_zone", False),
                notes_to_kitchen=data.get("notes_to_kitchen", ""),
                promo_code=data.get("promo_code"),
                customer_reward_id=data.get("customer_reward_id"),
                ip_address=get_client_ip(request._request),
            )
            order = selectors.get_order_backoffice(order.pk)
            body = OrderDetailBackofficeSerializer(order).data
        except Exception:
            if guard is not None:
                guard.release()
            raise

        if guard is not None:
            guard.store(body)
        return Response(body, status=status.HTTP_201_CREATED)


class OrderDetailView(BackofficeAPIView):
    permission_classes = [IsKitchenOrAbove]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_order_detail",
        summary="Retrieve an order",
        responses={
            200: OrderDetailBackofficeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request, pk: int) -> Response:
        order = selectors.get_order_backoffice(pk)
        return Response(OrderDetailBackofficeSerializer(order).data)


class OrderReceiptView(BackofficeAPIView):
    permission_classes = [IsCashierOrAbove]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_order_receipt",
        summary="Dual receipt payload (kitchen ticket + customer receipt)",
        responses={
            200: OrderReceiptSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request, pk: int) -> Response:
        receipt = selectors.get_order_receipt(pk)
        return Response(OrderReceiptSerializer(receipt).data)


class LiveOrdersView(BackofficeAPIView):
    permission_classes = [IsKitchenOrAbove]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_orders_live",
        summary="Orders currently in the kitchen",
        responses={
            200: LiveOrderSerializer(many=True),
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        qs = selectors.get_live_orders()
        return Response(LiveOrderSerializer(qs, many=True).data)


class MarkReadyView(BackofficeAPIView):
    permission_classes = [IsKitchenOrAbove]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_order_mark_ready",
        summary="Mark an order ready",
        request=None,
        responses={
            200: OrderDetailBackofficeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            409: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        services.mark_order_ready(order_id=pk)
        order = selectors.get_order_backoffice(pk)
        return Response(OrderDetailBackofficeSerializer(order).data)


class MarkCompletedView(BackofficeAPIView):
    permission_classes = [IsKitchenOrAbove]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_order_mark_completed",
        summary="Mark an order completed",
        request=None,
        responses={
            200: OrderDetailBackofficeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            409: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        services.mark_order_completed(order_id=pk)
        order = selectors.get_order_backoffice(pk)
        return Response(OrderDetailBackofficeSerializer(order).data)


class MarkPrintedView(BackofficeAPIView):
    permission_classes = [IsKitchenOrAbove]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_order_mark_printed",
        summary="Mark an order printed",
        request=None,
        responses={
            200: OrderDetailBackofficeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        services.mark_order_printed(order_id=pk)
        order = selectors.get_order_backoffice(pk)
        return Response(OrderDetailBackofficeSerializer(order).data)


class CancelOrderView(BackofficeAPIView):
    permission_classes = [IsCashierOrAbove]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_order_cancel",
        summary="Cancel an order",
        request=CancelOrderSerializer,
        responses={
            200: OrderDetailBackofficeSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            409: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        serializer = CancelOrderSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.cancel_order_by_manager(
            order_id=pk,
            manager=request.user,
            reason=serializer.validated_data.get("reason", ""),
            ip_address=get_client_ip(request._request),
        )
        order = selectors.get_order_backoffice(pk)
        return Response(OrderDetailBackofficeSerializer(order).data)


class RejectCancellationView(BackofficeAPIView):
    permission_classes = [IsCashierOrAbove]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_order_reject_cancellation",
        summary="Reject a customer cancellation request",
        request=RejectCancellationSerializer,
        responses={
            200: OrderDetailBackofficeSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            409: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        serializer = RejectCancellationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.reject_cancellation_request(
            order_id=pk,
            reason=serializer.validated_data.get("reason", ""),
            actor=request.user,
            ip_address=get_client_ip(request._request),
        )
        order = selectors.get_order_backoffice(pk)
        return Response(OrderDetailBackofficeSerializer(order).data)


class UpdatePrepTimeView(BackofficeAPIView):
    permission_classes = [IsKitchenOrAbove]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_order_prep_time",
        summary="Change the preparation time",
        request=PrepTimeUpdateSerializer,
        responses={
            200: OrderDetailBackofficeSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            409: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def patch(self, request: Request, pk: int) -> Response:
        serializer = PrepTimeUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.update_prep_time(
            order_id=pk,
            new_prep_time_minutes=serializer.validated_data["prep_time_minutes"],
        )
        order = selectors.get_order_backoffice(pk)
        return Response(OrderDetailBackofficeSerializer(order).data)


class RecordRefundView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_order_refund",
        summary="Record a manual refund",
        request=RecordRefundSerializer,
        responses={
            200: OrderDetailBackofficeSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            409: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        serializer = RecordRefundSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.record_refund(
            order_id=pk,
            manager=request.user,
            card_number=serializer.validated_data["card_number"],
            tracking_code=serializer.validated_data["tracking_code"],
            ip_address=get_client_ip(request._request),
        )
        order = selectors.get_order_backoffice(pk)
        return Response(
            OrderDetailBackofficeSerializer(order).data,
            status=status.HTTP_200_OK,
        )


class LiveOrdersStreamView(BackofficeAPIView):
    permission_classes = [IsKitchenOrAbove]
    renderer_classes = [ServerSentEventsRenderer]

    @extend_schema(
        tags=["Backoffice — Orders"],
        operation_id="backoffice_orders_live_stream",
        summary="Stream kitchen order events (SSE)",
        responses={
            200: OpenApiResponse(
                response=OpenApiTypes.STR,
                description="text/event-stream",
            ),
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Any:
        return make_sse_response([POS_CHANNEL], f"staff:{request.user.pk}")


# ---------------------------------------------------------------------------
# Promo codes
# ---------------------------------------------------------------------------
class PromoCodeListCreateView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Promo Codes"],
        operation_id="backoffice_promo_codes_list",
        summary="List promo codes",
        parameters=[
            OpenApiParameter(
                "search",
                OpenApiTypes.STR,
                description="Case-insensitive code search.",
            ),
            OpenApiParameter(
                "is_active",
                OpenApiTypes.BOOL,
                description="Filter by active status.",
            ),
            *pagination_parameters(),
        ],
        responses={
            200: PromoCodeListResponseSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        active_param = request.query_params.get(
            "is_active", request.query_params.get("active")
        )
        qs = selectors.list_promo_codes(
            search=request.query_params.get("search"),
            is_active=_parse_bool(active_param),
        )
        paginator = DefaultLimitOffsetPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(
            PromoCodeSerializer(page, many=True).data
        )

    @extend_schema(
        tags=["Backoffice — Promo Codes"],
        operation_id="backoffice_promo_codes_create",
        summary="Create a promo code",
        request=PromoCodeSerializer,
        responses={
            201: PromoCodeSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = PromoCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        promo = services.create_promo_code(
            data=dict(serializer.validated_data),
            actor=request.user,
            ip_address=get_client_ip(request._request),
        )
        return Response(
            PromoCodeSerializer(promo).data,
            status=status.HTTP_201_CREATED,
        )


class PromoCodeDetailView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Promo Codes"],
        operation_id="backoffice_promo_codes_detail",
        summary="Retrieve a promo code",
        responses={
            200: PromoCodeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request, pk: int) -> Response:
        promo = selectors.get_promo_code(pk)
        return Response(PromoCodeSerializer(promo).data)

    @extend_schema(
        tags=["Backoffice — Promo Codes"],
        operation_id="backoffice_promo_codes_update",
        summary="Update a promo code",
        request=PromoCodeSerializer,
        responses={
            200: PromoCodeSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def patch(self, request: Request, pk: int) -> Response:
        promo = selectors.get_promo_code(pk)
        serializer = PromoCodeSerializer(
            promo, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        promo = services.update_promo_code(
            promo_code_id=pk,
            data=dict(serializer.validated_data),
            actor=request.user,
            ip_address=get_client_ip(request._request),
        )
        promo = selectors.get_promo_code(promo.pk)
        return Response(PromoCodeSerializer(promo).data)

    @extend_schema(
        tags=["Backoffice — Promo Codes"],
        operation_id="backoffice_promo_codes_delete",
        summary="Delete a promo code",
        responses={
            204: None,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def delete(self, request: Request, pk: int) -> Response:
        services.delete_promo_code(
            promo_code_id=pk,
            actor=request.user,
            ip_address=get_client_ip(request._request),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Sales analytics
# ---------------------------------------------------------------------------
class SalesAnalyticsView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Analytics"],
        operation_id="backoffice_analytics_sales",
        summary="Sales and product analytics",
        parameters=[
            OpenApiParameter(
                "period",
                OpenApiTypes.STR,
                enum=["today", "7d", "30d", "custom"],
            ),
            OpenApiParameter(
                "date_from",
                OpenApiTypes.DATE,
                description="Required with date_to for a custom range.",
            ),
            OpenApiParameter(
                "date_to",
                OpenApiTypes.DATE,
                description="Inclusive upper bound for a custom range.",
            ),
        ],
        responses={
            200: SalesAnalyticsSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        serializer = SalesAnalyticsQuerySerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        result = selectors.get_sales_analytics(
            period=data.get("period", "7d"),
            date_from=data.get("date_from"),
            date_to=data.get("date_to"),
        )
        return Response(result)


# ---------------------------------------------------------------------------
# Daily shift / reconciliation
# ---------------------------------------------------------------------------
class DailyReconciliationView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Reports"],
        operation_id="backoffice_reports_daily_reconciliation",
        summary="Daily collected sales, completed refunds and pending queue",
        parameters=[
            OpenApiParameter(
                "date",
                OpenApiTypes.DATE,
                description="Tehran date (YYYY-MM-DD); defaults to today.",
            ),
        ],
        responses={
            200: DailyReconciliationSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        raw_date = request.query_params.get("date")
        target_date = None
        if raw_date:
            target_date = parse_date(raw_date)
            if target_date is None:
                raise ValidationError(
                    message="فرمت تاریخ نامعتبر است.",
                    code="VALIDATION_ERROR",
                    details={"date": raw_date},
                )
        result = selectors.get_daily_reconciliation(target_date=target_date)
        return Response(DailyReconciliationSerializer(result).data)


# ---------------------------------------------------------------------------
# Daily expenses
# ---------------------------------------------------------------------------
class ExpenseListCreateView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Expenses"],
        operation_id="backoffice_expenses_list",
        summary="List daily expenses with filters",
        parameters=[
            OpenApiParameter(
                "category",
                OpenApiTypes.STR,
                enum=[value for value, _ in Expense.Category.choices],
            ),
            OpenApiParameter(
                "date_from",
                OpenApiTypes.DATE,
                description="Inclusive lower bound on expense_date.",
            ),
            OpenApiParameter(
                "date_to",
                OpenApiTypes.DATE,
                description="Inclusive upper bound on expense_date.",
            ),
            OpenApiParameter(
                "search",
                OpenApiTypes.STR,
                description="Case-insensitive match on title or notes.",
            ),
            *pagination_parameters(),
        ],
        responses={
            200: ExpenseListResponseSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        query = ExpenseListQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        params = query.validated_data
        qs = selectors.list_expenses(
            category=params.get("category"),
            date_from=params.get("date_from"),
            date_to=params.get("date_to"),
            search=params.get("search"),
        )
        total_filtered_amount = selectors.get_expense_total_amount(qs)

        paginator = DefaultLimitOffsetPagination()
        page = paginator.paginate_queryset(qs, request)
        payload = paginator.get_paginated_response(
            ExpenseSerializer(page, many=True).data
        ).data
        payload["total_filtered_amount"] = total_filtered_amount
        return Response(payload)

    @extend_schema(
        tags=["Backoffice — Expenses"],
        operation_id="backoffice_expenses_create",
        summary="Create a daily expense",
        request=ExpenseSerializer,
        responses={
            201: ExpenseSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = ExpenseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        expense = services.create_expense(
            data=dict(serializer.validated_data),
            actor=request.user,
            ip_address=get_client_ip(request._request),
        )
        return Response(
            ExpenseSerializer(expense).data,
            status=status.HTTP_201_CREATED,
        )


class ExpenseDetailView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Expenses"],
        operation_id="backoffice_expenses_detail",
        summary="Retrieve a daily expense",
        responses={
            200: ExpenseSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request, pk: int) -> Response:
        expense = selectors.get_expense(pk)
        return Response(ExpenseSerializer(expense).data)

    @extend_schema(
        tags=["Backoffice — Expenses"],
        operation_id="backoffice_expenses_update",
        summary="Update a daily expense",
        request=ExpenseSerializer,
        responses={
            200: ExpenseSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def patch(self, request: Request, pk: int) -> Response:
        serializer = ExpenseSerializer(
            selectors.get_expense(pk), data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        expense = services.update_expense(
            expense_id=pk,
            data=dict(serializer.validated_data),
            actor=request.user,
            ip_address=get_client_ip(request._request),
        )
        expense = selectors.get_expense(expense.pk)
        return Response(ExpenseSerializer(expense).data)

    @extend_schema(
        tags=["Backoffice — Expenses"],
        operation_id="backoffice_expenses_delete",
        summary="Soft-delete a daily expense",
        responses={
            204: None,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def delete(self, request: Request, pk: int) -> Response:
        services.delete_expense(
            expense_id=pk,
            actor=request.user,
            ip_address=get_client_ip(request._request),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Period profit & loss
# ---------------------------------------------------------------------------
class ProfitLossView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Reports"],
        operation_id="backoffice_reports_profit_loss",
        summary="Period revenue, refunds, expenses and net profit",
        parameters=[
            OpenApiParameter(
                "period",
                OpenApiTypes.STR,
                enum=["today", "7d", "30d", "custom"],
            ),
            OpenApiParameter(
                "date_from",
                OpenApiTypes.DATE,
                description="Required with date_to for a custom range.",
            ),
            OpenApiParameter(
                "date_to",
                OpenApiTypes.DATE,
                description="Inclusive upper bound for a custom range.",
            ),
        ],
        responses={
            200: ProfitLossSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        query = ProfitLossQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        params = query.validated_data
        result = selectors.get_profit_loss(
            period=params.get("period", "7d"),
            date_from=params.get("date_from"),
            date_to=params.get("date_to"),
        )
        return Response(ProfitLossSerializer(result).data)


class ProfitLossSeriesView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Reports"],
        operation_id="backoffice_reports_profit_loss_series",
        summary="Zero-filled monthly or daily P&L time series",
        parameters=[
            OpenApiParameter(
                "granularity",
                OpenApiTypes.STR,
                enum=["monthly", "daily"],
                description="Chart bucket size; defaults to monthly.",
            ),
            OpenApiParameter(
                "months",
                OpenApiTypes.INT,
                description=(
                    "For monthly granularity: 1..24 calendar months ending "
                    "with the current Tehran month (default 6)."
                ),
            ),
            OpenApiParameter(
                "period",
                OpenApiTypes.STR,
                enum=["7d", "30d", "custom"],
                description=(
                    "For daily granularity: preset window or custom range "
                    "(maximum 90 days)."
                ),
            ),
            OpenApiParameter(
                "date_from",
                OpenApiTypes.DATE,
                description="Required with date_to when period=custom.",
            ),
            OpenApiParameter(
                "date_to",
                OpenApiTypes.DATE,
                description="Inclusive upper bound when period=custom.",
            ),
        ],
        responses={
            200: ProfitLossSeriesSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        query = ProfitLossSeriesQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        params = query.validated_data
        result = selectors.get_profit_loss_series(
            granularity=params.get("granularity", "monthly"),
            months=params.get("months", 6),
            period=params.get("period", "30d"),
            date_from=params.get("date_from"),
            date_to=params.get("date_to"),
        )
        return Response(ProfitLossSeriesSerializer(result).data)


# ---------------------------------------------------------------------------
# Cash drawer shifts
# ---------------------------------------------------------------------------
class ShiftOpenView(BackofficeAPIView):
    permission_classes = [IsCashierOrAbove]

    @extend_schema(
        tags=["Backoffice — Shifts"],
        operation_id="backoffice_shifts_open",
        summary="Open the cash-drawer shift",
        request=ShiftOpenSerializer,
        responses={
            201: ShiftSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            409: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = ShiftOpenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        shift = services.open_cash_shift(
            actor=request.user,
            opening_float=serializer.validated_data.get("opening_float", 0),
            ip_address=get_client_ip(request._request),
        )
        shift = selectors.get_cash_shift(shift.pk)
        return Response(
            ShiftSerializer(shift).data, status=status.HTTP_201_CREATED
        )


class ShiftCurrentView(BackofficeAPIView):
    permission_classes = [IsCashierOrAbove]

    @extend_schema(
        tags=["Backoffice — Shifts"],
        operation_id="backoffice_shifts_current",
        summary="Live running totals for the open shift",
        responses={
            200: CurrentShiftResponseSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        return Response(
            CurrentShiftResponseSerializer(
                {"active_shift": selectors.get_current_shift_status()}
            ).data
        )


class ShiftCloseView(BackofficeAPIView):
    permission_classes = [IsCashierOrAbove]

    @extend_schema(
        tags=["Backoffice — Shifts"],
        operation_id="backoffice_shifts_close",
        summary="Close the open shift with counted cash and card totals",
        request=ShiftCloseSerializer,
        responses={
            200: ShiftSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            409: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = ShiftCloseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        shift = services.close_cash_shift(
            actor=request.user,
            actual_cash_counted=data["actual_cash_counted"],
            actual_card_pos_counted=data["actual_card_pos_counted"],
            closing_notes=data.get("closing_notes", ""),
            ip_address=get_client_ip(request._request),
        )
        shift = selectors.get_cash_shift(shift.pk)
        return Response(ShiftSerializer(shift).data)


class ShiftListView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Shifts"],
        operation_id="backoffice_shifts_list",
        summary="List cash-drawer shifts",
        parameters=[
            OpenApiParameter(
                "status",
                OpenApiTypes.STR,
                enum=[value for value, _ in CashShift.Status.choices],
            ),
            OpenApiParameter(
                "date_from",
                OpenApiTypes.DATE,
                description="Inclusive lower bound on opened_at (Tehran).",
            ),
            OpenApiParameter(
                "date_to",
                OpenApiTypes.DATE,
                description=(
                    "Inclusive upper bound on opened_at (Tehran); the whole "
                    "end date is included."
                ),
            ),
            *pagination_parameters(),
        ],
        responses={
            200: ShiftListResponseSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        qs = selectors.list_cash_shifts(
            status=request.query_params.get("status"),
            date_from=request.query_params.get("date_from"),
            date_to=request.query_params.get("date_to"),
        )
        paginator = DefaultLimitOffsetPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(
            ShiftSerializer(page, many=True).data
        )


class ShiftDetailView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Shifts"],
        operation_id="backoffice_shifts_detail",
        summary="Retrieve a shift Z-report",
        responses={
            200: ShiftSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request, pk: int) -> Response:
        shift = selectors.get_cash_shift(pk)
        return Response(ShiftSerializer(shift).data)


# ---------------------------------------------------------------------------
# CSV exports (Excel-friendly, UTF-8 with BOM)
# ---------------------------------------------------------------------------
class OrdersCsvExportView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Reports"],
        operation_id="backoffice_reports_export_orders",
        summary="Export filtered orders as an Excel-friendly CSV",
        parameters=[
            OpenApiParameter(
                "status",
                OpenApiTypes.STR,
                enum=[value for value, _ in Order.Status.choices],
            ),
            OpenApiParameter(
                "payment_status",
                OpenApiTypes.STR,
                enum=[value for value, _ in Order.PaymentStatus.choices],
            ),
            OpenApiParameter(
                "payment_method",
                OpenApiTypes.STR,
                enum=[value for value, _ in Order.PaymentMethod.choices],
            ),
            OpenApiParameter(
                "delivery_type",
                OpenApiTypes.STR,
                enum=[value for value, _ in Order.DeliveryType.choices],
            ),
            OpenApiParameter(
                "date_from",
                OpenApiTypes.DATE,
                description="Inclusive lower bound (Tehran time).",
            ),
            OpenApiParameter(
                "date_to",
                OpenApiTypes.DATE,
                description="Inclusive upper bound (Tehran time).",
            ),
            OpenApiParameter(
                "search",
                OpenApiTypes.STR,
                description="Order number, customer phone or name.",
            ),
            OpenApiParameter(
                "customer_id",
                OpenApiTypes.INT,
                description="Exact customer id filter.",
            ),
        ],
        responses={
            200: OpenApiResponse(
                response=OpenApiTypes.BINARY,
                description="CSV file encoded as UTF-8 with BOM.",
            ),
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> HttpResponse:
        qs = selectors.list_orders_backoffice(
            status=request.query_params.get("status"),
            payment_status=request.query_params.get("payment_status"),
            payment_method=request.query_params.get("payment_method"),
            delivery_type=request.query_params.get("delivery_type"),
            date_from=request.query_params.get("date_from"),
            date_to=request.query_params.get("date_to"),
            search=request.query_params.get("search"),
            customer_id=_parse_int(
                request.query_params.get("customer_id"),
                field="customer_id",
            ),
        )
        return _csv_response(
            csv_exports.render_orders_csv(qs), filename="orders-export.csv"
        )


class ExpensesCsvExportView(BackofficeAPIView):
    permission_classes = [IsManagerOnly]

    @extend_schema(
        tags=["Backoffice — Reports"],
        operation_id="backoffice_reports_export_expenses",
        summary="Export filtered expenses as an Excel-friendly CSV",
        parameters=[
            OpenApiParameter(
                "category",
                OpenApiTypes.STR,
                enum=[value for value, _ in Expense.Category.choices],
            ),
            OpenApiParameter(
                "date_from",
                OpenApiTypes.DATE,
                description="Inclusive lower bound on expense_date.",
            ),
            OpenApiParameter(
                "date_to",
                OpenApiTypes.DATE,
                description="Inclusive upper bound on expense_date.",
            ),
            OpenApiParameter(
                "search",
                OpenApiTypes.STR,
                description="Case-insensitive match on title or notes.",
            ),
        ],
        responses={
            200: OpenApiResponse(
                response=OpenApiTypes.BINARY,
                description="CSV file encoded as UTF-8 with BOM.",
            ),
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> HttpResponse:
        query = ExpenseListQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        params = query.validated_data
        qs = selectors.list_expenses(
            category=params.get("category"),
            date_from=params.get("date_from"),
            date_to=params.get("date_to"),
            search=params.get("search"),
        )
        return _csv_response(
            csv_exports.render_expenses_csv(qs), filename="expenses-export.csv"
        )