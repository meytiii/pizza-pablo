from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone

from apps.accounts import selectors
from apps.accounts import services as account_services
from apps.accounts.models import (
    Customer,
    CustomerAddress,
    CustomerNotification,
    CustomerReward,
    CustomerRewardUsage,
    RewardTemplate,
)
from apps.catalog.models import Product
from apps.orders import services as order_services
from apps.orders.models import Order, PromoCode
from common.exceptions import NotFoundError, ValidationError


def _template(**overrides):
    data = {
        "title": "تخفیف ۲۰ درصدی",
        "reward_type": RewardTemplate.RewardType.PERCENTAGE_DISCOUNT,
        "discount_value": 20,
    }
    data.update(overrides)
    return account_services.create_reward_template(data=data)


def _assign(template, customer, **overrides):
    kwargs = {
        "template_id": template.pk,
        "customer_ids": [customer.pk],
    }
    kwargs.update(overrides)
    return account_services.assign_reward_template(**kwargs)[0]


def _item(product, quantity=1):
    return {"product_id": product.pk, "quantity": quantity, "addons": []}


def _order(customer, items, **kwargs):
    return order_services.create_order(
        customer=customer,
        delivery_type=kwargs.pop("delivery_type", Order.DeliveryType.PICKUP),
        address_id=kwargs.pop("address_id", None),
        items=items,
        **kwargs,
    )


def _address(customer, *, out_of_zone=False):
    return CustomerAddress.objects.create(
        customer=customer,
        address_text="Test address",
        is_out_of_zone=out_of_zone,
    )


class TestRewardTemplateValidation:
    def test_percentage_must_be_between_1_and_100(self, db):
        with pytest.raises(ValidationError):
            _template(discount_value=0)
        with pytest.raises(ValidationError):
            _template(discount_value=101)

    def test_product_discount_requires_target(self, db):
        with pytest.raises(ValidationError) as exc:
            _template(
                reward_type=RewardTemplate.RewardType.PRODUCT_DISCOUNT,
                discount_value=10,
            )
        assert exc.value.code == "VALIDATION_ERROR"

    def test_free_product_requires_target(self, db):
        with pytest.raises(ValidationError):
            _template(
                reward_type=RewardTemplate.RewardType.FREE_PRODUCT,
                free_quantity=1,
            )

    def test_defaults(self, db):
        template = _template()
        assert template.default_duration_days == 30
        assert template.default_max_uses is None
        assert template.min_order_amount == 0
        assert template.is_active is True


class TestRewardCrudEndpoints:
    def test_create_update_delete(self, staff_client, db, product):
        created = staff_client.post(
            "/api/v1/backoffice/reward-templates/",
            {
                "title": "پیک رایگان",
                "reward_type": "FREE_DELIVERY",
                "discount_value": 0,
            },
            format="json",
        )
        assert created.status_code == 201
        template_id = created.json()["id"]

        updated = staff_client.patch(
            f"/api/v1/backoffice/reward-templates/{template_id}/",
            {"title": "پیک رایگان ۴ ماهه"},
            format="json",
        )
        assert updated.status_code == 200
        assert updated.json()["title"] == "پیک رایگان ۴ ماهه"

        deleted = staff_client.delete(
            f"/api/v1/backoffice/reward-templates/{template_id}/"
        )
        assert deleted.status_code == 204
        assert not RewardTemplate.objects.filter(pk=template_id).exists()

    def test_create_product_discount(self, staff_client, db, product):
        response = staff_client.post(
            "/api/v1/backoffice/reward-templates/",
            {
                "title": "۲۰٪ تخفیف برگر مخصوص",
                "reward_type": "PRODUCT_DISCOUNT",
                "discount_type": "PERCENTAGE",
                "discount_value": 20,
                "target_product": product.pk,
            },
            format="json",
        )

        assert response.status_code == 201
        assert response.json()["target_product"] == product.pk
        assert response.json()["target_product_name"] == product.name

    def test_list_requires_staff(self, api_client, db):
        response = api_client.get("/api/v1/backoffice/reward-templates/")
        assert response.status_code in {401, 403}


class TestRewardAssignment:
    def test_assign_creates_reward_and_notification(
        self, db, customer, staff_user
    ):
        template = _template()

        reward = _assign(template, customer, assigned_by=staff_user)

        assert reward.customer_id == customer.pk
        assert reward.uses_count == 0
        assert reward.is_active is True
        assert reward.max_uses == template.default_max_uses
        notification = CustomerNotification.objects.get(
            customer=customer, kind="PROMO"
        )
        assert template.title in notification.title
        assert template.title in notification.message

    def test_assign_to_filtered_customers(self, db, customer, staff_user):
        from apps.orders.models import Order

        other = Customer.objects.create_user(phone="09129999999")
        Order.objects.create(
            customer=customer,
            delivery_type=Order.DeliveryType.PICKUP,
            status=Order.Status.COMPLETED,
            payment_status=Order.PaymentStatus.PAID,
            subtotal=100_000,
            total_amount=100_000,
            paid_at=timezone.now(),
        )
        template = _template()

        created = account_services.assign_reward_template(
            template_id=template.pk,
            filters={"min_orders": 1},
            assigned_by=staff_user,
        )

        assert [reward.customer_id for reward in created] == [customer.pk]
        assert CustomerReward.objects.filter(customer=other).count() == 0

    def test_duration_and_max_uses_overrides(self, db, customer):
        template = _template(default_duration_days=30, default_max_uses=3)

        reward = _assign(
            template, customer, duration_days=7, max_uses=1
        )

        assert reward.max_uses == 1
        assert 6 <= (reward.valid_until - reward.valid_from).days <= 7

    def test_inactive_template_cannot_be_assigned(self, db, customer):
        template = _template()
        template.is_active = False
        template.save(update_fields=["is_active"])

        with pytest.raises(ValidationError) as exc:
            _assign(template, customer)

        assert exc.value.code == "REWARD_TEMPLATE_INACTIVE"

    def test_unknown_filter_is_rejected(self, staff_client, db, customer):
        template = _template()
        response = staff_client.post(
            "/api/v1/backoffice/rewards/assign/",
            {
                "template_id": template.pk,
                "filters": {"not_a_filter": 1},
            },
            format="json",
        )
        assert response.status_code == 400

    def test_assign_endpoint(self, staff_client, db, customer):
        template = _template()
        response = staff_client.post(
            "/api/v1/backoffice/rewards/assign/",
            {"template_id": template.pk, "customer_ids": [customer.pk]},
            format="json",
        )

        assert response.status_code == 201
        assert response.json()["created_count"] == 1
        assert CustomerReward.objects.filter(customer=customer).count() == 1

    def test_customer_rewards_list_and_revoke_endpoints(
        self, staff_client, db, customer
    ):
        reward = _assign(_template(), customer)

        listed = staff_client.get(
            f"/api/v1/backoffice/customers/{customer.pk}/rewards/"
        )
        assert listed.status_code == 200
        assert [row["id"] for row in listed.json()] == [reward.pk]

        revoked = staff_client.post(
            f"/api/v1/backoffice/customer-rewards/{reward.pk}/revoke/"
        )
        assert revoked.status_code == 200
        assert revoked.json()["is_active"] is False
        reward.refresh_from_db()
        assert reward.is_active is False


class TestRewardCheckout:
    def test_percentage_discount(
        self, db, customer, product, restaurant_settings
    ):
        reward = _assign(_template(discount_value=20), customer)

        order = _order(
            customer,
            [_item(product, 2)],
            customer_reward_id=reward.pk,
        )

        assert order.subtotal == 300_000
        assert order.discount_amount == 0
        assert order.reward_discount_amount == 60_000
        assert order.reward_title_snapshot == reward.template.title
        assert order.total_amount == 240_000
        reward.refresh_from_db()
        assert reward.uses_count == 1
        usage = CustomerRewardUsage.objects.get(order=order)
        assert usage.discount_amount == 60_000

    def test_percentage_respects_max_cap(
        self, db, customer, product, restaurant_settings
    ):
        reward = _assign(
            _template(discount_value=50, max_discount_amount=40_000),
            customer,
        )

        order = _order(
            customer, [_item(product, 2)], customer_reward_id=reward.pk
        )

        assert order.reward_discount_amount == 40_000

    def test_fixed_discount_never_exceeds_subtotal(
        self, db, customer, product, restaurant_settings
    ):
        reward = _assign(
            _template(
                reward_type=RewardTemplate.RewardType.FIXED_DISCOUNT,
                discount_value=500_000,
            ),
            customer,
        )

        order = _order(
            customer, [_item(product, 1)], customer_reward_id=reward.pk
        )

        assert order.reward_discount_amount == product.price
        assert order.total_amount == 0

    def test_free_delivery(self, db, customer, product, restaurant_settings):
        reward = _assign(
            _template(reward_type=RewardTemplate.RewardType.FREE_DELIVERY),
            customer,
        )
        address = _address(customer)

        order = _order(
            customer,
            [_item(product, 1)],
            delivery_type=Order.DeliveryType.DELIVERY,
            address_id=address.pk,
            customer_reward_id=reward.pk,
        )

        assert order.delivery_fee == 0
        assert order.total_amount == product.price
        usage = CustomerRewardUsage.objects.get(order=order)
        assert (
            usage.delivery_discount_amount
            == restaurant_settings.in_zone_delivery_fee
        )

    def test_free_delivery_rejected_for_pickup(
        self, db, customer, product, restaurant_settings
    ):
        reward = _assign(
            _template(reward_type=RewardTemplate.RewardType.FREE_DELIVERY),
            customer,
        )

        with pytest.raises(ValidationError) as exc:
            _order(
                customer, [_item(product, 1)], customer_reward_id=reward.pk
            )

        assert exc.value.code == "REWARD_DELIVERY_ONLY"
        assert Order.objects.count() == 0
        reward.refresh_from_db()
        assert reward.uses_count == 0

    def test_product_discount(
        self, db, customer, product, category, restaurant_settings
    ):
        other = Product.objects.create(
            category=category, name="Fries", slug="fries", price=100_000
        )
        reward = _assign(
            _template(
                reward_type=RewardTemplate.RewardType.PRODUCT_DISCOUNT,
                target_product=product,
                discount_type=RewardTemplate.DiscountType.PERCENTAGE,
                discount_value=50,
            ),
            customer,
        )

        order = _order(
            customer,
            [_item(product, 2), _item(other, 1)],
            customer_reward_id=reward.pk,
        )

        assert order.subtotal == 400_000
        assert order.reward_discount_amount == 150_000
        assert order.total_amount == 250_000

    def test_product_discount_requires_target_in_cart(
        self, db, customer, product, category, restaurant_settings
    ):
        other = Product.objects.create(
            category=category, name="Fries", slug="fries", price=100_000
        )
        reward = _assign(
            _template(
                reward_type=RewardTemplate.RewardType.PRODUCT_DISCOUNT,
                target_product=other,
                discount_value=10,
            ),
            customer,
        )

        with pytest.raises(ValidationError) as exc:
            _order(
                customer,
                [_item(product, 1)],
                customer_reward_id=reward.pk,
            )

        assert exc.value.code == "REWARD_PRODUCT_NOT_IN_CART"

    def test_free_product_injects_kitchen_item(
        self, db, customer, product, category, restaurant_settings
    ):
        other = Product.objects.create(
            category=category, name="Fries", slug="fries", price=100_000
        )
        reward = _assign(
            _template(
                reward_type=RewardTemplate.RewardType.FREE_PRODUCT,
                target_product=product,
                free_quantity=2,
                discount_value=0,
            ),
            customer,
        )

        order = _order(
            customer,
            [_item(other, 1)],
            customer_reward_id=reward.pk,
        )

        free_item = order.items.get(is_reward_item=True)
        assert free_item.product == product
        assert free_item.quantity == 2
        assert free_item.unit_price_snapshot == 0
        assert free_item.line_total == 0
        assert "(جایزه اشتراک)" in free_item.product_name_snapshot
        assert order.subtotal == 100_000
        assert order.total_amount == 100_000
        usage = CustomerRewardUsage.objects.get(order=order)
        assert product.name in usage.free_item_snapshot

    def test_free_product_must_be_available(
        self, db, customer, product, category, restaurant_settings
    ):
        other = Product.objects.create(
            category=category, name="Fries", slug="fries", price=100_000
        )
        reward = _assign(
            _template(
                reward_type=RewardTemplate.RewardType.FREE_PRODUCT,
                target_product=product,
                discount_value=0,
            ),
            customer,
        )
        product.status = Product.Status.OUT_OF_STOCK
        product.save(update_fields=["status"])

        with pytest.raises(ValidationError) as exc:
            _order(
                customer,
                [_item(other, 1)],
                customer_reward_id=reward.pk,
            )

        assert exc.value.code == "REWARD_PRODUCT_UNAVAILABLE"

    def test_min_order_amount(
        self, db, customer, product, restaurant_settings
    ):
        reward = _assign(
            _template(min_order_amount=500_000), customer
        )

        with pytest.raises(ValidationError) as exc:
            _order(
                customer,
                [_item(product, 1)],
                customer_reward_id=reward.pk,
            )

        assert exc.value.code == "REWARD_MIN_ORDER"

    def test_reward_of_another_customer_is_not_found(
        self, db, customer, product, restaurant_settings
    ):
        other = Customer.objects.create_user(phone="09129999999")
        reward = _assign(_template(), other)

        with pytest.raises(NotFoundError) as exc:
            _order(
                customer,
                [_item(product, 1)],
                customer_reward_id=reward.pk,
            )

        assert exc.value.code == "REWARD_NOT_FOUND"

    def test_combined_with_promo_code(
        self, db, customer, product, restaurant_settings
    ):
        PromoCode.objects.create(
            code="SAVE10",
            discount_type=PromoCode.DiscountType.PERCENTAGE,
            discount_value=10,
        )
        reward = _assign(_template(discount_value=20), customer)

        order = _order(
            customer,
            [_item(product, 4)],
            promo_code="SAVE10",
            customer_reward_id=reward.pk,
        )

        assert order.subtotal == 600_000
        assert order.discount_amount == 60_000
        assert order.reward_discount_amount == 108_000
        assert order.total_amount == 432_000

    def test_usage_limit_is_enforced(
        self, db, customer, product, restaurant_settings
    ):
        reward = _assign(_template(), customer, max_uses=1)
        _order(
            customer, [_item(product, 1)], customer_reward_id=reward.pk
        )

        with pytest.raises(ValidationError) as exc:
            _order(
                customer,
                [_item(product, 1)],
                customer_reward_id=reward.pk,
            )

        assert exc.value.code == "REWARD_USES_EXHAUSTED"

    def test_expired_reward_is_rejected(
        self, db, customer, product, restaurant_settings
    ):
        template = _template()
        now = timezone.now()
        reward = CustomerReward.objects.create(
            customer=customer,
            template=template,
            valid_from=now - timedelta(days=10),
            valid_until=now - timedelta(days=1),
        )

        with pytest.raises(ValidationError) as exc:
            _order(
                customer,
                [_item(product, 1)],
                customer_reward_id=reward.pk,
            )

        assert exc.value.code == "REWARD_EXPIRED"


class TestRewardQuotaRelease:
    def test_unpaid_cancel_restores_use(
        self, db, customer, product, staff_user, restaurant_settings
    ):
        reward = _assign(_template(), customer, max_uses=1)
        order = _order(
            customer, [_item(product, 1)], customer_reward_id=reward.pk
        )
        reward.refresh_from_db()
        assert reward.uses_count == 1

        order_services.cancel_order_by_manager(
            order_id=order.pk, manager=staff_user
        )

        reward.refresh_from_db()
        assert reward.uses_count == 0
        assert CustomerRewardUsage.objects.filter(order=order).count() == 0
        assert CustomerRewardUsage.all_objects.get(
            order=order
        ).deleted_at is not None

        # The quota is usable again.
        second = _order(
            customer, [_item(product, 1)], customer_reward_id=reward.pk
        )
        reward.refresh_from_db()
        assert reward.uses_count == 1
        assert second.pk != order.pk

    def test_auto_cancel_restores_use(
        self, db, customer, product, restaurant_settings
    ):
        reward = _assign(_template(), customer, max_uses=1)
        order = _order(
            customer, [_item(product, 1)], customer_reward_id=reward.pk
        )
        order.expires_at = timezone.now() - timedelta(minutes=1)
        order.save(update_fields=["expires_at"])

        assert order_services.cancel_expired_unpaid_orders() == 1

        reward.refresh_from_db()
        assert reward.uses_count == 0


class TestRewardPreview:
    def test_preview_percentage(self, authed_client, db, customer, product):
        reward = _assign(_template(discount_value=20), customer)

        response = authed_client.post(
            "/api/v1/storefront/orders/preview-reward/",
            {
                "customer_reward_id": reward.pk,
                "delivery_type": "PICKUP",
                "items": [_item(product, 2)],
            },
            format="json",
        )

        assert response.status_code == 200
        body = response.json()
        assert body["subtotal"] == 300_000
        assert body["reward_discount"] == 60_000
        assert body["total_amount"] == 240_000
        assert body["free_item"] is None
        assert Order.objects.count() == 0

    def test_preview_free_product_includes_item(
        self, authed_client, db, customer, product, category
    ):
        other = Product.objects.create(
            category=category, name="Fries", slug="fries", price=100_000
        )
        reward = _assign(
            _template(
                reward_type=RewardTemplate.RewardType.FREE_PRODUCT,
                target_product=product,
                free_quantity=1,
                discount_value=0,
            ),
            customer,
        )

        response = authed_client.post(
            "/api/v1/storefront/orders/preview-reward/",
            {
                "customer_reward_id": reward.pk,
                "delivery_type": "PICKUP",
                "items": [_item(other, 1)],
            },
            format="json",
        )

        assert response.status_code == 200
        assert response.json()["free_item"]["product_id"] == product.pk
        assert Order.objects.count() == 0


class TestStorefrontRewardList:
    def test_lists_only_usable_by_default(self, authed_client, customer):
        template = _template()
        usable = _assign(template, customer)
        now = timezone.now()
        expired = CustomerReward.objects.create(
            customer=customer,
            template=template,
            valid_from=now - timedelta(days=10),
            valid_until=now - timedelta(days=1),
        )

        response = authed_client.get("/api/v1/storefront/rewards/")

        assert response.status_code == 200
        assert [row["id"] for row in response.json()] == [usable.pk]
        assert expired.pk not in [row["id"] for row in response.json()]

    def test_status_all_includes_history(self, authed_client, customer):
        template = _template()
        usable = _assign(template, customer)
        now = timezone.now()
        expired = CustomerReward.objects.create(
            customer=customer,
            template=template,
            valid_from=now - timedelta(days=10),
            valid_until=now - timedelta(days=1),
        )

        response = authed_client.get(
            "/api/v1/storefront/rewards/", {"status": "all"}
        )

        assert response.status_code == 200
        ids = {row["id"] for row in response.json()}
        assert ids == {usable.pk, expired.pk}

    def test_is_isolated_per_customer(self, authed_client, customer):
        other = Customer.objects.create_user(phone="09129999999")
        _assign(_template(), other)

        response = authed_client.get("/api/v1/storefront/rewards/")

        assert response.status_code == 200
        assert response.json() == []

    def test_requires_authentication(self, api_client, db):
        response = api_client.get("/api/v1/storefront/rewards/")
        assert response.status_code == 401

    def test_state_is_exposed(self, authed_client, customer):
        _assign(_template(), customer)

        response = authed_client.get("/api/v1/storefront/rewards/")

        assert response.status_code == 200
        assert response.json()[0]["state"] == "AVAILABLE"


class TestRewardSelectorHelpers:
    def test_reward_state_transitions(self, db, customer):
        template = _template()
        now = timezone.now()
        available = CustomerReward.objects.create(
            customer=customer,
            template=template,
            valid_from=now - timedelta(days=1),
            valid_until=now + timedelta(days=1),
        )
        expired = CustomerReward.objects.create(
            customer=customer,
            template=template,
            valid_from=now - timedelta(days=2),
            valid_until=now - timedelta(days=1),
        )
        used = CustomerReward.objects.create(
            customer=customer,
            template=template,
            valid_from=now - timedelta(days=1),
            valid_until=now + timedelta(days=1),
            max_uses=1,
            uses_count=1,
        )

        assert selectors.get_reward_state(available) == "AVAILABLE"
        assert selectors.is_reward_usable(available) is True
        assert selectors.get_reward_state(expired) == "EXPIRED"
        assert selectors.is_reward_usable(expired) is False
        assert selectors.get_reward_state(used) == "USED"
