from __future__ import annotations

from urllib.parse import urlparse

from django.core.checks import Error, Tags, register


@register()
def production_settings_check(app_configs, **kwargs):
    from django.conf import settings

    issues = []
    if not getattr(settings, "DEBUG", False):
        secret = getattr(settings, "SECRET_KEY", "") or ""
        if not secret or "dev" in secret.lower() or "insecure" in secret.lower():
            issues.append(
                Error(
                    "SECRET_KEY looks like a development default; set a "
                    "unique high-entropy value for production.",
                    id="common.E001",
                )
            )
        hosts = getattr(settings, "ALLOWED_HOSTS", [])
        if not hosts or "*" in hosts:
            issues.append(
                Error(
                    "ALLOWED_HOSTS must be an explicit list in production.",
                    id="common.E002",
                )
            )
    return issues


#: Hostnames that can only ever be a developer machine or an internal bind.
_LOCAL_HOSTNAMES = {"127.0.0.1", "localhost", "0.0.0.0", "::1"}


def _is_local_url(value: str) -> bool:
    """True when ``value`` is empty or points at a loopback/local host."""
    hostname = (urlparse((value or "").strip()).hostname or "").lower()
    return (
        not hostname
        or hostname in _LOCAL_HOSTNAMES
        or hostname.endswith(".localhost")
    )


@register(Tags.security, deploy=True)
def production_deployment_check(app_configs, **kwargs):
    """Blockers that must be fixed before exposing the API to customers.

    Runs only for ``manage.py check --deploy``. Each item is an Error rather
    than a Warning because the customer-facing flow would silently break.
    """
    from django.conf import settings

    issues: list[Error] = []

    merchant_id = (getattr(settings, "ZARINPAL_MERCHANT_ID", "") or "").strip()
    if not merchant_id and not getattr(settings, "ZARINPAL_SANDBOX", False):
        issues.append(
            Error(
                "ZARINPAL_MERCHANT_ID is empty while ZARINPAL_SANDBOX is False; "
                "online payments cannot be created.",
                hint="Set the production merchant id, or enable the sandbox "
                "only on a non-production environment.",
                id="common.E003",
            )
        )

    result_url = getattr(settings, "PAYMENT_FRONTEND_RESULT_URL", "") or ""
    if _is_local_url(result_url):
        issues.append(
            Error(
                "PAYMENT_FRONTEND_RESULT_URL still points at localhost or is "
                "empty; customers would be redirected to an unreachable page.",
                hint="Use the public HTTPS storefront URL, e.g. "
                "https://example.com/payment/result.",
                id="common.E004",
            )
        )

    api_key = (getattr(settings, "SMS_IR_API_KEY", "") or "").strip()
    sender = (getattr(settings, "SMS_IR_SENDER", "") or "").strip()
    if not api_key or not sender:
        issues.append(
            Error(
                "SMS_IR_API_KEY and SMS_IR_SENDER are required in production; "
                "OTP login cannot deliver verification codes.",
                hint="Set both values from the sms.ir panel, or OTP requests "
                "will return HTTP 503.",
                id="common.E005",
            )
        )

    return issues
