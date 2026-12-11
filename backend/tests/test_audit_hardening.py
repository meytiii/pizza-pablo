from __future__ import annotations

import logging
from datetime import timedelta
from urllib.parse import parse_qs, urlparse
from unittest.mock import patch

import pytest
from django.conf import settings as django_settings
from django.utils import timezone
from rest_framework.test import APIRequestFactory

from apps.accounts import services as account_services
from apps.accounts.models import Customer
from apps.orders import services as order_services
from apps.orders import sse
from apps.orders.models import Order
from apps.payments import services as payment_services
from apps.payments.exceptions import (
    PaymentPendingError,
    ZarinpalVerifyError,
)
from apps.payments.models import Payment
from common.pagination import DefaultLimitOffsetPagination
from common.sms import send_sms
from common.utils import mask_phone


# ---------------------------------------------------------------------------
# Fixtures / helpers
# ---------------------------------------------------------------------------
@pytest.fixture
def order(db, customer, product, restaurant_settings) -> Order:
    return order_services.create_order(
        customer=customer,
        delivery_type=Order.DeliveryType.PICKUP,
        address_id=None,
        items=[{"product_id": product.pk, "quantity": 1, "addons": []}],
    )


def _payment(order: Order, authority: str = "A00000000000000000000000000000123"):
    return Payment.objects.create(
        order=order,
        amount=order.total_amount,
        status=Payment.Status.PENDING,
        authority=authority,
    )


def _pending_gateway_error(code: int = -51) -> ZarinpalVerifyError:
    return ZarinpalVerifyError(details={"zarinpal_code": code})


# ---------------------------------------------------------------------------
# C1 — reconciliation keeps PENDING inside the payment window
# ---------------------------------------------------------------------------
class TestPaymentReconciliation:
    def test_gateway_pending_keeps_payment_pending(self, order):
        payment = _payment(order)

        with patch(
            "apps.payments.services.ZarinpalClient.verify_payment",
            side_effect=_pending_gateway_error(),
        ):
            result = payment_services.verify_payment(
                authority=payment.authority, status="OK", allow_pending=True
            )

        assert result.status == Payment.Status.PENDING
        order.refresh_from_db()
        assert order.status == Order.Status.PENDING_PAYMENT
        assert order.payment_status == Order.PaymentStatus.UNPAID

    def test_callback_path_still_reports_pending_as_failure(self, order):
        payment = _payment(order)

        with patch(
            "apps.payments.services.ZarinpalClient.verify_payment",
            side_effect=_pending_gateway_error(),
        ):
            with pytest.raises(PaymentPendingError):
                payment_services.verify_payment(
                    authority=payment.authority, status="OK"
                )

        payment.refresh_from_db()
        assert payment.status == Payment.Status.PENDING

    def test_gateway_pending_outside_window_marks_failed(self, order):
        order.expires_at = timezone.now() - timedelta(minutes=1)
        order.save(update_fields=["expires_at"])
        payment = _payment(order)

        with patch(
            "apps.payments.services.ZarinpalClient.verify_payment",
            side_effect=_pending_gateway_error(),
        ):
            with pytest.raises(ZarinpalVerifyError):
                payment_services.verify_payment(
                    authority=payment.authority, status="OK", allow_pending=True
                )

        payment.refresh_from_db()
        assert payment.status == Payment.Status.FAILED

    def test_reverify_task_keeps_pending_within_window(self, order, monkeypatch):
        payment = _payment(order)
        monkeypatch.setattr(
            "apps.payments.selectors.list_payments_needing_reverify",
            lambda: Payment.objects.filter(pk=payment.pk),
        )

        with patch(
            "apps.payments.services.ZarinpalClient.verify_payment",
            side_effect=_pending_gateway_error(),
        ):
            assert payment_services.reverify_pending_payments() == 1

        payment.refresh_from_db()
        assert payment.status == Payment.Status.PENDING

    def test_expired_cancel_reconciles_a_successful_payment(self, order):
        order.expires_at = timezone.now() - timedelta(minutes=1)
        order.save(update_fields=["expires_at"])
        payment = _payment(order)

        with patch(
            "apps.payments.services.ZarinpalClient.verify_payment",
            return_value={"code": 100, "ref_id": "RID-RECONCILE"},
        ):
            assert order_services.cancel_expired_unpaid_orders() == 0

        order.refresh_from_db()
        payment.refresh_from_db()
        assert order.status == Order.Status.PROCESSING
        assert order.payment_status == Order.PaymentStatus.PAID
        assert payment.status == Payment.Status.SUCCEEDED

    def test_expired_cancel_still_cancels_when_gateway_pending(self, order):
        order.expires_at = timezone.now() - timedelta(minutes=1)
        order.save(update_fields=["expires_at"])
        _payment(order)

        with patch(
            "apps.payments.services.ZarinpalClient.verify_payment",
            side_effect=_pending_gateway_error(),
        ):
            assert order_services.cancel_expired_unpaid_orders() == 1

        order.refresh_from_db()
        assert order.status == Order.Status.CANCELED


# ---------------------------------------------------------------------------
# H7 — optional Idempotency-Key on order creation
# ---------------------------------------------------------------------------
class TestIdempotencyKey:
    def _payload(self, product) -> dict:
        return {
            "delivery_type": Order.DeliveryType.PICKUP,
            "items": [{"product_id": product.pk, "quantity": 1, "addons": []}],
        }

    def test_storefront_replay_returns_cached_201(self, authed_client, product, restaurant_settings):
        payload = self._payload(product)

        first = authed_client.post(
            "/api/v1/storefront/orders/",
            payload,
            format="json",
            HTTP_IDEMPOTENCY_KEY="order-key-1",
        )
        second = authed_client.post(
            "/api/v1/storefront/orders/",
            payload,
            format="json",
            HTTP_IDEMPOTENCY_KEY="order-key-1",
        )

        assert first.status_code == 201
        assert second.status_code == 201
        assert first.json()["id"] == second.json()["id"]
        assert Order.objects.count() == 1

    def test_storefront_replay_with_different_payload_conflicts(
        self, authed_client, product, restaurant_settings
    ):
        payload = self._payload(product)
        changed = self._payload(product)
        changed["notes_to_kitchen"] = "different"

        authed_client.post(
            "/api/v1/storefront/orders/",
            payload,
            format="json",
            HTTP_IDEMPOTENCY_KEY="order-key-2",
        )
        response = authed_client.post(
            "/api/v1/storefront/orders/",
            changed,
            format="json",
            HTTP_IDEMPOTENCY_KEY="order-key-2",
        )

        assert response.status_code == 409
        assert response.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"
        assert Order.objects.count() == 1

    def test_without_header_creates_two_orders(
        self, authed_client, product, restaurant_settings
    ):
        payload = self._payload(product)

        first = authed_client.post(
            "/api/v1/storefront/orders/", payload, format="json"
        )
        second = authed_client.post(
            "/api/v1/storefront/orders/", payload, format="json"
        )

        assert first.status_code == 201
        assert second.status_code == 201
        assert first.json()["id"] != second.json()["id"]
        assert Order.objects.count() == 2

    def test_pos_replay_returns_cached_201(
        self, staff_client, product, restaurant_settings
    ):
        payload = {
            "delivery_type": Order.DeliveryType.DINE_IN,
            "payment_method": Order.PaymentMethod.CASH,
            "items": [{"product_id": product.pk, "quantity": 1, "addons": []}],
        }

        first = staff_client.post(
            "/api/v1/backoffice/orders/pos/",
            payload,
            format="json",
            HTTP_IDEMPOTENCY_KEY="pos-key-1",
        )
        second = staff_client.post(
            "/api/v1/backoffice/orders/pos/",
            payload,
            format="json",
            HTTP_IDEMPOTENCY_KEY="pos-key-1",
        )

        assert first.status_code == 201
        assert second.status_code == 201
        assert first.json()["id"] == second.json()["id"]
        assert Order.objects.count() == 1

    def test_overlong_key_is_rejected(self, authed_client, product, restaurant_settings):
        response = authed_client.post(
            "/api/v1/storefront/orders/",
            self._payload(product),
            format="json",
            HTTP_IDEMPOTENCY_KEY="x" * 129,
        )

        assert response.status_code == 422
        assert response.json()["error"]["code"] == "IDEMPOTENCY_KEY_TOO_LONG"


# ---------------------------------------------------------------------------
# H8 — phone masking in logs
# ---------------------------------------------------------------------------
class TestPhoneMasking:
    def test_mask_phone(self):
        assert mask_phone("09123456789") == "0912***6789"
        assert mask_phone("123") == "***"

    def test_otp_dispatch_log_is_masked(self, caplog):
        with caplog.at_level(logging.INFO, logger="apps.accounts.services"):
            account_services.request_otp(phone="09123456789")

        assert "0912***6789" in caplog.text
        assert "09123456789" not in caplog.text

    def test_sms_sandbox_log_is_masked(self, caplog):
        with caplog.at_level(logging.WARNING, logger="common.sms"):
            assert send_sms(phone="09123456789", message="secret") is True

        assert "0912***6789" in caplog.text
        assert "09123456789" not in caplog.text


# ---------------------------------------------------------------------------
# H9 — bounded pagination
# ---------------------------------------------------------------------------
class TestPaginationBound:
    def test_limit_is_capped_at_100(self):
        from rest_framework.request import Request

        paginator = DefaultLimitOffsetPagination()
        request = Request(
            APIRequestFactory().get("/", {"limit": "1000000"})
        )

        assert paginator.get_limit(request) == 100

    def test_default_pagination_class_is_project_wide(self):
        assert (
            django_settings.REST_FRAMEWORK["DEFAULT_PAGINATION_CLASS"]
            == "common.pagination.DefaultLimitOffsetPagination"
        )


# ---------------------------------------------------------------------------
# M3 — readiness probe
# ---------------------------------------------------------------------------
class TestHealthReadiness:
    def test_healthy_returns_200(self, api_client, db):
        response = api_client.get("/health/")

        assert response.status_code == 200
        assert response.json()["data"]["checks"] == {
            "database": True,
            "redis": True,
        }

    @pytest.mark.parametrize("check", ["_check_database", "_check_redis"])
    def test_unavailable_dependency_returns_503(
        self, api_client, monkeypatch, db, check
    ):
        monkeypatch.setattr(f"config.urls.{check}", lambda: False)

        response = api_client.get("/health/")

        assert response.status_code == 503
        assert response.json()["success"] is False


# ---------------------------------------------------------------------------
# M8 — fail-closed default staff role
# ---------------------------------------------------------------------------
class TestStaffRoleDefault:
    def test_new_customer_defaults_to_kitchen(self, db):
        customer = Customer.objects.create_user(phone="09129876543")

        assert customer.staff_role == Customer.StaffRole.KITCHEN


# ---------------------------------------------------------------------------
# M14 — callback redirect encoding
# ---------------------------------------------------------------------------
class TestCallbackEncoding:
    AUTHORITY = "A&evil=1"

    @pytest.fixture
    def payment(self, order):
        return _payment(order, authority=self.AUTHORITY)

    def test_failed_redirect_encodes_authority(self, api_client, payment):
        with patch(
            "apps.payments.services.verify_payment",
            side_effect=Exception("gateway down"),
        ):
            response = api_client.get(
                "/api/v1/storefront/payments/callback/",
                {"Authority": payment.authority, "Status": "OK"},
            )

        assert response.status_code == 302
        query = parse_qs(urlparse(response.url).query)
        assert query["status"] == ["failed"]
        assert query["authority"] == [self.AUTHORITY]
        assert "evil" not in query

    def test_success_redirect_encodes_authority(self, api_client, payment):
        with patch(
            "apps.payments.services.verify_payment", return_value=payment
        ):
            response = api_client.get(
                "/api/v1/storefront/payments/callback/",
                {"Authority": payment.authority, "Status": "OK"},
            )

        assert response.status_code == 302
        query = parse_qs(urlparse(response.url).query)
        assert query["authority"] == [self.AUTHORITY]
        assert "evil" not in query


# ---------------------------------------------------------------------------
# H5 — SSE stream bounds and per-user cap
# ---------------------------------------------------------------------------
class _FakePubSub:
    def subscribe(self, *channels):
        self.channels = channels

    def get_message(self, **_kwargs):
        return None

    def unsubscribe(self, *channels):
        pass

    def close(self):
        pass


class _FakeRedis:
    def pubsub(self):
        return _FakePubSub()


class TestSseBounds:
    def test_stream_stops_after_max_duration(self, monkeypatch, settings):
        settings.SSE_MAX_DURATION_SECONDS = 0
        monkeypatch.setattr(sse, "get_redis", lambda: _FakeRedis())

        frames = list(sse.event_stream([sse.POS_CHANNEL]))

        assert frames == [": connected\n\n", ": reconnect\n\n"]

    def test_stream_view_returns_429_when_cap_exceeded(
        self, authed_client, order, settings
    ):
        settings.SSE_MAX_CONNECTIONS_PER_USER = 0

        response = authed_client.get(
            f"/api/v1/storefront/orders/{order.pk}/stream/"
        )

        # The stream view renders with text/event-stream, so only the status
        # is machine-readable; browsers back off on any non-200.
        assert response.status_code == 429

    def test_per_user_connection_cap(self, settings):
        settings.SSE_MAX_CONNECTIONS_PER_USER = 1
        key = "customer:cap-test"

        handle = sse.acquire_sse_connection(key)
        try:
            with pytest.raises(sse.SSEConnectionLimitExceeded):
                sse.acquire_sse_connection(key)
        finally:
            sse.release_sse_connection(handle)

        released = sse.acquire_sse_connection(key)
        sse.release_sse_connection(released)
