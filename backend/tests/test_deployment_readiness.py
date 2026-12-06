from __future__ import annotations

import pytest
from django.core import checks

from apps.accounts import services
from common.checks import production_deployment_check
from common.sms import SmsConfigurationError, send_sms


def _deploy_issues() -> dict[str, checks.CheckMessage]:
    return {issue.id: issue for issue in production_deployment_check(None)}


class TestSmsProductionConfiguration:
    def test_request_otp_fails_when_production_has_no_credentials(self, settings):
        settings.DEBUG = False
        settings.SMS_IR_API_KEY = ""
        settings.SMS_IR_SENDER = ""

        with pytest.raises(SmsConfigurationError) as exc_info:
            services.request_otp(phone="09120000000")

        error = exc_info.value
        assert error.status_code == 503
        assert error.code == "SMS_NOT_CONFIGURED"
        assert error.message == "سرویس پیامک پیکربندی نشده است."

    def test_request_otp_keeps_debug_sandbox(self, settings):
        settings.DEBUG = True
        settings.SMS_IR_API_KEY = ""
        settings.SMS_IR_SENDER = ""

        assert services.request_otp(phone="09120000000") == 120

    def test_send_sms_fails_in_production_but_not_in_debug(self, settings):
        settings.SMS_IR_API_KEY = ""
        settings.SMS_IR_SENDER = ""

        settings.DEBUG = True
        assert send_sms(phone="09120000000", message="hello") is True

        settings.DEBUG = False
        with pytest.raises(SmsConfigurationError):
            send_sms(phone="09120000000", message="hello")

    def test_otp_endpoint_returns_503_without_sms_in_production(
        self, api_client, settings, db
    ):
        settings.DEBUG = False
        settings.SMS_IR_API_KEY = ""
        settings.SMS_IR_SENDER = ""

        response = api_client.post(
            "/api/v1/storefront/auth/otp/request/",
            {"phone": "09120000000"},
            format="json",
        )

        assert response.status_code == 503
        body = response.json()
        assert body["success"] is False
        assert body["error"]["code"] == "SMS_NOT_CONFIGURED"
        assert body["error"]["message"] == "سرویس پیامک پیکربندی نشده است."


class TestDeploymentChecks:
    def test_flags_missing_merchant_when_sandbox_is_off(self, settings):
        settings.ZARINPAL_SANDBOX = False
        settings.ZARINPAL_MERCHANT_ID = ""
        settings.PAYMENT_FRONTEND_RESULT_URL = (
            "https://shop.example.com/payment/result"
        )
        settings.SMS_IR_API_KEY = "key"
        settings.SMS_IR_SENDER = "1000"

        issues = _deploy_issues()

        assert "common.E003" in issues
        assert issues["common.E003"].level == checks.ERROR

    def test_flags_localhost_payment_result_url(self, settings):
        settings.ZARINPAL_SANDBOX = True
        settings.ZARINPAL_MERCHANT_ID = ""
        settings.PAYMENT_FRONTEND_RESULT_URL = (
            "http://127.0.0.1:3000/payment/result"
        )
        settings.SMS_IR_API_KEY = "key"
        settings.SMS_IR_SENDER = "1000"

        issues = _deploy_issues()

        assert "common.E004" in issues
        assert "common.E003" not in issues

    def test_flags_missing_sms_credentials(self, settings):
        settings.ZARINPAL_SANDBOX = True
        settings.ZARINPAL_MERCHANT_ID = ""
        settings.PAYMENT_FRONTEND_RESULT_URL = (
            "https://shop.example.com/payment/result"
        )
        settings.SMS_IR_API_KEY = ""
        settings.SMS_IR_SENDER = ""

        issues = _deploy_issues()

        assert "common.E005" in issues

    def test_valid_production_configuration_has_no_blockers(self, settings):
        settings.ZARINPAL_SANDBOX = False
        settings.ZARINPAL_MERCHANT_ID = "merchant-123"
        settings.PAYMENT_FRONTEND_RESULT_URL = (
            "https://shop.example.com/payment/result"
        )
        settings.SMS_IR_API_KEY = "key"
        settings.SMS_IR_SENDER = "1000"

        assert _deploy_issues() == {}

    def test_check_is_registered_for_check_deploy(self, settings):
        settings.SMS_IR_API_KEY = ""
        settings.SMS_IR_SENDER = ""

        issues = checks.run_checks(
            tags=[checks.Tags.security], include_deployment_checks=True
        )

        assert "common.E005" in {issue.id for issue in issues}
