from __future__ import annotations

from apps.accounts.models import Customer
from apps.catalog.models import Category, FavoriteProduct, Product


def _favorite_url(product_id: int) -> str:
    return f"/api/v1/storefront/catalog/products/{product_id}/favorite/"


class TestFavoriteMutations:
    def test_add_favorite(self, authed_client, customer, product):
        response = authed_client.post(_favorite_url(product.pk))

        assert response.status_code == 201
        assert response.json() == {
            "product_id": product.pk,
            "is_favorite": True,
        }
        assert FavoriteProduct.objects.filter(
            customer=customer, product=product
        ).count() == 1

    def test_add_is_idempotent(self, authed_client, customer, product):
        first = authed_client.post(_favorite_url(product.pk))
        second = authed_client.post(_favorite_url(product.pk))

        assert first.status_code == 201
        assert second.status_code == 201
        assert FavoriteProduct.objects.filter(
            customer=customer, product=product
        ).count() == 1

    def test_remove_favorite(self, authed_client, customer, product):
        authed_client.post(_favorite_url(product.pk))

        response = authed_client.delete(_favorite_url(product.pk))

        assert response.status_code == 204
        assert not FavoriteProduct.objects.filter(
            customer=customer, product=product
        ).exists()
        assert FavoriteProduct.all_objects.filter(
            customer=customer, product=product, deleted_at__isnull=False
        ).exists()

    def test_re_add_restores_soft_deleted_row(
        self, authed_client, customer, product
    ):
        authed_client.post(_favorite_url(product.pk))
        original = FavoriteProduct.objects.get(
            customer=customer, product=product
        )
        authed_client.delete(_favorite_url(product.pk))

        response = authed_client.post(_favorite_url(product.pk))

        assert response.status_code == 201
        restored = FavoriteProduct.objects.get(
            customer=customer, product=product
        )
        assert restored.pk == original.pk
        assert FavoriteProduct.objects.filter(
            customer=customer, product=product
        ).count() == 1

    def test_remove_non_favorite_is_noop(
        self, authed_client, customer, product
    ):
        response = authed_client.delete(_favorite_url(product.pk))

        assert response.status_code == 204
        assert FavoriteProduct.objects.count() == 0

    def test_hidden_product_cannot_be_favorited(
        self, authed_client, product
    ):
        product.status = Product.Status.HIDDEN
        product.save(update_fields=["status"])

        response = authed_client.post(_favorite_url(product.pk))

        assert response.status_code == 404
        assert response.json()["error"]["code"] == "PRODUCT_NOT_FOUND"

    def test_soft_deleted_product_cannot_be_favorited(
        self, authed_client, product
    ):
        product.soft_delete()

        response = authed_client.post(_favorite_url(product.pk))

        assert response.status_code == 404
        assert response.json()["error"]["code"] == "PRODUCT_NOT_FOUND"

    def test_requires_authentication(self, api_client, db, product):
        response = api_client.post(_favorite_url(product.pk))

        assert response.status_code == 401


class TestFavoriteList:
    def test_lists_favorites_newest_first(
        self, authed_client, customer, category, product
    ):
        second = Product.objects.create(
            category=category,
            name="Fries",
            slug="fries",
            price=40_000,
            is_main_dish=False,
        )
        authed_client.post(_favorite_url(product.pk))
        authed_client.post(_favorite_url(second.pk))

        response = authed_client.get("/api/v1/storefront/catalog/favorites/")

        assert response.status_code == 200
        assert [row["id"] for row in response.json()] == [
            second.pk,
            product.pk,
        ]

    def test_visibility_rules(self, authed_client, customer, category, product):
        out_of_stock = Product.objects.create(
            category=category,
            name="Sold out",
            slug="sold-out",
            price=10_000,
            status=Product.Status.OUT_OF_STOCK,
        )
        hidden = Product.objects.create(
            category=category,
            name="Hidden",
            slug="hidden",
            price=10_000,
            status=Product.Status.HIDDEN,
        )
        inactive_category = Category.objects.create(
            name="Inactive", slug="inactive", is_active=False
        )
        inactive_product = Product.objects.create(
            category=inactive_category,
            name="Inactive product",
            slug="inactive-product",
            price=10_000,
        )
        deleted_product = Product.objects.create(
            category=category,
            name="Deleted",
            slug="deleted",
            price=10_000,
        )
        deleted_product.soft_delete()

        for item in (
            product,
            out_of_stock,
            hidden,
            inactive_product,
            deleted_product,
        ):
            FavoriteProduct.objects.create(customer=customer, product=item)

        response = authed_client.get("/api/v1/storefront/catalog/favorites/")

        assert response.status_code == 200
        body = response.json()
        assert {row["id"] for row in body} == {product.pk, out_of_stock.pk}
        sold_out = next(row for row in body if row["id"] == out_of_stock.pk)
        assert sold_out["status"] == "OUT_OF_STOCK"
        assert sold_out["price"] == 10_000

    def test_favorites_are_isolated_per_customer(
        self, authed_client, customer, product
    ):
        other = Customer.objects.create_user(phone="09129999999")
        FavoriteProduct.objects.create(customer=other, product=product)

        response = authed_client.get("/api/v1/storefront/catalog/favorites/")

        assert response.status_code == 200
        assert response.json() == []

    def test_requires_authentication(self, api_client, db):
        response = api_client.get("/api/v1/storefront/catalog/favorites/")

        assert response.status_code == 401
