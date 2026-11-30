from __future__ import annotations

from datetime import date, timedelta

from apps.accounts import services
from apps.accounts.models import Customer


class TestProfileRead:
    def test_me_includes_birth_date(self, authed_client, customer):
        response = authed_client.get("/api/v1/storefront/auth/me/")

        assert response.status_code == 200
        body = response.json()
        assert body["phone"] == customer.phone
        assert body["birth_date"] is None

    def test_me_requires_authentication(self, api_client, db):
        response = api_client.get("/api/v1/storefront/auth/me/")

        assert response.status_code == 401


class TestProfileUpdate:
    def test_service_signature_accepts_positional_args(self, db, customer):
        updated = services.update_customer_profile(
            customer, "Sara", date(1992, 2, 2)
        )

        assert updated.full_name == "Sara"
        assert updated.birth_date == date(1992, 2, 2)

    def test_updates_full_name_and_birth_date(self, authed_client, customer):
        response = authed_client.patch(
            "/api/v1/storefront/auth/me/",
            {"full_name": "  علی رضایی  ", "birth_date": "1995-04-12"},
            format="json",
        )

        assert response.status_code == 200
        body = response.json()
        assert body["full_name"] == "علی رضایی"
        assert body["birth_date"] == "1995-04-12"

        customer.refresh_from_db()
        assert customer.full_name == "علی رضایی"
        assert customer.birth_date == date(1995, 4, 12)

    def test_phone_is_read_only(self, authed_client, customer):
        response = authed_client.patch(
            "/api/v1/storefront/auth/me/",
            {"phone": "09129999999", "full_name": "New Name"},
            format="json",
        )

        assert response.status_code == 200
        assert response.json()["phone"] == customer.phone
        customer.refresh_from_db()
        assert customer.phone == "09120000000"

    def test_blank_full_name_rejected(self, authed_client, customer):
        response = authed_client.patch(
            "/api/v1/storefront/auth/me/",
            {"full_name": "   "},
            format="json",
        )

        assert response.status_code == 422
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"
        customer.refresh_from_db()
        assert customer.full_name == ""

    def test_future_birth_date_rejected(self, authed_client, customer):
        future = (date.today() + timedelta(days=1)).isoformat()

        response = authed_client.patch(
            "/api/v1/storefront/auth/me/",
            {"birth_date": future},
            format="json",
        )

        assert response.status_code == 422
        assert response.json()["error"]["message"] == (
            "تاریخ تولد نمی‌تواند در آینده باشد."
        )
        customer.refresh_from_db()
        assert customer.birth_date is None

    def test_invalid_date_format_rejected(self, authed_client, customer):
        response = authed_client.patch(
            "/api/v1/storefront/auth/me/",
            {"birth_date": "not-a-date"},
            format="json",
        )

        assert response.status_code == 400
        assert response.json()["error"]["code"] == "INVALID"

    def test_no_op_patch_keeps_values(self, authed_client, customer):
        customer.full_name = "Existing"
        customer.birth_date = date(1990, 1, 1)
        customer.save(update_fields=["full_name", "birth_date"])

        response = authed_client.patch(
            "/api/v1/storefront/auth/me/", {}, format="json"
        )

        assert response.status_code == 200
        customer.refresh_from_db()
        assert customer.full_name == "Existing"
        assert customer.birth_date == date(1990, 1, 1)

    def test_requires_authentication(self, api_client, db):
        response = api_client.patch(
            "/api/v1/storefront/auth/me/",
            {"full_name": "Nope"},
            format="json",
        )

        assert response.status_code == 401
        assert Customer.objects.count() == 0
