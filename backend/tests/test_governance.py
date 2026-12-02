from __future__ import annotations

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts import services as account_services
from apps.accounts.exceptions import LastManagerProtected
from apps.accounts.models import AuditLog, Customer
from apps.orders import services as order_services
from apps.orders.models import Order

TEHRAN_TZ = ZoneInfo("Asia/Tehran")
PASSWORD = "testpass123"
NEW_PASSWORD = "N3wStrongPass!"


def _make_staff(phone: str, role: str, **overrides) -> Customer:
    return Customer.objects.create_user(
        phone=phone,
        password=PASSWORD,
        is_staff=True,
        staff_role=role,
        **overrides,
    )


def _client_for(user: Customer) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _order(customer, product, **overrides):
    return order_services.create_order(
        customer=customer,
        delivery_type=Order.DeliveryType.PICKUP,
        address_id=None,
        items=[{"product_id": product.pk, "quantity": 1, "addons": []}],
        **overrides,
    )


def _paid_order(customer, product) -> Order:
    return order_services.mark_order_paid(
        order_id=_order(customer, product).pk
    )


def _move_paid_at(order: Order, day) -> None:
    Order.objects.filter(pk=order.pk).update(
        paid_at=timezone.make_aware(datetime.combine(day, time(12)), TEHRAN_TZ)
    )


# ---------------------------------------------------------------------------
# RBAC
# ---------------------------------------------------------------------------
class TestRoleBasedAccess:
    @pytest.fixture
    def kitchen(self, db) -> Customer:
        return _make_staff("09121000001", Customer.StaffRole.KITCHEN)

    @pytest.fixture
    def cashier(self, db) -> Customer:
        return _make_staff("09121000002", Customer.StaffRole.CASHIER)

    @pytest.fixture
    def manager(self, db) -> Customer:
        return _make_staff("09121000003", Customer.StaffRole.MANAGER)

    def test_kitchen_can_use_kitchen_endpoints_but_not_cashier_ones(
        self, kitchen, customer, product, restaurant_settings
    ):
        order = _paid_order(customer, product)
        client = _client_for(kitchen)

        assert client.get("/api/v1/backoffice/orders/live/").status_code == 200
        assert (
            client.post(
                f"/api/v1/backoffice/orders/{order.pk}/mark-ready/"
            ).status_code
            == 200
        )

        assert client.get("/api/v1/backoffice/orders/").status_code == 403
        assert client.get("/api/v1/backoffice/crm/customers/").status_code == 403
        assert (
            client.get("/api/v1/backoffice/catalog/products/").status_code == 403
        )
        assert client.get("/api/v1/backoffice/staff/").status_code == 403
        assert (
            client.get("/api/v1/backoffice/audit-logs/").status_code == 403
        )
        assert (
            client.get(
                "/api/v1/backoffice/reports/daily-reconciliation/"
            ).status_code
            == 403
        )

    def test_cashier_can_read_operations_but_not_manager_actions(
        self, cashier, customer, product, restaurant_settings
    ):
        order = _paid_order(customer, product)
        client = _client_for(cashier)

        assert client.get("/api/v1/backoffice/orders/").status_code == 200
        assert client.get("/api/v1/backoffice/crm/customers/").status_code == 200
        assert (
            client.get("/api/v1/backoffice/catalog/products/").status_code == 200
        )
        assert (
            client.get(
                f"/api/v1/backoffice/orders/{order.pk}/payments/"
            ).status_code
            == 200
        )

        assert (
            client.post(
                f"/api/v1/backoffice/orders/{order.pk}/refund/",
                {"card_number": "6037", "tracking_code": "T1"},
                format="json",
            ).status_code
            == 403
        )
        assert (
            client.get("/api/v1/backoffice/promo-codes/").status_code == 403
        )
        assert (
            client.get("/api/v1/backoffice/analytics/sales/").status_code == 403
        )
        assert (
            client.get(
                "/api/v1/backoffice/reports/daily-reconciliation/"
            ).status_code
            == 403
        )
        assert client.get("/api/v1/backoffice/staff/").status_code == 403

    def test_cashier_cannot_write_catalog_but_manager_can(
        self, cashier, manager, category
    ):
        payload = {
            "name": "Cashier Pizza",
            "slug": "cashier-pizza",
            "price": 100_000,
            "category_id": category.pk,
        }
        cashier_client = _client_for(cashier)
        assert (
            cashier_client.post(
                "/api/v1/backoffice/catalog/products/", payload, format="json"
            ).status_code
            == 403
        )

        manager_client = _client_for(manager)
        assert (
            manager_client.post(
                "/api/v1/backoffice/catalog/products/", payload, format="json"
            ).status_code
            == 201
        )

    def test_manager_can_refund_and_read_manager_endpoints(
        self, manager, customer, product, restaurant_settings
    ):
        order = _paid_order(customer, product)
        order_services.cancel_order_by_manager(
            order_id=order.pk, manager=manager
        )
        client = _client_for(manager)

        response = client.post(
            f"/api/v1/backoffice/orders/{order.pk}/refund/",
            {"card_number": "6037991234567890", "tracking_code": "TRACK-1"},
            format="json",
        )
        assert response.status_code == 200
        assert response.json()["payment_status"] == "REFUNDED"

        assert client.get("/api/v1/backoffice/staff/").status_code == 200
        assert client.get("/api/v1/backoffice/audit-logs/").status_code == 200
        assert (
            client.get(
                "/api/v1/backoffice/reports/daily-reconciliation/"
            ).status_code
            == 200
        )

    def test_auth_me_exposes_effective_role(self, kitchen, db):
        response = _client_for(kitchen).get("/api/v1/backoffice/auth/me/")
        assert response.status_code == 200
        assert response.json()["staff_role"] == Customer.StaffRole.KITCHEN

        superuser = Customer.objects.create_user(
            phone="09121000004",
            password=PASSWORD,
            is_staff=True,
            is_superuser=True,
            staff_role=Customer.StaffRole.KITCHEN,
        )
        response = _client_for(superuser).get("/api/v1/backoffice/auth/me/")
        assert response.json()["staff_role"] == Customer.StaffRole.MANAGER


# ---------------------------------------------------------------------------
# Staff management
# ---------------------------------------------------------------------------
class TestStaffManagement:
    @pytest.fixture
    def manager(self, db) -> Customer:
        return _make_staff("09122000001", Customer.StaffRole.MANAGER)

    @pytest.fixture
    def manager_client(self, manager) -> APIClient:
        return _client_for(manager)

    def test_create_staff_normalizes_phone_and_lists(
        self, manager_client, db
    ):
        response = manager_client.post(
            "/api/v1/backoffice/staff/",
            {
                "phone": "+989121234567",
                "full_name": "آشپز تست",
                "password": NEW_PASSWORD,
                "staff_role": "KITCHEN",
            },
            format="json",
        )
        assert response.status_code == 201
        body = response.json()
        assert body["phone"] == "09121234567"
        assert body["staff_role"] == "KITCHEN"

        listing = manager_client.get("/api/v1/backoffice/staff/")
        assert listing.status_code == 200
        phones = {row["phone"] for row in listing.json()["results"]}
        assert "09121234567" in phones

    def test_promoting_a_customer_requires_confirmation(
        self, manager_client, customer
    ):
        payload = {
            "phone": customer.phone,
            "password": NEW_PASSWORD,
            "staff_role": "CASHIER",
            "confirm_promotion": False,
        }
        response = manager_client.post(
            "/api/v1/backoffice/staff/", payload, format="json"
        )
        assert response.status_code == 422
        assert (
            response.json()["error"]["code"]
            == "STAFF_PROMOTION_REQUIRES_CONFIRMATION"
        )

        payload["confirm_promotion"] = True
        response = manager_client.post(
            "/api/v1/backoffice/staff/", payload, format="json"
        )
        assert response.status_code == 201
        customer.refresh_from_db()
        assert customer.is_staff is True
        assert customer.staff_role == "CASHIER"

    def test_manager_cannot_deactivate_themselves(self, manager, manager_client):
        response = manager_client.patch(
            f"/api/v1/backoffice/staff/{manager.pk}/",
            {"is_active": False},
            format="json",
        )
        assert response.status_code == 403
        assert (
            response.json()["error"]["code"] == "SELF_MODIFICATION_FORBIDDEN"
        )

    def test_last_manager_guard_is_enforced(self, db):
        last_manager = _make_staff("09122000002", Customer.StaffRole.MANAGER)
        # Service-level guard: an actor that is not itself counted as an
        # active staff manager must not be able to demote the last one.
        outsider = Customer.objects.create_user(
            phone="09122000003",
            staff_role=Customer.StaffRole.MANAGER,
            is_staff=False,
        )

        with pytest.raises(LastManagerProtected):
            account_services.update_staff_account(
                staff_id=last_manager.pk,
                data={"staff_role": Customer.StaffRole.CASHIER},
                actor=outsider,
            )

        last_manager.refresh_from_db()
        assert last_manager.staff_role == Customer.StaffRole.MANAGER

    def test_blocking_a_staff_member_invalidates_their_session(
        self, manager_client, db
    ):
        target = _make_staff("09122000004", Customer.StaffRole.CASHIER)
        session_client = APIClient()
        login = session_client.post(
            "/api/v1/backoffice/auth/login/",
            {"phone": target.phone, "password": PASSWORD},
            format="json",
        )
        assert login.status_code == 200
        assert (
            session_client.get("/api/v1/backoffice/auth/me/").status_code == 200
        )

        response = manager_client.patch(
            f"/api/v1/backoffice/staff/{target.pk}/",
            {"is_blocked": True},
            format="json",
        )
        assert response.status_code == 200
        assert (
            session_client.get("/api/v1/backoffice/auth/me/").status_code == 403
        )

    def test_reset_password_and_change_own_password(
        self, manager, manager_client, db
    ):
        target = _make_staff("09122000005", Customer.StaffRole.KITCHEN)

        reset = manager_client.post(
            f"/api/v1/backoffice/staff/{target.pk}/reset-password/",
            {"new_password": NEW_PASSWORD},
            format="json",
        )
        assert reset.status_code == 204

        client = APIClient()
        login = client.post(
            "/api/v1/backoffice/auth/login/",
            {"phone": target.phone, "password": NEW_PASSWORD},
            format="json",
        )
        assert login.status_code == 200

        changed = client.post(
            "/api/v1/backoffice/auth/change-password/",
            {
                "current_password": NEW_PASSWORD,
                "new_password": "An0therStrong!Pass",
            },
            format="json",
        )
        assert changed.status_code == 204

        target.refresh_from_db()
        assert target.check_password("An0therStrong!Pass")

    def test_change_password_rejects_wrong_current_password(
        self, manager_client
    ):
        response = manager_client.post(
            "/api/v1/backoffice/auth/change-password/",
            {
                "current_password": "wrong-password",
                "new_password": NEW_PASSWORD,
            },
            format="json",
        )
        assert response.status_code == 422
        assert (
            response.json()["error"]["code"] == "CURRENT_PASSWORD_INVALID"
        )


# ---------------------------------------------------------------------------
# Audit log
# ---------------------------------------------------------------------------
class TestAuditLog:
    @pytest.fixture
    def manager(self, db) -> Customer:
        return _make_staff("09123000001", Customer.StaffRole.MANAGER)

    @pytest.fixture
    def manager_client(self, manager) -> APIClient:
        return _client_for(manager)

    def test_product_price_change_is_audited(
        self, manager_client, manager, product
    ):
        response = manager_client.patch(
            f"/api/v1/backoffice/catalog/products/{product.pk}/",
            {"price": 175_000},
            format="json",
        )
        assert response.status_code == 200

        entry = AuditLog.objects.get(action="PRODUCT_PRICE_UPDATED")
        assert entry.actor_id == manager.pk
        assert entry.target_type == "Product"
        assert entry.target_id == str(product.pk)
        assert entry.changes["price"] == {"old": 150_000, "new": 175_000}

    def test_cancellation_and_refund_are_audited(
        self, manager_client, manager, customer, product, restaurant_settings
    ):
        order = _paid_order(customer, product)
        response = manager_client.post(
            f"/api/v1/backoffice/orders/{order.pk}/cancel/",
            {"reason": "انصراف مشتری"},
            format="json",
        )
        assert response.status_code == 200
        assert AuditLog.objects.filter(action="ORDER_CANCELED").exists()

        response = manager_client.post(
            f"/api/v1/backoffice/orders/{order.pk}/refund/",
            {"card_number": "6037", "tracking_code": "TRACK-9"},
            format="json",
        )
        assert response.status_code == 200
        entry = AuditLog.objects.get(action="ORDER_REFUNDED")
        assert entry.actor_id == manager.pk
        assert "TRACK-9" in entry.summary

    def test_customer_block_and_settings_updates_are_audited(
        self, manager_client, customer, restaurant_settings
    ):
        block = manager_client.patch(
            f"/api/v1/backoffice/crm/customers/{customer.pk}/",
            {"is_blocked": True},
            format="json",
        )
        assert block.status_code == 200
        entry = AuditLog.objects.get(action="CUSTOMER_BLOCK_CHANGED")
        assert entry.changes["is_blocked"] == {"old": False, "new": True}

        settings_response = manager_client.patch(
            "/api/v1/backoffice/cms/restaurant-settings/",
            {"subscription_min_orders": 7},
            format="json",
        )
        assert settings_response.status_code == 200
        entry = AuditLog.objects.get(action="SETTINGS_UPDATED")
        assert entry.target_type == "RestaurantSettings"
        assert entry.changes["subscription_min_orders"]["new"] == 7

    def test_promo_code_dates_are_serialized_in_audit(self, manager_client):
        response = manager_client.post(
            "/api/v1/backoffice/promo-codes/",
            {
                "code": "AUDIT10",
                "discount_type": "PERCENTAGE",
                "discount_value": 10,
                "valid_from": "2026-12-01T00:00:00+03:30",
                "valid_until": "2026-12-31T23:59:00+03:30",
            },
            format="json",
        )
        assert response.status_code == 201
        entry = AuditLog.objects.get(action="PROMO_CODE_CHANGED")
        assert entry.changes["code"] == "AUDIT10"

        promo_id = response.json()["id"]
        updated = manager_client.patch(
            f"/api/v1/backoffice/promo-codes/{promo_id}/",
            {"discount_value": 15},
            format="json",
        )
        assert updated.status_code == 200
        entry = AuditLog.objects.filter(action="PROMO_CODE_CHANGED").latest(
            "id"
        )
        assert entry.changes["discount_value"] == {"old": 10, "new": 15}

    def test_staff_update_is_audited(self, manager_client, db):
        target = _make_staff("09123000002", Customer.StaffRole.CASHIER)
        response = manager_client.patch(
            f"/api/v1/backoffice/staff/{target.pk}/",
            {"full_name": "صندوق‌دار جدید"},
            format="json",
        )
        assert response.status_code == 200
        entry = AuditLog.objects.get(action="STAFF_UPDATED")
        assert entry.target_type == "Staff"
        assert entry.changes["full_name"]["new"] == "صندوق‌دار جدید"

    def test_audit_list_filters(self, manager_client, product):
        manager_client.patch(
            f"/api/v1/backoffice/catalog/products/{product.pk}/",
            {"price": 180_000},
            format="json",
        )
        AuditLog.objects.create(
            actor=None,
            actor_phone_snapshot="",
            action="ORDER_REFUNDED",
            target_type="Order",
            target_id="999",
            summary="test entry",
        )

        filtered = manager_client.get(
            "/api/v1/backoffice/audit-logs/",
            {"action": "PRODUCT_PRICE_UPDATED", "target_type": "Product"},
        )
        assert filtered.status_code == 200
        rows = filtered.json()["results"]
        assert len(rows) == 1
        assert rows[0]["action"] == "PRODUCT_PRICE_UPDATED"

        today = timezone.localdate(timezone=TEHRAN_TZ)
        in_range = manager_client.get(
            "/api/v1/backoffice/audit-logs/",
            {"date_from": today.isoformat(), "date_to": today.isoformat()},
        )
        assert in_range.json()["count"] == 2

        future = (today + timedelta(days=1)).isoformat()
        out_of_range = manager_client.get(
            "/api/v1/backoffice/audit-logs/", {"date_from": future}
        )
        assert out_of_range.json()["count"] == 0


# ---------------------------------------------------------------------------
# Daily reconciliation
# ---------------------------------------------------------------------------
class TestDailyReconciliation:
    @pytest.fixture
    def manager(self, db) -> Customer:
        return _make_staff("09124000001", Customer.StaffRole.MANAGER)

    def test_collections_and_refunds_use_their_own_dates(
        self, manager, customer, product, restaurant_settings
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        yesterday = today - timedelta(days=1)

        refunded_order = _paid_order(customer, product)
        _move_paid_at(refunded_order, yesterday)
        order_services.cancel_order_by_manager(
            order_id=refunded_order.pk, manager=manager
        )
        order_services.record_refund(
            order_id=refunded_order.pk,
            manager=manager,
            card_number="6037000000000000",
            tracking_code="REF-YESTERDAY",
        )

        other = Customer.objects.create_user(phone="09124000002")
        collected_order = _paid_order(other, product)

        response = _client_for(manager).get(
            "/api/v1/backoffice/reports/daily-reconciliation/",
            {"date": today.isoformat()},
        )
        assert response.status_code == 200
        body = response.json()

        assert body["collected_today_count"] == 1
        assert body["collected_today_amount"] == collected_order.total_amount
        assert body["refunded_today_count"] == 1
        assert body["refunded_today_amount"] == refunded_order.total_amount
        assert body["refunded_orders"][0]["refund_tracking_code"] == (
            "REF-YESTERDAY"
        )
        assert body["net_today_amount"] == (
            collected_order.total_amount - refunded_order.total_amount
        )
        # Yesterday's collection must not leak into today's gross.
        assert body["collected_breakdown"]["subtotal"] == (
            collected_order.subtotal
        )

    def test_awaiting_refund_queue_and_unpaid_cancellations(
        self, manager, customer, product, restaurant_settings
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)

        pending = _paid_order(customer, product)
        order_services.cancel_order_by_manager(
            order_id=pending.pk, manager=manager
        )

        other = Customer.objects.create_user(phone="09124000003")
        unpaid = _order(other, product)
        order_services.cancel_order_by_manager(
            order_id=unpaid.pk, manager=manager
        )

        response = _client_for(manager).get(
            "/api/v1/backoffice/reports/daily-reconciliation/",
            {"date": today.isoformat()},
        )
        assert response.status_code == 200
        body = response.json()

        assert body["awaiting_refund_count"] == 1
        assert body["awaiting_refund_total_amount"] == pending.total_amount
        assert body["awaiting_refund_orders"][0]["id"] == pending.pk
        assert body["unpaid_canceled_today_count"] == 1

    def test_malformed_date_is_422(
        self, manager, db
    ):
        response = _client_for(manager).get(
            "/api/v1/backoffice/reports/daily-reconciliation/",
            {"date": "not-a-date"},
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"
