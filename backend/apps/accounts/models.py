from __future__ import annotations

from typing import Any

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

from common.models import BaseModel


class CustomerManager(BaseUserManager):
    use_in_migrations = True

    def create_user(
        self,
        phone: str,
        password: str | None = None,
        **extra_fields: Any,
    ) -> "Customer":
        if not phone:
            raise ValueError("Phone number is required")

        phone = str(phone).strip()
        user = self.model(phone=phone, **extra_fields)

        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()

        user.save(using=self._db)
        return user

    def create_superuser(
        self,
        phone: str,
        password: str,
        **extra_fields: Any,
    ) -> "Customer":
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")

        return self.create_user(phone=phone, password=password, **extra_fields)


class Customer(AbstractBaseUser, PermissionsMixin):
    class StaffRole(models.TextChoices):
        KITCHEN = "KITCHEN", "آشپزخانه"
        CASHIER = "CASHIER", "صندوقدار"
        MANAGER = "MANAGER", "مدیر کل"

    phone = models.CharField(max_length=15, unique=True, db_index=True)
    full_name = models.CharField(max_length=255, blank=True)
    birth_date = models.DateField(null=True, blank=True)
    subscription_code = models.CharField(
        max_length=20,
        unique=True,
        null=True,
        blank=True,
        db_index=True,
    )
    subscription_issued_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    is_blocked = models.BooleanField(default=False)
    #: Backoffice role. Only meaningful when ``is_staff`` is true. Kitchen is
    #: the fail-closed default: a row created without an explicit role never
    #: gets manager privileges by accident. Staff creation services always set
    #: the requested role explicitly.
    staff_role = models.CharField(
        max_length=16,
        choices=StaffRole.choices,
        default=StaffRole.KITCHEN,
        db_index=True,
    )
    date_joined = models.DateTimeField(auto_now_add=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = CustomerManager()

    USERNAME_FIELD = "phone"
    REQUIRED_FIELDS: list[str] = []

    class Meta:
        ordering = ("-created_at",)
        verbose_name = "Customer"
        verbose_name_plural = "Customers"

    def __str__(self) -> str:
        return self.phone

    @property
    def effective_staff_role(self) -> str:
        """A superuser is always treated as a manager, whatever the field says."""
        if self.is_superuser:
            return self.StaffRole.MANAGER
        return self.staff_role or self.StaffRole.KITCHEN


class CustomerAddress(BaseModel):
    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        related_name="addresses",
    )
    title = models.CharField(max_length=64, blank=True)
    address_text = models.TextField()
    recipient_name = models.CharField(max_length=128, blank=True)
    recipient_phone = models.CharField(max_length=15, blank=True)
    is_out_of_zone = models.BooleanField(default=False)
    is_default = models.BooleanField(default=False)

    class Meta(BaseModel.Meta):
        ordering = ("-is_default", "-created_at")
        constraints = [
            models.UniqueConstraint(
                fields=["customer"],
                condition=models.Q(is_default=True, deleted_at__isnull=True),
                name="unique_default_address_per_customer",
            ),
        ]
        verbose_name = "Customer Address"
        verbose_name_plural = "Customer Addresses"

    def __str__(self) -> str:
        return f"{self.customer.phone}: {self.address_text[:40]}"


class CustomerNotification(BaseModel):
    class Kind(models.TextChoices):
        ORDER_PAID = "ORDER_PAID", "Order paid"
        ORDER_READY = "ORDER_READY", "Order ready"
        ORDER_PREP_TIME_CHANGED = (
            "ORDER_PREP_TIME_CHANGED",
            "Order prep time changed",
        )
        ORDER_CANCELED = "ORDER_CANCELED", "Order canceled"
        ORDER_REFUNDED = "ORDER_REFUNDED", "Order refunded"
        PROMO = "PROMO", "Promo"
        SYSTEM = "SYSTEM", "System"

    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    kind = models.CharField(max_length=32, choices=Kind.choices)
    title = models.CharField(max_length=150)
    message = models.TextField()
    order = models.ForeignKey(
        "orders.Order",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="notifications",
    )
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ("-created_at",)
        indexes = [
            models.Index(
                fields=["customer", "is_read", "-created_at"],
                name="notif_cust_read_created_idx",
            ),
        ]
        verbose_name = "Customer Notification"
        verbose_name_plural = "Customer Notifications"

    def __str__(self) -> str:
        return f"{self.customer.phone}: {self.title}"


class CustomerNote(BaseModel):
    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        related_name="notes",
    )
    author = models.ForeignKey(
        Customer,
        on_delete=models.SET_NULL,
        related_name="authored_notes",
        null=True,
        blank=True,
    )
    text = models.TextField()

    class Meta(BaseModel.Meta):
        ordering = ("-created_at",)
        verbose_name = "Customer Note"
        verbose_name_plural = "Customer Notes"

    def __str__(self) -> str:
        return f"Note for {self.customer.phone} ({self.created_at:%Y-%m-%d})"


class RewardTemplate(BaseModel):
    """Reusable reward definition the manager assigns to customers."""

    class RewardType(models.TextChoices):
        FREE_DELIVERY = "FREE_DELIVERY", "Free delivery"
        PERCENTAGE_DISCOUNT = "PERCENTAGE_DISCOUNT", "Percentage discount"
        FIXED_DISCOUNT = "FIXED_DISCOUNT", "Fixed discount"
        PRODUCT_DISCOUNT = "PRODUCT_DISCOUNT", "Product discount"
        FREE_PRODUCT = "FREE_PRODUCT", "Free product"

    class DiscountType(models.TextChoices):
        PERCENTAGE = "PERCENTAGE", "Percentage"
        FIXED = "FIXED", "Fixed amount"

    title = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    reward_type = models.CharField(max_length=32, choices=RewardType.choices)
    #: ``PRODUCT_DISCOUNT`` only: percentage of the line total or a fixed toman
    #: amount. Other reward types derive their behaviour from ``reward_type``.
    discount_type = models.CharField(
        max_length=16,
        choices=DiscountType.choices,
        default=DiscountType.PERCENTAGE,
    )
    discount_value = models.PositiveIntegerField(default=0)
    max_discount_amount = models.PositiveIntegerField(null=True, blank=True)
    target_product = models.ForeignKey(
        "catalog.Product",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="reward_templates",
    )
    free_quantity = models.PositiveIntegerField(default=1)
    min_order_amount = models.PositiveIntegerField(default=0)
    default_duration_days = models.PositiveIntegerField(default=30)
    default_max_uses = models.PositiveIntegerField(null=True, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta(BaseModel.Meta):
        ordering = ("-created_at",)
        verbose_name = "Reward Template"
        verbose_name_plural = "Reward Templates"

    def __str__(self) -> str:
        return self.title


class CustomerReward(BaseModel):
    """A reward template assigned to one customer for a validity window."""

    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        related_name="rewards",
    )
    template = models.ForeignKey(
        RewardTemplate,
        on_delete=models.PROTECT,
        related_name="assignments",
    )
    assigned_by = models.ForeignKey(
        Customer,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="assigned_rewards",
    )
    valid_from = models.DateTimeField(default=timezone.now)
    valid_until = models.DateTimeField()
    max_uses = models.PositiveIntegerField(null=True, blank=True)
    uses_count = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta(BaseModel.Meta):
        ordering = ("-created_at",)
        indexes = [
            models.Index(
                fields=["customer", "is_active", "valid_until"],
                name="reward_cust_active_until_idx",
            ),
        ]
        verbose_name = "Customer Reward"
        verbose_name_plural = "Customer Rewards"

    def __str__(self) -> str:
        return f"{self.customer.phone}: {self.template.title}"


class AuditLog(models.Model):
    """Immutable record of a sensitive Backoffice operation."""

    actor = models.ForeignKey(
        Customer,
        null=True,
        on_delete=models.SET_NULL,
        related_name="audit_logs",
    )
    actor_phone_snapshot = models.CharField(max_length=20, blank=True)
    action = models.CharField(max_length=64, db_index=True)
    target_type = models.CharField(max_length=50, db_index=True)
    target_id = models.CharField(max_length=50, db_index=True)
    summary = models.CharField(max_length=255)
    changes = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ("-created_at", "-id")
        verbose_name = "Audit Log"
        verbose_name_plural = "Audit Logs"

    def __str__(self) -> str:
        return f"{self.action} {self.target_type}#{self.target_id}"


class CustomerRewardUsage(BaseModel):
    """One reward consumption per order (released when an unpaid order dies)."""

    customer_reward = models.ForeignKey(
        CustomerReward,
        on_delete=models.PROTECT,
        related_name="usages",
    )
    order = models.OneToOneField(
        "orders.Order",
        on_delete=models.CASCADE,
        related_name="reward_usage",
    )
    discount_amount = models.PositiveIntegerField(default=0)
    delivery_discount_amount = models.PositiveIntegerField(default=0)
    free_item_snapshot = models.CharField(max_length=255, blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Customer Reward Usage"
        verbose_name_plural = "Customer Reward Usages"

    def __str__(self) -> str:
        return f"reward {self.customer_reward_id} -> order {self.order_id}"