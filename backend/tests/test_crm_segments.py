from __future__ import annotations

from datetime import timedelta

from django.utils import timezone

from apps.accounts import selectors
from apps.accounts.models import Customer
from apps.orders.models import Order, OrderItem


def _paid_order(customer, total, *, paid_at=None, product=None):
    order = Order.objects.create(
        customer=customer,
        delivery_type=Order.DeliveryType.PICKUP,
        status=Order.Status.COMPLETED,
        payment_status=Order.PaymentStatus.PAID,
        subtotal=total,
        total_amount=total,
        paid_at=paid_at or timezone.now(),
    )
    if product is not None:
        OrderItem.objects.create(
            order=order,
            product=product,
            product_name_snapshot=product.name,
            unit_price_snapshot=product.price,
            quantity=1,
            line_total=product.price,
        )
    return order


def _ids(qs):
    return set(qs.values_list("id", flat=True))


class TestCustomerSegmentation:
    def test_has_subscription(self, db, customer, product):
        other = Customer.objects.create_user(phone="09129999999")
        customer.subscription_code = "VIP-1001"
        customer.save(update_fields=["subscription_code"])
        _paid_order(customer, 100_000)

        with_sub = selectors.list_customers(has_subscription=True)
        without_sub = selectors.list_customers(has_subscription=False)

        assert _ids(with_sub) == {customer.pk}
        assert _ids(without_sub) == {other.pk}

    def test_min_and_max_paid_orders(self, db, customer, product):
        other = Customer.objects.create_user(phone="09129999999")
        for _ in range(3):
            _paid_order(customer, 100_000)
        _paid_order(other, 100_000)

        assert _ids(selectors.list_customers(min_orders=2)) == {customer.pk}
        assert _ids(selectors.list_customers(max_orders=1)) == {other.pk}

    def test_min_total_spent_ignores_refunded(self, db, customer, product):
        other = Customer.objects.create_user(phone="09129999999")
        _paid_order(customer, 600_000)
        Order.objects.create(
            customer=other,
            delivery_type=Order.DeliveryType.PICKUP,
            status=Order.Status.CANCELED,
            payment_status=Order.PaymentStatus.REFUNDED,
            subtotal=900_000,
            total_amount=900_000,
            paid_at=timezone.now(),
        )

        result = selectors.list_customers(min_total_spent=500_000)

        assert _ids(result) == {customer.pk}

    def test_min_average_order_value(self, db, customer, product):
        other = Customer.objects.create_user(phone="09129999999")
        _paid_order(customer, 300_000)
        _paid_order(other, 100_000)

        result = selectors.list_customers(min_aov=200_000)

        assert _ids(result) == {customer.pk}

    def test_min_average_orders_per_month(self, db, product):
        active = Customer.objects.create_user(phone="09121111111")
        quiet = Customer.objects.create_user(phone="09122222222")
        joined = timezone.now() - timedelta(days=90)
        Customer.objects.filter(pk__in=[active.pk, quiet.pk]).update(
            date_joined=joined
        )

        for _ in range(3):
            _paid_order(active, 100_000)
        # Quiet customer's only order is 3 months old, so the monthly rate is
        # ~0.33 instead of being inflated by a one-month denominator.
        _paid_order(quiet, 100_000, paid_at=joined)

        result = selectors.list_customers(min_avg_orders_per_month=0.9)

        assert _ids(result) == {active.pk}

    def test_product_purchase_count(self, db, customer, product, category):
        from apps.catalog.models import Product

        other = Customer.objects.create_user(phone="09129999999")
        second = Product.objects.create(
            category=category,
            name="Fries",
            slug="fries",
            price=40_000,
        )

        _paid_order(customer, 100_000, product=product)
        _paid_order(customer, 100_000, product=second)
        _paid_order(customer, 100_000, product=product)
        # Other bought the product only once, so the >= 2 threshold excludes it.
        _paid_order(other, 100_000, product=product)

        result = selectors.list_customers(
            product_id=product.pk, min_product_purchases=2
        )

        assert _ids(result) == {customer.pk}

    def test_unpaid_product_purchase_is_ignored(
        self, db, customer, product
    ):
        Order.objects.create(
            customer=customer,
            delivery_type=Order.DeliveryType.PICKUP,
            status=Order.Status.PENDING_PAYMENT,
            payment_status=Order.PaymentStatus.UNPAID,
            subtotal=100_000,
            total_amount=100_000,
        )
        unpaid = Order.objects.get(customer=customer)
        OrderItem.objects.create(
            order=unpaid,
            product=product,
            product_name_snapshot=product.name,
            unit_price_snapshot=product.price,
            quantity=1,
            line_total=product.price,
        )

        result = selectors.list_customers(
            product_id=product.pk, min_product_purchases=1
        )

        assert _ids(result) == set()

    def test_inactive_days(self, db, customer):
        lapsed = Customer.objects.create_user(phone="09129999999")
        _paid_order(customer, 100_000, paid_at=timezone.now())
        _paid_order(
            lapsed, 100_000, paid_at=timezone.now() - timedelta(days=20)
        )

        result = selectors.list_customers(inactive_days=10)

        assert _ids(result) == {lapsed.pk}

    def test_endpoint_exposes_kpis(self, staff_client, db, customer):
        customer.subscription_code = "VIP-1001"
        customer.save(update_fields=["subscription_code"])
        _paid_order(customer, 200_000)

        response = staff_client.get(
            "/api/v1/backoffice/customers/", {"min_orders": 1}
        )

        assert response.status_code == 200
        row = response.json()["results"][0]
        assert row["subscription_code"] == "VIP-1001"
        assert row["paid_orders_count"] == 1
        assert row["total_spent"] == 200_000
        assert row["avg_orders_per_month"] >= 1.0
        assert row["active_rewards_count"] == 0

    def test_invalid_filter_returns_400(self, staff_client, db):
        response = staff_client.get(
            "/api/v1/backoffice/customers/", {"min_orders": "abc"}
        )

        assert response.status_code == 400
