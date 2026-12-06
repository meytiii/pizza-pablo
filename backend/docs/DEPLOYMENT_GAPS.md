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
