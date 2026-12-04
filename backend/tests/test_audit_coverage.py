from __future__ import annotations

import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import AuditLog, Customer
from apps.catalog.models import AddOn, Category
from apps.cms.models import MediaAsset


def _make_manager(phone: str = "09125000001") -> Customer:
    return Customer.objects.create_user(
        phone=phone,
        password="testpass123",
        is_staff=True,
        staff_role=Customer.StaffRole.MANAGER,
    )


def _client_for(user: Customer) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _png_upload(name: str = "logo.png") -> SimpleUploadedFile:
    buffer = io.BytesIO()
    Image.new("RGB", (8, 8), color=(10, 120, 200)).save(buffer, format="PNG")
    return SimpleUploadedFile(
        name, buffer.getvalue(), content_type="image/png"
    )


@pytest.fixture
def manager(db) -> Customer:
    return _make_manager()


@pytest.fixture
def manager_client(manager) -> APIClient:
    return _client_for(manager)


@pytest.fixture
def media_root(settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    return tmp_path


class TestCategoryAudit:
    def test_create_update_delete_are_audited(
        self, manager_client, manager
    ):
        created = manager_client.post(
            "/api/v1/backoffice/catalog/categories/",
            {"name": "نوشیدنی", "slug": "drinks", "display_order": 3},
            format="json",
        )
        assert created.status_code == 201
        category_id = created.json()["id"]

        entry = AuditLog.objects.get(action="CATEGORY_CREATED")
        assert entry.actor_id == manager.pk
        assert entry.target_type == "Category"
        assert entry.target_id == str(category_id)
        assert entry.changes["name"] == "نوشیدنی"
        assert entry.changes["slug"] == "drinks"

        updated = manager_client.patch(
            f"/api/v1/backoffice/catalog/categories/{category_id}/",
            {"name": "نوشیدنی سرد", "is_active": False},
            format="json",
        )
        assert updated.status_code == 200

        entry = AuditLog.objects.get(action="CATEGORY_UPDATED")
        assert entry.target_id == str(category_id)
        assert entry.changes["name"] == {
            "old": "نوشیدنی",
            "new": "نوشیدنی سرد",
        }
        assert entry.changes["is_active"] == {"old": True, "new": False}

        deleted = manager_client.delete(
            f"/api/v1/backoffice/catalog/categories/{category_id}/"
        )
        assert deleted.status_code == 204

        entry = AuditLog.objects.get(action="CATEGORY_DELETED")
        assert entry.target_type == "Category"
        assert entry.target_id == str(category_id)
        assert entry.changes["deleted"] == {"old": False, "new": True}
        assert not Category.objects.filter(pk=category_id).exists()


class TestAddOnAudit:
    def test_create_update_delete_are_audited(self, manager_client, manager):
        created = manager_client.post(
            "/api/v1/backoffice/catalog/addons/",
            {"name": "سس مخصوص", "price": 15_000},
            format="json",
        )
        assert created.status_code == 201
        addon_id = created.json()["id"]

        entry = AuditLog.objects.get(action="ADDON_CREATED")
        assert entry.actor_id == manager.pk
        assert entry.target_type == "AddOn"
        assert entry.target_id == str(addon_id)
        assert entry.changes["price"] == 15_000

        updated = manager_client.patch(
            f"/api/v1/backoffice/catalog/addons/{addon_id}/",
            {"price": 20_000, "is_available": False},
            format="json",
        )
        assert updated.status_code == 200

        entry = AuditLog.objects.get(action="ADDON_UPDATED")
        assert entry.changes["price"] == {"old": 15_000, "new": 20_000}
        assert entry.changes["is_available"] == {"old": True, "new": False}

        deleted = manager_client.delete(
            f"/api/v1/backoffice/catalog/addons/{addon_id}/"
        )
        assert deleted.status_code == 204

        entry = AuditLog.objects.get(action="ADDON_DELETED")
        assert entry.target_type == "AddOn"
        assert entry.target_id == str(addon_id)
        assert not AddOn.objects.filter(pk=addon_id).exists()


class TestMediaAssetAudit:
    def test_create_update_delete_are_audited(
        self, manager_client, manager, media_root
    ):
        created = manager_client.post(
            "/api/v1/backoffice/cms/media-assets/",
            {"kind": "logo", "title": "لوگوی اصلی", "file": _png_upload()},
            format="multipart",
        )
        assert created.status_code == 201
        asset_id = created.json()["id"]

        entry = AuditLog.objects.get(action="MEDIA_ASSET_CREATED")
        assert entry.actor_id == manager.pk
        assert entry.target_type == "MediaAsset"
        assert entry.target_id == str(asset_id)
        assert entry.changes["kind"] == "logo"
        assert entry.changes["title"] == "لوگوی اصلی"

        updated = manager_client.patch(
            f"/api/v1/backoffice/cms/media-assets/{asset_id}/",
            {"title": "لوگوی جدید", "alt_text": "لوگو"},
            format="json",
        )
        assert updated.status_code == 200

        entry = AuditLog.objects.get(action="MEDIA_ASSET_UPDATED")
        assert entry.target_id == str(asset_id)
        assert entry.changes["title"] == {
            "old": "لوگوی اصلی",
            "new": "لوگوی جدید",
        }
        assert entry.changes["alt_text"] == {"old": "", "new": "لوگو"}

        deleted = manager_client.delete(
            f"/api/v1/backoffice/cms/media-assets/{asset_id}/"
        )
        assert deleted.status_code == 204

        entry = AuditLog.objects.get(action="MEDIA_ASSET_DELETED")
        assert entry.target_type == "MediaAsset"
        assert entry.target_id == str(asset_id)
        assert not MediaAsset.objects.filter(pk=asset_id).exists()
