from __future__ import annotations

import io
import urllib.error
from unittest.mock import MagicMock

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.parsers import JSONParser
from rest_framework.request import Request
from rest_framework.test import APIRequestFactory

from apps.accounts.tasks import send_otp_sms
from apps.accounts.throttles import (
    OTPRequestIPThrottle,
    StaffLoginThrottle,
    normalize_throttle_phone,
)
from apps.catalog.apis.backoffice.serializers import ImageUploadSerializer
from apps.cms.apis.backoffice.serializers import MediaAssetSerializer
from apps.orders.models import Order
from common.sms import (
    SMS_MAX_RETRIES,
    SmsTransientError,
    send_sms,
    sms_retry_countdown,
)


# ---------------------------------------------------------------------------
# Image uploads
# ---------------------------------------------------------------------------
def _png_bytes(*, size: tuple[int, int] = (8, 8)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color=(200, 30, 30)).save(buffer, format="PNG")
    return buffer.getvalue()


def _upload(name: str, content: bytes, content_type: str) -> SimpleUploadedFile:
    return SimpleUploadedFile(name, content, content_type=content_type)


class TestImageUploadValidation:
    def test_accepts_valid_png(self):
        data = {"image": _upload("pizza.png", _png_bytes(), "image/png")}
        serializer = ImageUploadSerializer(data=data)

        assert serializer.is_valid(), serializer.errors

    def test_rejects_svg(self):
        data = {
            "image": _upload(
                "logo.svg",
                b"<svg xmlns='http://www.w3.org/2000/svg'></svg>",
                "image/svg+xml",
            )
        }
        serializer = ImageUploadSerializer(data=data)

        assert not serializer.is_valid()
        assert "image" in serializer.errors

    def test_rejects_html_disguised_as_png(self):
        data = {
            "image": _upload(
                "shell.png", b"<html><script>alert(1)</script></html>", "text/html"
            )
        }
        serializer = ImageUploadSerializer(data=data)

        assert not serializer.is_valid()
        assert "image" in serializer.errors

    def test_rejects_non_image_bytes_with_image_extension(self):
        data = {
            "image": _upload("fake.png", b"not an image at all", "image/png")
        }
        serializer = ImageUploadSerializer(data=data)

        assert not serializer.is_valid()
        assert "image" in serializer.errors

    def test_rejects_oversized_file(self):
        content = b"\x00" * (10 * 1024 * 1024 + 1)
        data = {"image": _upload("huge.png", content, "image/png")}
        serializer = ImageUploadSerializer(data=data)

        assert not serializer.is_valid()
        assert "image" in serializer.errors

    def test_media_asset_rejects_gif(self):
        buffer = io.BytesIO()
        Image.new("RGB", (4, 4)).save(buffer, format="GIF")
        serializer = MediaAssetSerializer(
            data={
                "kind": "logo",
                "file": _upload("anim.gif", buffer.getvalue(), "image/gif"),
            }
        )

        assert not serializer.is_valid()
        assert "file" in serializer.errors

    def test_media_asset_accepts_webp(self):
        buffer = io.BytesIO()
        Image.new("RGB", (4, 4)).save(buffer, format="WEBP")
        serializer = MediaAssetSerializer(
            data={
                "kind": "logo",
                "file": _upload("logo.webp", buffer.getvalue(), "image/webp"),
            }
        )

        assert serializer.is_valid(), serializer.errors


# ---------------------------------------------------------------------------
# Throttle keys
# ---------------------------------------------------------------------------
def _post_request(payload: dict, *, remote_addr: str = "10.0.0.7") -> Request:
    factory = APIRequestFactory()
    raw = factory.post("/", payload, format="json", REMOTE_ADDR=remote_addr)
    return Request(raw, parsers=[JSONParser()])


class TestThrottleNormalization:
    @pytest.mark.parametrize(
        "raw",
        [
            "09120000000",
            "+98 912 000 0000",
            "00989120000000",
            "9120000000",
            "۰۹۱۲۰۰۰۰۰۰۰",
        ],
    )
    def test_equivalent_phone_spellings_share_a_bucket(self, raw):
        assert normalize_throttle_phone(raw) == "09120000000"

    def test_staff_login_throttle_uses_normalized_phone(self):
        throttle = StaffLoginThrottle()
        view = MagicMock()

        key_a = throttle.get_cache_key(
            _post_request({"phone": "+98 912 000 0000"}), view
        )
        key_b = throttle.get_cache_key(
            _post_request({"phone": "09120000000"}, remote_addr="10.0.0.9"), view
        )
        key_c = throttle.get_cache_key(
            _post_request({"phone": "09121111111"}), view
        )

        assert key_a == key_b
        assert key_a != key_c

    def test_ip_throttle_ignores_phone_and_varies_by_ip(self):
        throttle = OTPRequestIPThrottle()
        view = MagicMock()

        key_a = throttle.get_cache_key(
            _post_request({"phone": "09120000000"}, remote_addr="10.0.0.7"), view
        )
        key_b = throttle.get_cache_key(
            _post_request({"phone": "09121111111"}, remote_addr="10.0.0.7"), view
        )
        key_c = throttle.get_cache_key(
            _post_request({"phone": "09120000000"}, remote_addr="10.0.0.8"), view
        )

        assert key_a == key_b
        assert key_a != key_c


# ---------------------------------------------------------------------------
# SMS resilience
# ---------------------------------------------------------------------------
class TestSmsRetryPolicy:
    def test_backoff_grows_and_is_capped(self):
        assert sms_retry_countdown(0) == 5
        assert sms_retry_countdown(1) == 10
        assert sms_retry_countdown(2) == 20
        assert sms_retry_countdown(10) == 60

    def test_network_failure_is_transient(self, monkeypatch):
        def _raise(*args, **kwargs):
            raise urllib.error.URLError("timed out")

        monkeypatch.setattr("urllib.request.urlopen", _raise)
        monkeypatch.setattr("common.sms.settings.SMS_IR_API_KEY", "key")
        monkeypatch.setattr("common.sms.settings.SMS_IR_SENDER", "1000")

        with pytest.raises(SmsTransientError):
            send_sms(phone="09120000000", message="hello")

    @pytest.mark.parametrize("status", [400, 403, 404])
    def test_client_errors_are_permanent(self, monkeypatch, status):
        def _raise(*args, **kwargs):
            raise urllib.error.HTTPError(
                "https://api.sms.ir",
                status,
                "bad request",
                hdrs=None,
                fp=io.BytesIO(b'{"status":0}'),
            )

        monkeypatch.setattr("urllib.request.urlopen", _raise)
        monkeypatch.setattr("common.sms.settings.SMS_IR_API_KEY", "key")
        monkeypatch.setattr("common.sms.settings.SMS_IR_SENDER", "1000")

        assert send_sms(phone="09120000000", message="hello") is False

    @pytest.mark.parametrize("status", [429, 500, 503])
    def test_rate_limit_and_server_errors_are_transient(
        self, monkeypatch, status
    ):
        def _raise(*args, **kwargs):
            raise urllib.error.HTTPError(
                "https://api.sms.ir",
                status,
                "server error",
                hdrs=None,
                fp=io.BytesIO(b"{}"),
            )

        monkeypatch.setattr("urllib.request.urlopen", _raise)
        monkeypatch.setattr("common.sms.settings.SMS_IR_API_KEY", "key")
        monkeypatch.setattr("common.sms.settings.SMS_IR_SENDER", "1000")

        with pytest.raises(SmsTransientError):
            send_sms(phone="09120000000", message="hello")

    def test_otp_task_retries_are_bounded(self, monkeypatch):
        calls = MagicMock(side_effect=SmsTransientError("network"))
        monkeypatch.setattr("apps.accounts.tasks.send_sms", calls)

        result = send_otp_sms.apply(args=["09120000000", "123456"])

        # One initial attempt plus exactly ``max_retries`` retries, then the
        # task fails instead of retrying forever.
        assert calls.call_count == SMS_MAX_RETRIES + 1
        assert result.state == "FAILURE"

    def test_otp_task_does_not_retry_permanent_failure(self, monkeypatch):
        calls = MagicMock(return_value=False)
        monkeypatch.setattr("apps.accounts.tasks.send_sms", calls)

        result = send_otp_sms.apply(args=["09120000000", "123456"])

        assert result.state == "SUCCESS"
        assert result.result is False
        assert calls.call_count == 1

    def test_retry_budget_is_bounded(self):
        assert send_otp_sms.max_retries == SMS_MAX_RETRIES == 3


# ---------------------------------------------------------------------------
# Reporting indexes
# ---------------------------------------------------------------------------
class TestReportingIndexes:
    def test_paid_and_refunded_at_are_indexed(self):
        assert Order._meta.get_field("paid_at").db_index is True
        assert Order._meta.get_field("refunded_at").db_index is True

    def test_created_at_descending_index_exists(self):
        names = {index.name for index in Order._meta.indexes}
        assert "order_created_at_idx" in names
