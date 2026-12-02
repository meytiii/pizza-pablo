from __future__ import annotations

from rest_framework import serializers

from apps.accounts import selectors
from apps.accounts.models import (
    AuditLog,
    Customer,
    CustomerAddress,
    CustomerNote,
    CustomerReward,
    RewardTemplate,
)
from apps.catalog.models import Product
from apps.orders.models import Order


class CustomerListSerializer(serializers.ModelSerializer):
    subscription_code = serializers.CharField(read_only=True, allow_null=True)
    subscription_issued_at = serializers.DateTimeField(
        read_only=True, allow_null=True
    )
    paid_orders_count = serializers.SerializerMethodField()
    total_spent = serializers.SerializerMethodField()
    avg_orders_per_month = serializers.SerializerMethodField()
    active_rewards_count = serializers.SerializerMethodField()

    class Meta:
        model = Customer
        fields = (
            "id",
            "phone",
            "full_name",
            "is_blocked",
            "is_active",
            "subscription_code",
            "subscription_issued_at",
            "paid_orders_count",
            "total_spent",
            "avg_orders_per_month",
            "active_rewards_count",
            "date_joined",
            "created_at",
        )
        read_only_fields = fields

    def get_paid_orders_count(self, obj: Customer) -> int:
        return int(getattr(obj, "paid_orders_count", 0) or 0)

    def get_total_spent(self, obj: Customer) -> int:
        return int(getattr(obj, "total_spent", 0) or 0)

    def get_avg_orders_per_month(self, obj: Customer) -> float:
        return round(float(getattr(obj, "avg_orders_per_month", 0) or 0), 2)

    def get_active_rewards_count(self, obj: Customer) -> int:
        return int(getattr(obj, "active_rewards_count", 0) or 0)


class CustomerListQuerySerializer(serializers.Serializer):
    """Validated CRM segmentation filters."""

    search = serializers.CharField(required=False, allow_blank=True)
    is_blocked = serializers.BooleanField(required=False)
    has_subscription = serializers.BooleanField(required=False)
    min_orders = serializers.IntegerField(required=False, min_value=0)
    max_orders = serializers.IntegerField(required=False, min_value=0)
    min_total_spent = serializers.IntegerField(required=False, min_value=0)
    min_avg_orders_per_month = serializers.FloatField(required=False, min_value=0)
    min_aov = serializers.IntegerField(required=False, min_value=0)
    product_id = serializers.IntegerField(required=False, min_value=1)
    min_product_purchases = serializers.IntegerField(required=False, min_value=1)
    inactive_days = serializers.IntegerField(required=False, min_value=0)


class CustomerAddressBackofficeSerializer(serializers.ModelSerializer):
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
            "created_at",
        )
        read_only_fields = fields


class CustomerNoteSerializer(serializers.ModelSerializer):
    author_phone = serializers.CharField(source="author.phone", read_only=True, default=None)

    class Meta:
        model = CustomerNote
        fields = (
            "id",
            "text",
            "author_phone",
            "created_at",
        )
        read_only_fields = fields


class CustomerNoteCreateSerializer(serializers.Serializer):
    text = serializers.CharField(allow_blank=False, trim_whitespace=True)


class CustomerOrderSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Order
        fields = (
            "id",
            "daily_number",
            "status",
            "payment_status",
            "delivery_type",
            "total_amount",
            "created_at",
        )
        read_only_fields = fields


class CustomerDetailSerializer(serializers.Serializer):
    id = serializers.IntegerField(source="customer.id")
    phone = serializers.CharField(source="customer.phone")
    full_name = serializers.CharField(source="customer.full_name")
    is_blocked = serializers.BooleanField(source="customer.is_blocked")
    is_active = serializers.BooleanField(source="customer.is_active")
    subscription_code = serializers.CharField(
        source="customer.subscription_code", allow_null=True
    )
    subscription_issued_at = serializers.DateTimeField(
        source="customer.subscription_issued_at", allow_null=True
    )
    date_joined = serializers.DateTimeField(source="customer.date_joined")
    created_at = serializers.DateTimeField(source="customer.created_at")

    addresses = CustomerAddressBackofficeSerializer(many=True)
    notes = CustomerNoteSerializer(many=True)
    recent_orders = CustomerOrderSummarySerializer(many=True)

    orders_count = serializers.IntegerField()
    completed_orders_count = serializers.IntegerField()
    lifetime_value = serializers.IntegerField()
    paid_orders_count = serializers.IntegerField()
    total_spent = serializers.IntegerField()
    avg_orders_per_month = serializers.FloatField()
    active_rewards_count = serializers.IntegerField()
    last_order_at = serializers.DateTimeField(allow_null=True)


class CustomerUpdateSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    is_blocked = serializers.BooleanField(required=False)
    is_active = serializers.BooleanField(required=False)


class StaffLoginSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    password = serializers.CharField(max_length=128, write_only=True)


class StaffProfileSerializer(serializers.ModelSerializer):
    staff_role = serializers.SerializerMethodField()

    class Meta:
        model = Customer
        fields = (
            "id",
            "phone",
            "full_name",
            "is_staff",
            "is_superuser",
            "staff_role",
            "date_joined",
        )
        read_only_fields = fields

    def get_staff_role(self, obj: Customer) -> str:
        return obj.effective_staff_role


class StaffLoginResponseSerializer(serializers.Serializer):
    user = StaffProfileSerializer()
    csrf_token = serializers.CharField()


class CustomerListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = CustomerListSerializer(many=True)


# ---------------------------------------------------------------------------
# Rewards
# ---------------------------------------------------------------------------
class RewardTemplateSerializer(serializers.ModelSerializer):
    target_product = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.all(),
        required=False,
        allow_null=True,
    )
    target_product_name = serializers.CharField(
        source="target_product.name", read_only=True, default=None
    )

    class Meta:
        model = RewardTemplate
        fields = (
            "id",
            "title",
            "description",
            "reward_type",
            "discount_type",
            "discount_value",
            "max_discount_amount",
            "target_product",
            "target_product_name",
            "free_quantity",
            "min_order_amount",
            "default_duration_days",
            "default_max_uses",
            "is_active",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "target_product_name",
            "created_at",
            "updated_at",
        )


class RewardTemplateListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = RewardTemplateSerializer(many=True)


class CustomerRewardSerializer(serializers.ModelSerializer):
    customer_id = serializers.IntegerField(read_only=True)
    template_id = serializers.IntegerField(source="template.id", read_only=True)
    template_title = serializers.CharField(source="template.title", read_only=True)
    description = serializers.CharField(
        source="template.description", read_only=True
    )
    reward_type = serializers.CharField(
        source="template.reward_type", read_only=True
    )
    discount_value = serializers.IntegerField(
        source="template.discount_value", read_only=True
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
    assigned_by_phone = serializers.CharField(
        source="assigned_by.phone", read_only=True, default=None
    )
    state = serializers.SerializerMethodField()
    is_usable = serializers.SerializerMethodField()

    class Meta:
        model = CustomerReward
        fields = (
            "id",
            "customer_id",
            "template_id",
            "template_title",
            "description",
            "reward_type",
            "discount_value",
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
            "is_usable",
            "assigned_by_phone",
            "created_at",
        )
        read_only_fields = fields

    def get_state(self, obj: CustomerReward) -> str:
        return selectors.get_reward_state(obj)

    def get_is_usable(self, obj: CustomerReward) -> bool:
        return selectors.is_reward_usable(obj)


class RewardAssignSerializer(serializers.Serializer):
    template_id = serializers.IntegerField(min_value=1)
    customer_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        allow_empty=False,
    )
    #: Same keys as the CRM customer list filters; used when no IDs are given.
    filters = serializers.DictField(required=False)
    duration_days = serializers.IntegerField(required=False, min_value=1)
    max_uses = serializers.IntegerField(
        required=False, allow_null=True, min_value=1
    )
    send_sms = serializers.BooleanField(required=False, default=False)

    def validate_filters(self, value: dict) -> dict:
        allowed = set(CustomerListQuerySerializer().fields)
        unknown = sorted(set(value) - allowed)
        if unknown:
            raise serializers.ValidationError(
                f"فیلترهای ناشناخته: {', '.join(unknown)}"
            )
        query = CustomerListQuerySerializer(data=value)
        query.is_valid(raise_exception=True)
        return dict(query.validated_data)

    def validate(self, attrs: dict) -> dict:
        if not attrs.get("customer_ids") and not attrs.get("filters"):
            raise serializers.ValidationError(
                {
                    "customer_ids": (
                        "شناسه مشتری‌ها یا فیلترهای مشتری الزامی است."
                    )
                }
            )
        return attrs


class RewardAssignResponseSerializer(serializers.Serializer):
    created_count = serializers.IntegerField()
    valid_until = serializers.DateTimeField()


class SubscriptionIssueResponseSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    phone = serializers.CharField()
    full_name = serializers.CharField(allow_blank=True)
    subscription_code = serializers.CharField(allow_null=True)
    subscription_issued_at = serializers.DateTimeField(allow_null=True)


# ---------------------------------------------------------------------------
# Staff management
# ---------------------------------------------------------------------------
class StaffListSerializer(serializers.ModelSerializer):
    staff_role = serializers.SerializerMethodField()

    class Meta:
        model = Customer
        fields = (
            "id",
            "phone",
            "full_name",
            "staff_role",
            "is_active",
            "is_blocked",
            "is_superuser",
            "last_login",
            "date_joined",
        )
        read_only_fields = fields

    def get_staff_role(self, obj: Customer) -> str:
        return obj.effective_staff_role


class StaffListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = StaffListSerializer(many=True)


class StaffCreateSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    full_name = serializers.CharField(
        max_length=255, required=False, allow_blank=True, default=""
    )
    password = serializers.CharField(max_length=128, write_only=True)
    staff_role = serializers.ChoiceField(
        choices=Customer.StaffRole.choices,
        default=Customer.StaffRole.MANAGER,
    )
    #: Required only when the phone belongs to an existing customer account.
    confirm_promotion = serializers.BooleanField(default=False)


class StaffUpdateSerializer(serializers.Serializer):
    full_name = serializers.CharField(
        max_length=255, required=False, allow_blank=True
    )
    staff_role = serializers.ChoiceField(
        choices=Customer.StaffRole.choices, required=False
    )
    is_active = serializers.BooleanField(required=False)
    is_blocked = serializers.BooleanField(required=False)

    def validate(self, attrs: dict) -> dict:
        if not attrs:
            raise serializers.ValidationError(
                {"detail": "حداقل یک فیلد برای ویرایش لازم است."}
            )
        return attrs


class StaffPasswordResetSerializer(serializers.Serializer):
    new_password = serializers.CharField(max_length=128, write_only=True)


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(max_length=128, write_only=True)
    new_password = serializers.CharField(max_length=128, write_only=True)


# ---------------------------------------------------------------------------
# Audit log
# ---------------------------------------------------------------------------
class AuditLogQuerySerializer(serializers.Serializer):
    action = serializers.CharField(required=False, allow_blank=True)
    target_type = serializers.CharField(required=False, allow_blank=True)
    target_id = serializers.CharField(required=False, allow_blank=True)
    actor_id = serializers.IntegerField(required=False, min_value=1)
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)


class AuditLogSerializer(serializers.ModelSerializer):
    actor_id = serializers.IntegerField(read_only=True, allow_null=True)

    class Meta:
        model = AuditLog
        fields = (
            "id",
            "actor_id",
            "actor_phone_snapshot",
            "action",
            "target_type",
            "target_id",
            "summary",
            "changes",
            "ip_address",
            "created_at",
        )
        read_only_fields = fields


class AuditLogListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = AuditLogSerializer(many=True)