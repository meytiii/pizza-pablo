from __future__ import annotations

from django.http import StreamingHttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.exceptions import NotAuthenticated
from common.pagination import DefaultLimitOffsetPagination
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response

from apps.orders import selectors, services
from apps.orders.sse import make_sse_response, order_channel
from apps.orders.stream_tokens import (
    STREAM_TOKEN_MAX_AGE_SECONDS,
    make_stream_token,
    read_stream_token,
)
from common.authentication import OptionalJWTAuthentication
from common.idempotency import IdempotencyGuard
from common.openapi import pagination_parameters
from common.renderers import ServerSentEventsRenderer
from common.serializers import ErrorEnvelopeSerializer
from common.views import StorefrontAPIView

from .serializers import (
    CancellationRequestSerializer,
    OrderCreateSerializer,
    OrderListResponseSerializer,
    OrderReadSerializer,
    PreviewRewardResponseSerializer,
    PreviewRewardSerializer,
    ReorderResponseSerializer,
    StreamTokenResponseSerializer,
    ValidatePromoResponseSerializer,
    ValidatePromoSerializer,
)


class OrderListCreateView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Orders"],
        operation_id="storefront_orders_list",
        summary="List the customer's orders",
        parameters=pagination_parameters(),
        responses={
            200: OrderListResponseSerializer,
            401: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        qs = selectors.list_orders_for_customer(request.user.pk)
        paginator = DefaultLimitOffsetPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(
            OrderReadSerializer(page, many=True).data
        )

    @extend_schema(
        tags=["Storefront — Orders"],
        operation_id="storefront_orders_create",
        summary="Place an order",
        request=OrderCreateSerializer,
        responses={
            201: OrderReadSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            409: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = OrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        guard = IdempotencyGuard.begin(
            request, endpoint="storefront.orders.create"
        )
        if guard is not None and guard.cached_body is not None:
            return Response(
                guard.cached_body, status=status.HTTP_201_CREATED
            )

        try:
            order = services.create_order(
                customer=request.user,
                delivery_type=serializer.validated_data["delivery_type"],
                address_id=serializer.validated_data.get("address_id"),
                items=list(serializer.validated_data["items"]),
                notes_to_kitchen=serializer.validated_data.get(
                    "notes_to_kitchen", ""
                ),
                promo_code=serializer.validated_data.get("promo_code"),
                customer_reward_id=serializer.validated_data.get(
                    "customer_reward_id"
                ),
            )
            order = selectors.get_order_for_customer(
                order.pk, request.user.pk
            )
            body = OrderReadSerializer(order).data
        except Exception:
            if guard is not None:
                guard.release()
            raise

        if guard is not None:
            guard.store(body)
        return Response(body, status=status.HTTP_201_CREATED)


class OrderDetailView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Orders"],
        operation_id="storefront_orders_detail",
        summary="Retrieve one of the customer's orders",
        responses={
            200: OrderReadSerializer,
            401: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request, pk: int) -> Response:
        order = selectors.get_order_for_customer(pk, request.user.pk)
        return Response(OrderReadSerializer(order).data)


class ValidatePromoView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Orders"],
        operation_id="storefront_orders_validate_promo",
        summary="Validate a promo code for checkout",
        request=ValidatePromoSerializer,
        responses={
            200: ValidatePromoResponseSerializer,
            401: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = ValidatePromoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = services.validate_promo_code(
            customer=request.user,
            code=serializer.validated_data["code"],
            subtotal=serializer.validated_data["subtotal"],
        )
        return Response(result)


class PreviewRewardView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Rewards"],
        operation_id="storefront_orders_preview_reward",
        summary="Preview a reward against the current cart",
        request=PreviewRewardSerializer,
        responses={
            200: PreviewRewardResponseSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = PreviewRewardSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        preview = services.preview_customer_reward(
            customer=request.user,
            customer_reward_id=serializer.validated_data["customer_reward_id"],
            delivery_type=serializer.validated_data["delivery_type"],
            items=list(serializer.validated_data["items"]),
            address_id=serializer.validated_data.get("address_id"),
            promo_code=serializer.validated_data.get("promo_code"),
        )
        return Response(preview)


class OrderReorderView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Orders"],
        operation_id="storefront_orders_reorder",
        summary="Rebuild a cart from a past order",
        request=None,
        responses={
            200: ReorderResponseSerializer,
            401: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        payload = services.prepare_reorder_payload(request.user, pk)
        return Response(payload)


class OrderTrackingStreamTokenView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Orders"],
        operation_id="storefront_orders_stream_token",
        summary="Issue a short-lived token for browser SSE tracking",
        description=(
            "Native EventSource cannot send an Authorization header. The "
            "frontend exchanges its JWT for this short-lived, order-bound "
            "token and opens the stream with `?stream_token=...`."
        ),
        request=None,
        responses={
            200: StreamTokenResponseSerializer,
            401: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        order = selectors.get_order_for_customer(pk, request.user.pk)
        return Response(
            {
                "stream_token": make_stream_token(
                    customer_id=request.user.pk, order_id=order.pk
                ),
                "expires_in": STREAM_TOKEN_MAX_AGE_SECONDS,
            }
        )


class OrderTrackingStreamView(StorefrontAPIView):
    """
    SSE stream for one order.

    Accepts either a standard JWT (when the client can send headers) or the
    short-lived `stream_token` query parameter issued for this order. The
    ownership check is identical in both cases and mismatches return 404.
    """

    authentication_classes = [OptionalJWTAuthentication]
    permission_classes = [AllowAny]
    renderer_classes = [ServerSentEventsRenderer]

    @extend_schema(
        tags=["Storefront — Orders"],
        operation_id="storefront_orders_stream",
        summary="Stream live status updates for one order (SSE)",
        parameters=[
            OpenApiParameter(
                "stream_token",
                OpenApiTypes.STR,
                description=(
                    "Short-lived token from the `/stream-token/` endpoint; "
                    "required for browser EventSource, which cannot send an "
                    "Authorization header."
                ),
            )
        ],
        responses={
            200: OpenApiResponse(
                response=OpenApiTypes.STR,
                description="text/event-stream",
            ),
            401: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request, pk: int) -> StreamingHttpResponse:
        if request.user and request.user.is_authenticated:
            customer_id = request.user.pk
        else:
            customer_id = read_stream_token(
                request.query_params.get("stream_token", ""), order_id=pk
            )
        if customer_id is None:
            raise NotAuthenticated()
        order = selectors.get_order_for_customer(pk, customer_id)
        return make_sse_response(
            [order_channel(order.pk)],
            f"customer:{customer_id}",
        )


class OrderRequestCancellationView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Orders"],
        operation_id="storefront_orders_request_cancellation",
        summary="Ask the restaurant to cancel a paid order",
        request=CancellationRequestSerializer,
        responses={
            200: OrderReadSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            409: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        serializer = CancellationRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.request_cancellation(
            customer=request.user,
            order_id=pk,
            reason=serializer.validated_data.get("reason", ""),
        )
        order = selectors.get_order_for_customer(pk, request.user.pk)
        return Response(OrderReadSerializer(order).data)