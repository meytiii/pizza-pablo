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
