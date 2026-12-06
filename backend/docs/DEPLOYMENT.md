# Production Deployment Guide

This runbook deploys the Django/DRF backend on a single Ubuntu 24.04 server.
It covers PostgreSQL, Redis, Gunicorn, Celery worker/beat, Nginx, TLS, static
and media files, and database backups. Replace `example.com`, paths and
credentials with your real values.

## 1. Process topology

| Process | Purpose | Unit |
| --- | --- | --- |
| Gunicorn (`gthread`) | HTTP API, Django admin, Swagger, SSE streams | `fastfood-gunicorn.service` |
| Celery worker | SMS, order notifications, image work | `fastfood-celery-worker.service` |
| Celery beat | Schedules unpaid-order cancellation and payment re-verification | `fastfood-celery-beat.service` |
| Nginx | TLS termination, reverse proxy, `/static/`, `/media/` | `nginx.service` |
| PostgreSQL 16 | Primary database | `postgresql.service` |
| Redis 7 | Cache, Celery broker/result backend, SSE pub/sub | `redis-server.service` |

The storefront order tracker and the backoffice kitchen monitor use
Server-Sent Events. Gunicorn therefore runs `gthread` workers with several
threads each (`config/gunicorn.conf.py`); sync workers would block one worker
per open stream.

## 2. Prerequisites

```bash
sudo apt update
sudo apt install -y python3.12 python3.12-venv python3-pip \
  postgresql-16 redis-server nginx git curl
```

Create the service account and directories:

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin fastfood
sudo mkdir -p /opt/fastfoody
sudo chown fastfood:fastfood /opt/fastfoody
sudo -u fastfood git clone <REPOSITORY_URL> /opt/fastfoody
cd /opt/fastfoody/backend
sudo -u fastfood python3.12 -m venv venv
sudo -u fastfood venv/bin/pip install --upgrade pip
sudo -u fastfood venv/bin/pip install -r requirements.txt
```

Create the database:

```bash
sudo -u postgres psql <<'SQL'
CREATE USER fastfood WITH PASSWORD 'CHANGE_ME_STRONG_DB_PASSWORD';
CREATE DATABASE fastfood OWNER fastfood;
SQL
```

Redis is used for three logical databases: cache (`/0`), Celery broker
(`/1`) and Celery results (`/2`). The default Ubuntu Redis service on
`127.0.0.1:6379` is sufficient; do not expose it publicly.

## 3. Environment file

```bash
sudo -u fastfood cp /opt/fastfoody/backend/.env.example \
  /opt/fastfoody/backend/.env
sudo chmod 600 /opt/fastfoody/backend/.env
sudo -u fastfood nano /opt/fastfoody/backend/.env
```

Minimum production values:

```dotenv
DEBUG=False
SECRET_KEY=<long-random-value>
ALLOWED_HOSTS=api.example.com
CORS_ALLOWED_ORIGINS=https://example.com
CSRF_TRUSTED_ORIGINS=https://example.com

POSTGRES_DB=fastfood
POSTGRES_USER=fastfood
POSTGRES_PASSWORD=<same-as-above>
POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432

REDIS_URL=redis://127.0.0.1:6379/0
CACHE_BACKEND=redis
CELERY_BROKER_URL=redis://127.0.0.1:6379/1
CELERY_RESULT_BACKEND=redis://127.0.0.1:6379/2
CELERY_TASK_ALWAYS_EAGER=False

ZARINPAL_MERCHANT_ID=<production-merchant-id>
ZARINPAL_CALLBACK_URL=https://api.example.com/api/v1/storefront/payments/callback/
ZARINPAL_SANDBOX=False
PAYMENT_FRONTEND_RESULT_URL=https://example.com/payment/result

SMS_IR_API_KEY=<sms.ir-api-key>
SMS_IR_SENDER=<sms.ir-line-number>
MANAGER_PHONE=0912xxxxxxx

SECURE_SSL_REDIRECT=True
SESSION_COOKIE_SECURE=True
CSRF_COOKIE_SECURE=True
SECURE_HSTS_SECONDS=31536000
```

### Cross-origin cookies

The backoffice uses Django session cookies, so the policy must match how the
storefront and API are hosted:

| Deployment | `SESSION_COOKIE_SAMESITE` | `CSRF_COOKIE_SAMESITE` | Secure flags |
| --- | --- | --- | --- |
| `example.com` + `api.example.com` (same registrable domain) | `Lax` (default) | `Lax` (default) | `True` behind HTTPS |
| Unrelated domains, e.g. `shop.example` + `api.example.net` | `None` | `None` | Both must be `True` |

Browsers reject `SameSite=None` cookies that are not also `Secure`, and
`CORS_ALLOWED_ORIGINS` / `CSRF_TRUSTED_ORIGINS` must list the exact frontend
origin. Prefer the same-registrable-domain layout; `Lax` is safer.

## 4. First deploy

```bash
cd /opt/fastfoody/backend
sudo -u fastfood venv/bin/python manage.py migrate --noinput
sudo -u fastfood venv/bin/python manage.py collectstatic --noinput
sudo -u fastfood venv/bin/python manage.py check
sudo -u fastfood venv/bin/python manage.py check --deploy
sudo -u fastfood venv/bin/python manage.py create_staff <phone> <password> --superuser
```

`check --deploy` must print `System check identified no issues`. The custom
checks in `common/checks.py` block deployment when:

- `common.E001` — `SECRET_KEY` is missing or still a development default;
- `common.E002` — `ALLOWED_HOSTS` is empty or `*`;
- `common.E003` — `ZARINPAL_MERCHANT_ID` is empty with sandbox disabled;
- `common.E004` — `PAYMENT_FRONTEND_RESULT_URL` is empty or points at
  `localhost` / `127.0.0.1`;
- `common.E005` — `SMS_IR_API_KEY` or `SMS_IR_SENDER` is empty.

When SMS is unconfigured in production, OTP requests return HTTP 503 with
`SMS_NOT_CONFIGURED` instead of falsely claiming a code was sent.

## 5. systemd services

Create `/etc/systemd/system/fastfood-gunicorn.service`:

```ini
[Unit]
Description=FastFood Gunicorn API
After=network.target postgresql.service redis-server.service
Requires=postgresql.service redis-server.service

[Service]
Type=simple
User=fastfood
Group=fastfood
WorkingDirectory=/opt/fastfoody/backend
EnvironmentFile=/opt/fastfoody/backend/.env
ExecStart=/opt/fastfoody/backend/venv/bin/gunicorn \
    -c config/gunicorn.conf.py config.wsgi:application
ExecReload=/bin/kill -s HUP $MAINPID
KillMode=mixed
TimeoutStopSec=35
Restart=on-failure
RestartSec=5
PrivateTmp=true
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

Create `/etc/systemd/system/fastfood-celery-worker.service`:

```ini
[Unit]
Description=FastFood Celery worker
After=network.target postgresql.service redis-server.service
Requires=redis-server.service

[Service]
Type=simple
User=fastfood
Group=fastfood
WorkingDirectory=/opt/fastfoody/backend
EnvironmentFile=/opt/fastfoody/backend/.env
ExecStart=/opt/fastfoody/backend/venv/bin/celery \
    -A config worker -l info -Q high_priority,default
Restart=on-failure
RestartSec=5
PrivateTmp=true
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

Create `/etc/systemd/system/fastfood-celery-beat.service`:

```ini
[Unit]
Description=FastFood Celery beat scheduler
After=network.target redis-server.service
Requires=redis-server.service

[Service]
Type=simple
User=fastfood
Group=fastfood
WorkingDirectory=/opt/fastfoody/backend
EnvironmentFile=/opt/fastfoody/backend/.env
ExecStart=/opt/fastfoody/backend/venv/bin/celery -A config beat -l info
Restart=on-failure
RestartSec=5
PrivateTmp=true
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

Celery beat is **required**. `CELERY_BEAT_SCHEDULE` runs
`apps.orders.tasks.cancel_expired_unpaid_orders` every 60 seconds (releases
reserved stock from unpaid orders) and
`apps.payments.tasks.reverify_pending_payments` every 300 seconds (recovers
payments whose browser callback was lost). Run exactly **one** beat instance;
multiple schedulers would duplicate tasks.

Enable and start everything:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now fastfood-gunicorn fastfood-celery-worker fastfood-celery-beat
sudo systemctl status fastfood-gunicorn fastfood-celery-worker fastfood-celery-beat
sudo journalctl -u fastfood-gunicorn -f
```

## 6. Nginx reverse proxy and TLS

Initial HTTP-only server block at `/etc/nginx/sites-available/fastfood`:

```nginx
upstream fastfood_api {
    server 127.0.0.1:8000;
    keepalive 32;
}

server {
    listen 80;
    listen [::]:80;
    server_name api.example.com;

    client_max_body_size 20m;

    # SSE: storefront order tracking and backoffice kitchen monitor.
    location ~ ^/api/v1/(storefront/orders/[0-9]+|backoffice/orders/live)/stream/$ {
        proxy_pass http://fastfood_api;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
        chunked_transfer_encoding on;
    }

    location /api/ {
        proxy_pass http://fastfood_api;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }

    location /admin/ {
        proxy_pass http://fastfood_api;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /static/ {
        alias /opt/fastfoody/backend/staticfiles/;
        expires 30d;
        add_header Cache-Control "public";
        access_log off;
    }

    location /media/ {
        alias /opt/fastfoody/backend/media/;
        expires 30d;
        add_header Cache-Control "public";
        access_log off;
    }

    location /health/ {
        proxy_pass http://fastfood_api;
        access_log off;
    }
}
```

The frontend resolves `/media/...` against the API origin, so `/media/` must
stay available even when Django runs with `DEBUG=False`. WhiteNoise also
serves collected static assets through Gunicorn; the Nginx `/static/` alias
is an optional performance layer and requires `collectstatic` to have run.

Enable the site and obtain a certificate:

```bash
sudo ln -s /etc/nginx/sites-available/fastfood /etc/nginx/sites-enabled/fastfood
sudo nginx -t
sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d api.example.com
sudo certbot renew --dry-run
```

Certbot rewrites the block for port 443 and adds an HTTP-to-HTTPS redirect.
Keep `SECURE_PROXY_SSL_HEADER` working by preserving the
`X-Forwarded-Proto` header above. If the frontend is served by the same
Nginx, add its own `location /` proxy to the Nuxt process; otherwise host it
separately and keep `CORS_ALLOWED_ORIGINS` pointed at it.

## 7. Static files, media and permissions

```bash
cd /opt/fastfoody/backend
sudo -u fastfood venv/bin/python manage.py collectstatic --noinput
sudo chown -R fastfood:www-data staticfiles media
sudo chmod -R 750 staticfiles media
```

- `STATIC_ROOT=/opt/fastfoody/backend/staticfiles` (Django admin, Swagger).
- `MEDIA_ROOT=/opt/fastfoody/backend/media` (product/CMS image uploads,
  including generated WebP variants).
- Run `collectstatic` on every deploy after `pip install`.
- Back up `media/` together with the database; it is not reproducible.

## 8. Daily PostgreSQL backup

Create `/usr/local/bin/fastfood-backup.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR=/var/backups/fastfood
STAMP=$(date +%F-%H%M)
mkdir -p "$BACKUP_DIR"

export PGPASSWORD="CHANGE_ME_STRONG_DB_PASSWORD"
pg_dump -h 127.0.0.1 -U fastfood -Fc fastfood \
  > "$BACKUP_DIR/fastfood-$STAMP.dump"
gzip -f "$BACKUP_DIR/fastfood-$STAMP.dump"

# Keep 14 daily dumps.
find "$BACKUP_DIR" -name 'fastfood-*.dump.gz' -mtime +14 -delete
```

```bash
sudo chmod 700 /usr/local/bin/fastfood-backup.sh
sudo mkdir -p /var/backups/fastfood
sudo chown fastfood:fastfood /var/backups/fastfood
```

Install a root cron entry (`sudo crontab -e`) that runs daily at 02:00:

```cron
0 2 * * * /usr/local/bin/fastfood-backup.sh >> /var/log/fastfood-backup.log 2>&1
```

Restore drill (never restore over the live database without a maintenance
window):

```bash
gunzip -c /var/backups/fastfood/fastfood-2026-12-06-0200.dump.gz \
  | pg_restore -h 127.0.0.1 -U fastfood -d fastfood --clean --if-exists
```

Also back up `/opt/fastfoody/backend/media/` and `.env` to encrypted storage.

## 9. Deploying a new release

```bash
cd /opt/fastfoody
sudo -u fastfood git pull --ff-only
cd backend
sudo -u fastfood venv/bin/pip install -r requirements.txt
sudo -u fastfood venv/bin/python manage.py migrate --noinput
sudo -u fastfood venv/bin/python manage.py collectstatic --noinput
sudo -u fastfood venv/bin/python manage.py check --deploy
sudo systemctl restart fastfood-gunicorn fastfood-celery-worker fastfood-celery-beat
sudo systemctl reload nginx
```

Health checks:

```bash
curl -fsS https://api.example.com/health/
# {"success": true, "data": {"status": "ok"}}
sudo systemctl is-active fastfood-gunicorn fastfood-celery-worker fastfood-celery-beat
```

Open a storefront order-tracking tab and the backoffice kitchen monitor after
each deploy to confirm SSE updates arrive without polling delays.

## 10. Troubleshooting

- **`common.E005` on deploy**: SMS credentials are missing. OTP requests will
  return HTTP 503 until `SMS_IR_API_KEY` and `SMS_IR_SENDER` are set.
- **Backoffice login loops or CSRF failures**: check the SameSite table above,
  `CSRF_TRUSTED_ORIGINS`, and that Nginx forwards `X-Forwarded-Proto`.
- **Static assets 404 with `DEBUG=False`**: rerun `collectstatic`; verify
  WhiteNoise is directly after `SecurityMiddleware` and that `STATIC_ROOT` is
  readable by the `fastfood` user.
- **Kitchen/customer stream stalls**: confirm the `/stream/` Nginx location
  has `proxy_buffering off` and that Gunicorn uses `gthread`/`gevent`, not
  `sync`.
- **Payments stay pending**: Celery beat is not running; the 300-second
  re-verification task is what recovers lost callbacks.
