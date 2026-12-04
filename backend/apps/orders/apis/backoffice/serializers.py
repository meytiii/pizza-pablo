from __future__ import annotations

from typing import Any

from rest_framework import serializers

from apps.accounts.models import CustomerNote
from apps.orders.models import (
    CashShift,
    Expense,
    Order,
    OrderItem,
    OrderItemAddOn,
    PromoCode,
)


def _customer_phone(order: Order) -> str:
    """Customer phone with a clean fallback for anonymous walk-in orders."""
    return order.customer.phone if order.customer_id else order.guest_phone


def _customer_name(order: Order) -> str:
    if order.customer_id:
        return order.customer.full_name or order.guest_name
    return order.guest_name


class CustomerNoteSnapshotSerializer(serializers.ModelSerializer):
    author_phone = serializers.CharField(
        source="author.phone", allow_null=True, required=False
    )
    author_name = serializers.CharField(
        source="author.full_name", allow_null=True, required=False
    )

    class Meta:
        model = CustomerNote
        fields = ("text", "author_phone", "author_name", "created_at")
        read_only_fields = fields


class CustomerSnapshotSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    phone = serializers.CharField()
    full_name = serializers.CharField(allow_blank=True)


class OrderItemAddOnBackofficeSerializer(serializers.ModelSerializer):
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


class OrderItemBackofficeSerializer(serializers.ModelSerializer):
    addons = OrderItemAddOnBackofficeSerializer(many=True)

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


class OrderListBackofficeSerializer(serializers.ModelSerializer):
    customer_phone = serializers.SerializerMethodField()
    customer_full_name = serializers.SerializerMethodField()
    customer_name = serializers.SerializerMethodField()
    created_by_staff_phone = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = (
            "id",
            "daily_number",
            "status",
            "payment_status",
            "delivery_type",
            "payment_method",
            "customer_phone",
            "customer_full_name",
            "customer_name",
            "guest_name",
            "guest_phone",
            "created_by_staff_phone",
            "total_amount",
            "prep_time_minutes",
            "expected_ready_at",
            "is_printed",
            "cancellation_requested",
            "created_at",
            "paid_at",
        )
        read_only_fields = fields

    def get_customer_phone(self, obj: Order) -> str:
        return _customer_phone(obj)

    def get_customer_full_name(self, obj: Order) -> str:
        return obj.customer.full_name if obj.customer_id else ""

    def get_customer_name(self, obj: Order) -> str:
        return _customer_name(obj)

    def get_created_by_staff_phone(self, obj: Order) -> str | None:
        return obj.created_by_staff.phone if obj.created_by_staff_id else None


class OrderDetailBackofficeSerializer(serializers.ModelSerializer):
    customer = serializers.SerializerMethodField()
    customer_phone = serializers.SerializerMethodField()
    customer_name = serializers.SerializerMethodField()
    created_by_staff_phone = serializers.SerializerMethodField()
    items = OrderItemBackofficeSerializer(many=True)
    customer_notes = serializers.SerializerMethodField()
    refunded_by_phone = serializers.CharField(
        source="refunded_by.phone", read_only=True, default=None
    )

    class Meta:
        model = Order
        fields = (
            "id",
            "daily_number",
            "daily_number_date",
            "status",
            "payment_status",
            "delivery_type",
            "payment_method",
            "delivery_address_snapshot",
            "delivery_recipient_name",
            "delivery_recipient_phone",
            "customer",
            "customer_phone",
            "customer_name",
            "guest_name",
            "guest_phone",
            "created_by_staff_phone",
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
            "is_printed",
            "printed_at",
            "notes_to_kitchen",
            "expires_at",
            "canceled_at",
            "canceled_by_id",
            "cancellation_reason",
            "cancellation_requested",
            "cancellation_request_reason",
            "cancellation_requested_at",
            "cancellation_rejected",
            "cancellation_rejection_reason",
            "refund_card_number",
            "refund_tracking_code",
            "refunded_at",
            "refunded_by_phone",
            "created_at",
            "items",
            "customer_notes",
        )
        read_only_fields = fields

    def get_customer(self, obj: Order) -> dict[str, Any] | None:
        if obj.customer_id is None:
            return None
        return CustomerSnapshotSerializer(obj.customer).data

    def get_customer_phone(self, obj: Order) -> str:
        return _customer_phone(obj)

    def get_customer_name(self, obj: Order) -> str:
        return _customer_name(obj)

    def get_created_by_staff_phone(self, obj: Order) -> str | None:
        return obj.created_by_staff.phone if obj.created_by_staff_id else None

    def get_customer_notes(self, obj: Order) -> list[dict[str, Any]]:
        if obj.customer_id is None:
            return []
        return CustomerNoteSnapshotSerializer(
            obj.customer.notes.all(), many=True
        ).data


class LiveOrderSerializer(serializers.ModelSerializer):
    customer_phone = serializers.SerializerMethodField()
    customer_name = serializers.SerializerMethodField()
    created_by_staff_phone = serializers.SerializerMethodField()
    items = OrderItemBackofficeSerializer(many=True)
    customer_notes = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = (
            "id",
            "daily_number",
            "status",
            "delivery_type",
            "payment_method",
            "customer_phone",
            "customer_name",
            "guest_name",
            "guest_phone",
            "created_by_staff_phone",
            "delivery_address_snapshot",
            "reward_title_snapshot",
            "reward_discount_amount",
            "total_amount",
            "prep_time_minutes",
            "expected_ready_at",
            "paid_at",
            "is_printed",
            "printed_at",
            "notes_to_kitchen",
            "cancellation_requested",
            "cancellation_request_reason",
            "cancellation_requested_at",
            "created_at",
            "items",
            "customer_notes",
        )
        read_only_fields = fields

    def get_customer_phone(self, obj: Order) -> str:
        return _customer_phone(obj)

    def get_customer_name(self, obj: Order) -> str:
        return _customer_name(obj)

    def get_created_by_staff_phone(self, obj: Order) -> str | None:
        return obj.created_by_staff.phone if obj.created_by_staff_id else None

    def get_customer_notes(self, obj: Order) -> list[dict[str, Any]]:
        if obj.customer_id is None:
            return []
        return CustomerNoteSnapshotSerializer(
            obj.customer.notes.all(), many=True
        ).data


class BackofficeOrderListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = OrderListBackofficeSerializer(many=True)


class PrepTimeUpdateSerializer(serializers.Serializer):
    prep_time_minutes = serializers.IntegerField(min_value=1)


class CancelOrderSerializer(serializers.Serializer):
    reason = serializers.CharField(
        required=False, allow_blank=True, default=""
    )


class RejectCancellationSerializer(serializers.Serializer):
    reason = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=255,
        default="",
    )


class RecordRefundSerializer(serializers.Serializer):
    card_number = serializers.CharField(max_length=32)
    tracking_code = serializers.CharField(max_length=64)


# ---------------------------------------------------------------------------
# Promo codes
# ---------------------------------------------------------------------------
class PromoCodeSerializer(serializers.ModelSerializer):
    # Uniqueness is checked in the service so the error message stays Persian.
    code = serializers.CharField(max_length=50, validators=[])
    usage_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = PromoCode
        fields = (
            "id",
            "code",
            "discount_type",
            "discount_value",
            "max_discount_amount",
            "min_order_amount",
            "valid_from",
            "valid_until",
            "max_total_uses",
            "max_uses_per_customer",
            "first_order_only",
            "is_active",
            "usage_count",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "usage_count", "created_at", "updated_at")


class PromoCodeListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = PromoCodeSerializer(many=True)


# ---------------------------------------------------------------------------
# Sales analytics
# ---------------------------------------------------------------------------
class SalesAnalyticsQuerySerializer(serializers.Serializer):
    period = serializers.ChoiceField(
        choices=("today", "7d", "30d", "custom"),
        required=False,
        default="7d",
    )
    date_from = serializers.DateField(required=False, allow_null=True)
    date_to = serializers.DateField(required=False, allow_null=True)


class SalesAnalyticsKPISerializer(serializers.Serializer):
    period = serializers.CharField()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    gross_sales = serializers.IntegerField()
    refunded_count = serializers.IntegerField()
    refunded_amount = serializers.IntegerField()
    net_sales = serializers.IntegerField()
    paid_orders_count = serializers.IntegerField()
    average_order_value = serializers.IntegerField()
    total_delivery_fees = serializers.IntegerField()
    total_packaging_fees = serializers.IntegerField()
    total_discounts = serializers.IntegerField()


class TopProductSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    quantity = serializers.IntegerField()
    revenue = serializers.IntegerField()


class LeastSellingProductSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    quantity_sold = serializers.IntegerField()


class PeakHourSerializer(serializers.Serializer):
    hour = serializers.IntegerField()
    order_count = serializers.IntegerField()
    revenue = serializers.IntegerField()


class DailyTrendSerializer(serializers.Serializer):
    date = serializers.DateField()
    order_count = serializers.IntegerField()
    revenue = serializers.IntegerField()


class SalesAnalyticsSerializer(SalesAnalyticsKPISerializer):
    top_products = TopProductSerializer(many=True)
    least_selling_products = LeastSellingProductSerializer(many=True)
    peak_hours = PeakHourSerializer(many=True)
    daily_trend = DailyTrendSerializer(many=True)


# ---------------------------------------------------------------------------
# Daily shift / reconciliation
# ---------------------------------------------------------------------------
class ReconciliationOrderSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    daily_number = serializers.IntegerField(allow_null=True)
    customer_phone = serializers.CharField()
    total_amount = serializers.IntegerField()
    status = serializers.CharField()
    payment_status = serializers.CharField()
    refund_card_number = serializers.CharField(allow_blank=True)
    refund_tracking_code = serializers.CharField(allow_blank=True)
    refunded_by_phone = serializers.CharField(allow_null=True)
    refunded_at = serializers.DateTimeField(allow_null=True)
    canceled_at = serializers.DateTimeField(allow_null=True)


class CollectedBreakdownSerializer(serializers.Serializer):
    subtotal = serializers.IntegerField()
    delivery_fee = serializers.IntegerField()
    packaging_fee = serializers.IntegerField()
    promo_discount = serializers.IntegerField()
    reward_discount = serializers.IntegerField()


class PaymentMethodTotalSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    amount = serializers.IntegerField()


class PaymentMethodBreakdownSerializer(serializers.Serializer):
    ONLINE = PaymentMethodTotalSerializer()
    CASH = PaymentMethodTotalSerializer()
    CARD_POS = PaymentMethodTotalSerializer()


class DailyReconciliationSerializer(serializers.Serializer):
    date = serializers.DateField()
    collected_today_count = serializers.IntegerField()
    collected_today_amount = serializers.IntegerField()
    collected_breakdown = CollectedBreakdownSerializer()
    by_payment_method = PaymentMethodBreakdownSerializer()
    refunded_today_count = serializers.IntegerField()
    refunded_today_amount = serializers.IntegerField()
    refunded_orders = ReconciliationOrderSerializer(many=True)
    net_today_amount = serializers.IntegerField()
    expenses_today_count = serializers.IntegerField()
    expenses_today_amount = serializers.IntegerField()
    net_operating_balance = serializers.IntegerField()
    awaiting_refund_count = serializers.IntegerField()
    awaiting_refund_total_amount = serializers.IntegerField()
    awaiting_refund_orders = ReconciliationOrderSerializer(many=True)
    unpaid_canceled_today_count = serializers.IntegerField()


# ---------------------------------------------------------------------------
# Cashier POS order creation
# ---------------------------------------------------------------------------
class PosOrderItemAddOnSerializer(serializers.Serializer):
    addon_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=0)


class PosOrderItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1)
    addons = PosOrderItemAddOnSerializer(
        many=True, required=False, default=list
    )


class PosOrderCreateSerializer(serializers.Serializer):
    delivery_type = serializers.ChoiceField(choices=Order.DeliveryType.choices)
    payment_method = serializers.ChoiceField(
        choices=Order.PaymentMethod.choices
    )
    customer_phone = serializers.CharField(
        max_length=20, required=False, allow_blank=True, allow_null=True
    )
    guest_name = serializers.CharField(
        max_length=120, required=False, allow_blank=True, default=""
    )
    guest_phone = serializers.CharField(
        max_length=20, required=False, allow_blank=True, default=""
    )
    delivery_address_text = serializers.CharField(
        required=False, allow_blank=True, default=""
    )
    address_id = serializers.IntegerField(required=False, allow_null=True)
    is_out_of_zone = serializers.BooleanField(required=False, default=False)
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
    items = PosOrderItemSerializer(many=True)

    def validate_items(self, value: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if not value:
            raise serializers.ValidationError("حداقل یک آیتم لازم است.")
        return value


# ---------------------------------------------------------------------------
# Dual receipt payload
# ---------------------------------------------------------------------------
class ReceiptAddOnSerializer(serializers.Serializer):
    addon_name = serializers.CharField()
    quantity = serializers.IntegerField()
    unit_price = serializers.IntegerField(required=False)
    line_total = serializers.IntegerField(required=False)


class KitchenTicketItemSerializer(serializers.Serializer):
    name = serializers.CharField()
    quantity = serializers.IntegerField()
    is_reward_item = serializers.BooleanField()
    addons = ReceiptAddOnSerializer(many=True)


class CustomerReceiptItemSerializer(serializers.Serializer):
    name = serializers.CharField()
    quantity = serializers.IntegerField()
    unit_price = serializers.IntegerField()
    addons_total = serializers.IntegerField()
    line_total = serializers.IntegerField()
    is_reward_item = serializers.BooleanField()
    addons = ReceiptAddOnSerializer(many=True)


class KitchenTicketSerializer(serializers.Serializer):
    daily_number = serializers.IntegerField(allow_null=True)
    order_id = serializers.IntegerField()
    delivery_type = serializers.CharField()
    paid_at = serializers.DateTimeField(allow_null=True)
    notes_to_kitchen = serializers.CharField(allow_blank=True)
    items = KitchenTicketItemSerializer(many=True)


class CustomerReceiptSerializer(serializers.Serializer):
    daily_number = serializers.IntegerField(allow_null=True)
    order_id = serializers.IntegerField()
    delivery_type = serializers.CharField()
    payment_method = serializers.CharField()
    customer_phone = serializers.CharField(allow_blank=True)
    customer_subscription_code = serializers.CharField(allow_null=True)
    delivery_address_snapshot = serializers.CharField(allow_blank=True)
    items = CustomerReceiptItemSerializer(many=True)
    subtotal = serializers.IntegerField()
    delivery_fee = serializers.IntegerField()
    packaging_fee = serializers.IntegerField()
    promo_code_snapshot = serializers.CharField(allow_blank=True)
    discount_amount = serializers.IntegerField()
    reward_title_snapshot = serializers.CharField(allow_blank=True)
    reward_discount_amount = serializers.IntegerField()
    total_amount = serializers.IntegerField()
    paid_at = serializers.DateTimeField(allow_null=True)


class OrderReceiptSerializer(serializers.Serializer):
    order_id = serializers.IntegerField()
    daily_number = serializers.IntegerField(allow_null=True)
    delivery_type = serializers.CharField()
    payment_method = serializers.CharField()
    customer_phone = serializers.CharField(allow_blank=True)
    customer_name = serializers.CharField(allow_blank=True)
    customer_subscription_code = serializers.CharField(allow_null=True)
    paid_at = serializers.DateTimeField(allow_null=True)
    kitchen_ticket = KitchenTicketSerializer()
    customer_receipt = CustomerReceiptSerializer()


# ---------------------------------------------------------------------------
# Daily expenses
# ---------------------------------------------------------------------------
class ExpenseSerializer(serializers.ModelSerializer):
    amount = serializers.IntegerField(min_value=1)
    recorded_by_phone = serializers.CharField(
        source="recorded_by.phone", read_only=True, allow_null=True
    )
    recorded_by_name = serializers.CharField(
        source="recorded_by.full_name", read_only=True, allow_null=True
    )

    class Meta:
        model = Expense
        fields = (
            "id",
            "title",
            "category",
            "amount",
            "expense_date",
            "notes",
            "recorded_by_phone",
            "recorded_by_name",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "recorded_by_phone",
            "recorded_by_name",
            "created_at",
            "updated_at",
        )


class ExpenseListQuerySerializer(serializers.Serializer):
    category = serializers.ChoiceField(
        choices=Expense.Category.choices, required=False
    )
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)
    search = serializers.CharField(required=False, allow_blank=True)


class ExpenseListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    total_filtered_amount = serializers.IntegerField()
    results = ExpenseSerializer(many=True)


# ---------------------------------------------------------------------------
# Period profit & loss
# ---------------------------------------------------------------------------
class ProfitLossQuerySerializer(serializers.Serializer):
    period = serializers.ChoiceField(
        choices=("today", "7d", "30d", "custom"),
        required=False,
        default="7d",
    )
    date_from = serializers.DateField(required=False, allow_null=True)
    date_to = serializers.DateField(required=False, allow_null=True)


class RevenueBreakdownSerializer(serializers.Serializer):
    subtotal = serializers.IntegerField()
    delivery_fees = serializers.IntegerField()
    packaging_fees = serializers.IntegerField()
    promo_discounts = serializers.IntegerField()
    reward_discounts = serializers.IntegerField()


class ExpenseCategoryTotalSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    amount = serializers.IntegerField()


class ExpensesByCategorySerializer(serializers.Serializer):
    INGREDIENTS = ExpenseCategoryTotalSerializer()
    SALARIES = ExpenseCategoryTotalSerializer()
    DELIVERY = ExpenseCategoryTotalSerializer()
    RENT_UTILITIES = ExpenseCategoryTotalSerializer()
    OTHER = ExpenseCategoryTotalSerializer()


class ProfitLossSerializer(serializers.Serializer):
    period = serializers.CharField()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    gross_revenue = serializers.IntegerField()
    revenue_by_payment_method = PaymentMethodBreakdownSerializer()
    refunded_count = serializers.IntegerField()
    refunded_amount = serializers.IntegerField()
    net_revenue = serializers.IntegerField()
    breakdown = RevenueBreakdownSerializer()
    total_expenses = serializers.IntegerField()
    expenses_by_category = ExpensesByCategorySerializer()
    net_profit = serializers.IntegerField()


# ---------------------------------------------------------------------------
# Profit & loss time series
# ---------------------------------------------------------------------------
class ProfitLossSeriesQuerySerializer(serializers.Serializer):
    granularity = serializers.ChoiceField(
        choices=("monthly", "daily"), required=False, default="monthly"
    )
    months = serializers.IntegerField(
        required=False, min_value=1, max_value=24, default=6
    )
    period = serializers.ChoiceField(
        choices=("7d", "30d", "custom"), required=False, default="30d"
    )
    date_from = serializers.DateField(required=False, allow_null=True)
    date_to = serializers.DateField(required=False, allow_null=True)


class ProfitLossSeriesPointSerializer(serializers.Serializer):
    label = serializers.CharField()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    gross_revenue = serializers.IntegerField()
    refunded_amount = serializers.IntegerField()
    net_revenue = serializers.IntegerField()
    total_expenses = serializers.IntegerField()
    net_profit = serializers.IntegerField()
    orders_count = serializers.IntegerField()


class ProfitLossSeriesSummarySerializer(serializers.Serializer):
    gross_revenue = serializers.IntegerField()
    refunded_amount = serializers.IntegerField()
    net_revenue = serializers.IntegerField()
    total_expenses = serializers.IntegerField()
    net_profit = serializers.IntegerField()
    orders_count = serializers.IntegerField()


class ProfitLossSeriesSerializer(serializers.Serializer):
    granularity = serializers.CharField()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    summary = ProfitLossSeriesSummarySerializer()
    series = ProfitLossSeriesPointSerializer(many=True)


# ---------------------------------------------------------------------------
# Cash drawer shifts
# ---------------------------------------------------------------------------
class ShiftSerializer(serializers.ModelSerializer):
    opened_by_phone = serializers.CharField(
        source="opened_by.phone", read_only=True
    )
    opened_by_name = serializers.CharField(
        source="opened_by.full_name", read_only=True, allow_blank=True
    )
    closed_by_phone = serializers.CharField(
        source="closed_by.phone", read_only=True, default=None
    )
    closed_by_name = serializers.CharField(
        source="closed_by.full_name", read_only=True, default=None
    )

    class Meta:
        model = CashShift
        fields = (
            "id",
            "status",
            "opened_by_phone",
            "opened_by_name",
            "closed_by_phone",
            "closed_by_name",
            "opened_at",
            "closed_at",
            "opening_float",
            "expected_cash",
            "expected_card_pos",
            "online_sales_total",
            "actual_cash_counted",
            "actual_card_pos_counted",
            "cash_discrepancy",
            "card_pos_discrepancy",
            "closing_notes",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class ShiftOpenSerializer(serializers.Serializer):
    opening_float = serializers.IntegerField(
        required=False, min_value=0, default=0
    )


class ShiftCloseSerializer(serializers.Serializer):
    actual_cash_counted = serializers.IntegerField(min_value=0)
    actual_card_pos_counted = serializers.IntegerField(min_value=0)
    closing_notes = serializers.CharField(
        required=False, allow_blank=True, default=""
    )


class ActiveShiftSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    status = serializers.CharField()
    opened_by_phone = serializers.CharField()
    opened_by_name = serializers.CharField(allow_blank=True)
    opened_at = serializers.DateTimeField()
    opening_float = serializers.IntegerField()
    running_cash_sales = serializers.IntegerField()
    running_expected_cash = serializers.IntegerField()
    running_card_pos_sales = serializers.IntegerField()
    running_online_sales = serializers.IntegerField()
    paid_orders_count = serializers.IntegerField()


class CurrentShiftResponseSerializer(serializers.Serializer):
    active_shift = ActiveShiftSerializer(allow_null=True)


class ShiftListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = ShiftSerializer(many=True)
