from __future__ import annotations

from apps.cms.services import update_restaurant_settings
from apps.orders import selectors
from apps.orders import services as order_services
from apps.orders.models import Order


def _order(customer, product):
    return order_services.create_order(
        customer=customer,
        delivery_type=Order.DeliveryType.PICKUP,
        address_id=None,
        items=[{"product_id": product.pk, "quantity": 1, "addons": []}],
    )


def _paid_order(customer, product):
    order = _order(customer, product)
    return order_services.mark_order_paid(order_id=order.pk)


class TestCancellationStatusInfo:
    def test_unpaid_order_cannot_request(
        self, db, customer, product, restaurant_settings
    ):
        order = _order(customer, product)

        info = selectors.get_cancellation_status_info(order)

        assert info["can_request_cancellation"] is False
        assert info["state"] == "NONE"

    def test_paid_processing_order_can_request(
        self, db, customer, product, restaurant_settings
    ):
        order = _paid_order(customer, product)

        info = selectors.get_cancellation_status_info(order)

        assert info["can_request_cancellation"] is True
        assert info["state"] == "NONE"
        assert "می‌توانید درخواست لغو" in info["message"]

    def test_requested_pending_review(
        self, db, customer, product, restaurant_settings
    ):
        order = _paid_order(customer, product)
        order = order_services.request_cancellation(
            customer=customer, order_id=order.pk
        )

        info = selectors.get_cancellation_status_info(order)

        assert info["can_request_cancellation"] is False
        assert info["state"] == "REQUESTED_PENDING_REVIEW"
        assert info["message"] == (
            "درخواست لغو شما ثبت شده و در انتظار بررسی مدیر رستوران است."
        )

    def test_approved_awaiting_refund(
        self, db, customer, product, staff_user, restaurant_settings
    ):
        order = _paid_order(customer, product)
        order = order_services.cancel_order_by_manager(
            order_id=order.pk, manager=staff_user
        )

        info = selectors.get_cancellation_status_info(order)

        assert info["can_request_cancellation"] is False
        assert info["state"] == "APPROVED_AWAITING_REFUND"
        assert "صف بازپرداخت" in info["message"]

    def test_approved_refunded(
        self, db, customer, product, staff_user, restaurant_settings
    ):
        order = _paid_order(customer, product)
        order_services.cancel_order_by_manager(
            order_id=order.pk, manager=staff_user
        )
        order = order_services.record_refund(
            order_id=order.pk,
            manager=staff_user,
            card_number="6037xxxx",
            tracking_code="123456",
        )

        info = selectors.get_cancellation_status_info(order)

        assert info["can_request_cancellation"] is False
        assert info["state"] == "APPROVED_REFUNDED"
        assert info["message"] == "مبلغ سفارش به حساب شما بازگردانده شد."

    def test_completed_order_is_rejected_or_completed(
        self, db, customer, product, restaurant_settings
    ):
        order = _paid_order(customer, product)
        order_services.mark_order_ready(order_id=order.pk)
        order = order_services.mark_order_completed(order_id=order.pk)

        info = selectors.get_cancellation_status_info(order)

        assert info["can_request_cancellation"] is False
        assert info["state"] == "REJECTED_OR_COMPLETED"

    def test_completed_after_request_is_rejected(
        self, db, customer, product, restaurant_settings
    ):
        order = _paid_order(customer, product)
        order_services.request_cancellation(
            customer=customer, order_id=order.pk
        )
        order_services.mark_order_ready(order_id=order.pk)
        order = order_services.mark_order_completed(order_id=order.pk)

        info = selectors.get_cancellation_status_info(order)

        assert info["can_request_cancellation"] is False
        assert info["state"] == "REJECTED_OR_COMPLETED"


class TestStorefrontExposure:
    def test_order_detail_includes_info(
        self, authed_client, customer, product, restaurant_settings
    ):
        order = _paid_order(customer, product)

        response = authed_client.get(f"/api/v1/storefront/orders/{order.pk}/")

        assert response.status_code == 200
        info = response.json()["cancellation_status_info"]
        assert info == {
            "can_request_cancellation": True,
            "state": "NONE",
            "message": "در صورت نیاز می‌توانید درخواست لغو سفارش را ثبت کنید.",
        }

    def test_cancellation_request_response_includes_info(
        self, authed_client, customer, product, restaurant_settings
    ):
        order = _paid_order(customer, product)

        response = authed_client.post(
            f"/api/v1/storefront/orders/{order.pk}/request-cancellation/",
            {"reason": "changed my mind"},
            format="json",
        )

        assert response.status_code == 200
        info = response.json()["cancellation_status_info"]
        assert info["can_request_cancellation"] is False
        assert info["state"] == "REQUESTED_PENDING_REVIEW"

    def test_restaurant_status_exposes_support_phone(
        self, api_client, db, restaurant_settings, django_capture_on_commit_callbacks
    ):
        with django_capture_on_commit_callbacks(execute=True):
            update_restaurant_settings(data={"support_phone": "021-12345678"})

        response = api_client.get("/api/v1/storefront/cms/restaurant-status/")

        assert response.status_code == 200
        assert response.json()["support_phone"] == "021-12345678"
