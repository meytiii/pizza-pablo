from __future__ import annotations

from unittest.mock import patch

from apps.accounts import services as account_services
from apps.accounts.models import Customer, CustomerNotification
from apps.orders import services as order_services
from apps.orders.models import Order
from apps.payments import services as payment_services
from apps.payments.models import Payment


def _create_order(customer, product):
    return order_services.create_order(
        customer=customer,
        delivery_type=Order.DeliveryType.PICKUP,
        address_id=None,
        items=[{"product_id": product.pk, "quantity": 1, "addons": []}],
    )


def _pay(order):
    payment = Payment.objects.create(
        order=order,
        amount=order.total_amount,
        status=Payment.Status.PENDING,
        authority=f"A{order.pk:033d}",
    )
    with patch(
        "apps.payments.services.ZarinpalClient.verify_payment",
        return_value={"code": 100, "ref_id": "98765"},
    ):
        return payment_services.verify_payment(
            authority=payment.authority, status="OK"
        )


class TestNotificationTriggers:
    def test_payment_success_creates_order_paid(
        self, db, customer, product, restaurant_settings
    ):
        order = _create_order(customer, product)

        _pay(order)
        order.refresh_from_db()

        notification = CustomerNotification.objects.get(
            customer=customer, kind="ORDER_PAID"
        )
        assert notification.order_id == order.pk
        assert str(order.daily_number) in notification.message
        assert notification.is_read is False

    def test_mark_ready_creates_notification(
        self, db, customer, product, restaurant_settings
    ):
        order = _create_order(customer, product)
        order_services.mark_order_paid(order_id=order.pk)

        order_services.mark_order_ready(order_id=order.pk)

        notification = CustomerNotification.objects.get(
            customer=customer, kind="ORDER_READY"
        )
        assert notification.order_id == order.pk
        assert "آماده" in notification.message

    def test_prep_time_change_creates_notification(
        self, db, customer, product, restaurant_settings
    ):
        order = _create_order(customer, product)
        order_services.mark_order_paid(order_id=order.pk)

        order_services.update_prep_time(
            order_id=order.pk, new_prep_time_minutes=35
        )

        notification = CustomerNotification.objects.get(
            customer=customer, kind="ORDER_PREP_TIME_CHANGED"
        )
        assert "35" in notification.message

    def test_manager_cancel_of_paid_order_creates_notification(
        self, db, customer, product, staff_user, restaurant_settings
    ):
        order = _create_order(customer, product)
        order_services.mark_order_paid(order_id=order.pk)

        order_services.cancel_order_by_manager(
            order_id=order.pk, manager=staff_user, reason="kitchen issue"
        )

        notification = CustomerNotification.objects.get(
            customer=customer, kind="ORDER_CANCELED"
        )
        assert "بازپرداخت" in notification.message

    def test_unpaid_cancel_does_not_create_canceled_notification(
        self, db, customer, product, staff_user, restaurant_settings
    ):
        order = _create_order(customer, product)

        order_services.cancel_order_by_manager(
            order_id=order.pk, manager=staff_user
        )

        assert not CustomerNotification.objects.filter(
            customer=customer, kind="ORDER_CANCELED"
        ).exists()

    def test_refund_creates_notification_with_tracking(
        self, db, customer, product, staff_user, restaurant_settings
    ):
        order = _create_order(customer, product)
        order_services.mark_order_paid(order_id=order.pk)
        order_services.cancel_order_by_manager(
            order_id=order.pk, manager=staff_user
        )

        order_services.record_refund(
            order_id=order.pk,
            manager=staff_user,
            card_number="6037xxxx",
            tracking_code="TRACK-42",
        )

        notification = CustomerNotification.objects.get(
            customer=customer, kind="ORDER_REFUNDED"
        )
        assert "TRACK-42" in notification.message


class TestNotificationEndpoints:
    def _create(self, customer, *, title="Test", kind="SYSTEM", order=None):
        return account_services.create_customer_notification(
            customer=customer,
            kind=kind,
            title=title,
            message="message",
            order=order,
        )

    def test_list_is_paginated_newest_first(self, authed_client, customer):
        first = self._create(customer, title="First")
        second = self._create(customer, title="Second")

        response = authed_client.get("/api/v1/storefront/notifications/")

        assert response.status_code == 200
        body = response.json()
        assert body["count"] == 2
        assert [row["id"] for row in body["results"]] == [second.pk, first.pk]
        assert body["results"][0]["order_id"] is None

    def test_filter_by_read_state(self, authed_client, customer):
        unread = self._create(customer, title="Unread")
        read = self._create(customer, title="Read")
        read.is_read = True
        read.save(update_fields=["is_read"])

        response = authed_client.get(
            "/api/v1/storefront/notifications/?is_read=true"
        )

        assert response.status_code == 200
        results = response.json()["results"]
        assert [row["id"] for row in results] == [read.pk]
        assert unread.pk not in [row["id"] for row in results]

    def test_unread_count(self, authed_client, customer):
        self._create(customer, title="One")
        self._create(customer, title="Two")
        read = self._create(customer, title="Three")
        read.is_read = True
        read.save(update_fields=["is_read"])

        response = authed_client.get(
            "/api/v1/storefront/notifications/unread-count/"
        )

        assert response.status_code == 200
        assert response.json() == {"unread_count": 2}

    def test_mark_single_as_read(self, authed_client, customer):
        notification = self._create(customer, title="Single")

        response = authed_client.post(
            f"/api/v1/storefront/notifications/{notification.pk}/read/"
        )

        assert response.status_code == 200
        assert response.json()["is_read"] is True
        assert response.json()["read_at"] is not None
        notification.refresh_from_db()
        assert notification.is_read is True
        assert notification.read_at is not None

    def test_mark_all_as_read(self, authed_client, customer):
        self._create(customer, title="One")
        self._create(customer, title="Two")
        read = self._create(customer, title="Three")
        read.is_read = True
        read.save(update_fields=["is_read"])

        response = authed_client.post(
            "/api/v1/storefront/notifications/read-all/"
        )

        assert response.status_code == 200
        assert response.json() == {"updated_count": 2}
        assert CustomerNotification.objects.filter(
            customer=customer, is_read=False
        ).count() == 0

    def test_cannot_read_another_customers_notification(
        self, authed_client, customer
    ):
        other = Customer.objects.create_user(phone="09129999999")
        notification = self._create(other, title="Private")

        response = authed_client.post(
            f"/api/v1/storefront/notifications/{notification.pk}/read/"
        )

        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOTIFICATION_NOT_FOUND"
        notification.refresh_from_db()
        assert notification.is_read is False

    def test_list_is_isolated_per_customer(self, authed_client, customer):
        other = Customer.objects.create_user(phone="09129999999")
        mine = self._create(customer, title="Mine")
        self._create(other, title="Theirs")

        response = authed_client.get("/api/v1/storefront/notifications/")

        assert response.status_code == 200
        assert [row["id"] for row in response.json()["results"]] == [mine.pk]

    def test_requires_authentication(self, api_client, db):
        response = api_client.get("/api/v1/storefront/notifications/")

        assert response.status_code == 401
