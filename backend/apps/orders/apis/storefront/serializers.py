from __future__ import annotations

from typing import Any

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.orders import selectors
from apps.orders.models import Order, OrderItem, OrderItemAddOn


class OrderItemAddOnReadSerializer(serializers.ModelSerializer):
    addon_id = serializers.IntegerField(source="addon.id")

    class Meta:
        model = OrderItemAddOn
        fields = (
            "addon_id",
            "addon_name_snapshot",
            "unit_price_snapshot",
            "quantity",
            "line_total",
        )
        read_only_fields = fields


class OrderItemReadSerializer(serializers.ModelSerializer):
    addons = OrderItemAddOnReadSerializer(many=True)

    class Meta:
        model = OrderItem
        fields = (
            "id",
            "product_name_snapshot",
            "unit_price_snapshot",
            "quantity",
            "addons_total",
            "line_total",
            "is_reward_item",
            "addons",
        )
        read_only_fields = fields


class CancellationStatusInfoSerializer(serializers.Serializer):
    can_request_cancellation = serializers.BooleanField()
    state = serializers.ChoiceField(
        choices=[
            "NONE",
            "REQUESTED_PENDING_REVIEW",
            "APPROVED_AWAITING_REFUND",
            "APPROVED_REFUNDED",
            "REJECTED_OR_COMPLETED",
            "REJECTED",
        ]
    )
    message = serializers.CharField()


class OrderReadSerializer(serializers.ModelSerializer):
    items = OrderItemReadSerializer(many=True)
    cancellation_status_info = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = (
            "id",
            "daily_number",
            "status",
            "payment_status",
            "delivery_type",
            "delivery_address_snapshot",
            "delivery_recipient_name",
            "delivery_recipient_phone",
            "subtotal",
            "delivery_fee",
            "packaging_fee",
            "promo_code_snapshot",
            "discount_amount",
            "reward_title_snapshot",
            "reward_discount_amount",
            "total_amount",
            "prep_time_minutes",
            "expected_ready_at",
            "paid_at",
            "notes_to_kitchen",
            "expires_at",
            "canceled_at",
            "cancellation_reason",
            "cancellation_requested",
            "cancellation_request_reason",
            "cancellation_requested_at",
            "refund_card_number",
            "refund_tracking_code",
            "refunded_at",
            "cancellation_status_info",
            "created_at",
            "items",
        )
        read_only_fields = fields

    @extend_schema_field(CancellationStatusInfoSerializer)
    def get_cancellation_status_info(self, obj: Order) -> dict[str, Any]:
        return selectors.get_cancellation_status_info(obj)


# ---------------------------------------------------------------------------
# Write serializers (input validation only)
# ---------------------------------------------------------------------------
class OrderItemAddOnWriteSerializer(serializers.Serializer):
    addon_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=0)


class OrderItemWriteSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1)
    addons = OrderItemAddOnWriteSerializer(many=True, required=False, default=list)


class OrderListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = OrderReadSerializer(many=True)


class CancellationRequestSerializer(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class StreamTokenResponseSerializer(serializers.Serializer):
    stream_token = serializers.CharField()
    expires_in = serializers.IntegerField()


class OrderCreateSerializer(serializers.Serializer):
    delivery_type = serializers.ChoiceField(choices=Order.DeliveryType.choices)
    address_id = serializers.IntegerField(required=False, allow_null=True)
    notes_to_kitchen = serializers.CharField(
        required=False, allow_blank=True, default=""
    )
    promo_code = serializers.CharField(
        max_length=50,
        required=False,
        allow_blank=True,
        allow_null=True,
    )
    customer_reward_id = serializers.IntegerField(
        required=False, allow_null=True, min_value=1
    )
    items = OrderItemWriteSerializer(many=True)

    def validate_items(self, value: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if not value:
            raise serializers.ValidationError("حداقل یک آیتم لازم است.")
        return value


class ValidatePromoSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=50)
    subtotal = serializers.IntegerField(min_value=0)


class ValidatePromoResponseSerializer(serializers.Serializer):
    code = serializers.CharField()
    discount_type = serializers.CharField()
    discount_value = serializers.IntegerField()
    discount_amount = serializers.IntegerField()
    subtotal = serializers.IntegerField()
    discounted_subtotal = serializers.IntegerField()


class ReorderAddOnSerializer(serializers.Serializer):
    addon_id = serializers.IntegerField()
    name = serializers.CharField()
    quantity = serializers.IntegerField()
    unit_price = serializers.IntegerField()
    line_total = serializers.IntegerField()


class ReorderItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    name = serializers.CharField()
    quantity = serializers.IntegerField()
    unit_price = serializers.IntegerField()
    addons = ReorderAddOnSerializer(many=True)
    line_total = serializers.IntegerField()


class ReorderResponseSerializer(serializers.Serializer):
    items = ReorderItemSerializer(many=True)
    warnings = serializers.ListField(child=serializers.CharField())


class PreviewRewardSerializer(serializers.Serializer):
    customer_reward_id = serializers.IntegerField(min_value=1)
    delivery_type = serializers.ChoiceField(choices=Order.DeliveryType.choices)
    address_id = serializers.IntegerField(required=False, allow_null=True)
    promo_code = serializers.CharField(
        max_length=50,
        required=False,
        allow_blank=True,
        allow_null=True,
    )
    items = OrderItemWriteSerializer(many=True)

    def validate_items(self, value: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if not value:
            raise serializers.ValidationError("حداقل یک آیتم لازم است.")
        return value


class PreviewRewardFreeItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    name = serializers.CharField()
    quantity = serializers.IntegerField()
    unit_price = serializers.IntegerField()
    line_total = serializers.IntegerField()


class PreviewRewardResponseSerializer(serializers.Serializer):
    customer_reward_id = serializers.IntegerField()
    title = serializers.CharField()
    reward_type = serializers.CharField()
    subtotal = serializers.IntegerField()
    promo_discount = serializers.IntegerField()
    reward_discount = serializers.IntegerField()
    delivery_discount_amount = serializers.IntegerField()
    delivery_fee = serializers.IntegerField()
    delivery_fee_estimated = serializers.BooleanField()
    packaging_fee = serializers.IntegerField()
    total_amount = serializers.IntegerField()
    free_item = PreviewRewardFreeItemSerializer(allow_null=True)