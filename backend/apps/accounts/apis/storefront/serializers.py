from __future__ import annotations

from typing import Any

from rest_framework import serializers

from apps.accounts import selectors
from apps.accounts.models import (
    Customer,
    CustomerAddress,
    CustomerNotification,
    CustomerReward,
)


class OTPRequestSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)


class OTPRequestResponseSerializer(serializers.Serializer):
    message = serializers.CharField()
    expires_in = serializers.IntegerField(help_text="OTP lifetime in seconds.")
    #: Debug-only convenience when SMS delivery is sandboxed; never in production.
    dev_code = serializers.CharField(
        required=False, allow_null=True, read_only=True
    )


class OTPVerifySerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    code = serializers.CharField(max_length=8)


class CustomerProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = (
            "id",
            "phone",
            "full_name",
            "birth_date",
            "subscription_code",
            "subscription_issued_at",
            "is_blocked",
            "is_staff",
            "is_superuser",
            "date_joined",
            "created_at",
        )
        read_only_fields = fields


class CustomerProfileUpdateSerializer(serializers.Serializer):
    """Customer-editable profile fields; ``phone`` is intentionally absent."""

    full_name = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
    )
    birth_date = serializers.DateField(required=False, allow_null=True)


class CustomerAddressSerializer(serializers.ModelSerializer):
    #: Optional: when the customer already has the maximum number of addresses,
    #: replace this existing address instead of failing.
    replace_address_id = serializers.IntegerField(
        required=False, write_only=True, min_value=1
    )

    class Meta:
        model = CustomerAddress
        fields = (
            "id",
            "title",
            "address_text",
            "recipient_name",
            "recipient_phone",
            "is_out_of_zone",
            "is_default",
            "replace_address_id",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")

    def validate_address_text(self, value: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("آدرس نمی‌تواند خالی باشد.")
        return cleaned


class OTPVerifyResponseSerializer(serializers.Serializer):
    """Shape documented for OpenAPI — actual response is built in the view."""

    user = CustomerProfileSerializer()
    access = serializers.CharField()
    refresh = serializers.CharField()


class CustomerNotificationSerializer(serializers.ModelSerializer):
    order_id = serializers.IntegerField(read_only=True, allow_null=True)

    class Meta:
        model = CustomerNotification
        fields = (
            "id",
            "kind",
            "title",
            "message",
            "order_id",
            "is_read",
            "read_at",
            "created_at",
        )
        read_only_fields = fields


class NotificationListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = CustomerNotificationSerializer(many=True)


class NotificationUnreadCountSerializer(serializers.Serializer):
    unread_count = serializers.IntegerField()


class NotificationReadAllResponseSerializer(serializers.Serializer):
    updated_count = serializers.IntegerField()


class NotificationListQuerySerializer(serializers.Serializer):
    is_read = serializers.BooleanField(required=False)


class CustomerRewardStorefrontSerializer(serializers.ModelSerializer):
    template_id = serializers.IntegerField(source="template.id", read_only=True)
    template_title = serializers.CharField(source="template.title", read_only=True)
    description = serializers.CharField(
        source="template.description", read_only=True
    )
    reward_type = serializers.CharField(
        source="template.reward_type", read_only=True
    )
    discount_type = serializers.CharField(
        source="template.discount_type", read_only=True
    )
    discount_value = serializers.IntegerField(
        source="template.discount_value", read_only=True
    )
    max_discount_amount = serializers.IntegerField(
        source="template.max_discount_amount", read_only=True, allow_null=True
    )
    target_product_id = serializers.IntegerField(
        source="template.target_product_id", read_only=True, allow_null=True
    )
    target_product_name = serializers.CharField(
        source="template.target_product.name", read_only=True, default=None
    )
    free_quantity = serializers.IntegerField(
        source="template.free_quantity", read_only=True
    )
    min_order_amount = serializers.IntegerField(
        source="template.min_order_amount", read_only=True
    )
    state = serializers.SerializerMethodField()

    class Meta:
        model = CustomerReward
        fields = (
            "id",
            "template_id",
            "template_title",
            "description",
            "reward_type",
            "discount_type",
            "discount_value",
            "max_discount_amount",
            "target_product_id",
            "target_product_name",
            "free_quantity",
            "min_order_amount",
            "valid_from",
            "valid_until",
            "max_uses",
            "uses_count",
            "is_active",
            "state",
            "created_at",
        )
        read_only_fields = fields

    def get_state(self, obj: CustomerReward) -> str:
        return selectors.get_reward_state(obj)


class RewardListQuerySerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=("available", "all"), required=False, default="available"
    )


class TokenLogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class TokenRefreshRequestSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class TokenRefreshResponseSerializer(serializers.Serializer):
    access = serializers.CharField()
    refresh = serializers.CharField()