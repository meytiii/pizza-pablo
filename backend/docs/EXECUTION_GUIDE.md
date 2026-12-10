# راهنمای اجرا و بهره‌برداری بک‌اند

این سند برای اجرای عملی بک‌اند **پیتزا پابلو** نوشته شده است: از بالا آوردن محیط توسعه تا استقرار روی سرور Ubuntu، کارهای روزمره و عیب‌یابی. توضیحات فارسی است و همهٔ دستورهای ترمینال، مسیرها، فایل‌های systemd، بلوک‌های Nginx و کلیدهای `.env` به انگلیسی و مطابق کد واقعی مخزن نگه داشته شده‌اند.

مسیر پایهٔ همهٔ دستورها پوشهٔ `backend` است (همان پوشه‌ای که `manage.py` در آن قرار دارد). در سرور، این پوشه `/opt/fastfoody/backend` فرض شده است؛ اگر مسیر دیگری دارید، فقط همان مسیر را جایگزین کنید.

## فهرست مطالب

1. [معماری اجزای بک‌اند و وابستگی‌ها](#1-معماری-اجزای-بکاند-و-وابستگیها)
2. [راهنمای اجرای محیط توسعه و تست](#2-راهنمای-اجرای-محیط-توسعه-و-تست)
3. [راهنمای اجرای کامل روی سرور عملیاتی](#3-راهنمای-اجرای-کامل-روی-سرور-عملیاتی)
4. [دستورات مدیریتی و کارهای روزمره](#4-دستورات-مدیریتی-و-کارهای-روزمره)
5. [عیب‌یابی سریع خطاهای رایج](#5-عیبیابی-سریع-خطاهای-رایج)

---

## 1. معماری اجزای بک‌اند و وابستگی‌ها

### نقشهٔ کلی

```text
                        ┌──────────────────────────────┐
                        │        Browser / App         │
                        └──────────────┬───────────────┘
                                       │ HTTPS
                        ┌──────────────▼───────────────┐
                        │            Nginx             │
                        │  TLS + proxy + /static/      │
                        │  /media/ + SSE buffering off │
                        └───────┬──────────────┬───────┘
                                │              │
                    ┌───────────▼──────┐   ┌───▼──────────────────┐
                    │ Gunicorn         │   │  /media/ and         │
                    │ (gthread)        │   │  /static/ files      │
                    │ Django + DRF     │   │  (WhiteNoise for     │
                    │ Storefront/      │   │   static in Django)  │
                    │ Backoffice + SSE │   └──────────────────────┘
                    └───┬──────┬───┬───┘
                        │      │   │
          ┌─────────────▼─┐ ┌──▼───▼────────────┐ ┌──────────────────┐
          │ PostgreSQL 16 │ │ Redis 7           │ │ Celery Worker    │
          │ main database │ │ cache / OTP /     │ │ SMS + background │
          │               │ │ counters / broker │ │ tasks            │
          └───────────────┘ │ / SSE pub-sub     │ └────────▲─────────┘
                            └────────▲──────────┘          │
                                     │                     │
                            ┌────────┴─────────┐  ┌────────┴─────────┐
                            │ Celery Beat      │  │ Redis (broker)   │
                            │ periodic tasks   │  │ db 1 / db 2      │
                            └──────────────────┘  └──────────────────┘
```

### جدول اجزا و اثر خرابی هر کدام

| جزء | نقش دقیق در این پروژه | اگر از کار بیفتد چه می‌شود؟ |
| --- | --- | --- |
| **Django + Gunicorn** (`config/gunicorn.conf.py`) | تنها نقطهٔ ورود HTTP؛ API فروشگاه، API پنل مدیریت، احراز هویت، پرداخت، و دو جریان زندهٔ SSE. Worker class پیش‌فرض `gthread` با ۴ thread است تا هر اتصال SSE یک worker کامل را قفل نکند. | Nginx خطای `502 Bad Gateway` می‌دهد؛ کل API، ورود پنل و استریم‌های آشپزخانه/پیگیری سفارش قطع می‌شود. |
| **PostgreSQL 16** | پایگاه دادهٔ اصلی: سفارش‌ها، آیتم‌ها، کاتالوگ، شیفت‌های صندوق، هزینه‌ها، کدهای تخفیف، جایزه‌ها، لاگ‌های حسابرسی و قفل‌های ردیف (`select_for_update`). تنها دیتابیس پشتیبانی‌شده است و fallback برای SQLite وجود ندارد. | ثبت سفارش، پرداخت، ورود کارکنان، CRM، گزارش‌ها و هر عملیات وابسته به دیتابیس شکست می‌خورد. منوی کش‌شده ممکن است موقتاً از Redis سرو شود، اما عملیات نوشتن ممکن نیست. |
| **Redis 7** | ۱) بک‌اند کش Django (`CACHE_BACKEND=redis`) با پیشوند کلید `fastfood`؛ ۲) ذخیرهٔ OTP با TTL ۱۲۰ ثانیه؛ ۳) شمارنده‌های rate-limit در DRF؛ ۴) شمارندهٔ اتمیک شمارهٔ روزانهٔ سفارش (`order_seq:YYYY-MM-DD`، TTL ۴۸ ساعت) با fallback به دیتابیس؛ ۵) broker و result backend سلری (db 1 و db 2)؛ ۶) کانال‌های Pub/Sub برای SSE (`fastfood:sse:pos` و `fastfood:sse:order:<id>`). | OTP و محدودیت نرخ درخواست خطا می‌دهند؛ خواندن کش‌های کاتالوگ/CMS ممکن است ۵۰۰ شود؛ ارسال task سلری ممکن نیست (درخواست OTP پس از ذخیرهٔ کد ۵۰۰ می‌شود)؛ رویدادهای SSE منتشر نمی‌شوند (خطا فقط لاگ می‌شود و پولینگ جایگزین است)؛ شمارهٔ روزانه به fallback دیتابیس می‌رود. |
| **Celery Worker** | اجرای taskهای SMS (OTP، سفارش جدید برای مدیر، آماده‌شدن سفارش، تغییر زمان آماده‌سازی، جایزه) و taskهای پس‌زمینه. دو صف دارد: `high_priority` و `default`. | درخواست OTP با موفقیت ذخیره و در صف قرار می‌گیرد اما هیچ پیامکی ارسال نمی‌شود؛ پیامک‌های وضعیت سفارش ارسال نمی‌شوند. پرداخت و تغییر وضعیت سفارش در خودِ وب‌پروسه انجام می‌شود و متوقف نمی‌شود. taskهای زمان‌بندی‌شده در صف می‌مانند و اجرا نمی‌شوند. |
| **Celery Beat** | زمان‌بند دوره‌ای. هر ۶۰ ثانیه `apps.orders.tasks.cancel_expired_unpaid_orders` و هر ۳۰۰ ثانیه `apps.payments.tasks.reverify_pending_payments` را در صف می‌گذارد. | سفارش‌های پرداخت‌نشده پس از ۱۵ دقیقه به‌صورت خودکار لغو نمی‌شوند و پرداخت‌هایی که callback مرورگرشان گم شده دوباره بررسی نمی‌شوند. **فقط یک نمونه** از Beat باید اجرا شود؛ چند نمونه باعث اجرای تکراری taskها می‌شود. |
| **Nginx + WhiteNoise** | Nginx مسئول TLS، reverse proxy، سرو فایل‌های `/media/` و `/static/`، و خاموش‌کردن بافر برای مسیرهای SSE است. WhiteNoise فایل‌های static جمع‌آوری‌شده را در حالت `DEBUG=False` از داخل Django/Gunicorn هم سرو می‌کند. | بدون Nginx، دسترسی عمومی و HTTPS قطع است. اگر فقط بلوک `/media/` اشتباه باشد، تصاویر محصولات ۴۰۴ می‌شوند. اگر `proxy_buffering off` نباشد، SSE بافر و دیررس می‌شود. |

### نکات معماری که در عملیات مهم‌اند

- تنظیمات اتصال دیتابیس `CONN_MAX_AGE=60` دارد؛ اتصال‌های هرزنامه با ری‌استارت Gunicorn آزاد می‌شوند.
- Gunicorn به‌صورت پیش‌فرض روی `127.0.0.1:8000` گوش می‌دهد (یعنی فقط از همان سرور و از طریق Nginx قابل دسترسی است). همهٔ مقادیر با متغیرهای محیطی قابل تغییرند: `GUNICORN_BIND`، `GUNICORN_WORKERS`، `GUNICORN_WORKER_CLASS`، `GUNICORN_THREADS`، `GUNICORN_WORKER_CONNECTIONS`، `GUNICORN_TIMEOUT`، `GUNICORN_GRACEFUL_TIMEOUT`، `GUNICORN_KEEPALIVE`، `GUNICORN_MAX_REQUESTS`، `GUNICORN_MAX_REQUESTS_JITTER`، `GUNICORN_LOG_LEVEL`.
- دو مسیر SSE واقعی عبارت‌اند از:
  - پیگیری سفارش مشتری: `GET /api/v1/storefront/orders/<id>/stream/?stream_token=...` (توکن کوتاه‌عمر از `GET /api/v1/storefront/orders/<id>/stream-token/` گرفته می‌شود و ۳۰۰ ثانیه اعتبار دارد).
  - مانیتور زندهٔ آشپزخانه: `GET /api/v1/backoffice/orders/live/stream/` (با session کارکنان).
- سلامت سرویس وب: `GET /health/` که پاسخ `{"success": true, "data": {"status": "ok"}}` می‌دهد. این endpoint به دیتابیس و Redis وابسته نیست، پس سالم‌بودن آن به‌تنهایی ثابت نمی‌کند که دیتابیس یا Redis سالم است.

---

## 2. راهنمای اجرای محیط توسعه و تست

### 2.1 پیش‌نیازها

- Python 3.12
- Docker Desktop یا Docker Engine + Compose v2
- Node.js و npm فقط برای اجرای E2E
- Git Bash در ویندوز (دستورهای این سند با bash نوشته شده‌اند)

### 2.2 بالا آوردن PostgreSQL و Redis

از پوشهٔ `backend`:

```bash
docker compose -f docker-compose.infra.yml up -d
docker compose -f docker-compose.infra.yml ps
```

انتظار داشته باشید دو کانتینر `fastfood-postgres` و `fastfood-redis` وضعیت `healthy` بگیرند:

```bash
docker compose -f docker-compose.infra.yml ps
# fastfood-postgres   ... (healthy)
# fastfood-redis      ... (healthy)
```

اطلاعات اتصال پیش‌فرض: دیتابیس `fastfood`، کاربر `fastfood`، رمز `fastfood`، پورت `5432`؛ Redis روی `6379`. داده‌ها در volumeهای `fastfood_postgres_data` و `fastfood_redis_data` می‌مانند.

توقف سرویس‌ها:

```bash
docker compose -f docker-compose.infra.yml down
```

اگر می‌خواهید داده‌ها هم پاک شوند (مثلاً شروع کاملاً تمیز):

```bash
docker compose -f docker-compose.infra.yml down -v
```

### 2.3 ساخت venv، نصب وابستگی‌ها و تنظیم `.env`

```bash
python -m venv venv
```

فعال‌سازی در ویندوز (Git Bash):

```bash
source venv/Scripts/activate
```

فعال‌سازی در PowerShell:

```powershell
.\venv\Scripts\Activate.ps1
```

فعال‌سازی در لینوکس/مک:

```bash
source venv/bin/activate
```

نصب وابستگی‌ها و ساخت فایل محیطی:

```bash
pip install -r requirements.txt
cp .env.example .env
```

سپس `.env` را باز کنید و برای توسعهٔ محلی حداقل این مقادیر را داشته باشید:

```dotenv
DEBUG=True
SECRET_KEY=dev-key-not-for-production
ALLOWED_HOSTS=127.0.0.1,localhost

POSTGRES_DB=fastfood
POSTGRES_USER=fastfood
POSTGRES_PASSWORD=fastfood
POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432

REDIS_URL=redis://127.0.0.1:6379/0
CACHE_BACKEND=redis
CELERY_BROKER_URL=redis://127.0.0.1:6379/1
CELERY_RESULT_BACKEND=redis://127.0.0.1:6379/2
CELERY_TASK_ALWAYS_EAGER=False

CORS_ALLOWED_ORIGINS=http://127.0.0.1:3000,http://localhost:3000
CSRF_TRUSTED_ORIGINS=http://127.0.0.1:3000,http://localhost:3000

ZARINPAL_MERCHANT_ID=
ZARINPAL_SANDBOX=True
ZARINPAL_CALLBACK_URL=http://127.0.0.1:8000/api/v1/storefront/payments/callback/
PAYMENT_FRONTEND_RESULT_URL=http://127.0.0.1:3000/payment/result

SMS_IR_API_KEY=
SMS_IR_SENDER=
```

- اگر `CACHE_BACKEND=locmem` بگذارید، Django بدون Redis هم بالا می‌آید و OTP در حافظهٔ همان پروسه ذخیره می‌شود؛ اما SSE، شمارندهٔ روزانه و broker سلری همچنان به Redis نیاز دارند. برای شبیه‌سازی محیط عملیاتی `CACHE_BACKEND=redis` را نگه دارید.
- در حالت `DEBUG=True` و خالی‌بودن `SMS_IR_API_KEY` / `SMS_IR_SENDER`، پیامک در sandbox اجرا می‌شود و endpoint درخواست OTP فیلد `dev_code` را برمی‌گرداند. بدنهٔ پیامک در لاگ چاپ نمی‌شود.
- `ZARINPAL_FAKE_GATEWAY=True` فقط برای E2E است؛ در حالت `DEBUG=True` درخواست و تأیید پرداخت را محلی انجام می‌دهد و در تولید نباید فعال باشد.
- درگاه زرین‌پال با `ZARINPAL_SANDBOX=True` به محیط sandbox می‌رود. برای پرداخت واقعی هر دو مقدار `ZARINPAL_SANDBOX=False` و `ZARINPAL_MERCHANT_ID` لازم‌اند.

### 2.4 مهاجرت دیتابیس، ساخت کاربر کارکنان و دادهٔ نمونه

```bash
python manage.py migrate
python manage.py seed_staging_data
```

`seed_staging_data` ایدمپوتنت است و در هر اجرا فقط چیزهای نبوده را می‌سازد: تنظیمات رستوران، بخش‌های CMS، دسته‌بندی‌ها، محصولات، افزودنی‌ها، کدهای تخفیف، یک سوپریوزر با شمارهٔ `09120000000` و یک مشتری نمونه با دو آدرس.

رمز سوپریوزر از `STAGING_ADMIN_PASSWORD` خوانده می‌شود و اگر تنظیم نشده باشد `Admin1234!` است. برای عوض‌کردن آن، در `.env` بگذارید:

```dotenv
STAGING_ADMIN_PASSWORD=YourStrongPassword
```

ساخت کارکنان پنل با دستور `create_staff` (شماره و رمز اجباری‌اند؛ نقش پیش‌فرض `MANAGER` است):

```bash
python manage.py create_staff 09123456789 "Test@1234" --role MANAGER --name "مدیر"
python manage.py create_staff 09123456790 "Test@1234" --role CASHIER --name "صندوقدار"
python manage.py create_staff 09123456791 "Test@1234" --role KITCHEN --name "آشپزخانه"
```

برای ساخت سوپریوزر (این فلگ علاوه بر `is_staff`، مقدار `is_superuser` را هم `True` می‌کند):

```bash
python manage.py create_staff 09123456789 "Test@1234" --superuser
```

اگر شماره از قبل وجود داشته باشد، رمز و نقش و وضعیت آن به‌روزرسانی می‌شود. شماره با همان منطق `normalize_phone` پروژه نرمال می‌شود؛ شمارهٔ نامعتبر باعث خطای `CommandError` می‌شود.

برای دادهٔ E2E (معمولاً لازم نیست دستی اجرا شود، چون Playwright خودش آن را اجرا می‌کند):

```bash
python manage.py seed_e2e
```

این دستور ابتدا `seed_staging_data` را صدا می‌زند و سپس این تضمین‌ها را می‌دهد:

- رستوران در تمام شبانه‌روز باز است؛
- دو کارکنان با رمز مشخص ساخته می‌شوند: `09120000001` (MANAGER) و `09120000002` (CASHIER)، هر دو با رمز `TestPass123!`؛
- کد تخفیف `E2E10` فعال و قابل استفادهٔ چندباره است؛
- مشتری `09121111111` جایزهٔ قابل استفاده دارد و آدرس ذخیره‌شده‌اش پاک می‌شود؛
- مشتری تست مسدودسازی `09123333333` آنبلاک می‌شود؛
- شیفت‌های OPEN قبلی بسته می‌شوند و محصولات آزمایشی آپلود تصویر (`e2e-upload-`) حذف می‌شوند.

### 2.5 اجرای سرور، Celery Worker و Celery Beat

ترمینال ۱ – وب:

```bash
python manage.py runserver
```

بررسی سلامت:

```bash
curl http://127.0.0.1:8000/health/
# {"success": true, "data": {"status": "ok"}}
```

ترمینال ۲ – Celery Worker. در ویندوز باید `--pool=solo` بدهید، چون pool پیش‌فرض `prefork` روی ویندوز پایدار نیست:

```bash
celery -A config worker -l info -Q high_priority,default --pool=solo
```

در لینوکس/مک:

```bash
celery -A config worker -l info -Q high_priority,default
```

ترمینال ۳ – Celery Beat (فقط یک نمونه):

```bash
celery -A config beat -l info
```

اگر celery beat را در ویندوز اجرا می‌کنید و خطای دسترسی به فایل زمان‌بندی گرفتید، مطمئن شوید فایل `celerybeat-schedule` در پوشهٔ `backend` قابل نوشتن است (این فایل در همان پوشه ساخته می‌شود). در محیط توسعه می‌توانید با `CELERY_TASK_ALWAYS_EAGER=True` بدون worker کار کنید، اما آن‌گاه taskها داخل پروسهٔ وب اجرا می‌شوند و رفتار تولید شبیه‌سازی نمی‌شود.

بررسی صف‌ها و worker:

```bash
celery -A config inspect ping
celery -A config inspect active_queues
```

### 2.6 اجرای تست‌ها

پیش‌نیاز: PostgreSQL و Redis بالا باشند؛ تست‌ها روی PostgreSQL اجرا می‌شوند.

کل مجموعهٔ بک‌اند:

```bash
pytest
```

تست‌های همزمانی (رقابت روی موجودی/شمارهٔ روزانه/شیفت و پرداخت):

```bash
pytest tests/test_concurrency.py -v
```

تست‌های SSE:

```bash
pytest tests/test_sse.py -v
```

اگر فقط بخشی از تست‌ها را می‌خواهید:

```bash
pytest tests/test_orders.py -v
pytest -k "otp or payment" -v
```

بررسی سلامت پروژه و اسکیمای OpenAPI:

```bash
python manage.py check
python manage.py spectacular --validate --fail-on-warn
```

دستور دوم باید بدون warning و error با کد خروج ۰ تمام شود. اگر لازم شد فایل اسکیمای JSON را دوباره بسازید، از `--format openapi-json` استفاده کنید (بدون این فلگ، خروجی پیش‌فرض YAML است):

```bash
python manage.py spectacular --format openapi-json --file ../openapi.json
```

### 2.7 اجرای تست‌های E2E با Playwright

پوشهٔ E2E در `../e2e` نسبت به `backend` قرار دارد. این suite هم بک‌اند و هم فرانت‌اند را خودش بالا می‌آورد؛ فقط باید PostgreSQL و Redis در دسترس باشند و وابستگی‌ها نصب شده باشند.

```bash
cd ../e2e
npm install
npx playwright install chromium
npx playwright test
```

آنچه `playwright.config.ts` انجام می‌دهد:

- `globalSetup` دستورهای `manage.py migrate --noinput` و `manage.py seed_e2e` را با `DEBUG=true` اجرا می‌کند؛
- بک‌اند را با `python manage.py runserver 127.0.0.1:8000 --noreload` بالا می‌آورد (نه Gunicorn)؛
- فرانت‌اند Nuxt را با `npm run dev -- --host 127.0.0.1 --port 3000` بالا می‌آورد؛
- `CACHE_BACKEND=locmem`، `ZARINPAL_FAKE_GATEWAY=true` و SMS credentials خالی را تنظیم می‌کند تا هیچ درخواست واقعی به زرین‌پال یا sms.ir نرود؛
- فقط پروژهٔ `chromium` و `workers: 1` را اجرا می‌کند.

نکتهٔ ویندوز/لینوکس: فایل `e2e/playwright.config.ts` مسیر پایتون را به‌صورت `venv/Scripts/python.exe` (مخصوص ویندوز) ثابت کرده است. روی لینوکس یا CI باید این مسیر به `venv/bin/python` تغییر کند، وگرنه webServer بک‌اند بالا نمی‌آید. همچنین پوشهٔ `frontend` باید وابستگی‌های npm خودش را نصب کرده باشد.

گزارش HTML پس از اجرا:

```bash
npx playwright show-report
```

---

## 3. راهنمای اجرای کامل روی سرور عملیاتی

این بخش یک سرور تازهٔ Ubuntu 24.04 را فرض می‌کند. مسیر استقرار: `/opt/fastfoody` (ریشهٔ مخزن) و `/opt/fastfoody/backend` (پوشهٔ Django).

### 3.1 پیش‌نیازهای سرور

```bash
sudo apt update
sudo apt install -y python3.12 python3.12-venv python3-pip \
  postgresql-16 redis-server nginx git curl
```

ساخت کاربر سرویس و پوشهٔ استقرار:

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

### 3.2 ساخت دیتابیس و فعال‌سازی Redis

```bash
sudo -u postgres psql <<'SQL'
CREATE USER fastfood WITH PASSWORD 'CHANGE_ME_STRONG_DB_PASSWORD';
CREATE DATABASE fastfood OWNER fastfood;
SQL
```

Redis روی `127.0.0.1:6379` کافی است و نباید به اینترنت باز شود. سه دیتابیس منطقی استفاده می‌شود: `0` برای کش، `1` برای broker سلری و `2` برای نتیجهٔ taskها. بررسی سرویس‌ها:

```bash
sudo systemctl enable --now postgresql redis-server
pg_isready -h 127.0.0.1 -U fastfood -d fastfood
redis-cli ping
# PONG
```

### 3.3 تنظیم `.env` تولید

```bash
sudo -u fastfood cp /opt/fastfoody/backend/.env.example \
  /opt/fastfoody/backend/.env
sudo chmod 600 /opt/fastfoody/backend/.env
sudo -u fastfood nano /opt/fastfoody/backend/.env
```

حداقل مقادیر الزامی:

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
SESSION_COOKIE_SAMESITE=Lax
CSRF_COOKIE_SAMESITE=Lax
```

#### قواعد SameSite و دامنه

پنل مدیریت با session cookie کار می‌کند؛ بنابراین سیاست کوکی باید با نحوهٔ میزبانی فرانت‌اند و API هم‌خوان باشد:

| چیدمان | `SESSION_COOKIE_SAMESITE` | `CSRF_COOKIE_SAMESITE` | فلگ‌های Secure |
| --- | --- | --- | --- |
| `example.com` + `api.example.com` (یک دامنهٔ ثبت‌شده) | `Lax` (پیش‌فرض) | `Lax` (پیش‌فرض) | `True` پشت HTTPS |
| دامنه‌های بی‌ارتباط، مثل `shop.example` + `api.example.net` | `None` | `None` | هر دو باید `True` باشند |

مرورگرها کوکی `SameSite=None` را بدون `Secure` رد می‌کنند. `CORS_ALLOWED_ORIGINS` و `CSRF_TRUSTED_ORIGINS` باید دقیقاً origin فرانت‌اند را داشته باشند (با scheme و بدون مسیر اضافه). چیدمان هم‌دامنه با `Lax` امن‌تر و ساده‌تر است.

### 3.4 اعتبارسنجی پیش از بالا آمدن سرویس

```bash
cd /opt/fastfoody/backend
sudo -u fastfood venv/bin/python manage.py migrate --noinput
sudo -u fastfood venv/bin/python manage.py collectstatic --noinput
sudo -u fastfood venv/bin/python manage.py check
sudo -u fastfood venv/bin/python manage.py check --deploy
sudo -u fastfood venv/bin/python manage.py create_staff <phone> <password> --superuser
```

`check --deploy` باید `System check identified no issues (0 silenced).` چاپ کند. خطاهای سفارشی این پروژه:

| کد | معنی | راه‌حل |
| --- | --- | --- |
| `common.E001` | `SECRET_KEY` خالی است یا شبیه مقدار توسعه (`dev` / `insecure`) است. فقط وقتی `DEBUG=False` باشد بررسی می‌شود. | یک مقدار تصادفی و طولانی در `.env` بگذارید. |
| `common.E002` | `ALLOWED_HOSTS` خالی است یا `*` دارد. فقط وقتی `DEBUG=False` باشد بررسی می‌شود. | دامنهٔ واقعی API را وارد کنید. |
| `common.E003` | `ZARINPAL_MERCHANT_ID` خالی است ولی `ZARINPAL_SANDBOX=False` است. | مرچنت واقعی را تنظیم کنید؛ sandbox فقط برای محیط غیرتولیدی. |
| `common.E004` | `PAYMENT_FRONTEND_RESULT_URL` خالی است یا به `localhost` / `127.0.0.1` اشاره می‌کند. | آدرس HTTPS عمومی صفحهٔ نتیجهٔ پرداخت را بگذارید. |
| `common.E005` | `SMS_IR_API_KEY` یا `SMS_IR_SENDER` خالی است. | هر دو را از پنل sms.ir پر کنید؛ در غیر این صورت OTP با ۵۰۳ شکست می‌خورد. |

`common.E003` تا `common.E005` فقط با `--deploy` اجرا می‌شوند (تگ `deploy=True`) و به `DEBUG` وابسته نیستند. خطاهای امنیتی استاندارد Django هم ممکن است اضافه شوند؛ همه باید صفر شوند.

### 3.5 فایل‌های systemd

#### `fastfood-gunicorn.service`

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

#### `fastfood-celery-worker.service`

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

#### `fastfood-celery-beat.service`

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

فعال‌سازی و شروع:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now fastfood-gunicorn fastfood-celery-worker fastfood-celery-beat
sudo systemctl status fastfood-gunicorn fastfood-celery-worker fastfood-celery-beat
```

`TimeoutStopSec=35` کمی بیشتر از `graceful_timeout=30` در `config/gunicorn.conf.py` است تا هنگام ری‌استارت، اتصال‌های SSE فرصت بستن داشته باشند.

### 3.6 پیکربندی Nginx و HTTPS

فایل `/etc/nginx/sites-available/fastfood`:

```nginx
upstream fastfood_api {
    server 127.0.0.1:8000;
    keepalive 32;
}

server {
    listen 80;
    listen [::]:80;
    server_name api.example.com;

    client_max_body_size 15M;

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

    location /health/ {
        proxy_pass http://fastfood_api;
        access_log off;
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
}
```

نکات این بلوک:

- `client_max_body_size 15M;` برای آپلود تصاویر محصول/CMS است. اگر فایل بزرگ‌تری آپلود می‌کنید، این مقدار را بالاتر ببرید؛ پایین‌تر از سقف واقعی نگذارید.
- بلوک SSE عمداً پیش از `/api/` قرار دارد و `proxy_buffering off` دارد؛ بدون آن، پیام‌ها در Nginx بافر می‌شوند و آشپزخانه/پیگیری سفارش با تأخیر به‌روز می‌شود.
- `proxy_read_timeout 3600s` برای اتصال طولانی SSE است. Gunicorn هر ۱۵ ثانیه یک فریم keepalive می‌فرستد تا اتصال بی‌کار در `timeout=60` بسته نشود؛ با این حال `GUNICORN_THREADS` باید برای تعداد اتصال‌های همزمان کافی باشد.
- `/media/` باید در تولید توسط Nginx سرو شود. در `config/urls.py` مسیرهای media/static فقط وقتی `DEBUG=True` باشد به Django اضافه می‌شوند، پس در تولید مسیر دیگری برای تصاویر وجود ندارد.
- WhiteNoise فایل‌های `/static/` را هم از داخل Django سرو می‌کند؛ بلوک Nginx یک لایهٔ سرعت اختیاری است و به اجرای `collectstatic` نیاز دارد.

فعال‌سازی، TLS و تمدید خودکار:

```bash
sudo ln -s /etc/nginx/sites-available/fastfood /etc/nginx/sites-enabled/fastfood
sudo nginx -t
sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d api.example.com
sudo certbot renew --dry-run
```

Certbot بلوک را برای پورت ۴۴۳ بازنویسی می‌کند و ریدایرکت HTTP به HTTPS اضافه می‌کند. هدر `X-Forwarded-Proto` را در همهٔ locationهای proxy نگه دارید تا `SECURE_PROXY_SSL_HEADER` در Django درست کار کند.

### 3.7 دسترسی فایل‌ها و مالکیت

```bash
cd /opt/fastfoody/backend
sudo -u fastfood venv/bin/python manage.py collectstatic --noinput
sudo chown -R fastfood:www-data staticfiles media
sudo chmod -R 750 staticfiles media
```

- `STATIC_ROOT` برابر `/opt/fastfoody/backend/staticfiles` است.
- `MEDIA_ROOT` برابر `/opt/fastfoody/backend/media` است و تصاویر اصلی و نسخهٔ WebP در آن ذخیره می‌شوند.
- `collectstatic` را در هر انتشار پس از `pip install` اجرا کنید.
- از `media/` همراه دیتابیس بکاپ بگیرید؛ قابل بازسازی نیست.

---

## 4. دستورات مدیریتی و کارهای روزمره

### 4.1 دستورات مدیریتی سفارشی

در حال حاضر مخزن سه دستور مدیریتی سفارشی دارد. همه را از پوشهٔ `backend` و با پایتون همان venv اجرا کنید (در سرور: `venv/bin/python manage.py ...`).

| دستور | آرگومان‌ها | کار |
| --- | --- | --- |
| `create_staff` | `phone`، `password`، `--role {KITCHEN,CASHIER,MANAGER}`، `--name`، `--superuser` | ساخت یا به‌روزرسانی کاربر کارکنان با `is_staff=True`. نقش پیش‌فرض `MANAGER` است. |
| `seed_staging_data` | بدون آرگومان | دادهٔ ایدمپوتنت استیجینگ: تنظیمات رستوران، CMS، کاتالوگ، افزودنی‌ها، کدهای تخفیف، سوپریوزر `09120000000` و مشتری نمونه. |
| `seed_e2e` | بدون آرگومان | اجرای `seed_staging_data` به‌همراه دادهٔ قطعی E2E: کارکنان، کد `E2E10`، جایزه، ساعت کاری ۲۴ ساعته، بستن شیفت‌های باز و پاک‌سازی محصولات آزمایشی. |

نمونه‌ها:

```bash
python manage.py create_staff 09123456789 "Test@1234" --role MANAGER --name "مدیر"
python manage.py create_staff 09123456790 "Test@1234" --role CASHIER --name "صندوقدار"
python manage.py create_staff 09123456791 "Test@1234" --role KITCHEN --name "آشپزخانه"
python manage.py create_staff 09123456789 "Test@1234" --superuser
python manage.py seed_staging_data
python manage.py seed_e2e
```

`create_staff` شماره را نرمال می‌کند و اگر کاربر وجود داشته باشد رمز/نقش/نام/وضعیت را به‌روزرسانی می‌کند؛ برای حذف دسترسی کارکنان باید از API پنل یا shell استفاده کنید (دستور حذف اختصاصی وجود ندارد).

### 4.2 چیت‌شیت کنترل سرویس‌ها

```bash
# وضعیت
sudo systemctl status fastfood-gunicorn
sudo systemctl status fastfood-celery-worker
sudo systemctl status fastfood-celery-beat
sudo systemctl status postgresql
sudo systemctl status redis-server
sudo systemctl status nginx

# شروع / توقف / ری‌استارت
sudo systemctl start fastfood-gunicorn
sudo systemctl stop fastfood-gunicorn
sudo systemctl restart fastfood-gunicorn
sudo systemctl reload fastfood-gunicorn          # سیگنال HUP برای Gunicorn
sudo systemctl restart fastfood-celery-worker
sudo systemctl restart fastfood-celery-beat

# لاگ زنده
sudo journalctl -u fastfood-gunicorn -f
sudo journalctl -u fastfood-celery-worker -f
sudo journalctl -u fastfood-celery-beat -f
sudo journalctl -u fastfood-gunicorn -n 200 --no-pager

# بررسی سلامت
curl -fsS https://api.example.com/health/
sudo systemctl is-active fastfood-gunicorn fastfood-celery-worker fastfood-celery-beat

# Nginx
sudo nginx -t
sudo systemctl reload nginx
sudo tail -f /var/log/nginx/error.log
```

بررسی اتصال Celery به broker (با بارگذاری `.env`):

```bash
sudo -u fastfood bash -c 'cd /opt/fastfoody/backend && set -a && . ./.env && set +a && venv/bin/celery -A config inspect ping'
```

### 4.3 جریان امن انتشار نسخهٔ جدید

```bash
cd /opt/fastfoody
sudo -u fastfood git pull --ff-only
cd backend
sudo -u fastfood venv/bin/pip install -r requirements.txt
sudo -u fastfood venv/bin/python manage.py migrate --noinput
sudo -u fastfood venv/bin/python manage.py collectstatic --noinput
sudo -u fastfood venv/bin/python manage.py check --deploy
sudo systemctl restart fastfood-gunicorn
sudo systemctl restart fastfood-celery-worker
sudo systemctl restart fastfood-celery-beat
sudo systemctl reload nginx
curl -fsS https://api.example.com/health/
```

ترتیب مهم است:

1. ابتدا وابستگی‌ها و مهاجرت‌ها؛
2. سپس `collectstatic` تا فایل‌های جدید قبل از سرو شدن آماده باشند؛
3. بعد ری‌استارت Gunicorn و Celery؛
4. در پایان reload Nginx (بدون قطع اتصال).

پس از انتشار، یک تب پیگیری سفارش فروشگاه و مانیتور آشپزخانه را باز کنید و مطمئن شوید رویدادهای SSE بدون تأخیر می‌رسند. اگر مهاجرت‌ها سنگین‌اند یا تغییر ناسازگار دارند، ابتدا بکاپ بگیرید و در پنجرهٔ تعمیرات منتشر کنید.

### 4.4 بکاپ و بازیابی

#### اسکریپت بکاپ روزانهٔ PostgreSQL

فایل `/usr/local/bin/fastfood-backup.sh`:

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

cron روزانه ساعت ۰۲:۰۰ (با `sudo crontab -e`):

```cron
0 2 * * * /usr/local/bin/fastfood-backup.sh >> /var/log/fastfood-backup.log 2>&1
```

#### بکاپ پوشهٔ media

```bash
STAMP=$(date +%F-%H%M)
sudo tar -czf "/var/backups/fastfood/media-$STAMP.tar.gz" \
  -C /opt/fastfoody/backend media
```

فایل `.env` را هم جداگانه در فضای رمزگذاری‌شده نگه دارید؛ داخل بکاپ دیتابیس نیست.

#### آزمایش بازیابی بدون دست‌زدن به دیتابیس اصلی

این روش امن است و روی یک دیتابیس موقت تست می‌کند:

```bash
sudo -u postgres createdb -O fastfood fastfood_restore_check
gunzip -c /var/backups/fastfood/fastfood-2026-12-06-0200.dump.gz \
  | sudo -u postgres pg_restore -d fastfood_restore_check --no-owner
sudo -u postgres psql -d fastfood_restore_check \
  -c "SELECT count(*) FROM django_migrations;"
sudo -u postgres dropdb fastfood_restore_check
```

بازیابی واقعی (فقط در پنجرهٔ تعمیرات و بعد از بکاپ تازه):

```bash
sudo systemctl stop fastfood-gunicorn fastfood-celery-worker fastfood-celery-beat
gunzip -c /var/backups/fastfood/fastfood-2026-12-06-0200.dump.gz \
  | pg_restore -h 127.0.0.1 -U fastfood -d fastfood --clean --if-exists
sudo -u fastfood venv/bin/python manage.py migrate --noinput
sudo systemctl start fastfood-gunicorn fastfood-celery-worker fastfood-celery-beat
```

پس از بازیابی، `media/` مربوط به همان بازهٔ زمانی را هم برگردانید تا URLهای تصاویر در دیتابیس به فایل‌های موجود اشاره کنند.

---

## 5. عیب‌یابی سریع خطاهای رایج

| علامت | علت | راه‌حل |
| --- | --- | --- |
| `POST /api/v1/storefront/auth/otp/request/` پاسخ `503` با کد `SMS_NOT_CONFIGURED` و پیام «سرویس پیامک پیکربندی نشده است.» | `DEBUG=False` است و `SMS_IR_API_KEY` یا `SMS_IR_SENDER` خالی است. `ensure_sms_configured()` عمداً قبل از ذخیرهٔ OTP خطا می‌دهد تا کد گم نشود. | هر دو کلید را در `.env` پر کنید و `fastfood-gunicorn` را ری‌استارت کنید. با `check --deploy` مطمئن شوید `common.E005` رفع شده است. |
| سفارش پرداخت‌نشده بعد از ۱۵ دقیقه همچنان `PENDING_PAYMENT` است. | `fastfood-celery-beat` اجرا نمی‌شود یا worker در دسترس نیست؛ Beat هر ۶۰ ثانیه task لغو را در صف می‌گذارد و worker باید آن را اجرا کند. | `sudo systemctl status fastfood-celery-beat fastfood-celery-worker`؛ لاگ `journalctl -u fastfood-celery-beat -f` و `journalctl -u fastfood-celery-worker -f`؛ مطمئن شوید فقط یک نمونهٔ Beat اجراست و به Redis وصل است. |
| سفارش پرداخت‌شده اما callback گم شده، در حالت `PENDING` پرداخت می‌ماند. | task بازبینی هر ۳۰۰ ثانیه اجرا نمی‌شود یا پرداخت هنوز از ۳ دقیقه قدیمی‌تر نشده است. | وضعیت Beat و worker را بررسی کنید؛ `apps.payments.services.reverify_pending_payments` باید در صف `default` اجرا شود. |
| مانیتور آشپزخانه یا پیگیری سفارش دیر به‌روز می‌شود، قطع می‌شود یا هیچ رویدادی نمی‌آید. | Nginx برای `/stream/` بافر می‌کند؛ یا Gunicorn با worker class اشتباه/thread کم اجرا شده؛ یا Redis در دسترس نیست. | در Nginx مطمئن شوید بلوک SSE شامل `proxy_buffering off;` و `proxy_read_timeout 3600s;` است و regex دقیقاً `^/api/v1/(storefront/orders/[0-9]+|backoffice/orders/live)/stream/$` است. در Gunicorn مقدار `GUNICORN_WORKER_CLASS=gthread` و `GUNICORN_THREADS` کافی باشد. اتصال Redis را با `redis-cli ping` و لاگ Gunicorn بررسی کنید. کلاینت باید در صورت قطع، دوباره وصل شود (EventSource این کار را خودکار انجام می‌دهد). |
| ورود پنل موفق است اما `POST` یا `PATCH` با `403 CSRF` برمی‌گردد. | origin فرانت‌اند در `CSRF_TRUSTED_ORIGINS` نیست؛ سیاست `SameSite` با چیدمان دامنه نمی‌خواند؛ هدر `X-CSRFToken` ارسال نمی‌شود؛ یا Nginx `X-Forwarded-Proto` را پاس نمی‌دهد. | origin دقیق (با `https://`) را به `CORS_ALLOWED_ORIGINS` و `CSRF_TRUSTED_ORIGINS` اضافه کنید. برای دامنهٔ هم‌خانواده `Lax` و برای دامنه‌های بی‌ارتباط `None` + هر دو فلگ `Secure=True` بگذارید. مطمئن شوید کلاینت `credentials: 'include'` و هدر `X-CSRFToken` را می‌فرستد. بعد از تغییر `.env` سرویس را ری‌استارت کنید. |
| تصاویر محصولات در تولید `404` می‌دهند. | مسیر یا مالکیت `/opt/fastfoody/backend/media/` اشتباه است؛ Nginx بلوک `/media/` را ندارد؛ فایل‌ها با کاربر دیگری ذخیره شده‌اند. | `sudo ls -l /opt/fastfoody/backend/media` و `sudo -u www-data test -r /opt/fastfoody/backend/media/...`. مالکیت را با `sudo chown -R fastfood:www-data media` و دسترسی را با `sudo chmod -R 750 media` درست کنید. `sudo nginx -t` و `sudo tail -f /var/log/nginx/error.log`. توجه: `collectstatic` فقط `/static/` را درست می‌کند، نه `/media/`. |
| `502 Bad Gateway` از Nginx. | Gunicorn بالا نیست، روی پورت دیگری bind شده، یا سرویس کرش کرده است. | `sudo systemctl status fastfood-gunicorn` و `journalctl -u fastfood-gunicorn -n 200 --no-pager`. مقدار `GUNICORN_BIND` باید `127.0.0.1:8000` (همان upstream) باشد. `curl -v http://127.0.0.1:8000/health/` را مستقیم تست کنید. |
| بعد از قطع Redis، OTP یا منو خطای ۵۰۰ می‌دهد و taskها اجرا نمی‌شوند. | در تولید `CACHE_BACKEND=redis` است؛ OTP، throttle و کش‌های کاتالوگ/CMS به Redis وابسته‌اند. broker سلری هم روی Redis است. | `redis-cli ping` و `sudo systemctl status redis-server`. با `sudo systemctl restart redis-server` سرویس را برگردانید. سپس `journalctl -u fastfood-celery-worker -n 100` را ببینید و با `celery -A config inspect ping` اتصال worker را بررسی کنید. کش‌ها خودشان پر می‌شوند؛ شمارهٔ روزانه در نبود Redis به fallback دیتابیس می‌رود و پس از بازگشت Redis شمارنده از نو شروع می‌شود (برخوردها با `IntegrityError` و retry مدیریت می‌شوند). |
| `check --deploy` روی سرور خطا می‌دهد ولی برنامه بالا می‌آید. | `DEBUG` یا کلیدهای محیطی هنوز مقدار توسعه دارند. | خروجی `check --deploy` را بخوانید و کد `common.E00x` را طبق جدول بخش ۳.۴ رفع کنید. برنامه تا رفع این موارد نباید عمومی شود. |
| پس از انتشار، استاتیک‌ها ۴۰۴ می‌شوند. | `collectstatic` اجرا نشده یا `STATIC_ROOT` برای کاربر `fastfood` خواندنی نیست. | `sudo -u fastfood venv/bin/python manage.py collectstatic --noinput` و بررسی `ls -l staticfiles`. مطمئن شوید WhiteNoise مستقیماً بعد از `SecurityMiddleware` در `MIDDLEWARE` است. |

### بررسی سریع وضعیت کل سیستم

```bash
sudo systemctl is-active fastfood-gunicorn fastfood-celery-worker fastfood-celery-beat nginx postgresql redis-server
curl -fsS https://api.example.com/health/
redis-cli ping
pg_isready -h 127.0.0.1 -U fastfood -d fastfood
cd /opt/fastfoody/backend && sudo -u fastfood venv/bin/python manage.py check --deploy
```

اگر هر شش سرویس `active` باشند، health پاسخ `ok` بدهد و `check --deploy` بدون خطا تمام شود، وضعیت پایهٔ سیستم سالم است. برای اطمینان از مسیرهای واقعی کسب‌وکار، یک سفارش آزمایشی ثبت کنید و جریان پرداخت sandbox تا نمایش وضعیت در پیگیری سفارش و مانیتور آشپزخانه را یک‌بار بررسی کنید.
