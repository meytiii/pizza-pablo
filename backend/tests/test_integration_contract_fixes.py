from __future__ import annotations

from datetime import timedelta
from unittest.mock import patch

import pytest
from django.utils import timezone
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.models import Customer
from apps.catalog import selectors as catalog_selectors
from apps.catalog import services as catalog_services
from apps.orders import services as order_services
from apps.orders.models import Order
from apps.orders.stream_tokens import (
    STREAM_TOKEN_MAX_AGE_SECONDS,
    make_stream_token,
    read_stream_token,
)
from apps.payments.apis.storefront.serializers import PaymentPublicSerializer
from apps.payments.models import Payment
from common.exception_handler import custom_exception_handler

MENU_URL = "/api/v1/storefront/catalog/menu/"
PRODUCTS_URL = "/api/v1/storefront/catalog/products/"
RESTAURANT_STATUS_URL = "/api/v1/storefront/cms/restaurant-status/"
SITE_SECTIONS_URL = "/api/v1/storefront/cms/site-sections/"
CALLBACK_URL = "/api/v1/storefront/payments/callback/"


def _order_for(customer, product) -> Order:
    return order_services.create_order(
        customer=customer,
        delivery_type=Order.DeliveryType.PICKUP,
        address_id=None,
        items=[{"product_id": product.pk, "quantity": 1, "addons": []}],
    )


def _expired_access_token(customer) -> str:
    token = AccessToken.for_user(customer)
    token["exp"] = int((timezone.now() - timedelta(seconds=10)).timestamp())
    return str(token)


# ---------------------------------------------------------------------------
# B-1 — Zarinpal callback order_id and enveloped 402
# ---------------------------------------------------------------------------
class TestPaymentCallbackContract:
    @pytest.fixture
    def payment(self, db, customer, product, restaurant_settings):
        order = _order_for(customer, product)
        return Payment.objects.create(
            order=order,
            amount=order.total_amount,
            status=Payment.Status.PENDING,
            authority="A00000000000000000000000000000999",
        )

    def test_public_serializer_exposes_order_id(self, payment):
        data = PaymentPublicSerializer(payment).data

        assert data["order_id"] == payment.order_id

    def test_success_redirect_includes_order_id(self, api_client, payment):
        with patch(
            "apps.payments.services.ZarinpalClient.verify_payment",
            return_value={"code": 100, "ref_id": "12345"},
        ):
            response = api_client.get(
                CALLBACK_URL,
                {"Authority": payment.authority, "Status": "OK"},
            )

        assert response.status_code == 302
        assert "status=success" in response.url
        assert f"order_id={payment.order_id}" in response.url

    def test_failed_redirect_includes_order_id(self, api_client, payment):
        with patch(
            "apps.payments.services.verify_payment",
            side_effect=Exception("gateway down"),
        ):
            response = api_client.get(
                CALLBACK_URL,
                {"Authority": payment.authority, "Status": "OK"},
            )

        assert response.status_code == 302
        assert "status=failed" in response.url
        assert f"order_id={payment.order_id}" in response.url

    @pytest.mark.parametrize("frontend", ["", None])
    def test_failed_verification_returns_enveloped_402(
        self, api_client, payment, settings, frontend
    ):
        settings.PAYMENT_FRONTEND_RESULT_URL = frontend or ""
        with patch(
            "apps.payments.services.verify_payment",
            side_effect=Exception("gateway down"),
        ):
            response = api_client.get(
                CALLBACK_URL,
                {"Authority": payment.authority, "Status": "OK"},
            )

        assert response.status_code == 402
        body = response.json()
        assert body["success"] is False
        assert body["error"]["code"] == "PAYMENT_FAILED"
        assert body["error"]["message"]
        assert body["error"]["details"] is None


# ---------------------------------------------------------------------------
# B-2 — Menu discount fields and cache invalidation
# ---------------------------------------------------------------------------
class TestMenuDiscountContract:
    def test_menu_exposes_discount_fields(self, api_client, db, category, product):
        product.compare_at_price = 200_000
        product.save(update_fields=["compare_at_price", "updated_at"])

        response = api_client.get(MENU_URL)

        assert response.status_code == 200
        row = response.json()["categories"][0]["products"][0]
        assert row["compare_at_price"] == 200_000
        assert row["discount_percent"] == 25
        assert row["is_discounted"] is True

    def test_menu_cache_invalidated_when_discount_changes(
        self, db, category, product, django_capture_on_commit_callbacks
    ):
        first = catalog_selectors.get_storefront_menu()
        assert first["categories"][0]["products"][0]["is_discounted"] is False

        with django_capture_on_commit_callbacks(execute=True):
            catalog_services.update_product(
                product_id=product.pk, data={"compare_at_price": 180_000}
            )

        refreshed = catalog_selectors.get_storefront_menu()
        row = refreshed["categories"][0]["products"][0]
        assert row["compare_at_price"] == 180_000
        assert row["is_discounted"] is True
        assert row["discount_percent"] == round(
            (180_000 - 150_000) * 100 / 180_000
        )


# ---------------------------------------------------------------------------
# B-3 — Refund metadata on storefront order detail
# ---------------------------------------------------------------------------
class TestOrderRefundContract:
    def test_order_detail_exposes_refund_metadata(
        self, authed_client, customer, product, restaurant_settings
    ):
        order = _order_for(customer, product)
        refunded_at = timezone.now()
        order.refund_card_number = "6037991234567890"
        order.refund_tracking_code = "REF-778899"
        order.refunded_at = refunded_at
        order.save(
            update_fields=[
                "refund_card_number",
                "refund_tracking_code",
                "refunded_at",
                "updated_at",
            ]
        )

        response = authed_client.get(f"/api/v1/storefront/orders/{order.pk}/")

        assert response.status_code == 200
        body = response.json()
        assert body["refund_card_number"] == "6037991234567890"
        assert body["refund_tracking_code"] == "REF-778899"
        assert body["refunded_at"] is not None


# ---------------------------------------------------------------------------
# B-4 — Public AllowAny endpoints ignore expired/invalid bearer tokens
# ---------------------------------------------------------------------------
class TestPublicEndpointsIgnoreBadTokens:
    @pytest.mark.parametrize(
        "url",
        [MENU_URL, PRODUCTS_URL, RESTAURANT_STATUS_URL, SITE_SECTIONS_URL],
    )
    def test_invalid_bearer_returns_200(
        self, api_client, db, customer, restaurant_settings, url
    ):
        response = api_client.get(url, HTTP_AUTHORIZATION="Bearer not-a-token")

        assert response.status_code == 200

    def test_expired_bearer_returns_200(
        self, api_client, db, customer, restaurant_settings, product
    ):
        token = _expired_access_token(customer)

        response = api_client.get(
            MENU_URL, HTTP_AUTHORIZATION=f"Bearer {token}"
        )

        assert response.status_code == 200

    def test_product_detail_ignores_expired_bearer(
        self, api_client, db, customer, product
    ):
        token = _expired_access_token(customer)

        response = api_client.get(
            f"{PRODUCTS_URL}{product.slug}/",
            HTTP_AUTHORIZATION=f"Bearer {token}",
        )

        assert response.status_code == 200


# ---------------------------------------------------------------------------
# B-5 — Debug-only dev_code on OTP request
# ---------------------------------------------------------------------------
class TestOTPDevCode:
    def test_dev_code_present_in_debug_sandbox(self, api_client, db, settings):
        settings.DEBUG = True
        settings.SMS_IR_API_KEY = ""
        settings.SMS_IR_SENDER = ""

        response = api_client.post(
            "/api/v1/storefront/auth/otp/request/", {"phone": "09121230001"}
        )

        assert response.status_code == 200
        body = response.json()
        assert body["expires_in"] == 120
        assert body["dev_code"]
        assert len(body["dev_code"]) == 6

    def test_production_without_sms_returns_503(self, api_client, db, settings):
        settings.DEBUG = False
        settings.SMS_IR_API_KEY = ""
        settings.SMS_IR_SENDER = ""

        response = api_client.post(
            "/api/v1/storefront/auth/otp/request/", {"phone": "09121230002"}
        )

        assert response.status_code == 503
        body = response.json()
        assert body["error"]["code"] == "SMS_NOT_CONFIGURED"
        assert body["error"]["message"] == "سرویس پیامک پیکربندی نشده است."

    def test_dev_code_absent_when_sms_configured(self, api_client, db, settings):
        settings.DEBUG = True
        settings.SMS_IR_API_KEY = "live-key"
        settings.SMS_IR_SENDER = "300000"

        response = api_client.post(
            "/api/v1/storefront/auth/otp/request/", {"phone": "09121230003"}
        )

        assert response.status_code == 200
        assert "dev_code" not in response.json()


# ---------------------------------------------------------------------------
# B-6 — Staff flags on the storefront profile
# ---------------------------------------------------------------------------
class TestProfileStaffFlags:
    def test_customer_profile_exposes_staff_flags(self, authed_client):
        response = authed_client.get("/api/v1/storefront/auth/me/")

        assert response.status_code == 200
        body = response.json()
        assert body["is_staff"] is False
        assert body["is_superuser"] is False

    def test_staff_profile_reports_staff(self, staff_client):
        response = staff_client.get("/api/v1/storefront/auth/me/")

        assert response.status_code == 200
        body = response.json()
        assert body["is_staff"] is True


# ---------------------------------------------------------------------------
# B-7 — Validation details flattening and message surfacing
# ---------------------------------------------------------------------------
class TestValidationErrorContract:
    def test_nested_details_are_flattened_to_lists(self):
        exc = DRFValidationError(
            {
                "items": [
                    {"quantity": ["تعداد آیتم نامعتبر است."]},
                    {"product_id": ["محصول یافت نشد."]},
                ],
                "promo_code": ["کد تخفیف منقضی شده است."],
            }
        )

        response = custom_exception_handler(exc, {})

        assert response is not None
        assert response.status_code == 400
        error = response.data["error"]
        assert error["code"] == "INVALID"
        assert error["message"] == "تعداد آیتم نامعتبر است."
        details = error["details"]
        assert details["items.quantity"] == ["تعداد آیتم نامعتبر است."]
        assert details["items.product_id"] == ["محصول یافت نشد."]
        assert details["promo_code"] == ["کد تخفیف منقضی شده است."]
        assert all(isinstance(value, list) for value in details.values())
        assert all(
            isinstance(message, str)
            for value in details.values()
            for message in value
        )

    def test_falls_back_to_generic_persian_message(self):
        exc = DRFValidationError({"phone": ["This field is required."]})

        response = custom_exception_handler(exc, {})

        assert response is not None
        assert response.data["error"]["message"] == "درخواست نامعتبر است."
        assert response.data["error"]["details"] == {
            "phone": ["This field is required."]
        }

    def test_api_validation_uses_flattened_contract(self, authed_client):
        response = authed_client.post(
            "/api/v1/storefront/orders/",
            {"delivery_type": "PICKUP", "items": []},
            format="json",
        )

        assert response.status_code == 400
        error = response.json()["error"]
        assert error["code"] == "INVALID"
        assert error["message"] == "حداقل یک آیتم لازم است."
        assert error["details"] == {"items": ["حداقل یک آیتم لازم است."]}


# ---------------------------------------------------------------------------
# B-8 — Signed stream tokens for browser EventSource
# ---------------------------------------------------------------------------
class TestOrderStreamToken:
    def test_issue_stream_token_for_owner(
        self, authed_client, customer, product, restaurant_settings
    ):
        order = _order_for(customer, product)

        response = authed_client.post(
            f"/api/v1/storefront/orders/{order.pk}/stream-token/"
        )

        assert response.status_code == 200
        body = response.json()
        assert body["expires_in"] == STREAM_TOKEN_MAX_AGE_SECONDS
        assert read_stream_token(
            body["stream_token"], order_id=order.pk
        ) == customer.pk

    def test_stream_token_other_customer_gets_404(
        self, api_client, customer, product, restaurant_settings
    ):
        other = Customer.objects.create_user(phone="09125550123")
        order = _order_for(other, product)
        token = make_stream_token(customer_id=customer.pk, order_id=order.pk)

        response = api_client.get(
            f"/api/v1/storefront/orders/{order.pk}/stream/",
            {"stream_token": token},
        )

        assert response.status_code == 404

    def test_stream_token_tampered_is_rejected(
        self, api_client, customer, product, restaurant_settings
    ):
        order = _order_for(customer, product)
        token = make_stream_token(customer_id=customer.pk, order_id=order.pk)

        response = api_client.get(
            f"/api/v1/storefront/orders/{order.pk}/stream/",
            {"stream_token": f"{token}tampered"},
        )

        assert response.status_code == 401

    def test_stream_token_mismatched_order_is_rejected(
        self, api_client, customer, product, restaurant_settings
    ):
        order = _order_for(customer, product)
        other_order = _order_for(customer, product)
        token = make_stream_token(
            customer_id=customer.pk, order_id=other_order.pk
        )

        response = api_client.get(
            f"/api/v1/storefront/orders/{order.pk}/stream/",
            {"stream_token": token},
        )

        assert response.status_code == 401

    def test_expired_stream_token_is_rejected(
        self, customer, product, restaurant_settings
    ):
        order = _order_for(customer, product)
        real_time = timezone.now().timestamp()
        with patch(
            "django.core.signing.time.time", return_value=real_time - 400
        ):
            token = make_stream_token(
                customer_id=customer.pk, order_id=order.pk
            )

        assert read_stream_token(token, order_id=order.pk) is None

    def test_stream_token_opens_sse(
        self, api_client, monkeypatch, customer, product, restaurant_settings
    ):
        from rest_framework.response import Response

        order = _order_for(customer, product)
        token = make_stream_token(customer_id=customer.pk, order_id=order.pk)
        seen: list[list[str]] = []

        def fake_response(channels, connection_key=None):
            seen.append(channels)
            return Response({"channels": channels})

        monkeypatch.setattr(
            "apps.orders.apis.storefront.views.make_sse_response",
            fake_response,
        )

        response = api_client.get(
            f"/api/v1/storefront/orders/{order.pk}/stream/",
            {"stream_token": token},
        )

        assert response.status_code == 200
        assert seen == [[f"fastfood:sse:order:{order.pk}"]]
