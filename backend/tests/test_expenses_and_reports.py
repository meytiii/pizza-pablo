from __future__ import annotations

import csv
import io
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import AuditLog, Customer
from apps.orders import services
from apps.orders.models import Expense, Order

TEHRAN_TZ = ZoneInfo("Asia/Tehran")
PASSWORD = "testpass123"


def _make_staff(phone: str, role: str) -> Customer:
    return Customer.objects.create_user(
        phone=phone,
        password=PASSWORD,
        is_staff=True,
        staff_role=role,
    )


def _client_for(user: Customer) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _online_paid(customer: Customer, product) -> Order:
    order = services.create_order(
        customer=customer,
        delivery_type=Order.DeliveryType.PICKUP,
        address_id=None,
        items=[{"product_id": product.pk, "quantity": 1, "addons": []}],
    )
    return services.mark_order_paid(order_id=order.pk)


def _pos_order(staff: Customer, product, method: str, *, qty: int = 1) -> Order:
    return services.create_pos_order(
        staff=staff,
        delivery_type=Order.DeliveryType.DINE_IN,
        payment_method=method,
        items=[{"product_id": product.pk, "quantity": qty, "addons": []}],
    )


def _move_paid_at(order: Order, day) -> None:
    Order.objects.filter(pk=order.pk).update(
        paid_at=timezone.make_aware(datetime.combine(day, time(12)), TEHRAN_TZ)
    )


def _expense_payload(**overrides):
    payload = {
        "title": "خرید مواد اولیه",
        "category": Expense.Category.INGREDIENTS,
        "amount": 120_000,
        "notes": "فاکتور تأمین‌کننده",
    }
    payload.update(overrides)
    return payload


@pytest.fixture
def manager(db) -> Customer:
    return _make_staff("09125000001", Customer.StaffRole.MANAGER)


@pytest.fixture
def cashier(db) -> Customer:
    return _make_staff("09125000002", Customer.StaffRole.CASHIER)


@pytest.fixture
def kitchen(db) -> Customer:
    return _make_staff("09125000003", Customer.StaffRole.KITCHEN)


@pytest.fixture
def manager_client(manager) -> APIClient:
    return _client_for(manager)


# ---------------------------------------------------------------------------
# Expense CRUD and filters
# ---------------------------------------------------------------------------
class TestExpenseCrud:
    def test_manager_creates_expense_and_audit_log(
        self, manager_client, manager
    ):
        response = manager_client.post(
            "/api/v1/backoffice/expenses/", _expense_payload()
        )

        assert response.status_code == 201
        body = response.json()
        assert body["title"] == "خرید مواد اولیه"
        assert body["amount"] == 120_000
        assert body["category"] == Expense.Category.INGREDIENTS
        assert body["recorded_by_phone"] == manager.phone

        expense = Expense.objects.get(pk=body["id"])
        assert expense.recorded_by_id == manager.pk
        assert expense.expense_date == timezone.localdate(timezone=TEHRAN_TZ)

        audit = AuditLog.objects.get(action="EXPENSE_CREATED")
        assert audit.target_type == "Expense"
        assert audit.target_id == str(expense.pk)
        assert audit.actor_id == manager.pk
        assert audit.changes["amount"] == 120_000

    def test_amount_must_be_positive(self, manager_client):
        for amount in (0, -1):
            response = manager_client.post(
                "/api/v1/backoffice/expenses/",
                _expense_payload(amount=amount),
            )
            assert response.status_code == 400
            assert response.json()["success"] is False

    def test_invalid_category_rejected(self, manager_client):
        response = manager_client.post(
            "/api/v1/backoffice/expenses/",
            _expense_payload(category="NOT_A_CATEGORY"),
        )
        assert response.status_code == 400

    def test_title_is_required(self, manager_client):
        payload = _expense_payload()
        payload.pop("title")
        response = manager_client.post(
            "/api/v1/backoffice/expenses/", payload
        )
        assert response.status_code == 400

    def test_list_orders_newest_first_and_returns_filtered_total(
        self, manager_client
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        Expense.objects.create(
            title="قدیمی",
            category=Expense.Category.OTHER,
            amount=10_000,
            expense_date=today - timedelta(days=2),
        )
        Expense.objects.create(
            title="دیروز",
            category=Expense.Category.INGREDIENTS,
            amount=20_000,
            expense_date=today - timedelta(days=1),
        )
        Expense.objects.create(
            title="امروز",
            category=Expense.Category.INGREDIENTS,
            amount=30_000,
            expense_date=today,
        )

        response = manager_client.get("/api/v1/backoffice/expenses/")

        assert response.status_code == 200
        body = response.json()
        assert body["count"] == 3
        assert body["total_filtered_amount"] == 60_000
        assert [row["title"] for row in body["results"]] == [
            "امروز",
            "دیروز",
            "قدیمی",
        ]

    def test_filters_category_date_range_and_search(
        self, manager_client
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        Expense.objects.create(
            title="آرد و پنیر",
            category=Expense.Category.INGREDIENTS,
            amount=100_000,
            expense_date=today,
            notes="سفارش هفتگی",
        )
        Expense.objects.create(
            title="حقوق پرسنل",
            category=Expense.Category.SALARIES,
            amount=500_000,
            expense_date=today - timedelta(days=5),
            notes="نیمه ماه",
        )
        Expense.objects.create(
            title="کرایه پیک",
            category=Expense.Category.DELIVERY,
            amount=70_000,
            expense_date=today - timedelta(days=10),
        )

        by_category = manager_client.get(
            "/api/v1/backoffice/expenses/",
            {"category": Expense.Category.INGREDIENTS},
        )
        assert by_category.json()["count"] == 1
        assert by_category.json()["total_filtered_amount"] == 100_000

        by_date = manager_client.get(
            "/api/v1/backoffice/expenses/",
            {
                "date_from": (today - timedelta(days=5)).isoformat(),
                "date_to": today.isoformat(),
            },
        )
        assert by_date.json()["count"] == 2
        assert by_date.json()["total_filtered_amount"] == 600_000

        by_title = manager_client.get(
            "/api/v1/backoffice/expenses/", {"search": "پنیر"}
        )
        assert by_title.json()["count"] == 1

        by_notes = manager_client.get(
            "/api/v1/backoffice/expenses/", {"search": "نیمه"}
        )
        assert by_notes.json()["count"] == 1

    def test_invalid_category_filter_is_400(self, manager_client):
        response = manager_client.get(
            "/api/v1/backoffice/expenses/", {"category": "WRONG"}
        )
        assert response.status_code == 400

    def test_reversed_date_range_is_422(self, manager_client):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        response = manager_client.get(
            "/api/v1/backoffice/expenses/",
            {
                "date_from": today.isoformat(),
                "date_to": (today - timedelta(days=1)).isoformat(),
            },
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "INVALID_DATE_RANGE"

    def test_detail_update_and_soft_delete(self, manager_client, manager):
        created = manager_client.post(
            "/api/v1/backoffice/expenses/", _expense_payload()
        ).json()
        expense_id = created["id"]

        detail = manager_client.get(
            f"/api/v1/backoffice/expenses/{expense_id}/"
        )
        assert detail.status_code == 200
        assert detail.json()["id"] == expense_id

        updated = manager_client.patch(
            f"/api/v1/backoffice/expenses/{expense_id}/",
            {"amount": 150_000, "notes": "فاکتور اصلاح شد"},
        )
        assert updated.status_code == 200
        assert updated.json()["amount"] == 150_000
        assert updated.json()["notes"] == "فاکتور اصلاح شد"

        audit = AuditLog.objects.get(action="EXPENSE_UPDATED")
        assert audit.changes["amount"] == {
            "old": 120_000,
            "new": 150_000,
        }
        assert audit.changes["notes"]["new"] == "فاکتور اصلاح شد"

        deleted = manager_client.delete(
            f"/api/v1/backoffice/expenses/{expense_id}/"
        )
        assert deleted.status_code == 204

        assert not Expense.objects.filter(pk=expense_id).exists()
        assert Expense.all_objects.get(pk=expense_id).deleted_at is not None
        assert AuditLog.objects.filter(action="EXPENSE_DELETED").exists()

        missing = manager_client.get(
            f"/api/v1/backoffice/expenses/{expense_id}/"
        )
        assert missing.status_code == 404
        assert missing.json()["error"]["code"] == "EXPENSE_NOT_FOUND"

    def test_missing_expense_is_404(self, manager_client):
        response = manager_client.get("/api/v1/backoffice/expenses/999999/")
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "EXPENSE_NOT_FOUND"

    def test_patch_amount_zero_rejected(self, manager_client):
        expense_id = manager_client.post(
            "/api/v1/backoffice/expenses/", _expense_payload()
        ).json()["id"]

        response = manager_client.patch(
            f"/api/v1/backoffice/expenses/{expense_id}/", {"amount": 0}
        )
        assert response.status_code == 400


class TestExpenseRbac:
    def test_manager_allowed(self, manager_client):
        assert (
            manager_client.get("/api/v1/backoffice/expenses/").status_code
            == 200
        )

    def test_cashier_and_kitchen_are_denied(self, cashier, kitchen):
        for user in (cashier, kitchen):
            client = _client_for(user)
            assert (
                client.get("/api/v1/backoffice/expenses/").status_code == 403
            )
            assert (
                client.post(
                    "/api/v1/backoffice/expenses/", _expense_payload()
                ).status_code
                == 403
            )

    def test_anonymous_denied(self, api_client):
        response = api_client.get("/api/v1/backoffice/expenses/")
        assert response.status_code in (401, 403)


# ---------------------------------------------------------------------------
# Daily reconciliation additions
# ---------------------------------------------------------------------------
class TestReconciliationRegisterBreakdown:
    def test_payment_methods_and_same_day_expenses(
        self, manager, manager_client, customer, product, restaurant_settings
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)

        cash = _pos_order(manager, product, Order.PaymentMethod.CASH, qty=2)
        card = _pos_order(
            manager, product, Order.PaymentMethod.CARD_POS, qty=1
        )
        online = _online_paid(customer, product)

        Expense.objects.create(
            title="امروز",
            category=Expense.Category.INGREDIENTS,
            amount=100_000,
            expense_date=today,
        )
        Expense.objects.create(
            title="دیروز",
            category=Expense.Category.SALARIES,
            amount=900_000,
            expense_date=today - timedelta(days=1),
        )

        response = manager_client.get(
            "/api/v1/backoffice/reports/daily-reconciliation/",
            {"date": today.isoformat()},
        )

        assert response.status_code == 200
        body = response.json()
        breakdown = body["by_payment_method"]
        assert set(breakdown) == {"ONLINE", "CASH", "CARD_POS"}
        assert breakdown["CASH"] == {
            "count": 1,
            "amount": cash.total_amount,
        }
        assert breakdown["CARD_POS"] == {
            "count": 1,
            "amount": card.total_amount,
        }
        assert breakdown["ONLINE"] == {
            "count": 1,
            "amount": online.total_amount,
        }

        assert body["expenses_today_count"] == 1
        assert body["expenses_today_amount"] == 100_000
        assert body["net_operating_balance"] == (
            body["collected_today_amount"]
            - body["refunded_today_amount"]
            - 100_000
        )

    def test_methods_default_to_zero(
        self, manager_client, db, restaurant_settings
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        response = manager_client.get(
            "/api/v1/backoffice/reports/daily-reconciliation/",
            {"date": today.isoformat()},
        )
        breakdown = response.json()["by_payment_method"]
        assert breakdown["ONLINE"] == {"count": 0, "amount": 0}
        assert breakdown["CASH"] == {"count": 0, "amount": 0}
        assert breakdown["CARD_POS"] == {"count": 0, "amount": 0}
        assert response.json()["expenses_today_amount"] == 0


# ---------------------------------------------------------------------------
# Profit & loss
# ---------------------------------------------------------------------------
class TestProfitLoss:
    def test_today_revenue_refund_and_expenses(
        self, manager, manager_client, customer, product, restaurant_settings
    ):
        cash = _pos_order(manager, product, Order.PaymentMethod.CASH, qty=2)
        _online_paid(customer, product)

        refunded = _online_paid(customer, product)
        services.cancel_order_by_manager(order_id=refunded.pk, manager=manager)
        services.record_refund(
            order_id=refunded.pk,
            manager=manager,
            card_number="6037000000000000",
            tracking_code="REF-PL-1",
        )

        Expense.objects.create(
            title="مواد اولیه",
            category=Expense.Category.INGREDIENTS,
            amount=120_000,
        )
        Expense.objects.create(
            title="حقوق",
            category=Expense.Category.SALARIES,
            amount=50_000,
        )

        response = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/",
            {"period": "today"},
        )

        assert response.status_code == 200
        body = response.json()

        assert body["period"] == "today"
        # The refunded order was still paid inside the window, so gross
        # includes it and the refund is subtracted in net_revenue.
        assert body["gross_revenue"] == 600_000
        assert body["refunded_count"] == 1
        assert body["refunded_amount"] == 150_000
        assert body["net_revenue"] == 450_000
        assert body["breakdown"] == {
            "subtotal": 600_000,
            "delivery_fees": 0,
            "packaging_fees": 0,
            "promo_discounts": 0,
            "reward_discounts": 0,
        }
        assert body["revenue_by_payment_method"]["CASH"] == {
            "count": 1,
            "amount": cash.total_amount,
        }
        assert body["revenue_by_payment_method"]["ONLINE"] == {
            "count": 2,
            "amount": 300_000,
        }
        assert body["revenue_by_payment_method"]["CARD_POS"] == {
            "count": 0,
            "amount": 0,
        }
        assert body["total_expenses"] == 170_000
        assert body["expenses_by_category"]["INGREDIENTS"] == {
            "count": 1,
            "amount": 120_000,
        }
        assert body["expenses_by_category"]["SALARIES"] == {
            "count": 1,
            "amount": 50_000,
        }
        assert set(body["expenses_by_category"]) == {
            "INGREDIENTS",
            "SALARIES",
            "DELIVERY",
            "RENT_UTILITIES",
            "OTHER",
        }
        assert body["net_profit"] == 280_000

    def test_negative_net_profit_is_signed(
        self, manager, manager_client, customer, product, restaurant_settings
    ):
        _online_paid(customer, product)
        Expense.objects.create(
            title="اجاره",
            category=Expense.Category.RENT_UTILITIES,
            amount=500_000,
        )

        body = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/",
            {"period": "today"},
        ).json()

        assert body["net_revenue"] == product.price
        assert body["net_profit"] == product.price - 500_000
        assert body["net_profit"] < 0

    def test_period_boundaries(
        self, manager, manager_client, customer, product, restaurant_settings
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)

        recent = _online_paid(customer, product)
        _move_paid_at(recent, today - timedelta(days=2))

        older = _online_paid(customer, product)
        _move_paid_at(older, today - timedelta(days=10))

        seven = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/",
            {"period": "7d"},
        ).json()
        assert seven["gross_revenue"] == product.price
        assert seven["date_from"] == (today - timedelta(days=6)).isoformat()
        assert seven["date_to"] == today.isoformat()

        thirty = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/",
            {"period": "30d"},
        ).json()
        assert thirty["gross_revenue"] == 2 * product.price

        custom = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/",
            {
                "period": "custom",
                "date_from": (today - timedelta(days=10)).isoformat(),
                "date_to": (today - timedelta(days=10)).isoformat(),
            },
        ).json()
        assert custom["gross_revenue"] == product.price
        assert custom["refunded_amount"] == 0
        assert custom["total_expenses"] == 0
        assert custom["net_profit"] == product.price

    def test_custom_range_validation(
        self, manager_client, db, restaurant_settings
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)

        missing = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/",
            {"period": "custom"},
        )
        assert missing.status_code == 422
        assert missing.json()["error"]["code"] == "INVALID_DATE_RANGE"

        reversed_range = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/",
            {
                "period": "custom",
                "date_from": today.isoformat(),
                "date_to": (today - timedelta(days=1)).isoformat(),
            },
        )
        assert reversed_range.status_code == 422
        assert reversed_range.json()["error"]["code"] == "INVALID_DATE_RANGE"

    def test_cashier_and_kitchen_denied(
        self, cashier, kitchen, db, restaurant_settings
    ):
        for user in (cashier, kitchen):
            response = _client_for(user).get(
                "/api/v1/backoffice/reports/profit-loss/"
            )
            assert response.status_code == 403


# ---------------------------------------------------------------------------
# CSV exports
# ---------------------------------------------------------------------------
def _csv_rows(response) -> list[list[str]]:
    text = response.content.decode("utf-8-sig")
    return list(csv.reader(io.StringIO(text)))


class TestCsvExports:
    def test_orders_export_bom_content_type_and_headers(
        self, manager, manager_client, customer, product, restaurant_settings
    ):
        cash = _pos_order(manager, product, Order.PaymentMethod.CASH)
        online = _online_paid(customer, product)

        response = manager_client.get(
            "/api/v1/backoffice/reports/export/orders.csv"
        )

        assert response.status_code == 200
        assert response["Content-Type"] == "text/csv; charset=utf-8"
        assert (
            response["Content-Disposition"]
            == 'attachment; filename="orders-export.csv"'
        )
        assert response.content.startswith(b"\xef\xbb\xbf")

        rows = _csv_rows(response)
        headers = rows[0]
        assert headers[0] == "شناسه سفارش"
        assert "شماره تماس" in headers
        assert "مبلغ نهایی" in headers
        assert len(rows) == 3
        ids = {row[0] for row in rows[1:]}
        assert ids == {str(cash.pk), str(online.pk)}

    def test_orders_export_applies_filters(
        self, manager, manager_client, customer, product, restaurant_settings
    ):
        _pos_order(manager, product, Order.PaymentMethod.CASH)
        _pos_order(manager, product, Order.PaymentMethod.CARD_POS)
        _online_paid(customer, product)

        cash_rows = _csv_rows(
            manager_client.get(
                "/api/v1/backoffice/reports/export/orders.csv",
                {"payment_method": Order.PaymentMethod.CASH},
            )
        )
        assert len(cash_rows) == 2

        search_rows = _csv_rows(
            manager_client.get(
                "/api/v1/backoffice/reports/export/orders.csv",
                {"search": customer.phone},
            )
        )
        assert len(search_rows) == 2

    def test_expenses_export_and_filters(self, manager_client):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        Expense.objects.create(
            title="آرد",
            category=Expense.Category.INGREDIENTS,
            amount=100_000,
            expense_date=today,
            notes="انبار",
        )
        Expense.objects.create(
            title="حقوق",
            category=Expense.Category.SALARIES,
            amount=400_000,
            expense_date=today - timedelta(days=3),
        )

        response = manager_client.get(
            "/api/v1/backoffice/reports/export/expenses.csv"
        )
        assert response.status_code == 200
        assert response["Content-Type"] == "text/csv; charset=utf-8"
        assert (
            response["Content-Disposition"]
            == 'attachment; filename="expenses-export.csv"'
        )
        assert response.content.startswith(b"\xef\xbb\xbf")

        rows = _csv_rows(response)
        assert rows[0][0] == "شناسه"
        assert rows[0][4] == "مبلغ (تومان)"
        assert len(rows) == 3

        filtered = _csv_rows(
            manager_client.get(
                "/api/v1/backoffice/reports/export/expenses.csv",
                {"category": Expense.Category.INGREDIENTS},
            )
        )
        assert len(filtered) == 2
        assert filtered[1][3] == "آرد"

        searched = _csv_rows(
            manager_client.get(
                "/api/v1/backoffice/reports/export/expenses.csv",
                {"search": "انبار"},
            )
        )
        assert len(searched) == 2

    def test_exports_are_manager_only(
        self, cashier, kitchen, db, restaurant_settings
    ):
        for user in (cashier, kitchen):
            client = _client_for(user)
            assert (
                client.get(
                    "/api/v1/backoffice/reports/export/orders.csv"
                ).status_code
                == 403
            )
            assert (
                client.get(
                    "/api/v1/backoffice/reports/export/expenses.csv"
                ).status_code
                == 403
            )
