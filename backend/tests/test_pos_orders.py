from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts import services as account_services
from apps.accounts.models import (
    AuditLog,
    Customer,
    CustomerAddress,
    CustomerNotification,
    RewardTemplate,
)
from apps.catalog.models import ProductAddOn
from apps.orders import selectors, services
from apps.orders.models import Order, PromoCode, PromoCodeUsage
from common.exceptions import ValidationError

PASSWORD = "testpass123"


def _staff(phone: str, role: str) -> Customer:
    return Customer.objects.create_user(
        phone=phone,
        password=PASSWORD,
        is_staff=True,
        staff_role=role,
    )


def _client(user: Customer) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _pos(staff: Customer, product, **overrides) -> Order:
    items = overrides.pop(
        "items",
        [{"product_id": product.pk, "quantity": 1, "addons": []}],
    )
    payload = {
        "delivery_type": Order.DeliveryType.DINE_IN,
        "payment_method": Order.PaymentMethod.CASH,
        "items": items,
    }
    payload.update(overrides)
    return services.create_pos_order(staff=staff, **payload)


@pytest.fixture
def cashier(db) -> Customer:
    return _staff("09122000001", Customer.StaffRole.CASHIER)


@pytest.fixture
def kitchen(db) -> Customer:
    return _staff("09122000002", Customer.StaffRole.KITCHEN)


@pytest.fixture
def manager(db) -> Customer:
    return _staff("09122000003", Customer.StaffRole.MANAGER)


class TestPosCreationAndFees:
    def test_dine_in_is_paid_processing_and_without_fees(
        self, cashier, product, restaurant_settings
    ):
        restaurant_settings.packaging_fee = 15_000
        restaurant_settings.save(update_fields=["packaging_fee"])

        order = _pos(
            cashier,
            product,
            delivery_type=Order.DeliveryType.DINE_IN,
            payment_method=Order.PaymentMethod.CASH,
            notes_to_kitchen="بدون سس",
        )

        assert order.status == Order.Status.PROCESSING
        assert order.payment_status == Order.PaymentStatus.PAID
        assert order.payment_method == Order.PaymentMethod.CASH
        assert order.paid_at is not None
        assert order.expected_ready_at == order.paid_at + timedelta(
            minutes=order.prep_time_minutes
        )
        assert order.delivery_fee == 0
        assert order.packaging_fee == 0
        assert order.total_amount == order.subtotal
        assert order.daily_number == 1
        assert order.daily_number_date == timezone.localdate()
        assert order.created_by_staff_id == cashier.pk
        assert order.notes_to_kitchen == "بدون سس"

    def test_customer_is_created_from_phone(self, cashier, product, restaurant_settings):
        order = _pos(cashier, product, customer_phone="09121234567")

        assert order.customer is not None
        assert order.customer.phone == "09121234567"
        assert order.guest_phone == ""

    def test_phone_is_normalized(self, cashier, product, restaurant_settings):
        order = _pos(cashier, product, customer_phone="+98 912 123 4567")

        assert order.customer is not None
        assert order.customer.phone == "09121234567"

    def test_pickup_charges_packaging_only(
        self, cashier, product, restaurant_settings
    ):
        restaurant_settings.packaging_fee = 10_000
        restaurant_settings.save(update_fields=["packaging_fee"])

        order = _pos(
            cashier,
            product,
            delivery_type=Order.DeliveryType.PICKUP,
            payment_method=Order.PaymentMethod.CARD_POS,
        )

        assert order.delivery_fee == 0
        assert order.packaging_fee == 10_000
        assert order.payment_method == Order.PaymentMethod.CARD_POS

    def test_delivery_fee_uses_requested_zone(
        self, cashier, product, restaurant_settings
    ):
        restaurant_settings.in_zone_delivery_fee = 20_000
        restaurant_settings.out_zone_delivery_fee = 45_000
        restaurant_settings.packaging_fee = 5_000
        restaurant_settings.save(
            update_fields=[
                "in_zone_delivery_fee",
                "out_zone_delivery_fee",
                "packaging_fee",
            ]
        )

        in_zone = _pos(
            cashier,
            product,
            delivery_type=Order.DeliveryType.DELIVERY,
            delivery_address_text="خیابان اول",
        )
        out_zone = _pos(
            cashier,
            product,
            delivery_type=Order.DeliveryType.DELIVERY,
            delivery_address_text="خیابان دور",
            is_out_of_zone=True,
        )

        assert in_zone.delivery_fee == 20_000
        assert in_zone.packaging_fee == 5_000
        assert out_zone.delivery_fee == 45_000

    def test_delivery_requires_address_text(
        self, cashier, product, restaurant_settings
    ):
        with pytest.raises(ValidationError) as exc:
            _pos(
                cashier,
                product,
                delivery_type=Order.DeliveryType.DELIVERY,
            )

        assert exc.value.code == "VALIDATION_ERROR"
        assert Order.objects.count() == 0

    def test_delivery_uses_saved_address_zone(
        self, cashier, customer, product, restaurant_settings
    ):
        customer.phone = "09121234567"
        customer.save(update_fields=["phone"])
        address = CustomerAddress.objects.create(
            customer=customer,
            address_text="آدرس ذخیره‌شده",
            recipient_name="سارا",
            recipient_phone="09129999999",
            is_out_of_zone=True,
        )

        order = _pos(
            cashier,
            product,
            customer_phone=customer.phone,
            delivery_type=Order.DeliveryType.DELIVERY,
            address_id=address.pk,
            is_out_of_zone=False,
        )

        assert order.delivery_fee == restaurant_settings.out_zone_delivery_fee
        assert order.delivery_address_snapshot == "آدرس ذخیره‌شده"
        assert order.delivery_recipient_name == "سارا"
        assert order.delivery_recipient_phone == "09129999999"

    def test_online_payment_is_rejected_on_pos(
        self, cashier, product, restaurant_settings
    ):
        with pytest.raises(ValidationError) as exc:
            _pos(
                cashier,
                product,
                payment_method=Order.PaymentMethod.ONLINE,
            )

        assert exc.value.code == "VALIDATION_ERROR"
        assert Order.objects.count() == 0

    def test_pos_ignores_store_hours_and_minimum_delivery(
        self, cashier, product, restaurant_settings
    ):
        restaurant_settings.is_temporarily_closed = True
        restaurant_settings.min_delivery_order_amount = 10_000_000
        restaurant_settings.save(
            update_fields=[
                "is_temporarily_closed",
                "min_delivery_order_amount",
            ]
        )

        order = _pos(
            cashier,
            product,
            delivery_type=Order.DeliveryType.DELIVERY,
            delivery_address_text="آدرس",
        )

        assert order.status == Order.Status.PROCESSING
        assert order.payment_status == Order.PaymentStatus.PAID

    def test_blocked_customer_is_rejected(
        self, cashier, product, restaurant_settings
    ):
        Customer.objects.create_user(phone="09121234567", is_blocked=True)

        with pytest.raises(ValidationError) as exc:
            _pos(cashier, product, customer_phone="09121234567")

        assert exc.value.code == "ACCOUNT_BLOCKED"
        assert Order.objects.count() == 0

    def test_benefits_require_a_customer(self, cashier, product, restaurant_settings):
        with pytest.raises(ValidationError) as exc:
            _pos(cashier, product, promo_code="SAVE10")

        assert exc.value.code == "CUSTOMER_REQUIRED_FOR_BENEFIT"
        assert Order.objects.count() == 0

    def test_invalid_guest_phone_is_rejected(
        self, cashier, product, restaurant_settings
    ):
        with pytest.raises(ValidationError):
            _pos(cashier, product, guest_phone="12345")

        assert Order.objects.count() == 0

    def test_daily_numbers_are_sequential(
        self, cashier, product, restaurant_settings
    ):
        first = _pos(cashier, product)
        second = _pos(cashier, product)

        assert first.daily_number == 1
        assert second.daily_number == 2

    def test_addons_are_priced(
        self, cashier, product, addon, restaurant_settings
    ):
        ProductAddOn.objects.create(
            product=product, addon=addon, min_quantity=0, max_quantity=2
        )

        order = _pos(
            cashier,
            product,
            items=[
                {
                    "product_id": product.pk,
                    "quantity": 2,
                    "addons": [{"addon_id": addon.pk, "quantity": 1}],
                }
            ],
        )

        assert order.subtotal == product.price * 2 + addon.price
        assert order.items.first().addons_total == addon.price


class TestPosAnonymousOrders:
    def test_walk_in_without_customer(self, cashier, product, restaurant_settings):
        order = _pos(cashier, product, guest_name="علی", guest_phone="09121234567")

        assert order.customer_id is None
        assert order.guest_name == "علی"
        assert order.guest_phone == "09121234567"
        assert not CustomerNotification.objects.filter(order=order).exists()

    def test_guest_order_survives_cancel_refund_and_reports(
        self, cashier, manager, product, restaurant_settings
    ):
        order = _pos(
            cashier,
            product,
            guest_name="مهمان",
            guest_phone="09121234567",
            delivery_type=Order.DeliveryType.DINE_IN,
        )

        services.cancel_order_by_manager(
            order_id=order.pk, manager=manager, reason="انصراف"
        )
        order = selectors.get_order_backoffice(order.pk)
        assert order.payment_status == Order.PaymentStatus.AWAITING_REFUND

        services.record_refund(
            order_id=order.pk,
            manager=manager,
            card_number="6037991234567890",
            tracking_code="TRACK-1",
        )
        order = selectors.get_order_backoffice(order.pk)
        assert order.payment_status == Order.PaymentStatus.REFUNDED

        manager_client = _client(manager)
        reconciliation = manager_client.get(
            "/api/v1/backoffice/reports/daily-reconciliation/"
        )
        assert reconciliation.status_code == 200
        row = reconciliation.json()["refunded_orders"][0]
        assert row["customer_phone"] == "09121234567"

        analytics = manager_client.get(
            "/api/v1/backoffice/analytics/sales/?period=today"
        )
        assert analytics.status_code == 200

        detail = manager_client.get(f"/api/v1/backoffice/orders/{order.pk}/")
        assert detail.status_code == 200
        assert detail.json()["customer"] is None
        assert detail.json()["customer_phone"] == "09121234567"
        assert detail.json()["customer_notes"] == []

        listing = manager_client.get("/api/v1/backoffice/orders/")
        assert listing.status_code == 200
        assert listing.json()["results"][0]["customer_phone"] == "09121234567"

        live = manager_client.get("/api/v1/backoffice/orders/live/")
        assert live.status_code == 200

    def test_guest_order_ready_and_prep_time(self, cashier, manager, product, restaurant_settings):
        order = _pos(cashier, product, guest_name="مهمان", guest_phone="09121234567")

        services.mark_order_ready(order_id=order.pk)
        services.update_prep_time(order_id=order.pk, new_prep_time_minutes=25)

        order.refresh_from_db()
        assert order.status == Order.Status.READY
        assert order.prep_time_minutes == 25
        assert not CustomerNotification.objects.filter(order=order).exists()


class TestPosLoyalty:
    def test_vip_and_order_paid_notification_are_issued(
        self, cashier, product, restaurant_settings
    ):
        restaurant_settings.subscription_min_orders = 1
        restaurant_settings.save(update_fields=["subscription_min_orders"])

        order = _pos(cashier, product, customer_phone="09121234567")

        customer = order.customer
        assert customer is not None
        customer.refresh_from_db()
        assert customer.subscription_code == "VIP-1001"
        assert CustomerNotification.objects.filter(
            customer=customer,
            order=order,
            kind=CustomerNotification.Kind.ORDER_PAID,
        ).exists()
        assert CustomerNotification.objects.filter(
            customer=customer,
            kind=CustomerNotification.Kind.SYSTEM,
            message__contains="VIP-1001",
        ).exists()

    def test_promo_code_is_applied_and_consumed(
        self, cashier, product, restaurant_settings
    ):
        PromoCode.objects.create(
            code="SAVE10",
            discount_type=PromoCode.DiscountType.PERCENTAGE,
            discount_value=10,
        )

        order = _pos(
            cashier,
            product,
            customer_phone="09121234567",
            items=[{"product_id": product.pk, "quantity": 4, "addons": []}],
            promo_code="save10",
        )

        assert order.discount_amount == product.price * 4 * 10 // 100
        assert order.promo_code_snapshot == "SAVE10"
        assert order.total_amount == order.subtotal - order.discount_amount
        assert PromoCodeUsage.objects.filter(order=order).count() == 1

    def test_customer_reward_is_applied(
        self, cashier, product, restaurant_settings
    ):
        customer = Customer.objects.create_user(phone="09121234567")
        template = account_services.create_reward_template(
            data={
                "title": "تخفیف ۲۰ درصدی",
                "reward_type": RewardTemplate.RewardType.PERCENTAGE_DISCOUNT,
                "discount_value": 20,
            }
        )
        reward = account_services.assign_reward_template(
            template_id=template.pk,
            customer_ids=[customer.pk],
        )[0]

        order = _pos(
            cashier,
            product,
            customer_phone="09121234567",
            items=[{"product_id": product.pk, "quantity": 2, "addons": []}],
            customer_reward_id=reward.pk,
        )

        assert order.reward_discount_amount == product.price * 2 * 20 // 100
        assert order.reward_title_snapshot == "تخفیف ۲۰ درصدی"
        reward.refresh_from_db()
        assert reward.uses_count == 1


class TestPosSseAuditAndReceipt:
    def test_sse_event_and_audit_log(
        self,
        cashier,
        product,
        restaurant_settings,
        django_capture_on_commit_callbacks,
        monkeypatch,
    ):
        published = []
        monkeypatch.setattr(
            "apps.orders.services.publish_order_event",
            lambda order, event: published.append((order.pk, event)),
        )

        with django_capture_on_commit_callbacks(execute=True):
            order = _pos(cashier, product, customer_phone="09121234567")

        assert published == [(order.pk, "order.created_or_paid")]
        entry = AuditLog.objects.get(action="POS_ORDER_CREATED")
        assert entry.target_id == str(order.pk)
        assert entry.actor_id == cashier.pk

    def test_receipt_payload_has_dual_sections(
        self, cashier, product, addon, restaurant_settings
    ):
        ProductAddOn.objects.create(
            product=product, addon=addon, min_quantity=0, max_quantity=2
        )
        restaurant_settings.packaging_fee = 7_000
        restaurant_settings.save(update_fields=["packaging_fee"])

        order = _pos(
            cashier,
            product,
            customer_phone="09121234567",
            guest_name="علی",
            delivery_type=Order.DeliveryType.PICKUP,
            notes_to_kitchen="بدون پیاز",
            items=[
                {
                    "product_id": product.pk,
                    "quantity": 2,
                    "addons": [{"addon_id": addon.pk, "quantity": 1}],
                }
            ],
        )

        response = _client(cashier).get(
            f"/api/v1/backoffice/orders/{order.pk}/receipt/"
        )
        assert response.status_code == 200
        payload = response.json()

        assert payload["payment_method"] == "CASH"
        assert payload["customer_phone"] == "09121234567"

        kitchen = payload["kitchen_ticket"]
        assert kitchen["notes_to_kitchen"] == "بدون پیاز"
        assert "subtotal" not in kitchen
        assert "unit_price" not in kitchen["items"][0]
        assert kitchen["items"][0]["is_reward_item"] is False
        assert kitchen["items"][0]["name"] == product.name
        assert kitchen["items"][0]["addons"][0]["addon_name"] == addon.name

        customer_receipt = payload["customer_receipt"]
        assert customer_receipt["subtotal"] == product.price * 2 + addon.price
        assert customer_receipt["packaging_fee"] == 7_000
        assert customer_receipt["total_amount"] == order.total_amount
        assert customer_receipt["items"][0]["unit_price"] == product.price
        assert customer_receipt["items"][0]["addons"][0]["line_total"] == addon.price

    def test_guest_receipt_falls_back_to_guest_fields(
        self, cashier, product, restaurant_settings
    ):
        order = _pos(cashier, product, guest_name="مهمان", guest_phone="09121234567")

        payload = selectors.get_order_receipt(order.pk)

        assert payload["customer_phone"] == "09121234567"
        assert payload["customer_name"] == "مهمان"
        assert payload["customer_receipt"]["customer_subscription_code"] is None


class TestPosApiRbacAndFilters:
    def test_kitchen_cannot_create_pos_order(self, kitchen, product, restaurant_settings):
        response = _client(kitchen).post(
            "/api/v1/backoffice/orders/pos/",
            {
                "delivery_type": "DINE_IN",
                "payment_method": "CASH",
                "items": [{"product_id": product.pk, "quantity": 1}],
            },
            format="json",
        )

        assert response.status_code == 403
        assert Order.objects.count() == 0

    def test_cashier_can_create_pos_order(self, cashier, product, restaurant_settings):
        response = _client(cashier).post(
            "/api/v1/backoffice/orders/pos/",
            {
                "delivery_type": "DINE_IN",
                "payment_method": "CASH",
                "customer_phone": "09121234567",
                "items": [
                    {
                        "product_id": product.pk,
                        "quantity": 2,
                        "addons": [],
                    }
                ],
            },
            format="json",
        )

        assert response.status_code == 201
        body = response.json()
        assert body["status"] == "PROCESSING"
        assert body["payment_status"] == "PAID"
        assert body["payment_method"] == "CASH"
        assert body["created_by_staff_phone"] == cashier.phone
        assert body["customer_phone"] == "09121234567"

    def test_manager_can_create_pos_order(self, manager, product, restaurant_settings):
        response = _client(manager).post(
            "/api/v1/backoffice/orders/pos/",
            {
                "delivery_type": "PICKUP",
                "payment_method": "CARD_POS",
                "guest_name": "مهمان",
                "items": [{"product_id": product.pk, "quantity": 1}],
            },
            format="json",
        )

        assert response.status_code == 201
        assert response.json()["customer"] is None

    def test_api_rejects_online_payment(self, cashier, product, restaurant_settings):
        response = _client(cashier).post(
            "/api/v1/backoffice/orders/pos/",
            {
                "delivery_type": "DINE_IN",
                "payment_method": "ONLINE",
                "items": [{"product_id": product.pk, "quantity": 1}],
            },
            format="json",
        )

        assert response.status_code == 422
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"
        assert Order.objects.count() == 0

    def test_payment_method_filter(self, cashier, product, restaurant_settings):
        cash_order = _pos(cashier, product, payment_method=Order.PaymentMethod.CASH)
        card_order = _pos(
            cashier, product, payment_method=Order.PaymentMethod.CARD_POS
        )

        response = _client(cashier).get(
            "/api/v1/backoffice/orders/?payment_method=CARD_POS"
        )

        assert response.status_code == 200
        ids = [row["id"] for row in response.json()["results"]]
        assert ids == [card_order.pk]
        assert cash_order.pk not in ids

    def test_kitchen_cannot_read_receipt(self, kitchen, cashier, product, restaurant_settings):
        order = _pos(cashier, product)

        response = _client(kitchen).get(
            f"/api/v1/backoffice/orders/{order.pk}/receipt/"
        )

        assert response.status_code == 403
