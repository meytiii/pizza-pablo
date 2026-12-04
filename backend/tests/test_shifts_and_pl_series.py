from __future__ import annotations

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import AuditLog, Customer
from apps.orders import services
from apps.orders.models import CashShift, Expense, Order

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


def _tehran(day: date, hour: int = 12) -> datetime:
    return timezone.make_aware(datetime.combine(day, time(hour)), TEHRAN_TZ)


def _pos_order(staff: Customer, product, method: str, *, qty: int = 1) -> Order:
    return services.create_pos_order(
        staff=staff,
        delivery_type=Order.DeliveryType.DINE_IN,
        payment_method=method,
        items=[{"product_id": product.pk, "quantity": qty, "addons": []}],
    )


def _online_paid(customer: Customer, product) -> Order:
    order = services.create_order(
        customer=customer,
        delivery_type=Order.DeliveryType.PICKUP,
        address_id=None,
        items=[{"product_id": product.pk, "quantity": 1, "addons": []}],
    )
    return services.mark_order_paid(order_id=order.pk)


def _paid_order_at(customer: Customer, product, moment: datetime) -> Order:
    order = _online_paid(customer, product)
    Order.objects.filter(pk=order.pk).update(paid_at=moment)
    order.refresh_from_db()
    return order


def _month_start(day: date) -> date:
    return day.replace(day=1)


def _shift_month(day: date, months: int) -> date:
    month_index = (day.year * 12 + day.month - 1) + months
    return date(month_index // 12, month_index % 12 + 1, 1)


def _shift_payload(**overrides):
    payload = {
        "actual_cash_counted": 0,
        "actual_card_pos_counted": 0,
        "closing_notes": "",
    }
    payload.update(overrides)
    return payload


@pytest.fixture
def manager(db) -> Customer:
    return _make_staff("09127000001", Customer.StaffRole.MANAGER)


@pytest.fixture
def cashier(db) -> Customer:
    return _make_staff("09127000002", Customer.StaffRole.CASHIER)


@pytest.fixture
def kitchen(db) -> Customer:
    return _make_staff("09127000003", Customer.StaffRole.KITCHEN)


@pytest.fixture
def manager_client(manager) -> APIClient:
    return _client_for(manager)


# ---------------------------------------------------------------------------
# Opening shifts
# ---------------------------------------------------------------------------
class TestOpenShift:
    def test_open_shift_with_float_and_audit(self, cashier):
        client = _client_for(cashier)
        response = client.post(
            "/api/v1/backoffice/shifts/open/", {"opening_float": 500_000}
        )

        assert response.status_code == 201
        body = response.json()
        assert body["status"] == CashShift.Status.OPEN
        assert body["opening_float"] == 500_000
        assert body["opened_by_phone"] == cashier.phone
        assert body["closed_at"] is None
        assert body["actual_cash_counted"] is None

        shift = CashShift.objects.get(pk=body["id"])
        assert shift.opened_by_id == cashier.pk
        assert shift.expected_cash == 0

        audit = AuditLog.objects.get(action="SHIFT_OPENED")
        assert audit.target_type == "CashShift"
        assert audit.target_id == str(shift.pk)
        assert audit.actor_id == cashier.pk
        assert audit.changes["opening_float"] == 500_000

    def test_opening_float_defaults_to_zero(self, cashier):
        response = _client_for(cashier).post(
            "/api/v1/backoffice/shifts/open/", {}
        )
        assert response.status_code == 201
        assert response.json()["opening_float"] == 0

    def test_negative_opening_float_rejected(self, cashier):
        response = _client_for(cashier).post(
            "/api/v1/backoffice/shifts/open/", {"opening_float": -1}
        )
        assert response.status_code == 400

    def test_second_open_shift_is_409(self, cashier):
        client = _client_for(cashier)
        assert (
            client.post(
                "/api/v1/backoffice/shifts/open/", {"opening_float": 100_000}
            ).status_code
            == 201
        )

        response = client.post(
            "/api/v1/backoffice/shifts/open/", {"opening_float": 50_000}
        )

        assert response.status_code == 409
        assert response.json()["error"]["code"] == "SHIFT_ALREADY_OPEN"
        assert response.json()["error"]["message"] == (
            "در حال حاضر یک شیفت باز وجود دارد. ابتدا شیفت فعلی را ببندید."
        )
        assert CashShift.objects.filter(
            status=CashShift.Status.OPEN
        ).count() == 1

    def test_database_allows_only_one_open_shift(self, cashier):
        CashShift.objects.create(opened_by=cashier)

        with pytest.raises(IntegrityError):
            with transaction.atomic():
                CashShift.objects.create(opened_by=cashier)


# ---------------------------------------------------------------------------
# Live current-shift status
# ---------------------------------------------------------------------------
class TestCurrentShift:
    def test_without_open_shift_returns_null(self, cashier):
        response = _client_for(cashier).get(
            "/api/v1/backoffice/shifts/current/"
        )
        assert response.status_code == 200
        assert response.json() == {"active_shift": None}

    def test_live_running_totals(
        self, cashier, customer, product, restaurant_settings
    ):
        client = _client_for(cashier)
        assert (
            client.post(
                "/api/v1/backoffice/shifts/open/", {"opening_float": 500_000}
            ).status_code
            == 201
        )

        cash = _pos_order(cashier, product, Order.PaymentMethod.CASH, qty=2)
        card = _pos_order(cashier, product, Order.PaymentMethod.CARD_POS)
        online = _online_paid(customer, product)

        response = client.get("/api/v1/backoffice/shifts/current/")

        assert response.status_code == 200
        active = response.json()["active_shift"]
        assert active["status"] == CashShift.Status.OPEN
        assert active["opening_float"] == 500_000
        assert active["running_cash_sales"] == cash.total_amount
        assert active["running_card_pos_sales"] == card.total_amount
        assert active["running_online_sales"] == online.total_amount
        assert active["running_expected_cash"] == (
            500_000 + cash.total_amount
        )
        assert active["paid_orders_count"] == 3

    def test_unpaid_and_older_orders_are_excluded(
        self, cashier, customer, product, restaurant_settings
    ):
        old = _online_paid(customer, product)
        Order.objects.filter(pk=old.pk).update(
            paid_at=timezone.now() - timedelta(days=1)
        )
        unpaid = services.create_order(
            customer=customer,
            delivery_type=Order.DeliveryType.PICKUP,
            address_id=None,
            items=[{"product_id": product.pk, "quantity": 1, "addons": []}],
        )

        client = _client_for(cashier)
        client.post("/api/v1/backoffice/shifts/open/", {"opening_float": 0})

        active = client.get(
            "/api/v1/backoffice/shifts/current/"
        ).json()["active_shift"]
        assert active["paid_orders_count"] == 0
        assert active["running_cash_sales"] == 0
        assert unpaid.payment_status == Order.PaymentStatus.UNPAID


# ---------------------------------------------------------------------------
# Closing shifts
# ---------------------------------------------------------------------------
class TestCloseShift:
    def test_close_with_cash_shortage_and_card_overage(
        self, cashier, customer, product, restaurant_settings
    ):
        client = _client_for(cashier)
        client.post(
            "/api/v1/backoffice/shifts/open/", {"opening_float": 500_000}
        )
        cash = _pos_order(cashier, product, Order.PaymentMethod.CASH, qty=2)
        card = _pos_order(cashier, product, Order.PaymentMethod.CARD_POS)
        online = _online_paid(customer, product)

        expected_cash = 500_000 + cash.total_amount
        response = client.post(
            "/api/v1/backoffice/shifts/close/",
            _shift_payload(
                actual_cash_counted=expected_cash - 50_000,
                actual_card_pos_counted=card.total_amount + 20_000,
                closing_notes="تسویه شیفت شب",
            ),
        )

        assert response.status_code == 200
        body = response.json()
        assert body["status"] == CashShift.Status.CLOSED
        assert body["closed_by_phone"] == cashier.phone
        assert body["closed_at"] is not None
        assert body["expected_cash"] == expected_cash
        assert body["expected_card_pos"] == card.total_amount
        assert body["online_sales_total"] == online.total_amount
        assert body["cash_discrepancy"] == -50_000
        assert body["card_pos_discrepancy"] == 20_000
        assert body["closing_notes"] == "تسویه شیفت شب"

        shift = CashShift.objects.get(pk=body["id"])
        assert shift.expected_cash == expected_cash
        assert shift.cash_discrepancy == -50_000

        audit = AuditLog.objects.get(action="SHIFT_CLOSED")
        assert audit.target_id == str(shift.pk)
        assert audit.changes["expected_cash"] == expected_cash
        assert audit.changes["cash_discrepancy"] == -50_000
        assert audit.changes["card_pos_discrepancy"] == 20_000

        assert (
            client.get("/api/v1/backoffice/shifts/current/").json()[
                "active_shift"
            ]
            is None
        )

    def test_close_with_cash_overage(self, cashier):
        client = _client_for(cashier)
        client.post(
            "/api/v1/backoffice/shifts/open/", {"opening_float": 200_000}
        )

        response = client.post(
            "/api/v1/backoffice/shifts/close/",
            _shift_payload(
                actual_cash_counted=250_000,
                actual_card_pos_counted=0,
            ),
        )

        assert response.status_code == 200
        body = response.json()
        assert body["expected_cash"] == 200_000
        assert body["cash_discrepancy"] == 50_000
        assert body["card_pos_discrepancy"] == 0

    def test_close_without_open_shift_is_409(self, cashier):
        response = _client_for(cashier).post(
            "/api/v1/backoffice/shifts/close/", _shift_payload()
        )
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "NO_OPEN_SHIFT"
        assert response.json()["error"]["message"] == (
            "هیچ شیفت بازی برای بستن وجود ندارد."
        )

    @pytest.mark.parametrize(
        "overrides",
        [
            {"actual_cash_counted": -1},
            {"actual_card_pos_counted": -1},
        ],
    )
    def test_negative_counted_amounts_rejected(self, cashier, overrides):
        client = _client_for(cashier)
        client.post("/api/v1/backoffice/shifts/open/", {"opening_float": 0})
        response = client.post(
            "/api/v1/backoffice/shifts/close/",
            _shift_payload(**overrides),
        )
        assert response.status_code == 400
        assert CashShift.objects.filter(
            status=CashShift.Status.OPEN
        ).exists()


# ---------------------------------------------------------------------------
# Shift history, filters and RBAC
# ---------------------------------------------------------------------------
class TestShiftHistory:
    def _closed_shift(self, manager, opened_at: datetime) -> CashShift:
        return CashShift.objects.create(
            status=CashShift.Status.CLOSED,
            opened_by=manager,
            closed_by=manager,
            opened_at=opened_at,
            closed_at=opened_at + timedelta(hours=8),
            opening_float=100_000,
            expected_cash=100_000,
        )

    def test_list_orders_newest_first_and_paginates(
        self, manager, manager_client
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        older = self._closed_shift(manager, _tehran(today - timedelta(days=2)))
        newer = self._closed_shift(manager, _tehran(today - timedelta(days=1)))

        response = manager_client.get(
            "/api/v1/backoffice/shifts/", {"limit": 1}
        )

        assert response.status_code == 200
        body = response.json()
        assert body["count"] == 2
        assert len(body["results"]) == 1
        assert body["results"][0]["id"] == newer.pk

        unpaginated = manager_client.get(
            "/api/v1/backoffice/shifts/"
        ).json()
        assert [row["id"] for row in unpaginated["results"]] == [
            newer.pk,
            older.pk,
        ]

    def test_status_and_inclusive_date_filters(
        self, manager, manager_client
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        self._closed_shift(manager, _tehran(today))
        self._closed_shift(manager, _tehran(today - timedelta(days=1)))
        CashShift.objects.create(opened_by=manager)

        closed = manager_client.get(
            "/api/v1/backoffice/shifts/", {"status": "CLOSED"}
        ).json()
        assert closed["count"] == 2

        open_only = manager_client.get(
            "/api/v1/backoffice/shifts/", {"status": "OPEN"}
        ).json()
        assert open_only["count"] == 1

        today_only = manager_client.get(
            "/api/v1/backoffice/shifts/",
            {
                "status": "CLOSED",
                "date_from": today.isoformat(),
                "date_to": today.isoformat(),
            },
        ).json()
        assert today_only["count"] == 1

        up_to_yesterday = manager_client.get(
            "/api/v1/backoffice/shifts/",
            {
                "status": "CLOSED",
                "date_to": (today - timedelta(days=1)).isoformat(),
            },
        ).json()
        assert up_to_yesterday["count"] == 1

    def test_invalid_date_filter_is_422(self, manager_client):
        response = manager_client.get(
            "/api/v1/backoffice/shifts/", {"date_from": "not-a-date"}
        )
        assert response.status_code == 422

    def test_detail_and_missing_shift(self, manager, manager_client):
        shift = self._closed_shift(
            manager, _tehran(timezone.localdate(timezone=TEHRAN_TZ))
        )

        response = manager_client.get(
            f"/api/v1/backoffice/shifts/{shift.pk}/"
        )
        assert response.status_code == 200
        assert response.json()["id"] == shift.pk

        missing = manager_client.get("/api/v1/backoffice/shifts/999999/")
        assert missing.status_code == 404
        assert missing.json()["error"]["code"] == "SHIFT_NOT_FOUND"

    def test_kitchen_denied_everywhere(self, kitchen):
        client = _client_for(kitchen)
        assert (
            client.get("/api/v1/backoffice/shifts/current/").status_code
            == 403
        )
        assert (
            client.post(
                "/api/v1/backoffice/shifts/open/", {"opening_float": 0}
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/v1/backoffice/shifts/close/", _shift_payload()
            ).status_code
            == 403
        )
        assert client.get("/api/v1/backoffice/shifts/").status_code == 403

    def test_cashier_operates_but_cannot_read_history(self, cashier):
        client = _client_for(cashier)

        assert (
            client.post(
                "/api/v1/backoffice/shifts/open/", {"opening_float": 500_000}
            ).status_code
            == 201
        )
        assert (
            client.get("/api/v1/backoffice/shifts/current/").status_code
            == 200
        )
        assert (
            client.post(
                "/api/v1/backoffice/shifts/close/", _shift_payload()
            ).status_code
            == 200
        )
        assert client.get("/api/v1/backoffice/shifts/").status_code == 403
        assert (
            client.get("/api/v1/backoffice/shifts/1/").status_code == 403
        )

    def test_manager_has_full_access(
        self, manager, manager_client, restaurant_settings
    ):
        opened = manager_client.post(
            "/api/v1/backoffice/shifts/open/", {"opening_float": 100_000}
        )
        assert opened.status_code == 201

        assert (
            manager_client.get(
                "/api/v1/backoffice/shifts/current/"
            ).status_code
            == 200
        )
        assert (
            manager_client.get("/api/v1/backoffice/shifts/").status_code
            == 200
        )
        assert (
            manager_client.get(
                f"/api/v1/backoffice/shifts/{opened.json()['id']}/"
            ).status_code
            == 200
        )
        closed = manager_client.post(
            "/api/v1/backoffice/shifts/close/", _shift_payload()
        )
        assert closed.status_code == 200


# ---------------------------------------------------------------------------
# P&L time series
# ---------------------------------------------------------------------------
class TestProfitLossSeriesMonthly:
    def test_zero_filled_months_refund_attribution_and_signed_profit(
        self, manager_client, customer, product, restaurant_settings
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        this_month = _month_start(today)
        previous_month = (this_month - timedelta(days=1)).replace(day=1)
        two_months_ago = (previous_month - timedelta(days=1)).replace(day=1)

        _paid_order_at(customer, product, _tehran(today))
        _paid_order_at(customer, product, _tehran(previous_month))
        refunded = _paid_order_at(
            customer, product, _tehran(two_months_ago)
        )
        Order.objects.filter(pk=refunded.pk).update(
            payment_status=Order.PaymentStatus.REFUNDED,
            refunded_at=timezone.now(),
        )

        Expense.objects.create(
            title="اجاره",
            category=Expense.Category.RENT_UTILITIES,
            amount=200_000,
            expense_date=today,
        )
        Expense.objects.create(
            title="حقوق",
            category=Expense.Category.SALARIES,
            amount=50_000,
            expense_date=previous_month,
        )

        response = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/series/",
            {"granularity": "monthly", "months": 6},
        )

        assert response.status_code == 200
        body = response.json()
        assert body["granularity"] == "monthly"
        assert body["date_from"] == _shift_month(today, -5).isoformat()
        assert body["date_to"] == today.isoformat()

        series = body["series"]
        assert len(series) == 6
        labels = [point["label"] for point in series]
        assert labels == sorted(labels)
        assert labels[-3] == two_months_ago.strftime("%Y-%m")
        assert labels[-2] == previous_month.strftime("%Y-%m")
        assert labels[-1] == this_month.strftime("%Y-%m")

        for empty in series[:3]:
            assert empty["gross_revenue"] == 0
            assert empty["refunded_amount"] == 0
            assert empty["net_revenue"] == 0
            assert empty["total_expenses"] == 0
            assert empty["net_profit"] == 0
            assert empty["orders_count"] == 0

        two_ago = series[-3]
        assert two_ago["gross_revenue"] == product.price
        assert two_ago["refunded_amount"] == 0
        assert two_ago["net_revenue"] == product.price
        assert two_ago["total_expenses"] == 0
        assert two_ago["orders_count"] == 1

        previous = series[-2]
        assert previous["gross_revenue"] == product.price
        assert previous["total_expenses"] == 50_000
        assert previous["net_profit"] == product.price - 50_000

        current = series[-1]
        assert current["gross_revenue"] == product.price
        assert current["refunded_amount"] == product.price
        assert current["net_revenue"] == 0
        assert current["total_expenses"] == 200_000
        assert current["net_profit"] == -200_000
        assert current["orders_count"] == 1

        summary = body["summary"]
        assert summary["gross_revenue"] == 3 * product.price
        assert summary["refunded_amount"] == product.price
        assert summary["net_revenue"] == 2 * product.price
        assert summary["total_expenses"] == 250_000
        assert summary["net_profit"] == 2 * product.price - 250_000
        assert summary["orders_count"] == 3

    def test_months_validation(self, manager_client):
        for months in (0, 25):
            response = manager_client.get(
                "/api/v1/backoffice/reports/profit-loss/series/",
                {"granularity": "monthly", "months": months},
            )
            assert response.status_code == 400

    def test_default_is_six_months(self, manager_client):
        body = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/series/"
        ).json()
        assert body["granularity"] == "monthly"
        assert len(body["series"]) == 6


class TestProfitLossSeriesDaily:
    def test_seven_day_series(
        self, manager_client, customer, product, restaurant_settings
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        _paid_order_at(customer, product, _tehran(today))
        _paid_order_at(customer, product, _tehran(today - timedelta(days=3)))

        response = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/series/",
            {"granularity": "daily", "period": "7d"},
        )

        assert response.status_code == 200
        body = response.json()
        assert body["date_from"] == (today - timedelta(days=6)).isoformat()
        assert body["date_to"] == today.isoformat()
        assert len(body["series"]) == 7

        by_label = {point["label"]: point for point in body["series"]}
        assert by_label[today.isoformat()]["gross_revenue"] == product.price
        assert by_label[today.isoformat()]["orders_count"] == 1
        assert by_label[(today - timedelta(days=3)).isoformat()][
            "gross_revenue"
        ] == product.price
        assert by_label[(today - timedelta(days=1)).isoformat()][
            "gross_revenue"
        ] == 0
        assert body["summary"]["gross_revenue"] == 2 * product.price

    def test_thirty_day_and_custom_range(
        self, manager_client, customer, product, restaurant_settings
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        _paid_order_at(customer, product, _tehran(today - timedelta(days=2)))

        thirty = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/series/",
            {"granularity": "daily", "period": "30d"},
        ).json()
        assert len(thirty["series"]) == 30
        assert thirty["date_from"] == (
            today - timedelta(days=29)
        ).isoformat()

        custom = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/series/",
            {
                "granularity": "daily",
                "period": "custom",
                "date_from": (today - timedelta(days=2)).isoformat(),
                "date_to": today.isoformat(),
            },
        )
        assert custom.status_code == 200
        body = custom.json()
        assert len(body["series"]) == 3
        assert body["summary"]["gross_revenue"] == product.price
        assert body["series"][0]["gross_revenue"] == product.price

    def test_refund_follows_refunded_at(
        self, manager_client, customer, product, restaurant_settings
    ):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        order = _paid_order_at(
            customer, product, _tehran(today - timedelta(days=5))
        )
        Order.objects.filter(pk=order.pk).update(
            payment_status=Order.PaymentStatus.REFUNDED,
            refunded_at=_tehran(today - timedelta(days=2)),
        )

        body = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/series/",
            {"granularity": "daily", "period": "7d"},
        ).json()

        by_label = {point["label"]: point for point in body["series"]}
        paid_day = by_label[(today - timedelta(days=5)).isoformat()]
        refund_day = by_label[(today - timedelta(days=2)).isoformat()]
        assert paid_day["gross_revenue"] == product.price
        assert paid_day["refunded_amount"] == 0
        assert refund_day["gross_revenue"] == 0
        assert refund_day["refunded_amount"] == product.price
        assert refund_day["net_profit"] == -product.price

    def test_custom_range_requires_both_dates(self, manager_client):
        response = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/series/",
            {"granularity": "daily", "period": "custom"},
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "INVALID_DATE_RANGE"

    def test_custom_range_over_ninety_days_rejected(self, manager_client):
        today = timezone.localdate(timezone=TEHRAN_TZ)
        response = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/series/",
            {
                "granularity": "daily",
                "period": "custom",
                "date_from": (today - timedelta(days=90)).isoformat(),
                "date_to": today.isoformat(),
            },
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "INVALID_DATE_RANGE"

        allowed = manager_client.get(
            "/api/v1/backoffice/reports/profit-loss/series/",
            {
                "granularity": "daily",
                "period": "custom",
                "date_from": (today - timedelta(days=89)).isoformat(),
                "date_to": today.isoformat(),
            },
        )
        assert allowed.status_code == 200
        assert len(allowed.json()["series"]) == 90

    def test_series_is_manager_only(self, cashier, kitchen, db):
        for user in (cashier, kitchen):
            response = _client_for(user).get(
                "/api/v1/backoffice/reports/profit-loss/series/"
            )
            assert response.status_code == 403
