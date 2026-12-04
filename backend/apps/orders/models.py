from __future__ import annotations

from typing import Any

from django.db import models
from django.utils import timezone

from common.models import BaseModel


def normalize_promo_code(value: str) -> str:
    """Promo codes are case-insensitive and stored in a canonical form."""
    return (value or "").strip().upper()


class Order(BaseModel):
    class Status(models.TextChoices):
        PENDING_PAYMENT = "PENDING_PAYMENT", "Pending payment"
        PROCESSING = "PROCESSING", "Processing"
        READY = "READY", "Ready"
        COMPLETED = "COMPLETED", "Completed"
        CANCELED = "CANCELED", "Canceled"

    class PaymentStatus(models.TextChoices):
        UNPAID = "UNPAID", "Unpaid"
        PAID = "PAID", "Paid"
        AWAITING_REFUND = "AWAITING_REFUND", "Awaiting refund"
        REFUNDED = "REFUNDED", "Refunded"

    class DeliveryType(models.TextChoices):
        PICKUP = "PICKUP", "Pickup"
        DELIVERY = "DELIVERY", "Delivery"
        DINE_IN = "DINE_IN", "سالن (حضوری)"

    class PaymentMethod(models.TextChoices):
        ONLINE = "ONLINE", "پرداخت آنلاین"
        CASH = "CASH", "نقدی"
        CARD_POS = "CARD_POS", "کارتخوان حضوری"

    customer = models.ForeignKey(
        "accounts.Customer",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="orders",
    )
    #: Cashier/manager who created a walk-in POS order.
    created_by_staff = models.ForeignKey(
        "accounts.Customer",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="pos_created_orders",
    )
    #: Quick receipt details for a walk-in customer without an account.
    guest_phone = models.CharField(max_length=20, blank=True)
    guest_name = models.CharField(max_length=120, blank=True)
    payment_method = models.CharField(
        max_length=16,
        choices=PaymentMethod.choices,
        default=PaymentMethod.ONLINE,
        db_index=True,
    )

    status = models.CharField(
        max_length=32,
        choices=Status.choices,
        default=Status.PENDING_PAYMENT,
        db_index=True,
    )
    payment_status = models.CharField(
        max_length=32,
        choices=PaymentStatus.choices,
        default=PaymentStatus.UNPAID,
        db_index=True,
    )

    delivery_type = models.CharField(max_length=16, choices=DeliveryType.choices)
    delivery_address = models.ForeignKey(
        "accounts.CustomerAddress",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="orders",
    )
    delivery_address_snapshot = models.TextField(blank=True)
    delivery_recipient_name = models.CharField(max_length=128, blank=True)
    delivery_recipient_phone = models.CharField(max_length=15, blank=True)

    subtotal = models.PositiveIntegerField(default=0)
    delivery_fee = models.PositiveIntegerField(default=0)
    packaging_fee = models.PositiveIntegerField(default=0)
    promo_code_snapshot = models.CharField(max_length=50, blank=True)
    discount_amount = models.PositiveIntegerField(default=0)
    reward_title_snapshot = models.CharField(max_length=150, blank=True)
    reward_discount_amount = models.PositiveIntegerField(default=0)
    total_amount = models.PositiveIntegerField(default=0)

    prep_time_minutes = models.PositiveSmallIntegerField(default=0)
    expected_ready_at = models.DateTimeField(null=True, blank=True, db_index=True)
    paid_at = models.DateTimeField(null=True, blank=True, db_index=True)

    notes_to_kitchen = models.TextField(blank=True)

    is_printed = models.BooleanField(default=False, db_index=True)
    printed_at = models.DateTimeField(null=True, blank=True)

    daily_number = models.PositiveIntegerField(null=True, blank=True, db_index=True)
    daily_number_date = models.DateField(null=True, blank=True, db_index=True)

    expires_at = models.DateTimeField(null=True, blank=True, db_index=True)

    canceled_at = models.DateTimeField(null=True, blank=True)
    cancellation_reason = models.TextField(blank=True)
    cancellation_requested = models.BooleanField(default=False, db_index=True)
    cancellation_request_reason = models.TextField(blank=True)
    cancellation_requested_at = models.DateTimeField(null=True, blank=True)
    cancellation_rejected = models.BooleanField(default=False, db_index=True)
    cancellation_rejection_reason = models.CharField(max_length=255, blank=True)
    canceled_by = models.ForeignKey(
        "accounts.Customer",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="canceled_orders",
    )

    refund_card_number = models.CharField(max_length=32, blank=True)
    refund_tracking_code = models.CharField(max_length=64, blank=True)
    refunded_at = models.DateTimeField(null=True, blank=True, db_index=True)
    refunded_by = models.ForeignKey(
        "accounts.Customer",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="refunded_orders",
    )

    class Meta(BaseModel.Meta):
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["daily_number_date", "daily_number"],
                condition=models.Q(daily_number__isnull=False),
                name="unique_order_daily_number_per_date",
            ),
        ]
        indexes = [
            # Order lists and date filters always sort by creation time.
            models.Index(fields=["-created_at"], name="order_created_at_idx"),
        ]
        verbose_name = "Order"
        verbose_name_plural = "Orders"

    def __str__(self) -> str:
        label = self.daily_number or self.pk
        return f"Order #{label} ({self.status})"


class Expense(BaseModel):
    """A daily operating expense recorded by a manager for P&L reporting."""

    class Category(models.TextChoices):
        INGREDIENTS = "INGREDIENTS", "مواد اولیه"
        SALARIES = "SALARIES", "حقوق و دستمزد"
        DELIVERY = "DELIVERY", "پیک و حمل‌ونقل"
        RENT_UTILITIES = "RENT_UTILITIES", "اجاره و قبوض"
        OTHER = "OTHER", "متفرقه"

    title = models.CharField(max_length=150)
    category = models.CharField(
        max_length=32,
        choices=Category.choices,
        default=Category.OTHER,
        db_index=True,
    )
    amount = models.PositiveIntegerField()
    expense_date = models.DateField(
        default=timezone.localdate,
        db_index=True,
    )
    notes = models.TextField(blank=True)
    recorded_by = models.ForeignKey(
        "accounts.Customer",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="recorded_expenses",
    )

    class Meta(BaseModel.Meta):
        ordering = ("-expense_date", "-created_at")
        verbose_name = "Expense"
        verbose_name_plural = "Expenses"

    def __str__(self) -> str:
        return f"{self.title} ({self.amount} toman)"


class CashShift(BaseModel):
    """A cash-drawer shift with opening float and end-of-shift Z-report."""

    class Status(models.TextChoices):
        OPEN = "OPEN", "باز"
        CLOSED = "CLOSED", "بسته"

    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.OPEN,
        db_index=True,
    )
    opened_by = models.ForeignKey(
        "accounts.Customer",
        on_delete=models.PROTECT,
        related_name="opened_shifts",
    )
    closed_by = models.ForeignKey(
        "accounts.Customer",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="closed_shifts",
    )
    opened_at = models.DateTimeField(default=timezone.now, db_index=True)
    closed_at = models.DateTimeField(null=True, blank=True, db_index=True)
    opening_float = models.PositiveIntegerField(default=0)
    expected_cash = models.IntegerField(default=0)
    expected_card_pos = models.PositiveIntegerField(default=0)
    online_sales_total = models.PositiveIntegerField(default=0)
    actual_cash_counted = models.PositiveIntegerField(null=True, blank=True)
    actual_card_pos_counted = models.PositiveIntegerField(null=True, blank=True)
    cash_discrepancy = models.IntegerField(default=0)
    card_pos_discrepancy = models.IntegerField(default=0)
    closing_notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        ordering = ("-opened_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["status"],
                condition=models.Q(
                    status="OPEN", deleted_at__isnull=True
                ),
                name="unique_open_cash_shift",
            ),
        ]
        verbose_name = "Cash Shift"
        verbose_name_plural = "Cash Shifts"

    def __str__(self) -> str:
        return f"CashShift #{self.pk} ({self.status})"


class PromoCode(BaseModel):
    class DiscountType(models.TextChoices):
        PERCENTAGE = "PERCENTAGE", "Percentage"
        FIXED = "FIXED", "Fixed amount"

    code = models.CharField(max_length=50, db_index=True)
    discount_type = models.CharField(
        max_length=16,
        choices=DiscountType.choices,
        default=DiscountType.PERCENTAGE,
    )
    discount_value = models.PositiveIntegerField()
    max_discount_amount = models.PositiveIntegerField(null=True, blank=True)
    min_order_amount = models.PositiveIntegerField(default=0)
    valid_from = models.DateTimeField(null=True, blank=True)
    valid_until = models.DateTimeField(null=True, blank=True)
    max_total_uses = models.PositiveIntegerField(null=True, blank=True)
    max_uses_per_customer = models.PositiveIntegerField(default=1)
    first_order_only = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(
                fields=["code"],
                condition=models.Q(deleted_at__isnull=True),
                name="unique_active_promo_code",
            ),
        ]
        verbose_name = "Promo Code"
        verbose_name_plural = "Promo Codes"

    def __str__(self) -> str:
        return self.code

    def save(self, *args: Any, **kwargs: Any) -> None:
        self.code = normalize_promo_code(self.code)
        super().save(*args, **kwargs)


class PromoCodeUsage(BaseModel):
    promo_code = models.ForeignKey(
        PromoCode,
        on_delete=models.PROTECT,
        related_name="usages",
    )
    customer = models.ForeignKey(
        "accounts.Customer",
        on_delete=models.CASCADE,
        related_name="promo_usages",
    )
    order = models.OneToOneField(
        "orders.Order",
        on_delete=models.CASCADE,
        related_name="promo_usage",
    )
    discount_amount = models.PositiveIntegerField()

    class Meta(BaseModel.Meta):
        verbose_name = "Promo Code Usage"
        verbose_name_plural = "Promo Code Usages"

    def __str__(self) -> str:
        return f"{self.promo_code_id} -> order {self.order_id}"


class OrderItem(BaseModel):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(
        "catalog.Product",
        on_delete=models.PROTECT,
        related_name="order_items",
    )
    product_name_snapshot = models.CharField(max_length=255)
    unit_price_snapshot = models.PositiveIntegerField()
    quantity = models.PositiveSmallIntegerField()
    addons_total = models.PositiveIntegerField(default=0)
    line_total = models.PositiveIntegerField()
    #: True for a free item injected by a ``FREE_PRODUCT`` reward; the thermal
    #: receipt prints it at 0 toman and the kitchen sees it is a gift.
    is_reward_item = models.BooleanField(default=False)

    class Meta(BaseModel.Meta):
        ordering = ("id",)
        verbose_name = "Order Item"
        verbose_name_plural = "Order Items"

    def __str__(self) -> str:
        return f"{self.product_name_snapshot} x{self.quantity}"


class OrderItemAddOn(BaseModel):
    order_item = models.ForeignKey(
        OrderItem, on_delete=models.CASCADE, related_name="addons"
    )
    addon = models.ForeignKey(
        "catalog.AddOn",
        on_delete=models.PROTECT,
        related_name="order_item_addons",
    )
    addon_name_snapshot = models.CharField(max_length=128)
    unit_price_snapshot = models.PositiveIntegerField()
    quantity = models.PositiveSmallIntegerField()
    line_total = models.PositiveIntegerField()

    class Meta(BaseModel.Meta):
        ordering = ("id",)
        verbose_name = "Order Item Add-on"
        verbose_name_plural = "Order Item Add-ons"

    def __str__(self) -> str:
        return f"{self.addon_name_snapshot} x{self.quantity}"