from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from typing import Any, Callable

import pytest
from django.db import connections
from django.utils import timezone
from redis.exceptions import RedisError
from rest_framework.test import APIClient

from apps.accounts.models import (
    Customer,
    CustomerNotification,
    CustomerReward,
    RewardTemplate,
)
from apps.orders import services as order_services
from apps.orders.models import (
    CashShift,
    Order,
    PromoCode,
    PromoCodeUsage,
)
from apps.payments.models import Payment

pytestmark = pytest.mark.django_db(transaction=True)

CHECKOUT_URL = "/api/v1/storefront/orders/"
SHIFT_OPEN_URL = "/api/v1/backoffice/shifts/open/"
PAYMENT_CALLBACK_URL = "/api/v1/storefront/payments/callback/"


def _run_concurrently(
    callables: list[Callable[[], Any]],
) -> list[Any]:
    """Start every callable at the same instant and collect its result.

    Each worker gets its own database connection, which must be closed before
    the thread exits or ``transaction=True`` cleanup sees stale connections.
    """
    barrier = threading.Barrier(len(callables))

    def _worker(fn: Callable[[], Any]) -> Any:
        try:
            barrier.wait(timeout=15)
            return fn()
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=len(callables)) as pool:
        futures = [pool.submit(_worker, fn) for fn in callables]
        return [future.result(timeout=60) for future in futures]


def _make_staff(phone: str, role: str) -> Customer:
    return Customer.objects.create_user(
        phone=phone,
        password="testpass123",
        is_staff=True,
        staff_role=role,
    )


def _client_for(user: Customer) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _checkout_callable(
    customer: Customer,
    product_id: int,
    *,
    promo_code: str | None = None,
    customer_reward_id: int | None = None,
) -> Callable[[], dict[str, Any]]:
    def _call() -> dict[str, Any]:
        payload: dict[str, Any] = {
            "delivery_type": Order.DeliveryType.PICKUP,
            "items": [{"product_id": product_id, "quantity": 1, "addons": []}],
        }
        if promo_code is not None:
            payload["promo_code"] = promo_code
        if customer_reward_id is not None:
            payload["customer_reward_id"] = customer_reward_id

        response = _client_for(customer).post(
            CHECKOUT_URL, payload, format="json"
        )
        body = response.json()
        return {
            "status_code": response.status_code,
            "code": body.get("error", {}).get("code"),
            "order_id": body.get("id"),
        }

    return _call


def _pos_callable(
    staff: Customer,
    product_id: int,
    *,
    customer_phone: str | None = None,
) -> Callable[[], Order]:
    def _call() -> Order:
        return order_services.create_pos_order(
            staff=staff,
            delivery_type=Order.DeliveryType.DINE_IN,
            payment_method=Order.PaymentMethod.CASH,
            items=[{"product_id": product_id, "quantity": 1, "addons": []}],
            customer_phone=customer_phone,
        )

    return _call


# ---------------------------------------------------------------------------
# Limited promo code
# ---------------------------------------------------------------------------
class TestPromoCodeRace:
    def test_single_use_code_is_consumed_once(
        self, db, product, restaurant_settings
    ):
        first = Customer.objects.create_user(phone="09126000001")
        second = Customer.objects.create_user(phone="09126000002")
        promo = PromoCode.objects.create(
            code="ONCE",
            discount_type=PromoCode.DiscountType.FIXED,
            discount_value=10_000,
            max_total_uses=1,
        )

        results = _run_concurrently(
            [
                _checkout_callable(first, product.pk, promo_code="ONCE"),
                _checkout_callable(second, product.pk, promo_code="ONCE"),
            ]
        )

        assert sorted(result["status_code"] for result in results) == [201, 422]
        failed = next(r for r in results if r["status_code"] == 422)
        assert failed["code"] == "PROMO_CODE_TOTAL_LIMIT"

        # The model tracks consumption through alive usage rows, not a counter.
        assert PromoCodeUsage.objects.filter(promo_code=promo).count() == 1
        assert Order.objects.filter(promo_code_snapshot="ONCE").count() == 1


# ---------------------------------------------------------------------------
# Customer reward redemption
# ---------------------------------------------------------------------------
class TestCustomerRewardRace:
    def test_single_use_reward_is_redeemed_once(
        self, db, customer, product, restaurant_settings
    ):
        template = RewardTemplate.objects.create(
            title="۱۰٪ تخفیف",
            reward_type=RewardTemplate.RewardType.PERCENTAGE_DISCOUNT,
            discount_value=10,
        )
        reward = CustomerReward.objects.create(
            customer=customer,
            template=template,
            valid_until=timezone.now() + timedelta(days=1),
            max_uses=1,
        )

        results = _run_concurrently(
            [
                _checkout_callable(
                    customer, product.pk, customer_reward_id=reward.pk
                ),
                _checkout_callable(
                    customer, product.pk, customer_reward_id=reward.pk
                ),
            ]
        )

        assert sorted(result["status_code"] for result in results) == [201, 422]
        failed = next(r for r in results if r["status_code"] == 422)
        assert failed["code"] == "REWARD_USES_EXHAUSTED"

        reward.refresh_from_db()
        assert reward.uses_count == 1
        assert Order.objects.filter(reward_title_snapshot="۱۰٪ تخفیف").count() == 1


# ---------------------------------------------------------------------------
# Cash shift opening
# ---------------------------------------------------------------------------
class TestCashShiftRace:
    def test_only_one_open_shift_wins(self, db):
        first = _make_staff("09126100001", Customer.StaffRole.CASHIER)
        second = _make_staff("09126100002", Customer.StaffRole.CASHIER)

        def _open(user: Customer) -> Callable[[], dict[str, Any]]:
            def _call() -> dict[str, Any]:
                response = _client_for(user).post(
                    SHIFT_OPEN_URL, {"opening_float": 100_000}, format="json"
                )
                body = response.json()
                return {
                    "status_code": response.status_code,
                    "code": body.get("error", {}).get("code"),
                }

            return _call

        results = _run_concurrently([_open(first), _open(second)])

        assert sorted(result["status_code"] for result in results) == [201, 409]
        conflict = next(r for r in results if r["status_code"] == 409)
        assert conflict["code"] == "SHIFT_ALREADY_OPEN"
        assert CashShift.objects.filter(status=CashShift.Status.OPEN).count() == 1


# ---------------------------------------------------------------------------
# Zarinpal callback idempotency
# ---------------------------------------------------------------------------
class TestPaymentCallbackRace:
    def test_two_callbacks_pay_the_order_once(
        self, db, customer, product, restaurant_settings, monkeypatch
    ):
        order = order_services.create_order(
            customer=customer,
            delivery_type=Order.DeliveryType.PICKUP,
            address_id=None,
            items=[{"product_id": product.pk, "quantity": 1, "addons": []}],
        )
        Payment.objects.create(
            order=order,
            amount=order.total_amount,
            status=Payment.Status.PENDING,
            authority="A00000000000000000000000000000002",
        )

        monkeypatch.setattr(
            "apps.payments.services.ZarinpalClient.verify_payment",
            lambda self, **kwargs: {"code": 100, "ref_id": "RID-RACE"},
        )

        def _callback() -> int:
            response = APIClient().get(
                PAYMENT_CALLBACK_URL,
                {
                    "Authority": "A00000000000000000000000000000002",
                    "Status": "OK",
                    "format": "json",
                },
            )
            return response.status_code

        statuses = _run_concurrently([_callback, _callback])

        assert statuses == [200, 200]
        order.refresh_from_db()
        assert order.status == Order.Status.PROCESSING
        assert order.payment_status == Order.PaymentStatus.PAID
        assert order.daily_number is not None
        assert Payment.objects.filter(order=order).count() == 1
        assert Payment.objects.get(order=order).status == Payment.Status.SUCCEEDED
        assert (
            CustomerNotification.objects.filter(
                order=order, kind="ORDER_PAID"
            ).count()
            == 1
        )


# ---------------------------------------------------------------------------
# Cancellation / refund races
# ---------------------------------------------------------------------------
class TestOrderTransitionRace:
    def _paid_order(self, customer: Customer, product) -> Order:
        order = order_services.create_order(
            customer=customer,
            delivery_type=Order.DeliveryType.PICKUP,
            address_id=None,
            items=[{"product_id": product.pk, "quantity": 1, "addons": []}],
        )
        return order_services.mark_order_paid(order_id=order.pk)

    def test_double_cancel_only_applies_once(
        self, db, customer, product, restaurant_settings
    ):
        order = self._paid_order(customer, product)
        manager = _make_staff("09126200001", Customer.StaffRole.MANAGER)

        def _cancel() -> tuple[bool, str | None]:
            try:
                order_services.cancel_order_by_manager(
                    order_id=order.pk, manager=manager, reason="آزمون هم‌زمانی"
                )
                return True, None
            except Exception as exc:  # noqa: BLE001 - worker reports the outcome
                return False, getattr(exc, "code", type(exc).__name__)

        results = _run_concurrently([_cancel, _cancel])

        assert sum(1 for ok, _ in results if ok) == 1
        failure = next(code for ok, code in results if not ok)
        assert failure == "INVALID_ORDER_STATE"

        order.refresh_from_db()
        assert order.status == Order.Status.CANCELED
        assert order.payment_status == Order.PaymentStatus.AWAITING_REFUND
        assert (
            CustomerNotification.objects.filter(
                order=order, kind="ORDER_CANCELED"
            ).count()
            == 1
        )

    def test_double_refund_only_applies_once(
        self, db, customer, product, restaurant_settings
    ):
        order = self._paid_order(customer, product)
        manager = _make_staff("09126200002", Customer.StaffRole.MANAGER)
        order_services.cancel_order_by_manager(
            order_id=order.pk, manager=manager
        )

        def _refund(tracking: str) -> Callable[[], tuple[bool, str | None]]:
            def _call() -> tuple[bool, str | None]:
                try:
                    order_services.record_refund(
                        order_id=order.pk,
                        manager=manager,
                        card_number="6037000000000000",
                        tracking_code=tracking,
                    )
                    return True, None
                except Exception as exc:  # noqa: BLE001 - worker outcome
                    return False, getattr(exc, "code", type(exc).__name__)

            return _call

        results = _run_concurrently(
            [_refund("TRACK-A"), _refund("TRACK-B")]
        )

        assert sum(1 for ok, _ in results if ok) == 1
        failure = next(code for ok, code in results if not ok)
        assert failure == "INVALID_ORDER_STATE"

        order.refresh_from_db()
        assert order.payment_status == Order.PaymentStatus.REFUNDED
        assert order.refund_tracking_code in {"TRACK-A", "TRACK-B"}
        assert (
            CustomerNotification.objects.filter(
                order=order, kind="ORDER_REFUNDED"
            ).count()
            == 1
        )


# ---------------------------------------------------------------------------
# Daily order numbers and VIP subscription codes
# ---------------------------------------------------------------------------
class TestNumberAssignmentRace:
    def test_concurrent_pos_orders_get_unique_daily_numbers(
        self, db, product
    ):
        cashier = _make_staff("09126300001", Customer.StaffRole.CASHIER)

        orders = _run_concurrently(
            [_pos_callable(cashier, product.pk) for _ in range(4)]
        )

        numbers = [order.daily_number for order in orders]
        assert len(set(numbers)) == len(numbers)
        assert sorted(numbers) == list(range(1, len(numbers) + 1))
        assert len({order.daily_number_date for order in orders}) == 1

    def test_db_fallback_retries_daily_number_collisions(
        self, db, product, monkeypatch
    ):
        cashier = _make_staff("09126300002", Customer.StaffRole.CASHIER)

        def _redis_down() -> None:
            raise RedisError("redis unavailable")

        monkeypatch.setattr(order_services, "get_redis", _redis_down)

        orders = _run_concurrently(
            [_pos_callable(cashier, product.pk) for _ in range(3)]
        )

        numbers = [order.daily_number for order in orders]
        assert len(set(numbers)) == len(numbers)
        assert sorted(numbers) == [1, 2, 3]

    def test_concurrent_threshold_crossing_issues_sequential_vip_codes(
        self, db, product
    ):
        from apps.cms.models import RestaurantSettings

        RestaurantSettings.objects.get_or_create(pk=1)
        RestaurantSettings.objects.filter(pk=1).update(
            subscription_min_orders=1
        )

        cashier = _make_staff("09126300003", Customer.StaffRole.CASHIER)
        first = Customer.objects.create_user(phone="09126300101")
        second = Customer.objects.create_user(phone="09126300102")

        orders = _run_concurrently(
            [
                _pos_callable(cashier, product.pk, customer_phone=first.phone),
                _pos_callable(cashier, product.pk, customer_phone=second.phone),
            ]
        )

        assert len(orders) == 2
        first.refresh_from_db()
        second.refresh_from_db()
        codes = {first.subscription_code, second.subscription_code}
        assert codes == {"VIP-1001", "VIP-1002"}
        assert all(code is not None for code in codes)
