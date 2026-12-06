# Production Deployment Gaps — Resolution Tracker

Status as of 2026-12-06: **all eight items resolved**.

| # | Blocker | Status | Resolution |
| --- | --- | --- | --- |
| 1 | No production Gunicorn configuration | Resolved | `config/gunicorn.conf.py` (env-driven bind/workers/timeouts, `gthread` for SSE). README and `PROJECT_CONTEXT.md` now use `gunicorn -c config/gunicorn.conf.py config.wsgi:application`. |
| 2 | Static/media not served with `DEBUG=False` | Resolved | `whitenoise` added and `WhiteNoiseMiddleware` mounted after `SecurityMiddleware`; `STATIC_ROOT` retained. `DEPLOYMENT.md` documents Nginx `/media/` and `/static/` aliases. |
| 3 | Missing SMS credentials silently succeeded | Resolved | `common.sms.SmsConfigurationError` (HTTP 503, `SMS_NOT_CONFIGURED`, Persian message); `ensure_sms_configured()` blocks OTP dispatch in production; DEBUG keeps the sandbox path. |
| 4 | No deploy-time configuration checks | Resolved | `common.E003` (merchant id), `common.E004` (localhost result URL), `common.E005` (SMS credentials) registered with `Tags.security, deploy=True` in `common/checks.py`. |
| 5 | Truncated deployment documentation | Resolved | `docs/DEPLOYMENT.md` rewritten end-to-end: environment, migrations, collectstatic, `check --deploy`, systemd units. |
| 6 | Missing worker/beat/Nginx/backup runbook | Resolved | `DEPLOYMENT.md` includes Gunicorn/worker/beat units, beat necessity (60s cancellation, 300s payment re-verification), Nginx with SSE buffering disabled, TLS/Certbot, and daily `pg_dump` cron. |
| 7 | Cookie SameSite policy implicit | Resolved | `SESSION_COOKIE_SAMESITE` and `CSRF_COOKIE_SAMESITE` are env-configurable (default `Lax`); `.env.example` and `DEPLOYMENT.md` document `None` + Secure for separate domains. |
| 8 | Django version loose / stale OpenAPI schemas | Resolved | `Django>=5.0,<6.0` pinned (blocks Django 6); `CheckConstraint(check=...)` retained for Django 5.0 compatibility (no deprecation on the pinned 5.0.x). All three schema files regenerated with `manage.py spectacular`. |

## Verification

```bash
cd backend
venv/bin/python manage.py check
venv/bin/python manage.py spectacular --validate --fail-on-warn
venv/bin/python -m pytest
cd ../e2e && npx playwright test
```

- `manage.py check`: 0 issues.
- `manage.py spectacular --validate --fail-on-warn`: 0 warnings/errors.
- Backend Pytest: full suite green.
- E2E: 16/16 scenarios green.
# Deployment gaps — backend

Everything below blocks a clean production deploy. The frontend side is closed; see
`frontend/DEPLOYMENT.md` for what the Nuxt app expects from this server.

## 1. `config/gunicorn.conf.py` does not exist

`README.md:66` lists it in the tree and `README.md:252` runs
`gunicorn config.wsgi:application -c gunicorn.conf.py`. No such file has ever been committed —
`git log --all -- backend/config/gunicorn.conf.py` is empty. Either add it (bind, workers, timeout,
access log) or drop `-c` from the README.

## 2. `/media/` and `/static/` are served only when `DEBUG=True`

`config/urls.py:66-68` mounts both inside `if settings.DEBUG`. With `DEBUG=False` every product,
category and CMS image 404s. The frontend rewrites `/media/...` against the API origin
(`frontend/app/api/media.ts`), so this origin has to serve them. Put nginx (or a bucket behind a
proxy rule) in front, or add WhiteNoise for the static half, and say which in `DEPLOYMENT.md`.

## 3. A missing SMS key fails silently in production

`common/sms.py:44-58`: `send_sms()` logs the message and returns `True` when `SMS_IR_API_KEY` or
`SMS_IR_SENDER` is empty, in production as well as development. `dev_code` is only emitted when
`settings.DEBUG and is_sms_sandboxed()` (`apps/accounts/apis/storefront/views.py:73-76`).

So with `DEBUG=False` and no credentials the customer is told «کد تایید ارسال شد», no SMS leaves, and
nobody can log in — with no error in the response and nothing but a warning in the log. Suggest
raising from `request_otp` when not `DEBUG` and sandboxed, so a misconfigured deploy fails loudly.

## 4. Two required settings still default to localhost or empty

- `PAYMENT_FRONTEND_RESULT_URL` defaults to `http://127.0.0.1:3000/payment/result`
  (`settings.py:372`). A production deploy that forgets it sends every customer to localhost after
  paying.
- `ZARINPAL_MERCHANT_ID` defaults to `""`, which makes `ZarinpalClient` raise
  «ZARINPAL_MERCHANT_ID تنظیم نشده است.» (`apps/payments/zarinpal.py:39`). It renders through the
  normal envelope, so every payment fails with a clean 4xx rather than a 500 — acceptable, but the
  failure only surfaces when a real customer tries to pay.

Both belong in a boot-time check or in `manage.py check --deploy`.

## 5. Celery worker and beat are missing from the deploy guide

`DEPLOYMENT.md` never mentions them. `CELERY_BEAT_SCHEDULE` (`settings.py:286-295`) cancels expired
unpaid orders every 60 s and re-verifies pending payments every 300 s. Without beat, unpaid orders
stay `PENDING` and held stock is never released. The three commands are in `README.md:252-260`;
fold them into `DEPLOYMENT.md`.

## 6. `DEPLOYMENT.md` is truncated

The file ends inside an unclosed ` ```bash ` fence after `check --deploy` — 33 lines, CRLF — and has
no run section at all: no gunicorn, worker, beat, static or media step, no reverse-proxy note. It
needs the process layout from `README.md:252-260` plus the four `SECURE_*` flags.

## 7. Decide the cookie `SameSite` policy for the backoffice

`SESSION_COOKIE_SAMESITE` and `CSRF_COOKIE_SAMESITE` are unset, so Django uses `Lax`. The backoffice
authenticates with a cross-origin session cookie (`credentials: 'include'` in
`frontend/app/api/client.ts`). Frontend and API on the same registrable domain work as-is; separate
sites need `SameSite=None; Secure`. Set the policy explicitly so it is a decision, not a default.

## 8. Regenerate the schema

`openapi.json` predates the current serializers. A stock `pip install -r requirements.txt` gives
Django 5.0.x; a global 6.0.8 fails at import on `CheckConstraint(check=…)`
(`apps/catalog/models.py:113`). In a clean venv, run the `spectacular` command from the root
`CLAUDE.md` and commit all three JSON files.
