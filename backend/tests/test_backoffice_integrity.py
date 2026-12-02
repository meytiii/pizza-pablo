from __future__ import annotations

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts import selectors as account_selectors
from apps.accounts.models import (
    Customer,
    CustomerNotification,
    CustomerReward,
    RewardTemplate,
)
from apps.orders import services as order_services
from apps.orders.models import Order, PromoCode
from apps.payments.models import Payment
from common.exceptions import ValidationError

TEHRAN_TZ = ZoneInfo("Asia/Tehran")


def _order(customer, product, **overrides):
    return order_services.create_order(
        customer=customer,
        delivery_type=Order.DeliveryType.PICKUP,
        address_id=None,
        items=[{"product_id": product.pk, "quantity": 1, "addons": []}],
        **overrides,
    )


def _paid_order(customer, product):
    return order_services.mark_order_paid(order_id=_order(customer, product).pk)


def _set_created_at(order, moment):
    Order.objects.filter(pk=order.pk).update(created_at=moment)
    order.refresh_from_db()
    return order


def _promo_data(**overrides):
    data = {
        "code": "REUSE10",
        "discount_type": PromoCode.DiscountType.PERCENTAGE,
        "discount_value": 10,
    }
    data.update(overrides)
    return data


class TestOrderListFilters:
    def test_date_to_includes_the_whole_tehran_day(
        self, staff_client, db, customer, product, restaurant_settings
    ):
        inside = _order(customer, product)
        _set_created_at(
            inside,
            timezone.make_aware(datetime(2026, 11, 30, 23, 30), TEHRAN_TZ),
        )
        after_midnight = _order(customer, product)
        _set_created_at(
            after_midnight,
            timezone.make_aware(datetime(2026, 12, 1, 0, 15), TEHRAN_TZ),
        )

        response = staff_client.get(
            "/api/v1/backoffice/orders/", {"date_to": "2026-11-30"}
        )

        assert response.status_code == 200
        ids = {row["id"] for row in response.json()["results"]}
        assert ids == {inside.pk}

    def test_date_from_starts_at_tehran_midnight(
        self, staff_client, db, customer, product, restaurant_settings
    ):
        first = _order(customer, product)
        _set_created_at(
            first,
            timezone.make_aware(datetime(2026, 11, 30, 23, 30), TEHRAN_TZ),
        )
        second = _order(customer, product)
        _set_created_at(
            second,
            timezone.make_aware(datetime(2026, 12, 1, 0, 15), TEHRAN_TZ),
        )

        response = staff_client.get(
            "/api/v1/backoffice/orders/", {"date_from": "2026-11-30"}
        )

        assert response.status_code == 200
        ids = {row["id"] for row in response.json()["results"]}
        assert ids == {first.pk, second.pk}

    def test_malformed_date_is_422(self, staff_client, db, restaurant_settings):
        response = staff_client.get(
            "/api/v1/backoffice/orders/", {"date_to": "not-a-date"}
        )

        assert response.status_code == 422
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"

    def test_operational_filters(
        self, staff_client, db, customer, product, restaurant_settings
    ):
        other = Customer.objects.create_user(phone="09129999999")
        target = _order(customer, product)
        _order(other, product)

        by_customer = staff_client.get(
            "/api/v1/backoffice/orders/", {"customer_id": customer.pk}
        )
        assert by_customer.status_code == 200
        assert [row["id"] for row in by_customer.json()["results"]] == [
            target.pk
        ]

        Order.objects.filter(pk=target.pk).update(
            cancellation_requested=True, is_printed=True
        )
        requested = staff_client.get(
            "/api/v1/backoffice/orders/",
            {"cancellation_requested": "true"},
        )
        printed = staff_client.get(
            "/api/v1/backoffice/orders/", {"is_printed": "true"}
        )

        assert [row["id"] for row in requested.json()["results"]] == [
            target.pk
        ]
        assert requested.json()["results"][0]["cancellation_requested"] is True
        assert [row["id"] for row in printed.json()["results"]] == [target.pk]
        assert printed.json()["results"][0]["is_printed"] is True

    def test_invalid_customer_id_is_422(
        self, staff_client, db, restaurant_settings
    ):
        response = staff_client.get(
            "/api/v1/backoffice/orders/", {"customer_id": "abc"}
        )

        assert response.status_code == 422
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"

    def test_detail_exposes_refunded_by_phone(
        self, staff_client, db, customer, product, staff_user, restaurant_settings
    ):
        order = _paid_order(customer, product)
        order_services.cancel_order_by_manager(
            order_id=order.pk, manager=staff_user
        )
        order_services.record_refund(
            order_id=order.pk,
            manager=staff_user,
            card_number="6037xxxx",
            tracking_code="123456",
        )

        response = staff_client.get(
            f"/api/v1/backoffice/orders/{order.pk}/"
        )

        assert response.status_code == 200
        assert response.json()["refunded_by_phone"] == staff_user.phone


class TestStaffSessionEnforcement:
    @pytest.mark.parametrize(
        "flag,value", [("is_blocked", True), ("is_active", False)]
    )
    def test_blocked_or_inactive_staff_session_is_denied(
        self, staff_user, db, restaurant_settings, flag, value
    ):
        client = APIClient()
        assert client.login(phone=staff_user.phone, password="testpass123")
        assert client.get("/api/v1/backoffice/orders/").status_code == 200

        setattr(staff_user, flag, value)
        staff_user.save(update_fields=[flag])

        response = client.get("/api/v1/backoffice/orders/")

        assert response.status_code == 403

    def test_crm_list_excludes_staff_accounts(
        self, staff_client, db, customer
    ):
        boss = Customer.objects.create_user(
            phone="09125555555", is_staff=True
        )
        Customer.objects.create_superuser(
            phone="09126666666", password="x"
        )

        response = staff_client.get("/api/v1/backoffice/customers/")

        assert response.status_code == 200
        ids = {row["id"] for row in response.json()["results"]}
        assert customer.pk in ids
        assert boss.pk not in ids

    @pytest.mark.parametrize("field", ["is_blocked", "is_active"])
    def test_crm_cannot_change_staff_status(
        self, staff_client, staff_user, db, restaurant_settings, field
    ):
        response = staff_client.patch(
            f"/api/v1/backoffice/crm/customers/{staff_user.pk}/",
            {field: True},
            format="json",
        )

        assert response.status_code == 422
        assert response.json()["error"]["code"] == "STAFF_ACCOUNT_PROTECTED"
        assert response.json()["error"]["message"] == (
            "تغییر وضعیت مسدودی یا فعال‌بودن حساب‌های کارکنان از طریق "
            "CRM مجاز نیست."
        )
        staff_user.refresh_from_db()
        assert getattr(staff_user, field) is (field == "is_active")

    def test_crm_can_still_rename_staff(
        self, staff_client, staff_user, db, restaurant_settings
    ):
        response = staff_client.patch(
            f"/api/v1/backoffice/crm/customers/{staff_user.pk}/",
            {"full_name": "مدیر رستوران"},
            format="json",
        )

        assert response.status_code == 200
        assert response.json()["full_name"] == "مدیر رستوران"


class TestCustomer360:
    def test_recent_orders_are_exposed(
        self, staff_client, db, customer, product, restaurant_settings
    ):
        older = _paid_order(customer, product)
        newer = _paid_order(customer, product)

        response = staff_client.get(
            f"/api/v1/backoffice/crm/customers/{customer.pk}/"
        )

        assert response.status_code == 200
        recent = response.json()["recent_orders"]
        assert {row["id"] for row in recent} == {older.pk, newer.pk}
        assert set(recent[0]) == {
            "id",
            "daily_number",
            "status",
            "payment_status",
            "delivery_type",
            "total_amount",
            "created_at",
        }

    def test_notes_for_missing_customer_is_404(
        self, staff_client, db, restaurant_settings
    ):
        response = staff_client.get(
            "/api/v1/backoffice/crm/customers/999999/notes/"
        )

        assert response.status_code == 404
        assert response.json()["error"]["code"] == "CUSTOMER_NOT_FOUND"


class TestCancellationRejection:
    def _requested_order(self, customer, product):
        order = _paid_order(customer, product)
        order_services.request_cancellation(
            customer=customer, order_id=order.pk, reason="changed mind"
        )
        return order

    def test_rejects_request_and_notifies(
        self,
        staff_client,
        db,
        customer,
        product,
        restaurant_settings,
        django_capture_on_commit_callbacks,
        monkeypatch,
    ):
        order = self._requested_order(customer, product)
        published = []
        monkeypatch.setattr(
            "apps.orders.services.publish_order_event",
            lambda order, event: published.append((order.pk, event)),
        )

        with django_capture_on_commit_callbacks(execute=True) as callbacks:
            response = staff_client.post(
                f"/api/v1/backoffice/orders/{order.pk}/reject-cancellation/",
                {"reason": "آماده‌سازی شروع شده"},
                format="json",
            )

        assert response.status_code == 200
        body = response.json()
        assert body["cancellation_requested"] is False
        assert body["cancellation_rejected"] is True
        assert (
            body["cancellation_rejection_reason"] == "آماده‌سازی شروع شده"
        )
        assert len(callbacks) >= 1
        assert (order.pk, "order.cancellation_rejected") in published

        notification = CustomerNotification.objects.get(
            order=order, kind="SYSTEM"
        )
        assert "آماده‌سازی" in notification.message
        assert "آماده‌سازی شروع شده" in notification.message

        order.refresh_from_db()
        assert order.cancellation_requested is False

    def test_storefront_shows_rejected_state(
        self, staff_client, db, customer, product, restaurant_settings
    ):
        order = self._requested_order(customer, product)
        staff_client.post(
            f"/api/v1/backoffice/orders/{order.pk}/reject-cancellation/",
            {},
            format="json",
        )

        storefront = APIClient()
        storefront.force_authenticate(user=customer)
        response = storefront.get(f"/api/v1/storefront/orders/{order.pk}/")

        assert response.status_code == 200
        info = response.json()["cancellation_status_info"]
        assert info["can_request_cancellation"] is False
        assert info["state"] == "REJECTED"
        assert "تأیید نشد" in info["message"]

    def test_rejecting_without_a_request_is_409(
        self, staff_client, db, customer, product, restaurant_settings
    ):
        order = _paid_order(customer, product)

        response = staff_client.post(
            f"/api/v1/backoffice/orders/{order.pk}/reject-cancellation/",
            {},
            format="json",
        )

        assert response.status_code == 409
        assert response.json()["error"]["code"] == "INVALID_ORDER_STATE"

    def test_customer_cannot_request_again_after_rejection(
        self, staff_client, db, customer, product, restaurant_settings
    ):
        order = self._requested_order(customer, product)
        staff_client.post(
            f"/api/v1/backoffice/orders/{order.pk}/reject-cancellation/",
            {},
            format="json",
        )

        storefront = APIClient()
        storefront.force_authenticate(user=customer)
        response = storefront.post(
            f"/api/v1/storefront/orders/{order.pk}/request-cancellation/",
            {},
            format="json",
        )

        assert response.status_code == 409


class TestPromoCodeReuse:
    def test_code_can_be_reused_after_soft_delete(self, db):
        promo = order_services.create_promo_code(data=_promo_data())

        order_services.delete_promo_code(promo_code_id=promo.pk)
        recreated = order_services.create_promo_code(
            data=_promo_data(code="reuse10")
        )

        assert recreated.code == "REUSE10"
        assert recreated.pk != promo.pk
        assert PromoCode.all_objects.filter(code="REUSE10").count() == 2

    def test_active_duplicate_is_still_rejected(self, db):
        order_services.create_promo_code(data=_promo_data())

        with pytest.raises(ValidationError) as exc:
            order_services.create_promo_code(data=_promo_data())

        assert exc.value.code == "PROMO_CODE_DUPLICATE"


class TestRewardStateConsistency:
    def test_soft_deleted_template_is_inactive(self, db, customer):
        template = RewardTemplate.objects.create(
            title="جایزه حذف‌شده",
            reward_type=RewardTemplate.RewardType.FIXED_DISCOUNT,
            discount_value=10_000,
        )
        now = timezone.now()
        reward = CustomerReward.objects.create(
            customer=customer,
            template=template,
            valid_from=now - timedelta(days=1),
            valid_until=now + timedelta(days=1),
        )
        template.delete()
        reward.refresh_from_db()

        assert account_selectors.get_reward_state(reward) == "INACTIVE"
        assert account_selectors.is_reward_usable(reward) is False


class TestOrderPaymentsBackoffice:
    def test_unknown_order_is_404(
        self, staff_client, db, restaurant_settings
    ):
        response = staff_client.get(
            "/api/v1/backoffice/orders/999999/payments/"
        )

        assert response.status_code == 404
        assert response.json()["error"]["code"] == "ORDER_NOT_FOUND"

    def test_payment_fields_and_query_efficiency(
        self,
        staff_client,
        db,
        customer,
        product,
        restaurant_settings,
        django_assert_max_num_queries,
    ):
        order = _paid_order(customer, product)
        Payment.objects.create(
            order=order,
            amount=order.total_amount,
            status=Payment.Status.SUCCEEDED,
            authority="A00000000000000000000000000000002",
            gateway_response_code=100,
            gateway_response_message="Verified",
        )

        with django_assert_max_num_queries(3):
            response = staff_client.get(
                f"/api/v1/backoffice/orders/{order.pk}/payments/"
            )

        assert response.status_code == 200
        row = response.json()["results"][0]
        assert row["gateway_response_message"] == "Verified"
        assert row["customer_phone"] == customer.phone
