"""Idempotent seed data for the browser E2E suite.

Run this before ``playwright test`` (the Playwright ``globalSetup`` does it
automatically). It reuses the staging seed for the catalog/CMS and then makes
the few guarantees the E2E scenarios depend on:

* the restaurant is open around the clock so orders are always accepted;
* a MANAGER and a CASHIER account with known passwords exist;
* the ``E2E10`` promo code is active and reusable;
* the dedicated E2E customer starts with no saved address;
* a reusable loyalty reward is available to the E2E customer;
* the dedicated block-test customer is unblocked;
* no cash shift is left OPEN from a previous run.
"""

from __future__ import annotations

from datetime import time, timedelta

from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import Customer, CustomerAddress, CustomerReward, RewardTemplate
from apps.catalog.models import Product
from apps.cms.models import RestaurantSettings
from apps.orders.models import CashShift, PromoCode

MANAGER_PHONE = "09120000001"
CASHIER_PHONE = "09120000002"
STAFF_PASSWORD = "TestPass123!"
E2E_CUSTOMER_PHONE = "09121111111"
BLOCK_TEST_CUSTOMER_PHONE = "09123333333"
PROMO_CODE = "E2E10"
REWARD_TITLE = "جایزه ۲۰٪ E2E"
E2E_PRODUCT_SLUG_PREFIX = "e2e-upload-"


class Command(BaseCommand):
    help = "Seed deterministic data for the Playwright E2E suite."

    @transaction.atomic
    def handle(self, *args: object, **options: object) -> None:
        call_command("seed_staging_data", verbosity=0)

        settings_obj = RestaurantSettings.objects.get(pk=1)
        settings_obj.open_time = time(0, 0)
        settings_obj.close_time = time(23, 59)
        settings_obj.is_temporarily_closed = False
        settings_obj.in_zone_delivery_fee = 50_000
        settings_obj.out_zone_delivery_fee = 100_000
        settings_obj.packaging_fee = 15_000
        settings_obj.min_delivery_order_amount = 150_000
        settings_obj.support_phone = "021-22005588"
        settings_obj.save()

        for phone, role, full_name in (
            (MANAGER_PHONE, Customer.StaffRole.MANAGER, "مدیر آزمایشی"),
            (CASHIER_PHONE, Customer.StaffRole.CASHIER, "صندوق‌دار آزمایشی"),
        ):
            customer, _ = Customer.objects.get_or_create(
                phone=phone,
                defaults={"full_name": full_name},
            )
            customer.full_name = full_name
            customer.is_staff = True
            customer.is_superuser = False
            customer.is_active = True
            customer.is_blocked = False
            customer.staff_role = role
            customer.set_password(STAFF_PASSWORD)
            customer.save()

        block_test_customer, _ = Customer.objects.get_or_create(
            phone=BLOCK_TEST_CUSTOMER_PHONE,
            defaults={"full_name": "مشتری تست مسدودسازی"},
        )
        block_test_customer.is_blocked = False
        block_test_customer.is_active = True
        block_test_customer.save(update_fields=["is_blocked", "is_active", "updated_at"])

        PromoCode.objects.update_or_create(
            code=PROMO_CODE,
            defaults={
                "discount_type": PromoCode.DiscountType.PERCENTAGE,
                "discount_value": 10,
                "max_discount_amount": 50_000,
                "min_order_amount": 0,
                "valid_from": None,
                "valid_until": None,
                "max_total_uses": None,
                "max_uses_per_customer": 1000,
                "first_order_only": False,
                "is_active": True,
            },
        )

        # A stable, reusable reward so the loyalty-reward checkout scenario
        # never depends on a previous run. Usage counters are reset instead of
        # deleting the row (order usages reference it with PROTECT).
        reward_template = RewardTemplate.objects.filter(title=REWARD_TITLE).first()
        if reward_template is None:
            reward_template = RewardTemplate.objects.create(title=REWARD_TITLE)
        reward_template.description = "تخفیف ۲۰ درصدی آزمایشی برای سناریوی E2E"
        reward_template.reward_type = RewardTemplate.RewardType.PERCENTAGE_DISCOUNT
        reward_template.discount_type = RewardTemplate.DiscountType.PERCENTAGE
        reward_template.discount_value = 20
        reward_template.max_discount_amount = 100_000
        reward_template.min_order_amount = 0
        reward_template.default_duration_days = 30
        reward_template.default_max_uses = 100
        reward_template.is_active = True
        reward_template.save()

        reward_customer = Customer.objects.get(phone=E2E_CUSTOMER_PHONE)
        customer_reward = (
            CustomerReward.objects.filter(
                customer=reward_customer, template=reward_template
            ).first()
        )
        if customer_reward is None:
            customer_reward = CustomerReward(
                customer=reward_customer, template=reward_template
            )
        customer_reward.valid_from = timezone.now() - timedelta(minutes=1)
        customer_reward.valid_until = timezone.now() + timedelta(days=30)
        customer_reward.max_uses = 100
        customer_reward.uses_count = 0
        customer_reward.is_active = True
        customer_reward.save()

        # The checkout scenario creates its own address through the UI.
        CustomerAddress.objects.filter(
            customer__phone=E2E_CUSTOMER_PHONE
        ).delete()

        # Products created by the image-upload scenario are disposable; soft
        # delete leftovers so a rerun can recreate the same deterministic slug.
        Product.objects.filter(slug__startswith=E2E_PRODUCT_SLUG_PREFIX).delete()

        # Leave no OPEN shift behind, whatever a previous (failed) run did.
        CashShift.objects.filter(status=CashShift.Status.OPEN).update(
            status=CashShift.Status.CLOSED,
            closed_at=timezone.now(),
            closing_notes="E2E reset",
        )

        transaction.on_commit(cache.clear)
        self.stdout.write(
            self.style.SUCCESS(
                "E2E seed complete (staff, promo, reward, open hours)."
            )
        )
