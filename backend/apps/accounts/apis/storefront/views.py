from __future__ import annotations

from django.conf import settings
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import (
    OpenApiParameter,
    OpenApiResponse,
    extend_schema,
    extend_schema_view,
)
from rest_framework import status
from common.pagination import DefaultLimitOffsetPagination
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from rest_framework_simplejwt.views import TokenRefreshView as _SimpleJWTRefreshView

from apps.accounts import services, selectors, tokens
from apps.accounts.throttles import (
    OTPRequestIPThrottle,
    OTPRequestThrottle,
    OTPVerifyIPThrottle,
    OTPVerifyThrottle,
)
from common.openapi import pagination_parameters
from common.serializers import ErrorEnvelopeSerializer
from common.sms import is_sms_sandboxed
from common.views import StorefrontAPIView

from .serializers import (
    CustomerAddressSerializer,
    CustomerNotificationSerializer,
    CustomerProfileSerializer,
    CustomerProfileUpdateSerializer,
    NotificationListQuerySerializer,
    NotificationListResponseSerializer,
    NotificationReadAllResponseSerializer,
    NotificationUnreadCountSerializer,
    OTPRequestResponseSerializer,
    OTPRequestSerializer,
    OTPVerifyResponseSerializer,
    OTPVerifySerializer,
    TokenLogoutSerializer,
    TokenRefreshRequestSerializer,
    TokenRefreshResponseSerializer,
)


class OTPRequestView(StorefrontAPIView):
    authentication_classes: list = []
    permission_classes = [AllowAny]
    throttle_classes = [OTPRequestThrottle, OTPRequestIPThrottle]

    @extend_schema(
        tags=["Storefront — Auth"],
        operation_id="storefront_auth_otp_request",
        summary="Request an OTP code",
        request=OTPRequestSerializer,
        responses={
            200: OTPRequestResponseSerializer,
            400: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
            429: ErrorEnvelopeSerializer,
            503: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = OTPRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        phone = serializer.validated_data["phone"]
        payload: dict[str, object] = {"message": "کد تایید ارسال شد."}
        if settings.DEBUG and is_sms_sandboxed():
            expires_in, dev_code = services.request_otp_with_code(phone=phone)
            payload["expires_in"] = expires_in
            payload["dev_code"] = dev_code
        else:
            payload["expires_in"] = services.request_otp(phone=phone)
        return Response(payload)


class OTPVerifyView(StorefrontAPIView):
    authentication_classes: list = []
    permission_classes = [AllowAny]
    throttle_classes = [OTPVerifyThrottle, OTPVerifyIPThrottle]

    @extend_schema(
        tags=["Storefront — Auth"],
        operation_id="storefront_auth_otp_verify",
        summary="Verify an OTP and issue JWTs",
        request=OTPVerifySerializer,
        responses={
            200: OTPVerifyResponseSerializer,
            400: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
            429: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = OTPVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        customer = services.verify_otp(
            phone=serializer.validated_data["phone"],
            code=serializer.validated_data["code"],
        )

        # Customer login is JWT-only: no Django session is created here.
        token_pair = tokens.issue_tokens_for_customer(customer)

        return Response(
            {
                "user": CustomerProfileSerializer(customer).data,
                "access": token_pair["access"],
                "refresh": token_pair["refresh"],
            }
        )


class MeView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Auth"],
        operation_id="storefront_auth_me",
        summary="Return the authenticated customer profile",
        responses={
            200: CustomerProfileSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        return Response(CustomerProfileSerializer(request.user).data)

    @extend_schema(
        tags=["Storefront — Auth"],
        operation_id="storefront_auth_me_update",
        summary="Update the customer's full name and birth date",
        request=CustomerProfileUpdateSerializer,
        responses={
            200: CustomerProfileSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            403: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def patch(self, request: Request) -> Response:
        serializer = CustomerProfileUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        customer = services.update_customer_profile(
            customer=request.user,
            full_name=serializer.validated_data.get("full_name"),
            birth_date=serializer.validated_data.get("birth_date"),
        )
        return Response(CustomerProfileSerializer(customer).data)


class NotificationListView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Notifications"],
        operation_id="storefront_notifications_list",
        summary="List the customer's in-app notifications",
        parameters=pagination_parameters()
        + [
            OpenApiParameter(
                "is_read",
                OpenApiTypes.BOOL,
                description="Filter by read state; omit to return both.",
            )
        ],
        responses={
            200: NotificationListResponseSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        query = NotificationListQuerySerializer(data=request.query_params.dict())
        query.is_valid(raise_exception=True)
        qs = selectors.list_notifications_for_customer(
            request.user.pk,
            is_read=query.validated_data.get("is_read"),
        )
        paginator = DefaultLimitOffsetPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(
            CustomerNotificationSerializer(page, many=True).data
        )


class NotificationUnreadCountView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Notifications"],
        operation_id="storefront_notifications_unread_count",
        summary="Return the customer's unread notification count",
        responses={
            200: NotificationUnreadCountSerializer,
            401: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        return Response(
            {
                "unread_count": selectors.count_unread_notifications(
                    request.user.pk
                )
            }
        )


class NotificationReadView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Notifications"],
        operation_id="storefront_notifications_read",
        summary="Mark one notification as read",
        request=None,
        responses={
            200: CustomerNotificationSerializer,
            401: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        notification = services.mark_notification_read(
            customer=request.user, notification_id=pk
        )
        return Response(CustomerNotificationSerializer(notification).data)


class NotificationReadAllView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Notifications"],
        operation_id="storefront_notifications_read_all",
        summary="Mark every unread notification as read",
        request=None,
        responses={
            200: NotificationReadAllResponseSerializer,
            401: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        updated_count = services.mark_all_notifications_read(customer=request.user)
        return Response({"updated_count": updated_count})


class AddressListCreateView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Addresses"],
        operation_id="storefront_addresses_list",
        summary="List the customer's addresses",
        responses={
            200: CustomerAddressSerializer(many=True),
            401: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request) -> Response:
        addresses = selectors.list_addresses_for_customer(request.user)
        return Response(CustomerAddressSerializer(addresses, many=True).data)

    @extend_schema(
        tags=["Storefront — Addresses"],
        operation_id="storefront_addresses_create",
        summary="Create an address",
        request=CustomerAddressSerializer,
        responses={
            201: CustomerAddressSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = CustomerAddressSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        replace_address_id = data.pop("replace_address_id", None)
        address = services.create_address(
            customer=request.user,
            data=data,
            replace_address_id=replace_address_id,
        )
        return Response(
            CustomerAddressSerializer(address).data,
            status=status.HTTP_201_CREATED,
        )


class AddressDetailView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Addresses"],
        operation_id="storefront_address_detail",
        summary="Retrieve one address",
        responses={
            200: CustomerAddressSerializer,
            401: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def get(self, request: Request, pk: int) -> Response:
        address = selectors.get_address_for_customer(request.user, pk)
        return Response(CustomerAddressSerializer(address).data)

    @extend_schema(
        tags=["Storefront — Addresses"],
        operation_id="storefront_address_update",
        summary="Partially update one address",
        request=CustomerAddressSerializer,
        responses={
            200: CustomerAddressSerializer,
            400: ErrorEnvelopeSerializer,
            401: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def patch(self, request: Request, pk: int) -> Response:
        serializer = CustomerAddressSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        address = services.update_address(
            customer=request.user,
            address_id=pk,
            data=dict(serializer.validated_data),
        )
        return Response(CustomerAddressSerializer(address).data)

    @extend_schema(
        tags=["Storefront — Addresses"],
        operation_id="storefront_address_delete",
        summary="Delete one address",
        responses={
            204: OpenApiResponse(description="Address deleted."),
            401: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def delete(self, request: Request, pk: int) -> Response:
        services.delete_address(customer=request.user, address_id=pk)
        return Response(status=status.HTTP_204_NO_CONTENT)


class SetDefaultAddressView(StorefrontAPIView):
    @extend_schema(
        tags=["Storefront — Addresses"],
        operation_id="storefront_address_set_default",
        summary="Select an address as the default",
        request=None,
        responses={
            200: CustomerAddressSerializer,
            401: ErrorEnvelopeSerializer,
            404: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request, pk: int) -> Response:
        address = services.set_default_address(
            customer=request.user, address_id=pk
        )
        return Response(CustomerAddressSerializer(address).data)


@extend_schema_view(
    post=extend_schema(
        tags=["Storefront — Auth"],
        operation_id="storefront_auth_token_refresh",
        summary="Exchange a refresh token for a new access token",
        request=TokenRefreshRequestSerializer,
        responses={
            200: TokenRefreshResponseSerializer,
            401: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
)
class TokenRefreshView(_SimpleJWTRefreshView):
    """Public: exchange a refresh token for a fresh access (and rotated refresh)."""

    authentication_classes: list = []
    permission_classes = [AllowAny]


class TokenLogoutView(APIView):
    """Public: blacklist the provided refresh token."""

    authentication_classes: list = []
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Storefront — Auth"],
        operation_id="storefront_auth_token_logout",
        summary="Blacklist a refresh token",
        request=TokenLogoutSerializer,
        responses={
            204: OpenApiResponse(description="Token blacklisted."),
            400: ErrorEnvelopeSerializer,
            422: ErrorEnvelopeSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        serializer = TokenLogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tokens.blacklist_refresh_token(serializer.validated_data["refresh"])
        return Response(status=status.HTTP_204_NO_CONTENT)