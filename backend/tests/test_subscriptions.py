from __future__ import annotations

from unittest.mock import patch

import pytest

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
        authority=f"SUB{order.pk:033d}",
    )
    with patch(
        "apps.payments.services.ZarinpalClient.verify_payment",
        return_value={"code": 100, "ref_id": "12345"},
    ):
        return payment_services.verify_payment(
            authority=payment.authority, status="OK"
        )


class TestSubscriptionThresholdSetting:
    def test_threshold_is_editable_and_exposed(
        self,
        staff_client,
        api_client,
        db,
        restaurant_settings,
        django_capture_on_commit_callbacks,
    ):
        # Run on_commit cache invalidation immediately; pytest-django keeps the
        # test inside a transaction, so callbacks otherwise run at teardown.
        with django_capture_on_commit_callbacks(execute=True):
            updated = staff_client.patch(
                "/api/v1/backoffice/cms/restaurant-settings/",
                {"subscription_min_orders": 8},
                format="json",
            )

        assert updated.status_code == 200
        assert updated.json()["subscription_min_orders"] == 8

        status = api_client.get("/api/v1/storefront/cms/restaurant-status/")
        assert status.status_code == 200
        assert status.json()["subscription_min_orders"] == 8


class TestAutomaticSubscriptionIssuance:
    def test_threshold_is_configurable(
        self, db, customer, product, restaurant_settings
    ):
        restaurant_settings.subscription_min_orders = 2
        restaurant_settings.save(update_fields=["subscription_min_orders"])

        _pay(_create_order(customer, product))
        customer.refresh_from_db()
        assert customer.subscription_code is None

        _pay(_create_order(customer, product))
        customer.refresh_from_db()
        assert customer.subscription_code == "VIP-1001"
        assert customer.subscription_issued_at is not None

        notification = CustomerNotification.objects.get(
            customer=customer, title="دریافت کد اشتراک ویژه"
        )
        assert "VIP-1001" in notification.message

    def test_zero_disables_automatic_issuance(
        self, db, customer, product, restaurant_settings
    ):
        restaurant_settings.subscription_min_orders = 0
        restaurant_settings.save(update_fields=["subscription_min_orders"])

        for _ in range(3):
            _pay(_create_order(customer, product))

        customer.refresh_from_db()
        assert customer.subscription_code is None

    def test_codes_are_sequential_across_customers(
        self, db, customer, product, restaurant_settings
    ):
        restaurant_settings.subscription_min_orders = 1
        restaurant_settings.save(update_fields=["subscription_min_orders"])

        other = Customer.objects.create_user(phone="09129999999")

        _pay(_create_order(customer, product))
        _pay(_create_order(other, product))

        customer.refresh_from_db()
        other.refresh_from_db()
        assert customer.subscription_code == "VIP-1001"
        assert other.subscription_code == "VIP-1002"

    def test_existing_code_is_not_replaced(
        self, db, customer, product, restaurant_settings
    ):
        restaurant_settings.subscription_min_orders = 1
        restaurant_settings.save(update_fields=["subscription_min_orders"])
        customer.subscription_code = "VIP-1001"
        customer.save(update_fields=["subscription_code"])

        _pay(_create_order(customer, product))

        customer.refresh_from_db()
        assert customer.subscription_code == "VIP-1001"
        assert CustomerNotification.objects.filter(
            customer=customer, title="دریافت کد اشتراک ویژه"
        ).count() == 0


class TestSubscriptionSearchAndManualIssue:
    def test_numeric_search_matches_subscription_code(
        self, staff_client, db, customer
    ):
        customer.subscription_code = "VIP-1001"
        customer.save(update_fields=["subscription_code"])

        response = staff_client.get(
            "/api/v1/backoffice/customers/", {"search": "1001"}
        )

        assert response.status_code == 200
        results = response.json()["results"]
        assert [row["id"] for row in results] == [customer.pk]
        assert results[0]["subscription_code"] == "VIP-1001"

    def test_full_code_search_matches(
        self, staff_client, db, customer
    ):
        customer.subscription_code = "VIP-1002"
        customer.save(update_fields=["subscription_code"])

        response = staff_client.get(
            "/api/v1/backoffice/customers/", {"search": "VIP-1002"}
        )

        assert response.status_code == 200
        assert [row["id"] for row in response.json()["results"]] == [
            customer.pk
        ]

    def test_manual_issue_endpoint(
        self, staff_client, db, customer
    ):
        response = staff_client.post(
            f"/api/v1/backoffice/customers/{customer.pk}/issue-subscription/"
        )

        assert response.status_code == 200
        assert response.json()["subscription_code"] == "VIP-1001"
        customer.refresh_from_db()
        assert customer.subscription_code == "VIP-1001"

    def test_manual_issue_twice_is_rejected(
        self, staff_client, db, customer
    ):
        first = staff_client.post(
            f"/api/v1/backoffice/customers/{customer.pk}/issue-subscription/"
        )
        second = staff_client.post(
            f"/api/v1/backoffice/customers/{customer.pk}/issue-subscription/"
        )

        assert first.status_code == 200
        assert second.status_code == 422
        assert (
            second.json()["error"]["code"] == "SUBSCRIPTION_ALREADY_ISSUED"
        )

    def test_profile_exposes_subscription(
        self, authed_client, db, customer
    ):
        customer.subscription_code = "VIP-1005"
        customer.save(update_fields=["subscription_code"])

        response = authed_client.get("/api/v1/storefront/auth/me/")

        assert response.status_code == 200
        assert response.json()["subscription_code"] == "VIP-1005"
        assert response.json()["subscription_issued_at"] is None

    def test_backoffice_order_search_by_subscription_code(
        self, staff_client, db, customer, product, restaurant_settings
    ):
        customer.subscription_code = "VIP-1007"
        customer.save(update_fields=["subscription_code"])
        order = _create_order(customer, product)

        response = staff_client.get(
            "/api/v1/backoffice/orders/", {"search": "1007"}
        )

        assert response.status_code == 200
        assert [row["id"] for row in response.json()["results"]] == [order.pk]
