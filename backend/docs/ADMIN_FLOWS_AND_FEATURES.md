# جریان‌ها و قابلیت‌های پنل مدیریت (Backoffice) — رستوران FastFood

**دامنه سند:** فقط بخش Backoffice (مدیر، صندوق و آشپزخانه) — آدرس پایه: `/api/v1/backoffice/`
**مبنا:** کد پیاده‌سازی‌شده در `config/api_urls_backoffice.py`، `apps/*/apis/backoffice/`، `apps/*/selectors.py`، `apps/*/services.py`، `common/permissions.py`، `common/views.py`، `common/exception_handler.py` و دستورهای مدیریتی
**آخرین به‌روزرسانی:** ۳۰ نوامبر ۲۰۲۶

این سند از روی رفتار واقعی کد نوشته شده است، نه از روی طرح اولیه یا توضیحات OpenAPI. هرجا schema یا برداشت اولیه با کد اختلاف داشته باشد، مبنای این سند کد است. مهم‌ترین اختلاف‌های کشف‌شده:

- پنل مدیریت **فقط Session** می‌پذیرد؛ JWT مشتری در این سطح عمداً رد می‌شود.
- ورود کارمند (`POST /auth/login/`) خودش **CSRF نمی‌خواهد**، اما تقریباً همه نوشتن‌های بعد از ورود CSRF می‌خواهند.
- `IsStaffUser` فقط `is_staff` را بررسی می‌کند؛ `is_active` در زمان ورود و توسط backend جنگو اعمال می‌شود، اما `is_blocked` روی نشست‌های موجود اثر ندارد.
- فیلتر `date_to` در فهرست سفارش‌ها برخلاف توضیح schema، **کل روز را شامل نمی‌شود** و فقط تا نیمه‌شب همان تاریخ است.
- مسیر کانونیکال `/customers/` فقط فهرست مشتریان است؛ جزئیات و یادداشت‌ها همچنان زیر `/crm/customers/` هستند.
- Customer 360 **تاریخچه سفارش** را برنمی‌گرداند و فهرست سفارش‌ها فیلتر `customer_id` ندارد.
- هیچ تفکیک نقشی بین صندوقدار، آشپزخانه و مدیر کل وجود ندارد و همه کارکنان به همه endpointها دسترسی دارند.

---

## فهرست

- [۰. قواعد مشترک پنل مدیریت](#۰-قواعد-مشترک-پنل-مدیریت)
  - [۰.۱ احراز هویت و نشست](#۰۱-احراز-هویت-و-نشست)
  - [۰.۲ CSRF و CORS](#۰۲-csrf-و-cors)
  - [۰.۳ نقش‌ها و سطح دسترسی](#۰۳-نقشها-و-سطح-دسترسی)
  - [۰.۴ محدودیت نرخ](#۰۴-محدودیت-نرخ)
  - [۰.۵ صفحه‌بندی](#۰۵-صفحهبندی)
  - [۰.۶ قالب خطا و کدهای وضعیت](#۰۶-قالب-خطا-و-کدهای-وضعیت)
  - [۰.۷ قراردادهای داده](#۰۷-قراردادهای-داده)
- [۱. ورود و مدیریت حساب کارکنان](#۱-ورود-و-مدیریت-حساب-کارکنان)
- [۲. مانیتور زنده آشپزخانه و عملیات سفارش](#۲-مانیتور-زنده-آشپزخانه-و-عملیات-سفارش)
- [۳. مدیریت مالی و بازپرداخت دستی](#۳-مدیریت-مالی-و-بازپرداخت-دستی)
- [۴. مدیریت منو، محصولات و افزودنی‌ها](#۴-مدیریت-منو-محصولات-و-افزودنیها)
- [۵. باشگاه مشتریان، اشتراک VIP و جوایز](#۵-باشگاه-مشتریان-اشتراک-vip-و-جوایز)
- [۶. مدیریت کدهای تخفیف](#۶-مدیریت-کدهای-تخفیف)
- [۷. تنظیمات رستوران و مدیریت محتوای سایت](#۷-تنظیمات-رستوران-و-مدیریت-محتوای-سایت)
- [۸. داشبورد فروش و گزارش‌گیری](#۸-داشبورد-فروش-و-گزارشگیری)
- [پیوست الف — نقشه کامل endpointها](#پیوست-الف--نقشه-کامل-endpointها)
- [پیوست ب — مشاهدات کد و شکاف‌های مدیریتی](#پیوست-ب--مشاهدات-کد-و-شکافهای-مدیریتی)

---

## ۰. قواعد مشترک پنل مدیریت

### ۰.۱ احراز هویت و نشست

| موضوع | رفتار واقعی |
| --- | --- |
| کلاس پایه | `BackofficeAPIView` در `common/views.py` |
| کلاس احراز هویت | فقط `SessionAuthentication` |
| روش ورود | `POST /api/v1/backoffice/auth/login/` با شماره و رمز عبور |
| نشست | Session سمت سرور جنگو؛ کوکی پیش‌فرض `sessionid` (HttpOnly) |
| JWT | پذیرفته **نمی‌شود**؛ حتی اگر هدر `Authorization: Bearer ...` معتبر باشد، این سطح آن را نادیده می‌گیرد |
| permission | `IsStaffUser`: کاربر باید احراز هویت شده و `is_staff=True` باشد |
| بررسی `is_active` | در سرویس ورود و همچنین در `ModelBackend.get_user`؛ نشست کاربر غیرفعال در درخواست بعدی باطل می‌شود |
| بررسی `is_blocked` | فقط در زمان ورود؛ روی نشست موجود اثر ندارد (جزئیات در پیوست ب) |
| `is_superuser` | در هیچ endpointای بررسی نمی‌شود؛ فقط در پروفایل و دستور `create_staff` معنا دارد |
| عمر نشست | پیش‌فرض جنگو (دو هفته)؛ تنظیم اختصاصی در پروژه دیده نشد. Refresh Token برای پنل وجود ندارد |
| `last_login` | در سرویس ورود به‌صورت صریح به‌روزرسانی می‌شود |

`SessionAuthentication` در DRF برای درخواست‌های ناامن (POST/PUT/PATCH/DELETE) روی نشست احراز‌شده، CSRF را اجباری می‌کند. به همین دلیل حتی با کوکی معتبر، بدون هدر CSRF نوشتن انجام نمی‌شود.

نکته مهم درباره پاسخ به درخواست ناشناس: چون `SessionAuthentication` هدر `WWW-Authenticate` نمی‌فرستد، DRF در عمل به درخواست بدون نشست معمولاً **403** می‌دهد، نه 401. در OpenAPI برای بسیاری از endpointها 401 مستند شده، اما رفتار واقعی مرورگر/کلاینت بدون نشست 403 است. برای ورود ناموفق اما 401 استفاده می‌شود.

### ۰.۲ CSRF و CORS

گردش صحیح:

1. `GET /api/v1/backoffice/auth/csrf/`
   - بدون احراز هویت و بدون throttle.
   - پاسخ: `{"csrf_token": "..."}`
   - کوکی `csrftoken` با `ensure_csrf_cookie` ست می‌شود.
2. `POST /api/v1/backoffice/auth/login/`
   - این endpoint `authentication_classes = []` دارد؛ بنابراین **خودش CSRF نمی‌خواهد**.
   - در پاسخ، دوباره `csrf_token` و پروفایل کاربر برگردانده می‌شود؛ نشست ست می‌شود.
3. از این به بعد برای هر `POST/PUT/PATCH/DELETE`:
   - کوکی `csrftoken` و کوکی `sessionid` باید ارسال شوند.
   - هدر `X-CSRFToken: <csrf_token>` (یا `X-CSRF-Token`) لازم است.
   - اگر از فرم استفاده می‌شود، فیلد `csrfmiddlewaretoken`.
4. `POST /auth/logout/` هم CSRF می‌خواهد.

خطای CSRF از مسیر `SessionAuthentication.enforce_csrf` می‌آید و با envelope استاندارد به‌صورت **403** برگردانده می‌شود؛ کد آن `PERMISSION_DENIED` و `details` معمولاً `{"detail": "CSRF Failed: ..."}` است.

CORS:

- `CORS_ALLOWED_ORIGINS` به‌صورت صریح تنظیم می‌شود (پیش‌فرض `http://127.0.0.1:3000` و `http://localhost:3000`).
- `CORS_ALLOW_CREDENTIALS = True`؛ بنابراین فرانت باید `credentials: "include"` بفرستد.
- به دلیل کوکی و CSRF، استفاده از wildcard برای Origin ممکن نیست.

### ۰.۳ نقش‌ها و سطح دسترسی

در کد فعلی فقط دو حالت وجود دارد:

| حالت | دسترسی |
| --- | --- |
| کاربر ناشناس | هیچ endpointای جز CSRF، ورود و ریشه توضیحی پنل |
| `is_staff=True` | همه endpointهای پنل، بدون تفکیک نقش |
| `is_superuser=True` | همان دسترسی `is_staff`؛ هیچ قدرت اضافه‌ای در API ندارد |

یعنی صندوقدار، آشپز، مدیر مالی و مدیر کل از نظر API یکسان‌اند. هیچ permission سطح شیء (object-level) برای «فقط سفارش خودش»، «فقط بازپرداخت»، «فقط CMS» یا «فقط گزارش» وجود ندارد. این مهم‌ترین شکاف امنیتی/عملیاتی سند است و در پیوست ب با جزئیات آمده است.

### ۰.۴ محدودیت نرخ

| scope | نرخ | روی چه endpointهایی | کلید |
| --- | --- | --- | --- |
| `staff_login` | ۱۰ بار در ساعت | فقط `POST /auth/login/` | شماره خام + IP کلاینت |

نکات دقیق:

- شمارش قبل از اجرای view انجام می‌شود؛ ورود موفق هم از سهمیه کم می‌کند.
- شماره در کلید throttle **نرمال‌سازی نمی‌شود**؛ `+989121234567` و `09121234567` دو سهمیه جدا دارند.
- پاسخ عبور از سهمیه: `429` با کد `THROTTLED`، هدر `Retry-After` و جزئیات شامل ثانیه‌های باقی‌مانده.
- سایر endpointهای پنل throttle اختصاصی ندارند. تنها محدودیت عمومی، محدودیت‌های زیرساخت/وب‌سرور است.

### ۰.۵ صفحه‌بندی

- کلاس پیش‌فرض: `LimitOffsetPagination`
- اندازه صفحه: `PAGE_SIZE = 20`
- پارامترها: `?limit=...&offset=...`
- قالب پاسخ فهرست‌های صفحه‌بندی‌شده:

```json
{
  "count": 42,
  "next": "http://.../orders/?limit=20&offset=20",
  "previous": null,
  "results": []
}
```

- `max_limit` تنظیم نشده است؛ کلاینت می‌تواند `limit` بزرگ بفرستد. این برای فهرست‌های بزرگ ریسک عملکردی دارد.
- فهرست‌های زیر **صفحه‌بندی نمی‌شوند** و آرایه/آبجکت مستقیم برمی‌گردانند:
  - `GET /orders/live/` (آرایه)
  - `GET /crm/customers/<id>/notes/` (آرایه)
  - `GET /customers/<id>/rewards/` (آرایه)
  - `GET /cms/site-sections/` (آبجکت شش‌کلیدی)
  - `GET /cms/media-assets/` (آرایه)
  - `GET /analytics/sales/` (آبجکت)
- بقیه فهرست‌ها (سفارش‌ها، پرداخت‌ها، مشتریان، قالب‌های جایزه، کدهای تخفیف، دسته‌ها، محصولات، افزودنی‌ها) صفحه‌بندی‌شده‌اند.

### ۰.۶ قالب خطا و کدهای وضعیت

همه پاسخ‌های غیر ۲xx یک envelope ثابت دارند:

```json
{
  "success": false,
  "error": {
    "code": "INVALID_ORDER_STATE",
    "message": "سفارش در وضعیت پردازش نیست.",
    "details": { "status": "READY" }
  }
}
```

| وضعیت | منشأ معمول | نمونه کد |
| --- | --- | --- |
| `400` | اعتبارسنجی serializer/DRF | `INVALID` |
| `401` | ورود ناموفق (فقط auth login) | `INVALID_CREDENTIALS` |
| `403` | نبودن staff، CSRF، حساب مسدود/غیرفعال/غیرکارمند در ورود | `PERMISSION_DENIED`، `ACCOUNT_BLOCKED`، `ACCOUNT_INACTIVE`، `NOT_STAFF` |
| `404` | موجود نبودن منبع | `ORDER_NOT_FOUND`، `CUSTOMER_NOT_FOUND`، `PRODUCT_NOT_FOUND` |
| `409` | وضعیت نامعتبر برای عملیات | `INVALID_ORDER_STATE` |
| `422` | قاعده کسب‌وکار | `SLUG_ALREADY_EXISTS`، `CATEGORY_HAS_PRODUCTS`، `SUBSCRIPTION_ALREADY_ISSUED` |
| `429` | throttle | `THROTTLED` |
| `500` | خطای پیش‌بینی‌نشده | `INTERNAL_ERROR` |

- پاسخ موفق envelope ندارد؛ داده مستقیم برگردانده می‌شود.
- `201` برای ساخت، `204` بدون بدنه.
- `details` می‌تواند `null`، آبجکت خطای فیلدها یا لیست باشد.
- خطاهای `django.core.exceptions.ValidationError` (مثلاً تاریخ نامعتبر در فیلتر سفارش) به `422 VALIDATION_ERROR` تبدیل می‌شوند.
- بسیاری از کدهای مستندشده در OpenAPI با واقعیت یکی نیست؛ مثلاً duplicate slug در schema با 409 آمده اما در عمل `422 SLUG_ALREADY_EXISTS` است.

### ۰.۷ قراردادهای داده

- پول: عدد صحیح تومان، بدون اعشار.
- تاریخ/زمان: ISO 8601؛ منطقه زمانی سرور `Asia/Tehran` و `USE_TZ=True`.
- شناسه‌ها: عدد صحیح.
- کش تنظیمات و محتوا: ۱ ساعت؛ تغییرات پس از commit بی‌اعتبار می‌شوند.
- کش کاتالوگ: ۱ ساعت برای منو/گردونه/Upsell و شماره نسل برای جست‌وجو.
- عملیات نوشتن کاتالوگ و CMS در transaction انجام می‌شود و بی‌اعتبارسازی کش با `transaction.on_commit` است.

---

## ۱. ورود و مدیریت حساب کارکنان

### ۱.۱ ساخت و به‌روزرسانی حساب کارمند

`django.contrib.admin` در پروژه نصب نیست. تنها راه رسمی ساخت کارمند، دستور مدیریتی است:

```bash
python manage.py create_staff 09120000000 'YourStrongPassword' --superuser
```

رفتار دقیق دستور:

- `phone` و `password` هر دو الزامی‌اند؛ در غیر این صورت `CommandError`.
- کاربر با `get_or_create(phone=phone)` ساخته یا پیدا می‌شود.
- رمز عبور **هر بار ریست می‌شود**.
- `is_staff=True` و `is_active=True` اجباری ست می‌شوند.
- اگر `--superuser` داده شود، `is_superuser=True` می‌شود.
- اگر کاربر از قبل superuser باشد و دستور بدون `--superuser` اجرا شود، **superuser بودن او برداشته نمی‌شود**.
- `full_name` تغییر نمی‌کند.
- خروجی: `Created staff user: ...` یا `Updated superuser user: ...`.

نکته مهم: دستور شماره را نرمال‌سازی نمی‌کند و فقط `strip()` می‌زند. اگر با `+989120000000` اجرا شود، رکوردی ساخته می‌شود که ورود با نرمال‌سازی `09120000000` آن را پیدا نمی‌کند. همیشه از قالب `09xxxxxxxxx` استفاده کنید.

همچنین این دستور می‌تواند یک **مشتری واقعی** با همان شماره را به کارمند تبدیل کند؛ چون مدل کاربر واحد است. در این حالت سفارش‌ها و آدرس‌های قبلی او در CRM دیده می‌شوند.

### ۱.۲ گردش ورود

```http
GET /api/v1/backoffice/auth/csrf/
```

```json
{ "csrf_token": "abc123..." }
```

```http
POST /api/v1/backoffice/auth/login/
Content-Type: application/json

{
  "phone": "09120000000",
  "password": "YourStrongPassword"
}
```

پاسخ موفق (`200`):

```json
{
  "user": {
    "id": 7,
    "phone": "09120000000",
    "full_name": "مدیر رستوران",
    "is_staff": true,
    "is_superuser": false,
    "date_joined": "2026-11-01T10:00:00+03:30"
  },
  "csrf_token": "newToken..."
}
```

در همین پاسخ کوکی نشست ست می‌شود. سپس:

```http
GET /api/v1/backoffice/auth/me/
Cookie: sessionid=...
```

پاسخ، همان آبجکت `user` است.

خروج:

```http
POST /api/v1/backoffice/auth/logout/
Cookie: sessionid=...
X-CSRFToken: ...
```

پاسخ `204` بدون بدنه؛ نشست پاک می‌شود. بعد از خروج، `GET /auth/me/` دیگر دسترسی نمی‌دهد.

نکات:

- شماره با `normalize_phone` نرمال می‌شود: `+98`، `0098`، `98` دوازده‌رقمی و ۱۰ رقمیِ شروع‌شده با `9` پشتیبانی می‌شوند.
- رمز حداکثر ۱۲۸ کاراکتر.
- `last_login` در سرویس ورود به‌روزرسانی می‌شود، نه توسط سیگنال جنگو.
- نشست فقط برای مرورگری معنا دارد که کوکی را نگه می‌دارد؛ برای کلاینت‌های غیرمرورگری باید کوکی و CSRF را دستی مدیریت کرد.
- هیچ endpointای برای تغییر رمز، فراموشی رمز، لیست کارکنان، تغییر نقش یا غیرفعال‌سازی کارمند وجود ندارد. تنها راه، اجرای دوباره `create_staff` (برای ریست رمز) یا تغییر مستقیم دیتابیس است.

### ۱.۳ خطاهای ورود

ترتیب بررسی در سرویس:

1. نرمال‌سازی شماره
2. یافتن کاربر
3. `is_blocked`
4. `is_active`
5. `is_staff`
6. بررسی رمز

| سناریو | وضعیت | کد | پیام |
| --- | --- | --- | --- |
| شماره غیرخالی با فرمت نامعتبر | `401` | `INVALID_CREDENTIALS` | شماره یا رمز عبور نامعتبر است. |
| شماره وجود ندارد | `401` | `INVALID_CREDENTIALS` | همان |
| رمز اشتباه | `401` | `INVALID_CREDENTIALS` | همان |
| حساب مسدود | `403` | `ACCOUNT_BLOCKED` | حساب کاربری شما مسدود شده است. |
| حساب غیرفعال | `403` | `ACCOUNT_INACTIVE` | حساب کاربری شما فعال نیست. |
| کاربر غیرکارمند | `403` | `NOT_STAFF` | دسترسی فقط برای کارکنان مجاز است. |
| فیلد خالی/حذف‌شده (phone یا password) | `400` | `INVALID` | خطای فیلد |
| بیش از ۱۰ تلاش در ساعت | `429` | `THROTTLED` | تلاش بیش از حد |

نکته امنیتی: بررسی مسدود/غیرفعال/غیرکارمند **قبل از بررسی رمز** انجام می‌شود. بنابراین مهاجم می‌تواند با یک رمز دلخواه بفهمد شماره‌ای کارمند/مسدود/غیرفعال است. رمز اشتباه برای حساب موجود و ناموجود پیام یکسان می‌دهد، اما وضعیت حساب لو می‌رود.

### ۱.۴ چک‌لیست اتصال فرانت‌اند

- [ ] `credentials: "include"` در همه درخواست‌ها.
- [ ] گرفتن CSRF قبل از اولین نوشتن و نگه‌داشتن مقدار آن.
- [ ] ارسال `X-CSRFToken` روی `POST/PUT/PATCH/DELETE` (به‌جز login).
- [ ] عدم ارسال JWT؛ توکن مشتری در این سطح کاربر را احراز نمی‌کند.
- [ ] مدیریت 403 به‌عنوان «نشست/CSRF/دسترسی» و هدایت به صفحه ورود.
- [ ] در production استفاده از HTTPS و کوکی‌های امن (`SESSION_COOKIE_SECURE`، `CSRF_COOKIE_SECURE`).
- [ ] عدم ذخیره رمز یا CSRF در `localStorage` بدون نیاز؛ نشست HttpOnly است.

---

## ۲. مانیتور زنده آشپزخانه و عملیات سفارش

### ۲.۱ چرخه وضعیت سفارش

```
PENDING_PAYMENT ──(پرداخت موفق)──> PROCESSING ──(mark-ready)──> READY ──(mark-completed)──> COMPLETED
       │
       ├──(۱۵ دقیقه بدون پرداخت)──> CANCELED
       └──(لغو مدیر)──> CANCELED
```

- `PROCESSING` یعنی پول دریافت شده و سفارش در آشپزخانه است. سفارش تازه فقط بعد از پرداخت وارد مانیتور می‌شود؛ `PENDING_PAYMENT` در فید زنده نیست.
- `READY` یعنی آماده تحویل/ارسال.
- `COMPLETED` یعنی تحویل شده و آرشیو می‌شود.
- بازگشت از `READY` به `PROCESSING` وجود ندارد.
- لغو، بازگشت‌پذیر نیست؛ برای سفارش پرداخت‌شده، مسیر لغو → انتظار بازپرداخت → بازپرداخت است.

وضعیت پرداخت:

| `payment_status` | معنا |
| --- | --- |
| `UNPAID` | پرداخت نشده |
| `PAID` | پرداخت شده |
| `AWAITING_REFUND` | سفارش لغو شده و منتظر بازپرداخت دستی |
| `REFUNDED` | بازپرداخت ثبت شده |

`daily_number` در لحظه پرداخت و به‌ازای هر روز (تاریخ تهران) اختصاص می‌یابد. شمارنده Redis است و در صورت خطا fallback دیتابیس دارد؛ یکتایی با constraint تضمین می‌شود.

`prep_time_minutes` در ثبت سفارش از بیشترین زمان آماده‌سازی محصولات + بافر تنظیمات محاسبه می‌شود و `expected_ready_at = paid_at + prep_time_minutes`.

### ۲.۲ فید زنده با Polling

```http
GET /api/v1/backoffice/orders/live/
Cookie: sessionid=...
```

- خروجی: آرایه‌ای بدون صفحه‌بندی.
- فقط سفارش‌های `PROCESSING` و `READY`.
- مرتب‌سازی: `expected_ready_at` صعودی، سپس `created_at`.
- همراه با `customer`، `delivery_address`، اقلام و افزودنی‌ها، و یادداشت‌های CRM مشتری از پیش بارگذاری می‌شود (بدون N+1).

فیلدهای مهم هر سفارش:

| فیلد | کاربرد در صندوق/آشپزخانه |
| --- | --- |
| `id` | شناسه داخلی برای اقدامات |
| `daily_number` | شماره روزانه روی رسید |
| `status` | `PROCESSING` یا `READY` |
| `delivery_type` | `PICKUP` یا `DELIVERY` |
| `customer_phone` | تماس با مشتری |
| `delivery_address_snapshot` | آدرس لحظه ثبت |
| `reward_title_snapshot` / `reward_discount_amount` | نمایش جایزه استفاده‌شده |
| `total_amount` | مبلغ نهایی |
| `prep_time_minutes` / `expected_ready_at` | ETA |
| `paid_at` | مبنای ETA |
| `is_printed` / `printed_at` | وضعیت چاپ رسید |
| `notes_to_kitchen` | یادداشت مشتری برای آشپزخانه |
| `cancellation_requested` / `cancellation_request_reason` / `cancellation_requested_at` | درخواست لغو مشتری |
| `items` | اقلام با snapshot نام/قیمت/تعداد، افزودنی‌ها و `is_reward_item` |
| `customer_notes` | یادداشت‌های داخلی CRM، جدیدترین اول |

پیشنهاد عملی: هر ۱۰ تا ۱۵ ثانیه polling کنید و در کنار آن SSE را باز نگه دارید. polling جایگزین مطمئن در قطع Redis است.

### ۲.۳ استریم SSE

```http
GET /api/v1/backoffice/orders/live/stream/
Cookie: sessionid=...
Accept: text/event-stream
```

- احراز هویت: نشست کارمند؛ JWT کار نمی‌کند.
- پاسخ: `StreamingHttpResponse` با `Content-Type: text/event-stream`، `Cache-Control: no-cache` و `X-Accel-Buffering: no`.
- کانال Redis: `fastfood:sse:pos`.
- هر ۱۵ ثانیه فریم `: ping` برای زنده نگه‌داشتن اتصال.
- timeout هر خواندن Pub/Sub: ۱ ثانیه.
- اگر اتصال اولیه Pub/Sub به Redis برقرار نشود: فریم `: error` و پایان استریم. خطای Redis در میانه استریم هم اتصال را قطع می‌کند؛ در هر دو حالت polling جایگزین است.

قالب رویداد:

```
event: order.status_changed
data: {"event_type":"order.status_changed","order_id":501,"daily_number":42,"status":"READY","payment_status":"PAID","expected_ready_at":"2026-11-30T12:50:00+03:30","cancellation_requested":false,"timestamp":"2026-11-30T12:45:00+03:30"}
```

رویدادهای کانال POS:

| event | چه زمانی منتشر می‌شود |
| --- | --- |
| `order.created_or_paid` | بعد از تأیید موفق پرداخت (سفارش وارد آشپزخانه می‌شود) |
| `order.status_changed` | `READY`، `COMPLETED`، لغو مدیر، لغو خودکار |
| `order.prep_time_updated` | تغییر زمان آماده‌سازی توسط مدیر |
| `order.cancellation_requested` | ثبت درخواست لغو توسط مشتری |

نکات مهم برای فرانت:

- استریم **وضعیت فعلی را در ابتدا نمی‌فرستد** و رویدادهای گذشته را بازپخش نمی‌کند. ابتدا `GET /orders/live/` را بگیرید، بعد استریم را باز کنید.
- هیچ `id:`، `retry:` یا `Last-Event-ID` ارسال نمی‌شود؛ برای اتصال مجدد باید منطق دستی/refetch داشته باشید.
- payload رویداد خلاصه است و اقلام را ندارد؛ بعد از هر رویداد، فید زنده یا جزئیات سفارش را دوباره بگیرید.
- `mark-printed` هیچ رویدادی منتشر نمی‌کند؛ تغییر `is_printed` از طریق SSE به کلاینت‌های دیگر نمی‌رسد.
- در قطع Redis، SSE قطع می‌شود؛ polling جایگزین است.
- چون احراز هویت کوکی است، `EventSource` هم‌مبدأ (same-origin) کوکی را می‌فرستد. اگر فرانت روی origin دیگری است، باید `new EventSource(url, { withCredentials: true })` استفاده شود و CORS/CSRF trusted origins درست تنظیم باشد.
- اگر از `fetch` + `ReadableStream` استفاده می‌کنید: `credentials: "include"`، `Accept: text/event-stream` و پارس دستی فریم‌ها. هدر `Authorization` لازم نیست.
- GET استریم CSRF نمی‌خواهد.

### ۲.۴ گردش چاپ رسید حرارتی

رسید از داده‌های `GET /orders/live/` یا `GET /orders/<id>/` ساخته می‌شود. فیلدهای لازم:

- شماره روزانه، زمان پرداخت، نوع تحویل، آدرس/گیرنده/تلفن.
- اقلام: `product_name_snapshot`، `unit_price_snapshot`، `quantity`، `addons_total`، `line_total`، افزودنی‌ها.
- `is_reward_item=true` برای اقلام رایگان جایزه؛ این اقلام با قیمت صفر و نامی شامل «(جایزه اشتراک)» چاپ می‌شوند.
- `subtotal`، `delivery_fee`، `packaging_fee`، `promo_code_snapshot`، `discount_amount`، `reward_title_snapshot`، `reward_discount_amount`، `total_amount`.
- `notes_to_kitchen` (یادداشت مشتری) و `customer_notes` (یادداشت داخلی CRM، جدیدترین اول).
- `cancellation_requested` و دلیل آن، تا آشپزخانه قبل از آماده‌سازی ببیند.

گردش پیشنهادی:

1. سفارش جدید با `is_printed=false` در فید ظاهر می‌شود؛ فرانت آلارم/دیالوگ چاپ را فعال می‌کند.
2. رسید از payload فعلی ساخته و چاپ می‌شود.
3. `POST /api/v1/backoffice/orders/<id>/mark-printed/` فراخوانی می‌شود.
4. سرور `is_printed=true` و `printed_at=now` را ست می‌کند و جزئیات کامل سفارش را برمی‌گرداند.
5. این عملیات idempotent است؛ فراخوانی دوباره 200 و بدون تغییر برمی‌گرداند.
6. هیچ اعلان مشتری، پیامک یا رویداد SSE برای چاپ ارسال نمی‌شود.

محدودیت‌ها:

- endpoint ریست `is_printed` یا شمارنده چاپ مجدد وجود ندارد. اگر رسید پس از علامت‌گذاری گم شود، فرانت باید مستقل از فلگ دوباره چاپ کند.
- تنها رد چاپ، `printed_at` است؛ اینکه چه کسی چاپ کرده ثبت نمی‌شود.
- یادداشت‌های CRM ممکن است حاوی اطلاعات حساس باشند؛ در چاپ آشپزخانه فقط موارد لازم را نمایش دهید.

### ۲.۵ گذارهای دستی سفارش

پیشوند همه: `/api/v1/backoffice/orders/<id>/`

| عملیات | متد و مسیر | پیش‌شرط | اثر |
| --- | --- | --- | --- |
| آماده شد | `POST .../mark-ready/` | وضعیت `PROCESSING` | `READY` + اعلان `ORDER_READY` + پیامک + SSE |
| تحویل شد | `POST .../mark-completed/` | وضعیت `READY` | `COMPLETED` + SSE؛ بدون پیامک/اعلان |
| تغییر زمان | `PATCH .../prep-time/` | `PROCESSING` یا `READY` و `paid_at` موجود | `prep_time_minutes` جدید و `expected_ready_at = paid_at + جدید` + اعلان + پیامک + SSE |
| چاپ شد | `POST .../mark-printed/` | وجود سفارش | `is_printed=true`، `printed_at=now`؛ idempotent |
| لغو | `POST .../cancel/` | نه `CANCELED`/`COMPLETED`، نه `AWAITING_REFUND`/`REFUNDED` | جزئیات در بخش ۲.۶ |
| بازپرداخت | `POST .../refund/` | `payment_status=AWAITING_REFUND` | جزئیات در بخش ۳ |

پاسخ همه این‌ها (به‌جز 204) جزئیات کامل سفارش با `OrderDetailBackofficeSerializer` است.

`prep-time`:

```json
{ "prep_time_minutes": 25 }
```

- حداقل ۱؛ صفر یا منفی در serializer با 400 رد می‌شود.
- هیچ سقف منطقی ندارد؛ می‌توان مقدار بسیار بزرگ یا حتی ETA در گذشته ساخت.
- مبنای محاسبه همیشه `paid_at` است، نه زمان تغییر؛ بنابراین ETA با تغییر به عقب/جلو جابه‌جا می‌شود ولی از «الان» محاسبه نمی‌شود.
- هر تغییر یک پیامک و اعلان می‌فرستد؛ تغییر مکرر می‌تواند مشتری را اسپم کند.
- وضعیت `READY` هم قابل تغییر است؛ یعنی می‌توان ETA سفارش آماده را جلو/عقب برد.

قواعد خطا:

- گذار از وضعیت اشتباه: `409 INVALID_ORDER_STATE` با `details.status`.
- سفارش ناموجود: `404 ORDER_NOT_FOUND`.
- دو کلیک هم‌زمان: به دلیل `select_for_update`، یکی موفق و دیگری 409 می‌شود. Idempotency Key وجود ندارد.

### ۲.۶ لغو سفارش و درخواست لغو مشتری

#### درخواست لغو مشتری

مشتری در Storefront می‌تواند برای سفارش `PAID` و در وضعیت `PROCESSING` یا `READY` درخواست لغو ثبت کند. این درخواست سفارش را لغو نمی‌کند؛ فقط پرچم می‌زند:

- `cancellation_requested=true`
- `cancellation_request_reason`
- `cancellation_requested_at`

در فید زنده و جزئیات سفارش دیده می‌شود. در فهرست عادی سفارش‌ها **دیده نمی‌شود** (فیلد در serializer فهرست نیست). برای صندوق باید از فید زنده یا جزئیات استفاده کرد.

#### لغو توسط مدیر

```http
POST /api/v1/backoffice/orders/<id>/cancel/
Content-Type: application/json
X-CSRFToken: ...

{ "reason": "درخواست مشتری" }
```

`reason` اختیاری است و می‌تواند خالی باشد.

مجوز وضعیت:

- سفارش `CANCELED` یا `COMPLETED` → `409`.
- پرداخت `AWAITING_REFUND` → `409` (قبلاً لغو شده و منتظر بازپرداخت است).
- پرداخت `REFUNDED` → `409`.
- سایر حالات، از جمله `PENDING_PAYMENT` و `PROCESSING`/`READY`، قابل لغو است.

اثر بر اساس وضعیت پرداخت:

| وضعیت پرداخت زمان لغو | نتیجه | سهمیه کد تخفیف | سهمیه جایزه | اعلان مشتری |
| --- | --- | --- | --- | --- |
| `UNPAID` | `status=CANCELED` | آزاد می‌شود (soft-delete usage) | آزاد می‌شود و `uses_count` کم می‌شود | ندارد |
| `PAID` | `status=CANCELED` و `payment_status=AWAITING_REFUND` | **آزاد نمی‌شود** | **آزاد نمی‌شود** | `ORDER_CANCELED` |

در هر دو حالت:

- `canceled_at`، `canceled_by` و `cancellation_reason` ثبت می‌شوند.
- رویداد `order.status_changed` روی کانال POS و کانال همان سفارش منتشر می‌شود.
- پرچم `cancellation_requested` پاک نمی‌شود؛ روی سفارش لغوشده باقی می‌ماند.
- بازپرداخت خودکار انجام نمی‌شود؛ برای سفارش پرداخت‌شده باید مرحله دستی بخش ۳ طی شود.

نکته سیاستی: در لغو سفارش پرداخت‌شده، مصرف کد تخفیف و جایزه برنمی‌گردد. این رفتار در کد عمدی است (پول دریافت شده و استفاده مصرف شده تلقی می‌شود)، اما اگر سیاست کسب‌وکار «بازگرداندن سهمیه در لغو مدیر» باشد، باید تغییر کند.

انقضای خودکار:

- سفارش `PENDING_PAYMENT` که `expires_at` آن گذشته باشد، توسط وظیفه دوره‌ای لغو می‌شود.
- دلیل: `auto: payment timeout`.
- سهمیه کد تخفیف و جایزه آزاد می‌شود.
- رویداد `order.status_changed` منتشر می‌شود.
- این عملیات endpoint پنل ندارد؛ صرفاً برای درک فید و سهمیه‌ها مهم است.

#### شکاف گردش درخواست لغو

هیچ endpointای برای «رد درخواست»، «پاسخ به مشتری» یا «پاک‌کردن پرچم» وجود ندارد. مدیر یا سفارش را لغو می‌کند یا آن را نادیده می‌گیرد. اگر نادیده گرفته شود، مشتری تا زمانی که سفارش `COMPLETED` شود وضعیت «در انتظار بررسی» می‌بیند و بعد از آن «رد/تکمیل‌شده». جزئیات در پیوست ب.

### ۲.۷ جست‌وجو و فیلتر سفارش‌ها

```http
GET /api/v1/backoffice/orders/?status=PROCESSING&payment_status=PAID&delivery_type=DELIVERY&search=1002&date_from=2026-11-01&date_to=2026-11-30&limit=20&offset=0
```

| پارامتر | رفتار |
| --- | --- |
| `status` | فیلتر دقیق روی `Order.Status` |
| `payment_status` | فیلتر دقیق روی `Order.PaymentStatus` |
| `delivery_type` | `PICKUP` یا `DELIVERY` |
| `search` | OR روی `daily_number`، `customer.phone`، `customer.full_name`، `customer.subscription_code` |
| `date_from` | `created_at >= مقدار` |
| `date_to` | `created_at <= مقدار` |
| `limit` / `offset` | صفحه‌بندی |

جزئیات مهم:

- جست‌وجو case-insensitive است. ورودی عددی مثل `1002` کد `VIP-1002` را هم پیدا می‌کند.
- `daily_number__icontains` روی فیلد عددی در PostgreSQL به متن cast می‌شود؛ جست‌وجوی بخشی از شماره کار می‌کند.
- ترتیب: جدیدترین سفارش اول (`-created_at`).
- فیلترهای `status`/`payment_status`/`delivery_type` اعتبارسنجی enum ندارند. مقدار نامعتبر باعث **200 با لیست خالی** می‌شود، نه 400.
- `date_from` و `date_to` به‌صورت رشته خام به ORM داده می‌شوند. تاریخ نامعتبر → `422 VALIDATION_ERROR`.
- **ایراد `date_to`:** وقتی مقدار `2026-11-30` بفرستید، جنگو آن را به `2026-11-30T00:00:00+03:30` تبدیل می‌کند و شرط `created_at <=` فقط تا نیمه‌شب همان روز اعمال می‌شود. بنابراین سفارش‌های روز ۳۰ نوامبر حذف می‌شوند، برخلاف توضیح «Inclusive upper bound».
  - راه‌حل موقت: `date_to=2026-11-30T23:59:59+03:30` بفرستید (پارامتر خام است و DateTimeField آن را می‌پذیرد).
  - یا از بازه تحلیل فروش استفاده کنید که انتهای روز را درست محاسبه می‌کند.
- فیلترهای غایب:
  - `customer_id` وجود ندارد؛ برای دیدن سفارش‌های یک مشتری باید شماره/نام را جست‌وجو کرد.
  - `is_printed`، `cancellation_requested`، `promo_code`، `authority`/`ref_id` و بازه مبلغ وجود ندارد.
- فهرست سفارش‌ها فیلد `cancellation_requested` را برنمی‌گرداند؛ برای صف درخواست‌های لغو از `GET /orders/live/` یا جزئیات استفاده کنید.

### ۲.۸ حالت‌های مرزی عملیات سفارش

| سناریو | رفتار |
| --- | --- |
| سفارش هنوز پرداخت نشده | در فید زنده نیست؛ در فهرست با فیلتر `payment_status=UNPAID` هست |
| لغو سفارش `PENDING_PAYMENT` | مجاز؛ `UNPAID` → `CANCELED` و آزادسازی سهمیه‌ها |
| لغو سفارش `PAID` | `CANCELED` + `AWAITING_REFUND`؛ سهمیه‌ها آزاد نمی‌شوند |
| لغو دوباره | 409 |
| بازپرداخت قبل از لغو | 409 (`AWAITING_REFUND` نیست) |
| `mark-ready` روی `READY` | 409 |
| `mark-completed` روی `PROCESSING` | 409 |
| تغییر ETA روی `COMPLETED` | 409 |
| تغییر ETA روی سفارش بدون `paid_at` | 409 |
| `mark-printed` دوباره | 200 idempotent |
| قطع Redis | SSE قطع؛ polling باید ادامه یابد |
| اتصال SSE بدون نشست | 403 (در عمل) |
| اتصال SSE با JWT | رد؛ نشست لازم است |
| چاپ ناموفق | `is_printed` صفر می‌ماند؛ می‌توان دوباره تلاش کرد |
| کلیک هم‌زمان روی گذار | یکی موفق، دیگری 409 |

---

## ۳. مدیریت مالی و بازپرداخت دستی

### ۳.۱ مشاهده تراکنش‌های هر سفارش

```http
GET /api/v1/backoffice/orders/<order_id>/payments/?limit=20&offset=0
Cookie: sessionid=...
```

پاسخ صفحه‌بندی‌شده با فیلدهای هر تراکنش:

| فیلد | توضیح |
| --- | --- |
| `id` | شناسه پرداخت |
| `order_id` | شناسه سفارش |
| `customer_phone` | شماره مشتری |
| `amount` | مبلغ |
| `status` | `PENDING` / `SUCCEEDED` / `FAILED` / `CANCELED` |
| `authority` | شناسه زرین‌پال |
| `ref_id` | شماره مرجع تراکنش موفق |
| `gateway_response_code` | کد پاسخ درگاه |
| `verified_at` | زمان تأیید |
| `failed_at` | زمان شکست |
| `created_at` | زمان ایجاد |

نکات:

- ترتیب: جدیدترین اول.
- `gateway_response_message` و `canceled_at` در مدل وجود دارند اما در پاسخ API **برگردانده نمی‌شوند**.
- endpoint وجود سفارش را بررسی نمی‌کند. برای شناسه سفارش ناموجود، پاسخ **200 با `count: 0`** است، نه 404 (برخلاف schema).
- selector از `select_related("order__customer")` استفاده نمی‌کند؛ برای هر ردیف چند کوئری اضافه اجرا می‌شود (N+1). با `limit` بزرگ محسوس است.
- بازپرداخت در `Payment` ثبت نمی‌شود؛ تراکنش موفق همچنان `SUCCEEDED` می‌ماند. وضعیت بازپرداخت فقط روی `Order` است.

### ۳.۲ گردش بازپرداخت دستی

پیش‌شرط: سفارش قبلاً لغو شده و `payment_status=AWAITING_REFUND` است. برای رسیدن به این وضعیت:

1. سفارش `PAID` را با `POST /orders/<id>/cancel/` لغو کنید.
2. مبلغ را **خارج از سیستم** (کارت‌به‌کارت یا روش توافقی) به مشتری برگردانید.
3. نتیجه را در پنل ثبت کنید:

```http
POST /api/v1/backoffice/orders/<id>/refund/
Content-Type: application/json
X-CSRFToken: ...

{
  "card_number": "6037991234567890",
  "tracking_code": "123456789"
}
```

پاسخ موفق (`200`): جزئیات کامل سفارش با:

- `payment_status=REFUNDED`
- `refund_card_number`
- `refund_tracking_code`
- `refunded_at`
- `status=CANCELED`

در همان تراکنش:

- اعلان درون‌برنامه‌ای `ORDER_REFUNDED` برای مشتری ساخته می‌شود؛ متن شامل کد پیگیری است.
- پیامک بازپرداخت ارسال نمی‌شود (در کد این عملیات پیامک ندارد).
- رویداد وضعیت (`order.status_changed`) روی کانال POS منتشر نمی‌شود؛ اما اعلان درون‌برنامه‌ای از طریق کانال SSE همان سفارش به مشتری می‌رسد (`notification.created`). برای صندوق، تغییری در فید زنده رخ نمی‌دهد چون سفارش دیگر `CANCELED` است و از فید حذف شده است.
- `refunded_by` در مدل ذخیره می‌شود اما در پاسخ API **نمایش داده نمی‌شود**.

خطاها:

| سناریو | وضعیت | کد |
| --- | --- | --- |
| سفارش ناموجود | 404 | `ORDER_NOT_FOUND` |
| وضعیت پرداخت `AWAITING_REFUND` نیست | 409 | `INVALID_ORDER_STATE` |
| `card_number` یا `tracking_code` خالی | 400 | `INVALID` |
| طول بیش از ۳۲/۶۴ | 400 | `INVALID` |
| ثبت دوباره بازپرداخت | 409 | `INVALID_ORDER_STATE` |

### ۳.۳ سیاست‌ها و شکاف‌های مالی

- **هیچ اتصالی به API بازپرداخت زرین‌پال وجود ندارد.** این endpoint فقط دفتر کل است؛ پول واقعی باید دستی منتقل شود.
- هیچ بررسی‌ای وجود ندارد که مبلغ بازپرداخت با مبلغ سفارش برابر باشد؛ اصلاً فیلد مبلغ ندارد.
- `card_number` و `tracking_code` فقط طول دارند؛ فرمت کارت/شبا/کد پیگیری اعتبارسنجی نمی‌شود.
- امکان بارگذاری رسید، تأیید دوم، یا امضای دیجیتال وجود ندارد.
- بازپرداخت قابل برگشت (reversal) نیست.
- صف اختصاصی «بازپرداخت‌های در انتظار» وجود ندارد؛ می‌توان با `GET /orders/?payment_status=AWAITING_REFUND` فهرست گرفت، اما فیلتر تاریخ/مبلغ/مشتری محدود است.
- خروجی گزارش بازپرداخت، جمع بازپرداخت به تفکیک روز یا تسویه با درگاه وجود ندارد. تحلیل فروش فقط جمع کل را می‌دهد.
- نقش مالی و صندوقدار یکی است؛ هر staff می‌تواند بازپرداخت ثبت کند.

---

## ۴. مدیریت منو، محصولات و افزودنی‌ها

### ۴.۱ دسته‌بندی‌ها (تخت)

```http
GET    /api/v1/backoffice/catalog/categories/?is_active=true&limit=20&offset=0
POST   /api/v1/backoffice/catalog/categories/
GET    /api/v1/backoffice/catalog/categories/<id>/
PATCH  /api/v1/backoffice/catalog/categories/<id>/
DELETE /api/v1/backoffice/catalog/categories/<id>/
POST   /api/v1/backoffice/catalog/categories/<id>/image/
```

فیلدها:

| فیلد | توضیح |
| --- | --- |
| `name` | نام، حداکثر ۱۲۸ |
| `slug` | یکتا بین دسته‌های حذف‌نشده |
| `description` | اختیاری |
| `display_order` | عدد ≥ 0؛ ترتیب صعودی |
| `is_active` | نمایش در فروشگاه |
| `image_url` / `webp_image_url` | خروجی تصویر |

- دسته‌بندی **تخت** است؛ فیلد parent یا زیردسته وجود ندارد.
- `is_active` در فهرست فقط وقتی `"true"` باشد true می‌شود؛ `"1"` یا `"yes"` به false تفسیر می‌شوند. برای فیلتر دقیق از `true`/`false` استفاده کنید.
- حذف دسته وقتی **هر محصول زنده‌ای** در آن باشد (حتی `HIDDEN` یا `OUT_OF_STOCK`) با `422 CATEGORY_HAS_PRODUCTS` رد می‌شود. ابتدا باید محصولات منتقل یا حذف شوند.
- حذف، soft-delete است. پس از حذف، slug طبق constraint فقط بین ردیف‌های زنده یکتاست و می‌تواند دوباره استفاده شود.
- تصویر از endpoint جداگانه multipart آپلود می‌شود؛ در بدنه JSON ساخت/ویرایش دسته فیلد image وجود ندارد.

### ۴.۲ محصولات

```http
GET    /api/v1/backoffice/catalog/products/?category_id=1&status=AVAILABLE&is_main_dish=true&search=pizza
POST   /api/v1/backoffice/catalog/products/
GET    /api/v1/backoffice/catalog/products/<id>/
PATCH  /api/v1/backoffice/catalog/products/<id>/
DELETE /api/v1/backoffice/catalog/products/<id>/
POST   /api/v1/backoffice/catalog/products/<id>/image/
GET    /api/v1/backoffice/catalog/products/<id>/addons/
PUT    /api/v1/backoffice/catalog/products/<id>/addons/
```

فیلدهای نوشتن:

| فیلد | قاعده |
| --- | --- |
| `name` | حداکثر ۲۵۵ |
| `slug` | یکتا بین محصولات حذف‌نشده |
| `category_id` | دسته باید وجود داشته باشد؛ وگرنه 404 |
| `description` | اختیاری |
| `price` | عدد ≥ 0 (تومان) |
| `compare_at_price` | اختیاری؛ اگر مقدار داشته باشد باید **اکیداً بزرگ‌تر** از `price` باشد |
| `status` | `AVAILABLE` / `OUT_OF_STOCK` / `HIDDEN` |
| `is_main_dish` | `true` = غذای اصلی (کاندید گردونه شانس)؛ `false` = پیشنهاد سبد (Upsell) |
| `prep_time_minutes` | عدد ≥ 0 |
| `display_order` | عدد ≥ 0 |
| `addons` | آرایه اختیاری از `{addon_id, min_quantity, max_quantity}` |

معنای وضعیت:

| وضعیت | فروشگاه | سفارش |
| --- | --- | --- |
| `AVAILABLE` | در منو/جست‌وجو/گردونه/Upsell | قابل سفارش |
| `OUT_OF_STOCK` | در منو دیده می‌شود (با وضعیت) | قابل سفارش نیست |
| `HIDDEN` | از منو، جست‌وجو، علاقه‌مندی و جزئیات حذف می‌شود | قابل سفارش نیست |

- محصول `HIDDEN` در جزئیات فروشگاه 404 می‌دهد.
- غیرفعال بودن دسته، همه محصولات آن را از دید فروشگاه پنهان می‌کند، حتی اگر محصول `AVAILABLE` باشد.
- `discount_percent` فقط خواندنی و محاسبه‌شده است.
- `compare_at_price` هم در serializer و هم در سرویس بررسی می‌شود. اگر فقط `price` را بالاتر از compare فعلی ببرید، serializer ممکن است نگیرد اما سرویس `422 INVALID_PRICE` می‌دهد.
- فهرست پنل همه محصولات زنده را برمی‌گرداند، مستقل از وضعیت و فعال بودن دسته.
- جست‌وجوی فهرست روی `name` و `slug` است (icontains).
- `is_main_dish` در فیلتر فقط `"true"` را true می‌کند.
- حذف محصول soft-delete است و لینک‌های افزودنی آن هم soft-delete می‌شوند. تاریخچه سفارش با `PROTECT` و snapshotها حفظ می‌شود؛ حذف فیزیکی رخ نمی‌دهد.
- endpoint بازیابی محصول حذف‌شده وجود ندارد. slug پس از حذف قابل استفاده مجدد است.

### ۴.۳ افزودنی‌های سراسری و لینک محصول

```http
GET    /api/v1/backoffice/catalog/addons/?is_available=true
POST   /api/v1/backoffice/catalog/addons/
GET    /api/v1/backoffice/catalog/addons/<id>/
PATCH  /api/v1/backoffice/catalog/addons/<id>/
DELETE /api/v1/backoffice/catalog/addons/<id>/
```

- `AddOn` سراسری است: `name`، `price`، `is_available`.
- `is_available=false` یعنی افزودنی در همه محصولات پنهان و غیرقابل سفارش می‌شود؛ لازم نیست تک‌تک لینک‌ها را تغییر دهید.
- حذف افزودنی soft-delete است و همه لینک‌های زنده `ProductAddOn` آن soft-delete می‌شوند. تاریخچه سفارش حفظ می‌شود.
- فهرست، همه افزودنی‌های زنده را برمی‌گرداند؛ فیلتر `is_available` فقط `"true"` را true می‌کند.

لینک محصول:

```json
{
  "addons": [
    { "addon_id": 3, "min_quantity": 0, "max_quantity": 2 },
    { "addon_id": 5, "min_quantity": 1, "max_quantity": 1 }
  ]
}
```

- `PUT` کل لینک‌ها را **جایگزین** می‌کند؛ آرایه خالی همه را حذف می‌کند.
- `addon_id` تکراری → `422` با پیام «افزودنی تکراری».
- افزودنی ناموجود → `404 ADDON_NOT_FOUND` با لیست شناسه‌های غایب.
- `min_quantity > max_quantity` → `400`.
- `min_quantity` و `max_quantity` در serializer و constraint دیتابیس بررسی می‌شوند.
- **مهم:** در ثبت سفارش فقط `max_quantity` اعمال می‌شود؛ `min_quantity` هیچ‌جا در اعتبارسنجی checkout استفاده نمی‌شود. یعنی «حداقل تعداد» فقط اطلاعاتی/نمایشی است.

### ۴.۴ تصاویر و WebP

- endpointهای تصویر فقط `multipart/form-data` با فیلد `image` می‌پذیرند.
- حداکثر حجم: **۱۰ مگابایت**؛ بیشتر → 400.
- نوع فایل با `ImageField`/Pillow اعتبارسنجی می‌شود؛ ولی محدودیت ابعاد یا نسبت تصویر وجود ندارد.
- پس از ذخیره فایل اصلی، تبدیل WebP با کیفیت ۸۵ انجام می‌شود.
- تبدیل **best-effort** است: در خطا، فایل اصلی حفظ می‌شود، `webp_image` خالی می‌ماند و فقط warning لاگ می‌شود؛ آپلود با 200/201 موفق برمی‌گردد.
- پاسخ هر دو `image_url` و `webp_image_url` را می‌دهد. فروشگاه در صورت وجود WebP، آن را ترجیح می‌دهد.
- فایل قبلی هنگام جایگزینی حذف نمی‌شود؛ فایل‌های یتیم در storage جمع می‌شوند. endpoint حذف تصویر هم وجود ندارد.

### ۴.۵ کش و بی‌اعتبارسازی کاتالوگ

هر نوشتن در دسته/محصول/افزودنی (پس از commit) این‌ها را پاک می‌کند:

- `CACHE_KEY_MENU` (منوی فروشگاه)
- `CACHE_KEY_LUCKY_WHEEL` (گردونه شانس)
- `CACHE_KEY_UPSELL` (پیشنهاد سبد)
- همه کلیدهای مشتق‌شده `CACHE_KEY_LUCKY_WHEEL:<category-slug>` برای دسته‌های حذف‌نشده
- شماره نسل کش جست‌وجو (`bump_search_cache_version`) تا صفحه‌های فیلتر/مرتب‌سازی/صفحه‌بندی قدیمی نشوند

TTL کش‌ها ۱ ساعت است. در شرایط عادی Redis مشترک باعث می‌شود تغییر بلافاصله دیده شود؛ اما اگر کش در دسترس نباشد یا backend محلی باشد، ممکن است تا TTL قدیمی بماند. ثبت سفارش همیشه وضعیت لحظه‌ای دیتابیس را اعتبارسنجی می‌کند و به کش منو اعتماد نمی‌کند.

### ۴.۶ خطاها و حالت‌های مرزی کاتالوگ

| سناریو | رفتار واقعی |
| --- | --- |
| slug تکراری دسته/محصول | `422 SLUG_ALREADY_EXISTS` (نه 409) |
| حذف دسته دارای محصول | `422 CATEGORY_HAS_PRODUCTS` (نه 409) |
| دسته ناموجود در ساخت محصول | `404 CATEGORY_NOT_FOUND` |
| افزودنی ناموجود در لینک | `404 ADDON_NOT_FOUND` |
| `compare_at_price <= price` هر دو در بدنه | `400 INVALID` |
| همان شرط با PATCH فقط قیمت | `422 INVALID_PRICE` |
| تصویر > 10MB | `400 INVALID` |
| تبدیل WebP ناموفق | موفق؛ بدون WebP |
| حذف محصول | 204؛ soft-delete |
| حذف افزودنی | 204؛ soft-delete |
| حذف دسته | 204؛ soft-delete |
| بازیابی حذف‌شده | وجود ندارد |
| تغییر وضعیت به HIDDEN | از فروشگاه ناپدید می‌شود؛ تاریخچه سفارش می‌ماند |

---

## ۵. باشگاه مشتریان، اشتراک VIP و جوایز

### ۵.۱ فهرست مشتریان و KPIها

مسیر کانونیکال:

```http
GET /api/v1/backoffice/customers/
```

مسیر سازگاری (برای فرانت قدیمی، از schema پنهان است):

```http
GET /api/v1/backoffice/crm/customers/
```

هر دو همان view و فیلترها هستند. پاسخ صفحه‌بندی‌شده با فیلدهای:

| فیلد | معنا |
| --- | --- |
| `id`, `phone`, `full_name` | هویت |
| `is_blocked`, `is_active` | وضعیت |
| `subscription_code`, `subscription_issued_at` | اشتراک VIP |
| `paid_orders_count` | تعداد سفارش‌های غیرحذف‌شده با `PAID` یا `AWAITING_REFUND` |
| `total_spent` | جمع `total_amount` همان سفارش‌ها |
| `avg_orders_per_month` | تعداد سفارش پرداخت‌شده ÷ ماه‌های از اولین پرداخت (حداقل ۱ ماه) |
| `active_rewards_count` | جوایز قابل استفاده در همین لحظه |
| `date_joined`, `created_at` | تاریخ‌ها |

نکات KPI:

- `REFUNDED` در `paid_orders_count` و `total_spent` حساب **نمی‌شود**؛ `AWAITING_REFUND` هنوز حساب می‌شود.
- `avg_orders_per_month` از `first paid_at` یا در نبود آن `date_joined` محاسبه می‌شود؛ حداقل مخرج ۱ ماه است تا اعداد نجومی نشوند.
- `active_rewards_count` هم فعال بودن جایزه، هم فعال بودن قالب، هم پنجره اعتبار و هم باقی‌ماندن سهمیه را بررسی می‌کند.
- AOV در فیلترها از `total_spent / paid_orders_count` محاسبه می‌شود.

### ۵.۲ Customer 360، یادداشت‌ها و ویرایش

```http
GET   /api/v1/backoffice/crm/customers/<id>/
PATCH /api/v1/backoffice/crm/customers/<id>/
GET   /api/v1/backoffice/crm/customers/<id>/notes/
POST  /api/v1/backoffice/crm/customers/<id>/notes/
DELETE /api/v1/backoffice/crm/customers/<id>/notes/<note_id>/
```

پاسخ Customer 360:

- هویت و پرچم‌ها، کد اشتراک، تاریخ عضویت.
- `addresses`: همه آدرس‌ها با `title`، `address_text`، گیرنده، `is_out_of_zone`، `is_default`.
- `notes`: همه یادداشت‌ها با متن، شماره نویسنده، زمان.
- `orders_count`: همه سفارش‌های غیرحذف‌شده.
- `completed_orders_count`: سفارش‌های `COMPLETED`.
- `lifetime_value` و `total_spent`: هر دو جمع سفارش‌های `PAID`/`AWAITING_REFUND`.
- `paid_orders_count`، `avg_orders_per_month`، `active_rewards_count`.
- `last_order_at`: آخرین سفارش غیرحذف‌شده (هر وضعیتی).

**تاریخچه سفارش در پاسخ نیست.** برای دیدن سفارش‌های مشتری:
- فیلتر `customer_id` در `/orders/` وجود ندارد.
- باید با شماره یا نام در `/orders/?search=...` جست‌وجو کرد؛ اگر چند مشتری نام مشابه داشته باشند، نتیجه مخلوط می‌شود.
- این یکی از شکاف‌های مهم CRM است (پیوست ب).

ویرایش مشتری:

```json
{
  "full_name": "نام جدید",
  "is_blocked": true,
  "is_active": false
}
```

- فقط همین سه فیلد قابل ویرایش‌اند. `is_staff` از این مسیر قابل تغییر نیست.
- فیلدهای ناشناخته در serializer نادیده گرفته می‌شوند (خطا نمی‌دهند) و در سرویس هم به‌دلیل فیلتر شدن، اعمال نمی‌شوند.
- هیچ محافظتی برای «خودِ کاربر» یا «آخرین superuser» وجود ندارد؛ کارمند می‌تواند حساب خودش یا همکارش را غیرفعال/مسدود کند.
- تغییرات audit نمی‌شوند.

یادداشت‌ها:

- `POST` بدنه `{ "text": "..." }`؛ متن trim و خالی رد می‌شود.
- نویسنده = کارمند جاری.
- `GET` آرایه‌ای بدون صفحه‌بندی، جدیدترین اول.
- `DELETE` soft-delete می‌کند.
- اگر مشتری وجود نداشته باشد، `GET` یادداشت‌ها **200 با آرایه خالی** می‌دهد (چون وجود مشتری بررسی نمی‌شود)؛ ولی `POST` و `DELETE` 404 می‌دهند. این با schema که برای GET هم 404 مستند کرده اختلاف دارد.

### ۵.۳ کد اشتراک VIP

#### صدور خودکار

- تنظیم `subscription_min_orders` در `RestaurantSettings` (پیش‌فرض ۵).
- مقدار `0` صدور خودکار را غیرفعال می‌کند؛ صدور دستی همچنان کار می‌کند.
- پس از هر پرداخت موفق، اگر مشتری کد نداشته باشد و تعداد سفارش‌های `PAID`/`AWAITING_REFUND` به آستانه برسد، کد صادر می‌شود.
- کدها متوالی‌اند: `VIP-1001`, `VIP-1002`, ... .
- تولید با قفل ردیف `RestaurantSettings(pk=1)` و سپس قفل ردیف مشتری انجام می‌شود؛ پرداخت‌های هم‌زمان کد تکراری نمی‌سازند.
- اعلان `SYSTEM` با متن تبریک و کد ساخته می‌شود.
- اگر مشتری از قبل کد داشته باشد، دوباره صادر نمی‌شود.

#### صدور دستی

```http
POST /api/v1/backoffice/customers/<id>/issue-subscription/
```

- برای هر مشتری بدون کد، حتی مسدود/غیرفعال.
- اگر کد دارد: `422 SUBSCRIPTION_ALREADY_ISSUED` با `details.subscription_code`.
- پاسخ: `CustomerListSerializer` شامل کد و زمان صدور.
- اعلان درون‌برنامه‌ای هم ساخته می‌شود.
- endpoint لغو/ابطال کد اشتراک وجود ندارد. اگر بعد از صدور، سفارش‌ها بازپرداخت شوند، کد باقی می‌ماند.

جست‌وجو:

- در فهرست مشتریان `search=1002` کد `VIP-1002` را پیدا می‌کند.
- در فهرست سفارش‌ها هم `search=1002` سفارش‌های همان مشتری را پیدا می‌کند.

### ۵.۴ فیلترهای بخش‌بندی CRM

همه فیلترها با AND ترکیب می‌شوند. فیلترهای عددی منفی در serializer رد می‌شوند (400).

| فیلتر | رفتار دقیق |
| --- | --- |
| `search` | `phone` یا `full_name` یا `subscription_code`، icontains، trim شده |
| `is_blocked` | دقیق |
| `has_subscription` | `true` = کد ناتهی دارد؛ `false` = کد خالی/Null |
| `min_orders` | `paid_orders_count >=` |
| `max_orders` | `paid_orders_count <=` |
| `min_total_spent` | فقط مشتریان با حداقل یک سفارش پرداخت‌شده و `total_spent >=` |
| `min_avg_orders_per_month` | فقط مشتریان با حداقل یک سفارش و میانگین >= |
| `min_aov` | فقط مشتریان با حداقل یک سفارش و AOV >= |
| `product_id` | خریداران محصول؛ جزئیات پایین |
| `min_product_purchases` | آستانه تعداد سفارش‌های متمایز حاوی محصول؛ پیش‌فرض ۱ |
| `inactive_days` | آخرین پرداخت قبل از `now - days`؛ مشتری بدون پرداخت حذف می‌شود |

جزئیات مهم:

- `paid_orders_count` شامل `PAID` و `AWAITING_REFUND` است؛ `REFUNDED` و `UNPAID` نه.
- `min_total_spent`، `min_aov` و `min_avg_orders_per_month` مشتریان تازه بدون سفارش را حذف می‌کنند، حتی اگر مقدار آستانه صفر باشد.
- `inactive_days=30` یعنی «مشتریانی که قبلاً پرداخت کرده‌اند و ۳۰ روز است پرداخت نکرده‌اند»؛ مشتری هرگز-پرداخت‌نکرده در نتیجه نیست.
- `product_id` تعداد **سفارش‌های متمایز** حاوی محصول را می‌شمارد، نه تعداد واحد محصول. نام `min_product_purchases` گمراه‌کننده است.
- اگر `min_product_purchases` بدون `product_id` بیاید، نادیده گرفته می‌شود.
- سفارش‌های `REFUNDED` در شمارش خرید محصول نیستند؛ `AWAITING_REFUND` هستند.
- `is_active` فیلتر مستقل ندارد؛ فقط `is_blocked`.
- فیلتر `search` آدرس یا یادداشت را جست‌وجو نمی‌کند.

### ۵.۵ قالب‌های جایزه

```http
GET    /api/v1/backoffice/reward-templates/?search=تخفیف&is_active=true
POST   /api/v1/backoffice/reward-templates/
GET    /api/v1/backoffice/reward-templates/<id>/
PATCH  /api/v1/backoffice/reward-templates/<id>/
DELETE /api/v1/backoffice/reward-templates/<id>/
```

فیلدها:

| فیلد | توضیح |
| --- | --- |
| `title` | الزامی |
| `description` | اختیاری |
| `reward_type` | یکی از ۵ نوع |
| `discount_type` | `PERCENTAGE` یا `FIXED`؛ فقط برای `PRODUCT_DISCOUNT` معنا دارد |
| `discount_value` | درصد یا مبلغ |
| `max_discount_amount` | سقف اختیاری |
| `target_product` | محصول هدف برای دو نوع محصولی |
| `free_quantity` | تعداد محصول رایگان |
| `min_order_amount` | حداقل جمع اقلام سبد |
| `default_duration_days` | پیش‌فرض ۳۰؛ حداقل ۱ |
| `default_max_uses` | پیش‌فرض سفارشی؛ Null = نامحدود |
| `is_active` | فعال بودن قالب |

انواع جایزه:

| نوع | رفتار در Checkout |
| --- | --- |
| `FREE_DELIVERY` | فقط `DELIVERY`؛ هزینه ارسال صفر و در `delivery_discount_amount` ثبت می‌شود |
| `PERCENTAGE_DISCOUNT` | درصدی روی `subtotal - promo_discount` با سقف اختیاری |
| `FIXED_DISCOUNT` | مبلغ ثابت، حداکثر تا باقی‌مانده سبد |
| `PRODUCT_DISCOUNT` | درصدی/ثابت روی جمع خط محصول هدف، حداکثر تا همان خط |
| `FREE_PRODUCT` | افزودن خودکار محصول با قیمت صفر و `quantity=free_quantity` |

اعتبارسنجی قالب:

- `title` خالی ممنوع.
- `reward_type` نامعتبر ممنوع.
- `default_duration_days >= 1`.
- `default_max_uses` یا Null یا ≥ ۱.
- `PERCENTAGE_DISCOUNT`: `1 <= discount_value <= 100`.
- `FIXED_DISCOUNT`: `discount_value >= 1`.
- `PRODUCT_DISCOUNT`: `target_product` الزامی؛ درصد ۱..۱۰۰ یا مبلغ ≥ ۱.
- `FREE_PRODUCT`: `target_product` الزامی؛ `free_quantity >= 1`.
- `FREE_DELIVERY`: فیلد تخفیف خاصی لازم ندارد.
- در ساخت قالب، وضعیت/فعال بودن محصول هدف بررسی نمی‌شود؛ فقط وجود آن (و حذف‌نشده بودن). در Checkout اگر محصول رایگان ناموجود/دسته غیرفعال باشد، `422 REWARD_PRODUCT_UNAVAILABLE` می‌دهد.
- `max_discount_amount=0` از نظر مدل مجاز است و سقف صفر ایجاد می‌کند؛ اعتبارسنجی حداقل برای آن وجود ندارد.

حذف قالب:

- soft-delete است.
- تخصیص‌های موجود حذف نمی‌شوند، اما به دلیل حذف قالب دیگر قابل استفاده نیستند.
- endpoint بازیابی وجود ندارد.

### ۵.۶ اعطا، مشاهده و ابطال جایزه

#### اعطا

```http
POST /api/v1/backoffice/rewards/assign/
```

```json
{
  "template_id": 3,
  "customer_ids": [7, 8],
  "duration_days": 30,
  "max_uses": 2,
  "send_sms": false
}
```

یا با فیلتر CRM:

```json
{
  "template_id": 3,
  "filters": { "min_orders": 5, "has_subscription": true },
  "send_sms": true
}
```

قواعد:

- `template_id` الزامی.
- حداقل یکی از `customer_ids` یا `filters` الزامی است؛ اگر هر دو بیایند، `customer_ids` اولویت دارد.
- `filters` فقط کلیدهای همان `CustomerListQuerySerializer` را می‌پذیرد؛ کلید ناشناخته 400.
- `duration_days` اختیاری و ≥ ۱؛ در نبود آن `default_duration_days` قالب.
- `max_uses` اختیاری و ≥ ۱؛ در نبود آن `default_max_uses` قالب. **Null نمی‌تواند «نامحدود» را به‌صورت دستی تحمیل کند؛ Null به پیش‌فرض قالب برمی‌گردد.**
- قالب غیرفعال → `422 REWARD_TEMPLATE_INACTIVE`.
- هیچ مشتری با شرایط → `422 REWARD_NO_CUSTOMERS`.
- `customer_ids` ناموجود بی‌صدا نادیده گرفته می‌شوند؛ اگر همه ناموجود باشند، همان `REWARD_NO_CUSTOMERS`.
- برای هر مشتری یک `CustomerReward` با `valid_from=now` و `valid_until=now+days` ساخته می‌شود.
- برای هر مشتری اعلان `PROMO` با عنوان جایزه و مهلت ساخته می‌شود.
- اگر `send_sms=true` باشد، برای هر مشتری یک وظیفه پیامکی بعد از commit صف می‌شود.
- پاسخ `201`:

```json
{
  "created_count": 2,
  "valid_until": "2026-12-30T12:00:00+03:30"
}
```

محدودیت‌ها:

- عملیات **همگام** است و سقفی برای تعداد مشتریان ندارد. فیلتر گسترده می‌تواند هزاران ردیف و پیامک بسازد و request را طولانی/تایم‌اوت کند.
- هیچ پیش‌نمایش «چند مشتری انتخاب می‌شوند» یا تأیید دو مرحله‌ای وجود ندارد.
- جلوگیری از اعطای تکراری همان قالب به همان مشتری وجود ندارد؛ هر بار ردیف جدید ساخته می‌شود.
- نتیجه به تفکیک مشتری برگردانده نمی‌شود؛ فقط تعداد کل.
- هیچ گزارش/فهرست سراسری «جوایز اعطاشده» وجود ندارد؛ فقط جوایز هر مشتری.

#### مشاهده جوایز مشتری

```http
GET /api/v1/backoffice/customers/<id>/rewards/
```

- همه جوایز، شامل منقضی/مصرف‌شده/غیرفعال.
- بدون صفحه‌بندی.
- اگر مشتری وجود نداشته باشد 404.
- فیلدهای مهم: `template_title`، `reward_type`، `discount_value`، `target_product_name`، `free_quantity`، `min_order_amount`، `valid_from`، `valid_until`، `max_uses`، `uses_count`، `is_active`، `state`، `is_usable`، `assigned_by_phone`.
- `state`: `AVAILABLE` / `NOT_STARTED` / `EXPIRED` / `USED` / `INACTIVE`.
- `is_usable`: فعال بودن جایزه و قالب، حذف‌نشده بودن قالب، داخل پنجره بودن و باقی‌ماندن سهمیه.

#### ابطال

```http
POST /api/v1/backoffice/customer-rewards/<id>/revoke/
```

- `is_active=false` می‌کند.
- idempotent است؛ ابطال دوباره 200 و بدون تغییر.
- ناموجود → 404.
- اعلان مشتری ندارد.
- `revoked_by` / `revoked_at` ثبت نمی‌شود.
- سهمیه مصرف‌شده آزاد نمی‌شود.
- داده‌های `uses_count` و usageهای قبلی باقی می‌مانند.

### ۵.۷ قواعد مصرف جایزه (زمینه برای ساخت قالب)

- جایزه و کد تخفیف هم‌زمان قابل استفاده‌اند.
- `min_order_amount` بر اساس جمع اقلام سبد (بدون آیتم رایگان) است.
- `FREE_DELIVERY` روی `PICKUP` رد می‌شود: `422 REWARD_DELIVERY_ONLY`.
- `PRODUCT_DISCOUNT` نیازمند حضور محصول هدف در سبد است: `422 REWARD_PRODUCT_NOT_IN_CART`.
- `FREE_PRODUCT` نیازمند محصول `AVAILABLE` و دسته فعال است: `422 REWARD_PRODUCT_UNAVAILABLE`.
- هر سفارش موفق یک `CustomerRewardUsage` می‌سازد و `uses_count` را یک واحد بالا می‌برد.
- لغو سفارش **پرداخت‌نشده** usage را soft-delete و `uses_count` را (تا حد صفر) کم می‌کند.
- لغو سفارش **پرداخت‌شده** سهمیه را آزاد نمی‌کند.
- آیتم رایگان با `is_reward_item=true`، `unit_price_snapshot=0` و نامی شامل «(جایزه اشتراک)» در رسید می‌آید.

### ۵.۸ حالت‌های مرزی CRM و جوایز

| سناریو | رفتار |
| --- | --- |
| Customer 360 مشتری ناموجود | 404 |
| یادداشت‌های مشتری ناموجود | 200 با آرایه خالی |
| حذف یادداشت متعلق به مشتری دیگر | 404 |
| صدور VIP برای مشتری دارای کد | 422 |
| صدور VIP برای مشتری مسدود | مجاز |
| جست‌وجوی `1002` | `VIP-1002` را پیدا می‌کند |
| فیلتر `inactive_days` | مشتری بدون پرداخت را حذف می‌کند |
| اعطا با قالب غیرفعال | 422 |
| اعطا با فیلتر بدون نتیجه | 422 |
| اعطای دوباره همان قالب | مجاز؛ ردیف جدید |
| ابطال دوباره جایزه | 200 idempotent |
| جایزه با قالب soft-deleted | `is_usable=false` ولی ممکن است `state=AVAILABLE` باشد |
| حذف قالب دارای تخصیص | soft-delete؛ تخصیص‌ها می‌مانند ولی بی‌استفاده می‌شوند |

---

## ۶. مدیریت کدهای تخفیف

```http
GET    /api/v1/backoffice/promo-codes/?search=SAVE&is_active=true&limit=20&offset=0
POST   /api/v1/backoffice/promo-codes/
GET    /api/v1/backoffice/promo-codes/<id>/
PATCH  /api/v1/backoffice/promo-codes/<id>/
DELETE /api/v1/backoffice/promo-codes/<id>/
```

### ۶.۱ فیلدها

| فیلد | قاعده |
| --- | --- |
| `code` | الزامی؛ trim و uppercase ذخیره می‌شود |
| `discount_type` | `PERCENTAGE` یا `FIXED` |
| `discount_value` | درصد ۱..۱۰۰ یا مبلغ ≥ ۱ |
| `max_discount_amount` | سقف اختیاری برای درصدی |
| `min_order_amount` | حداقل جمع اقلام سبد |
| `valid_from` / `valid_until` | اختیاری؛ اگر هر دو باشند، پایان باید بعد از شروع باشد |
| `max_total_uses` | Null = نامحدود |
| `max_uses_per_customer` | پیش‌فرض ۱ |
| `first_order_only` | فقط اولین سفارش |
| `is_active` | فعال/غیرفعال |
| `usage_count` | فقط خواندنی؛ تعداد usageهای زنده |

### ۶.۲ اعتبارسنجی و رفتار

- کد در سرویس normalize و در `save` دوباره uppercase می‌شود.
- تکرار کد بر اساس `PromoCode.objects` (زنده‌ها) بررسی می‌شود و در صورت برخورد دیتابیس هم `PROMO_CODE_DUPLICATE` برمی‌گردد.
- درصد باید بین ۱ تا ۱۰۰ باشد؛ مقدار ثابت باید بزرگ‌تر از صفر باشد.
- `valid_until <= valid_from` (در صورت وجود هر دو) `422` می‌دهد.
- تاریخ گذشته مجاز است؛ کد منقضی می‌تواند ساخته شود.
- `max_total_uses=0` یا `max_uses_per_customer=0` از نظر serializer/مدل مجاز است و کد را عملاً غیرقابل استفاده می‌کند. اعتبارسنجی cross-field برای این‌ها وجود ندارد.
- `max_total_uses` کوچک‌تر از `max_uses_per_customer` هم رد نمی‌شود.
- `max_discount_amount` فقط برای تخفیف درصدی معنا دارد ولی برای نوع ثابت هم پذیرفته و ذخیره می‌شود.
- `first_order_only` یعنی مشتری هیچ سفارشی با `paid_at` غیرNull نداشته باشد. سفارش‌های بعداً لغوشده یا بازپرداخت‌شده هم «سفارش قبلی» حساب می‌شوند.
- `usage_count` فقط usageهای soft-delete‌نشده را می‌شمارد؛ لغو سفارش پرداخت‌نشده آن را کم می‌کند.
- ویرایش کد روی سفارش‌های قبلی اثر ندارد؛ آن‌ها snapshot کد و مبلغ تخفیف را دارند.

### ۶.۳ حذف و محدودیت‌ها

- حذف soft-delete است؛ رکورد usage باقی می‌ماند.
- فیلد `code` در مدل `unique=True` **غیرشرطی** است؛ بنابراین حتی پس از soft-delete نمی‌توان همان کد را دوباره ساخت. سرویس ابتدا آن را نمی‌بیند و سپس `IntegrityError` را به `PROMO_CODE_DUPLICATE` تبدیل می‌کند.
- حذف کد فعالی که در حال استفاده است، بلافاصله آن را از فروشگاه خارج می‌کند؛ هیچ هشدار یا بررسی استفاده‌ای وجود ندارد.
- فهرست فقط `search` روی code و `is_active` دارد؛ فیلتر تاریخ، نوع تخفیف، سازنده یا بازه مبلغ ندارد.
- صفحه‌بندی استاندارد ۲۰.
- endpoint فهرست usageها، مصرف به تفکیک مشتری/سفارش، تولید انبوه، کمپین، خروجی CSV یا گزارش Redemption وجود ندارد.
- `usage_count` تنها شاخص مصرف است.

---

## ۷. تنظیمات رستوران و مدیریت محتوای سایت

### ۷.۱ تنظیمات تک‌نمونه‌ای رستوران

```http
GET   /api/v1/backoffice/cms/restaurant-settings/
PATCH /api/v1/backoffice/cms/restaurant-settings/
```

فیلدها و پیش‌فرض‌ها:

| فیلد | پیش‌فرض | اثر |
| --- | --- | --- |
| `open_time` | `11:00` | شروع بازه سفارش |
| `close_time` | `01:00` | پایان بازه سفارش |
| `is_temporarily_closed` | `false` | Kill Switch فوری |
| `in_zone_delivery_fee` | `50000` | هزینه ارسال درون‌منطقه |
| `out_zone_delivery_fee` | `100000` | هزینه ارسال برون‌منطقه |
| `min_delivery_order_amount` | `0` | حداقل مبلغ سفارش ارسال |
| `packaging_fee` | `0` | هزینه بسته‌بندی |
| `prep_time_buffer_minutes` | `5` | بافر زمان آماده‌سازی |
| `support_phone` | خالی | شماره پشتیبانی فروشگاه |
| `subscription_min_orders` | `5` | آستانه صدور خودکار VIP؛ صفر = غیرفعال |

قواعد ساعت کاری:

- اگر `open_time < close_time` → بازه همان‌روز (مثل ۰۹:۰۰ تا ۲۲:۰۰).
- اگر `open_time > close_time` → بازه شبانه (مثل ۱۱:۰۰ تا ۰۱:۰۰).
- اگر برابر باشند → **بسته** در نظر گرفته می‌شود و PATCH با 400 رد می‌شود.
- `is_temporarily_closed=true` همیشه برنده است و سفارش‌گیری را می‌بندد.
- محاسبه با ساعت محلی `Asia/Tehran` است.

نکات:

- `PATCH` جزئی است؛ فقط فیلدهای ارسالی تغییر می‌کنند.
- serializer فقط فیلدهای شناخته‌شده را می‌پذیرد؛ فیلد ناشناخته بی‌صدا نادیده گرفته می‌شود.
- تنظیمات در کش ۱ ساعته نگه داشته می‌شود و پس از commit هر تغییر پاک می‌شود. در عمل تغییر بلافاصله روی سفارش‌گیری اثر می‌گذارد، اما اگر کش در دسترس نباشد ممکن است موقتاً قدیمی بماند.
- هیچ تاریخچه/audit برای تغییر ساعت، تعطیلی یا هزینه‌ها وجود ندارد.
- کاهش `subscription_min_orders` بلافاصله کد صادر نمی‌کند؛ صدور در پرداخت بعدی بررسی می‌شود.

### ۷.۲ بخش‌های سایت

```http
GET /api/v1/backoffice/cms/site-sections/
GET /api/v1/backoffice/cms/site-sections/<key>/
PUT /api/v1/backoffice/cms/site-sections/<key>/
```

کلیدهای مجاز (فقط همین شش):

| key | ساختار پیش‌فرض |
| --- | --- |
| `hero` | `title`, `subtitle`, `cta_text`, `cta_link`, `background_image_url` |
| `header` | `logo_url`, `restaurant_name`, `tagline`, `phone`, `social_links` |
| `footer` | `copyright_text`, `address`, `phone`, `working_hours_text`, `social_links` |
| `announcement` | `text`, `is_active`, `link` |
| `lucky_wheel` | `title`, `subtitle`, `is_active` |
| `about_us` | `title`, `body`, `image_url` |

رفتار:

- `GET /site-sections/` یک آبجکت با هر شش کلید برمی‌گرداند؛ بخش‌های ذخیره‌نشده با پیش‌فرض پر می‌شوند. بدون صفحه‌بندی.
- `GET /site-sections/<key>/` فقط `{key, content}`.
- `PUT` کل محتوای آن کلید را با JSON جدید **جایگزین** می‌کند؛ PATCH ندارد.
- `content` باید آبجکت JSON باشد؛ آرایه/رشته 400.
- کلید نامعتبر: GET → 404، PUT → 422 `INVALID_SITE_SECTION_KEY`.
- **هیچ اعتبارسنجی‌ای برای کلیدهای داخلی یا نوع مقادیر وجود ندارد.** می‌توان `hero` را با `{}` یا ساختار دلخواه ذخیره کرد؛ فرانت باید مقاوم باشد.
- کش هر بخش و کش «همه بخش‌ها» پس از commit پاک می‌شود.
- تاریخچه/نسخه‌بندی محتوا وجود ندارد.

### ۷.۳ کتابخانه رسانه

```http
GET    /api/v1/backoffice/cms/media-assets/?kind=banner
POST   /api/v1/backoffice/cms/media-assets/
GET    /api/v1/backoffice/cms/media-assets/<id>/
PATCH  /api/v1/backoffice/cms/media-assets/<id>/
DELETE /api/v1/backoffice/cms/media-assets/<id>/
```

- نوع‌ها: `logo`، `banner`، `gallery`.
- آپلود `multipart/form-data` با فیلد `file` (اجباری)، `kind` (اجباری)، `title` و `alt_text` اختیاری.
- حداکثر ۱۰ مگابایت؛ بیشتر 400.
- WebP با کیفیت ۸۵ به‌صورت best-effort ساخته می‌شود؛ خطا مانع آپلود نیست.
- پاسخ شامل `file`، `webp_file`، `title`، `alt_text`، `kind`، `created_at` است.
- فهرست بدون صفحه‌بندی و جدیدترین اول؛ فیلتر `kind` نامعتبر → آرایه خالی 200 (اعتبارسنجی enum ندارد).
- `PATCH` فقط `title` و `alt_text` را تغییر می‌دهد؛ جایگزینی فایل یا تغییر kind وجود ندارد.
- `DELETE` soft-delete است. برای شناسه ناموجود هم **204** برمی‌گرداند (idempotent) و 404 نمی‌دهد، برخلاف schema.
- حذف دارایی، ارجاع‌های داخل SiteSection را پاک نمی‌کند؛ ممکن است لینک شکسته بماند.
- فایل اصلی/WebP قبلی هنگام حذف از storage پاک نمی‌شود (soft-delete).

---

## ۸. داشبورد فروش و گزارش‌گیری

```http
GET /api/v1/backoffice/analytics/sales/?period=7d
GET /api/v1/backoffice/analytics/sales/?period=custom&date_from=2026-11-01&date_to=2026-11-30
```

پارامترها:

| پارامتر | مقادیر | توضیح |
| --- | --- | --- |
| `period` | `today` / `7d` / `30d` / `custom` | پیش‌فرض `7d` |
| `date_from` | تاریخ ISO | برای `custom` الزامی |
| `date_to` | تاریخ ISO | برای `custom` الزامی |

قواعد بازه:

- `today` = امروز تا امروز.
- `7d` = ۷ روز شامل امروز (۶ روز قبل تا امروز).
- `30d` = ۳۰ روز شامل امروز.
- اگر `period=custom` باشد یا حتی یکی از `date_from`/`date_to` ارسال شود، هر دو تاریخ الزامی‌اند؛ وگرنه `422 INVALID_DATE_RANGE`.
- `date_from > date_to` → 422.
- بازه بر اساس نیمه‌شب تهران و **شامل کل روز پایانی** است (برخلاف فیلتر سفارش).
- `period` نامعتبر → 400 (serializer choice).

### ۸.۱ تعریف KPIها

| فیلد | فرمول دقیق |
| --- | --- |
| `gross_sales` | جمع `total_amount` سفارش‌های `PAID` + `AWAITING_REFUND` + `REFUNDED` در بازه |
| `refunded_count` | تعداد سفارش‌های `REFUNDED` |
| `refunded_amount` | جمع `total_amount` سفارش‌های `REFUNDED` |
| `net_sales` | `gross_sales - refunded_amount` |
| `paid_orders_count` | تعداد سفارش‌های `PAID` + `AWAITING_REFUND` (بدون `REFUNDED`) |
| `average_order_value` | میانگین `total_amount` همان سفارش‌های غیربازپرداخت‌شده |
| `total_delivery_fees` | جمع `delivery_fee` سفارش‌های ثبت‌شده (شامل بازپرداخت‌شده‌ها) |
| `total_packaging_fees` | جمع `packaging_fee` همان مجموعه |
| `total_discounts` | جمع `discount_amount` (فقط تخفیف کد تخفیف) |
| `top_products` | ۱۰ محصول برتر بر اساس تعداد فروش |
| `least_selling_products` | ۵ محصول کم‌فروش بین محصولات `AVAILABLE` |
| `peak_hours` | ۲۴ ردیف ساعتی |
| `daily_trend` | یک ردیف برای هر روز بازه |

### ۸.۲ جزئیات محصولات و زمان

`top_products`:

- از `OrderItem` سفارش‌های غیربازپرداخت‌شده.
- گروه‌بندی بر اساس محصول.
- `quantity = sum(quantity)`.
- `revenue = sum(line_total)`؛ شامل افزودنی‌ها اما **قبل از** تخفیف کل سفارش.
- مرتب‌سازی: تعداد نزولی، سپس نام.
- ۱۰ ردیف اول.

`least_selling_products`:

- فقط محصولات `AVAILABLE` در دسته فعال و حذف‌نشده.
- `quantity_sold` از سفارش‌های غیربازپرداخت‌شده؛ اگر صفر باشد صفر.
- مرتب‌سازی صعودی تعداد، سپس نام.
- ۵ ردیف اول.
- محصولات `HIDDEN` و `OUT_OF_STOCK` در این فهرست نیستند.

`peak_hours`:

- ۲۴ ردیف از ساعت ۰ تا ۲۳ به وقت تهران.
- بر اساس سفارش‌های `PAID` + `AWAITING_REFUND` + `REFUNDED`.
- `order_count` و `revenue` (جمع `total_amount`).
- ساعت‌های بدون سفارش با صفر پر می‌شوند.

`daily_trend`:

- برای هر روز بازه، حتی روزهای بدون سفارش.
- `order_count` شامل سفارش‌های ثبت‌شده (شامل بازپرداخت‌شده).
- `revenue = gross همان روز - refunded همان روز`.
- تاریخ به وقت تهران.

### ۸.۳ نکات تفسیری

- **بازپرداخت به تاریخ ثبت سفارش نسبت داده می‌شود، نه تاریخ بازپرداخت.** اگر سفارش آبان در آذر بازپرداخت شود، در گزارش آبان کم می‌شود و آذر اثری ندارد.
- `gross_sales` سفارش‌های بازپرداخت‌شده را هم شامل می‌شود و بعد `refunded_amount` کم می‌شود؛ `net_sales` درست است، اما `gross` به‌تنهایی «فروش خالص وصول‌شده» نیست.
- `paid_orders_count` و AOV سفارش‌های `REFUNDED` را حذف می‌کنند، ولی `gross_sales` آن‌ها را دارد.
- `AWAITING_REFUND` هنوز در فروش و تعداد سفارش حساب می‌شود، چون پول برگشت نخورده است.
- `total_discounts` فقط `discount_amount` (کد تخفیف) است؛ تخفیف جایزه (`reward_discount_amount`) و تخفیف ارسال جایزه در آن نیست. بنابراین `gross - discounts` با `net` قابل بازسازی نیست.
- `top_products.revenue` جمع خطوط قبل از تخفیف کل سفارش است؛ جمع آن با `net_sales` برابر نیست.
- آیتم رایگان جایزه (`is_reward_item=true`) با `quantity` در تعداد فروش محصولات حساب می‌شود، اما `revenue=0` دارد؛ می‌تواند رتبه محصول را باد کند.
- هیچ گزارش مشتری (LTV، Cohorts، RFM)، گزارش کد تخفیف، گزارش جایزه، گزارش روش پرداخت یا گزارش نقدی وجود ندارد. همه پرداخت‌ها آنلاین زرین‌پال‌اند.
- گزارش کش نمی‌شود و هر درخواست چند کوئری aggregate اجرا می‌کند. بازه custom بسیار بزرگ می‌تواند `daily_trend` بزرگی بسازد؛ سقف تعداد روز وجود ندارد.
- خروجی CSV/Excel یا زمان‌بندی ایمیل گزارش وجود ندارد.

نمونه پاسخ (خلاصه):

```json
{
  "period": "7d",
  "date_from": "2026-11-24",
  "date_to": "2026-11-30",
  "gross_sales": 12500000,
  "refunded_count": 1,
  "refunded_amount": 350000,
  "net_sales": 12150000,
  "paid_orders_count": 84,
  "average_order_value": 145000,
  "total_delivery_fees": 1800000,
  "total_packaging_fees": 250000,
  "total_discounts": 620000,
  "top_products": [
    { "product_id": 10, "product_name": "پیتزا مارگاریتا", "quantity": 120, "revenue": 22800000 }
  ],
  "least_selling_products": [
    { "id": 22, "name": "نوشیدنی ویژه", "quantity_sold": 0 }
  ],
  "peak_hours": [
    { "hour": 0, "order_count": 0, "revenue": 0 },
    { "hour": 13, "order_count": 18, "revenue": 2700000 }
  ],
  "daily_trend": [
    { "date": "2026-11-24", "order_count": 12, "revenue": 1750000 }
  ]
}
```

---

## پیوست الف — نقشه کامل endpointها

همه مسیرها نسبت به پایه `/api/v1/backoffice/` هستند. «Staff» یعنی `SessionAuthentication` + `IsStaffUser`؛ همه نوشتن‌های Staff نیازمند CSRF هستند.

### احراز هویت و ریشه

| متد | مسیر | دسترسی | توضیح | صفحه‌بندی |
| --- | --- | --- | --- | --- |
| GET | `/` | عمومی | پیام placeholder پنل | — |
| GET | `/auth/csrf/` | عمومی | دریافت توکن و ست کوکی CSRF | — |
| POST | `/auth/login/` | عمومی + throttle | ورود با phone/password و ساخت نشست | — |
| POST | `/auth/logout/` | Staff | پاک‌کردن نشست | — |
| GET | `/auth/me/` | Staff | پروفایل کارمند جاری | — |
| GET | `/schema/` | Staff | OpenAPI پنل (خارج از include اصلی) | — |
| GET | `/docs/` | Staff | Swagger UI پنل | — |

### مشتریان و CRM

| متد | مسیر | دسترسی | توضیح | صفحه‌بندی |
| --- | --- | --- | --- | --- |
| GET | `/customers/` | Staff | فهرست کانونیکال مشتریان + فیلترهای CRM | بله |
| GET | `/crm/customers/` | Staff | alias سازگاری فهرست مشتریان (پنهان از schema) | بله |
| GET | `/crm/customers/<id>/` | Staff | Customer 360 | — |
| PATCH | `/crm/customers/<id>/` | Staff | ویرایش نام/مسدود/فعال | — |
| GET | `/crm/customers/<id>/notes/` | Staff | یادداشت‌های مشتری | — |
| POST | `/crm/customers/<id>/notes/` | Staff | افزودن یادداشت | — |
| DELETE | `/crm/customers/<id>/notes/<note_id>/` | Staff | حذف نرم یادداشت | — |
| POST | `/customers/<id>/issue-subscription/` | Staff | صدور دستی کد VIP | — |
| GET | `/customers/<id>/rewards/` | Staff | همه جوایز مشتری | — |

### جوایز

| متد | مسیر | دسترسی | توضیح | صفحه‌بندی |
| --- | --- | --- | --- | --- |
| GET | `/reward-templates/` | Staff | فهرست قالب‌ها | بله |
| POST | `/reward-templates/` | Staff | ساخت قالب | — |
| GET | `/reward-templates/<id>/` | Staff | جزئیات قالب | — |
| PATCH | `/reward-templates/<id>/` | Staff | ویرایش قالب | — |
| DELETE | `/reward-templates/<id>/` | Staff | حذف نرم قالب | — |
| POST | `/rewards/assign/` | Staff | اعطای جایزه به IDs یا فیلتر | — |
| POST | `/customer-rewards/<id>/revoke/` | Staff | ابطال جایزه (idempotent) | — |

### کاتالوگ

| متد | مسیر | دسترسی | توضیح | صفحه‌بندی |
| --- | --- | --- | --- | --- |
| GET | `/catalog/categories/` | Staff | فهرست دسته‌ها | بله |
| POST | `/catalog/categories/` | Staff | ساخت دسته | — |
| GET | `/catalog/categories/<id>/` | Staff | جزئیات دسته | — |
| PATCH | `/catalog/categories/<id>/` | Staff | ویرایش دسته | — |
| DELETE | `/catalog/categories/<id>/` | Staff | حذف نرم دسته | — |
| POST | `/catalog/categories/<id>/image/` | Staff | آپلود/جایگزینی تصویر | — |
| GET | `/catalog/addons/` | Staff | فهرست افزودنی‌ها | بله |
| POST | `/catalog/addons/` | Staff | ساخت افزودنی | — |
| GET | `/catalog/addons/<id>/` | Staff | جزئیات افزودنی | — |
| PATCH | `/catalog/addons/<id>/` | Staff | ویرایش افزودنی | — |
| DELETE | `/catalog/addons/<id>/` | Staff | حذف نرم افزودنی | — |
| GET | `/catalog/products/` | Staff | فهرست محصولات | بله |
| POST | `/catalog/products/` | Staff | ساخت محصول | — |
| GET | `/catalog/products/<id>/` | Staff | جزئیات محصول | — |
| PATCH | `/catalog/products/<id>/` | Staff | ویرایش محصول | — |
| DELETE | `/catalog/products/<id>/` | Staff | حذف نرم محصول | — |
| POST | `/catalog/products/<id>/image/` | Staff | آپلود/جایگزینی تصویر | — |
| GET | `/catalog/products/<id>/addons/` | Staff | محصول + لینک افزودنی‌ها | — |
| PUT | `/catalog/products/<id>/addons/` | Staff | جایگزینی کامل لینک‌ها | — |

### سفارش‌ها، POS و پرداخت‌ها

| متد | مسیر | دسترسی | توضیح | صفحه‌بندی |
| --- | --- | --- | --- | --- |
| GET | `/orders/` | Staff | فهرست سفارش‌ها با فیلتر | بله |
| GET | `/orders/live/` | Staff | فید آشپزخانه | — |
| GET | `/orders/live/stream/` | Staff | SSE کانال POS | — |
| GET | `/orders/<id>/` | Staff | جزئیات کامل سفارش/رسید | — |
| POST | `/orders/<id>/mark-ready/` | Staff | `PROCESSING → READY` | — |
| POST | `/orders/<id>/mark-completed/` | Staff | `READY → COMPLETED` | — |
| POST | `/orders/<id>/mark-printed/` | Staff | ثبت چاپ رسید | — |
| POST | `/orders/<id>/cancel/` | Staff | لغو مدیر | — |
| PATCH | `/orders/<id>/prep-time/` | Staff | تغییر ETA | — |
| POST | `/orders/<id>/refund/` | Staff | ثبت بازپرداخت دستی | — |
| GET | `/orders/<order_id>/payments/` | Staff | تاریخچه تراکنش‌های سفارش | بله |

### کدهای تخفیف

| متد | مسیر | دسترسی | توضیح | صفحه‌بندی |
| --- | --- | --- | --- | --- |
| GET | `/promo-codes/` | Staff | فهرست کدها + usage_count | بله |
| POST | `/promo-codes/` | Staff | ساخت کد | — |
| GET | `/promo-codes/<id>/` | Staff | جزئیات کد | — |
| PATCH | `/promo-codes/<id>/` | Staff | ویرایش کد | — |
| DELETE | `/promo-codes/<id>/` | Staff | حذف نرم کد | — |

### تحلیل فروش

| متد | مسیر | دسترسی | توضیح | صفحه‌بندی |
| --- | --- | --- | --- | --- |
| GET | `/analytics/sales/` | Staff | KPIها، محصولات، ساعات و روند روزانه | — |

### CMS

| متد | مسیر | دسترسی | توضیح | صفحه‌بندی |
| --- | --- | --- | --- | --- |
| GET | `/cms/restaurant-settings/` | Staff | تنظیمات رستوران | — |
| PATCH | `/cms/restaurant-settings/` | Staff | ویرایش تنظیمات | — |
| GET | `/cms/site-sections/` | Staff | نقشه شش بخش سایت | — |
| GET | `/cms/site-sections/<key>/` | Staff | یک بخش | — |
| PUT | `/cms/site-sections/<key>/` | Staff | جایگزینی محتوای بخش | — |
| GET | `/cms/media-assets/` | Staff | فهرست رسانه‌ها | — |
| POST | `/cms/media-assets/` | Staff | آپلود رسانه | — |
| GET | `/cms/media-assets/<id>/` | Staff | جزئیات رسانه | — |
| PATCH | `/cms/media-assets/<id>/` | Staff | ویرایش عنوان/alt | — |
| DELETE | `/cms/media-assets/<id>/` | Staff | حذف نرم رسانه | — |

---

## پیوست ب — مشاهدات کد و شکاف‌های مدیریتی

این بخش فقط رفتارهایی است که در کد تأیید شده و برای تصمیم‌گیری درباره بهبودهای بعدی مهم‌اند. اولویت‌ها پیشنهادی‌اند.

### ب.۱ — نبود تفکیک نقش و اصل حداقل دسترسی (اولویت بالا)

**واقعیت کد:** `IsStaffUser` فقط `is_authenticated` و `is_staff` را بررسی می‌کند. هیچ permission دیگری، گروه، role یا بررسی `is_superuser` در endpointها وجود ندارد. صندوقدار می‌تواند CMS، قیمت‌ها، کد تخفیف، بازپرداخت و تنظیمات رستوران را تغییر دهد.

**اثر:** یک حساب صندوق compromise‌شده کنترل کامل کسب‌وکار را می‌دهد؛ خطای انسانی هم محدود نمی‌شود.

**پیشنهاد:** نقش‌های `CASHIER`/`KITCHEN`/`MANAGER`/`ADMIN` و permission per action؛ حداقل جدا کردن بازپرداخت و تنظیمات مالی از صندوق.

### ب.۲ — نشست کارمند مسدودشده معتبر می‌ماند (اولویت بالا)

**واقعیت کد:** `IsStaffUser` فقط `is_staff` را می‌بیند و `is_blocked` را بررسی نمی‌کند. Django `ModelBackend.get_user` هم `is_blocked` را نمی‌شناسد؛ فقط `is_active` را چک می‌کند. `staff_login` در زمان ورود `is_blocked` را رد می‌کند، اما اگر کارمند بعداً از CRM مسدود شود، نشست موجود تا انقضا/خروج کار می‌کند.

**اثر:** مسدودسازی فوری کارمند عملاً فوری نیست. غیرفعال‌سازی (`is_active=false`) در درخواست بعدی نشست را باطل می‌کند، اما مسدودسازی نه.

**پیشنهاد:** بررسی `not request.user.is_blocked` در `IsStaffUser` یا یک permission اختصاصی؛ همچنین بستن نشست‌های کاربر هنگام مسدودسازی.

### ب.۳ — نبود audit log و ردپای ناقص اقدامات حساس (اولویت بالا)

**واقعیت کد:** فقط چند فیلد پراکنده ذخیره می‌شود: `canceled_by`، `refunded_by`، `printed_at`، نویسنده یادداشت، `assigned_by` جایزه. هیچ جدول audit یا تاریخچه تغییر برای قیمت، موجودی، کد تخفیف، تنظیمات، CMS، مسدودسازی مشتری/کارمند، اعطا/ابطال جایزه یا ورود کارمند وجود ندارد. `refunded_by` حتی در پاسخ API نمایش داده نمی‌شود و `revoked_by` اصلاً وجود ندارد.

**اثر:** پاسخ به «چه کسی این قیمت را عوض کرد؟»، «چه کسی این مشتری را بلاک کرد؟»، «چه کسی این جایزه را ابطال کرد؟» ممکن نیست.

**پیشنهاد:** audit log ساختاریافته با actor، action، target، before/after، IP و timestamp؛ نمایش در جزئیات و امکان فیلتر.

### ب.۴ — چرخه عمر حساب کارکنان ناقص است (اولویت بالا)

**واقعیت کد:** تنها `create_staff` وجود دارد. هیچ endpoint/دستوری برای لیست کارکنان، تغییر نقش، غیرفعال‌سازی، ابطال نشست، تغییر رمز توسط خود کاربر یا بازنشانی رمز بدون ریست کامل نیست. `create_staff` شماره را normalize نمی‌کند، `full_name` را ست نمی‌کند و می‌تواند حساب یک مشتری واقعی را به کارمند تبدیل کند.

**اثر:** offboarding سخت و پرخطاست؛ ممکن است حساب مشتری به‌اشتباه ارتقا یابد.

**پیشنهاد:** مدیریت staff جدا از Customer (یا حداقل نقش و وضعیت صریح)، نرمال‌سازی شماره، دستور `deactivate_staff`، تغییر رمز و فهرست کارکنان.

### ب.۵ — CRM می‌تواند کارکنان را غیرفعال/مسدود کند (اولویت بالا)

**واقعیت کد:** کارکنان همان مدل `Customer` هستند و در `/customers/` دیده می‌شوند. `PATCH /crm/customers/<id>/` فیلدهای `is_blocked` و `is_active` را برای هر مشتری، از جمله خود کارمند یا آخرین superuser، می‌پذیرد. هیچ محافظت self/last-admin وجود ندارد.

**اثر:** یک کارمند می‌تواند خودش یا همکارش را قفل کند؛ حتی امکان قفل‌کردن آخرین مدیر وجود دارد.

**پیشنهاد:** حذف staff از CRM یا محافظت صریح از self/last superuser و ثبت audit.

### ب.۶ — Customer 360 تاریخچه سفارش ندارد و سفارش‌ها فیلتر مشتری ندارند (اولویت بالا)

**واقعیت کد:** `CustomerDetailSerializer` فقط KPI و آدرس/یادداشت برمی‌گرداند؛ فهرست سفارش‌ها را نه. `list_orders_backoffice` پارامتر `customer_id` ندارد و فقط `search` روی شماره/نام/کد اشتراک دارد.

**اثر:** برای دیدن سفارش‌های یک مشتری باید جست‌وجوی متنی زد؛ با نام تکراری یا شماره‌های مشابه، نتیجه مخلوط می‌شود. تجربه Customer 360 ناقص است.

**پیشنهاد:** افزودن `customer_id` به فیلتر سفارش‌ها و/یا `orders` خلاصه در Customer 360 با صفحه‌بندی.

### ب.۷ — `date_to` در فهرست سفارش‌ها کل روز را شامل نمی‌شود (اولویت بالا)

**واقعیت کد:** مقدار `date_to` بدون تبدیل به انتهای روز به `created_at__lte` داده می‌شود. Django تاریخ `YYYY-MM-DD` را نیمه‌شب همان روز تفسیر می‌کند؛ بنابراین سفارش‌های بعد از `00:00` آن روز حذف می‌شوند. توضیح schema «Inclusive upper bound» است.

**اثر:** گزارش/فیلتر روز جاری ناقص است و کاربر فکر می‌کند سفارشی ثبت نشده.

**پیشنهاد:** تبدیل `date_to` به `end + 1 day` با `created_at__lt`، یا استفاده از `date_to` به‌عنوان datetime پایان روز.

### ب.۸ — فیلترهای سفارش اعتبارسنجی و پوشش کافی ندارند (اولویت متوسط)

**واقعیت کد:** `status`، `payment_status` و `delivery_type` رشته خام‌اند؛ مقدار نامعتبر 200 با لیست خالی می‌دهد. فیلتر `customer_id`، `is_printed`، `cancellation_requested`، `promo_code`، `authority/ref_id` و بازه مبلغ وجود ندارد. فهرست سفارش‌ها `cancellation_requested` را هم برنمی‌گرداند.

**اثر:** صندوق نمی‌تواند صف درخواست‌های لغو یا سفارش‌های چاپ‌نشده را مستقیم بگیرد؛ خطای تایپی بی‌صدا نتیجه خالی می‌دهد.

**پیشنهاد:** serializer برای query params، فیلترهای عملیاتی و برگرداندن پرچم لغو در فهرست.

### ب.۹ — تاریخچه پرداخت: 200 برای سفارش ناموجود، N+1 و نبود وضعیت بازپرداخت (اولویت متوسط)

**واقعیت کد:** `GET /orders/<id>/payments/` وجود سفارش را بررسی نمی‌کند؛ شناسه ناموجود 200 با `count: 0` می‌دهد. queryset بدون `select_related("order__customer")` است. `gateway_response_message` و `canceled_at` در پاسخ نیستند. تراکنش بعد از بازپرداخت همچنان `SUCCEEDED` می‌ماند و تاریخچه، بازپرداخت را نشان نمی‌دهد.

**اثر:** خطای کلاینت پنهان می‌شود، با لیست بزرگ کند می‌شود و پشتیبانی مالی تصویر کامل تراکنش را نمی‌بیند.

**پیشنهاد:** بررسی وجود سفارش، select_related، نمایش پیام درگاه و وضعیت بازپرداخت در تاریخچه.

### ب.۱۰ — بازپرداخت فقط دفتر کل است، نه عملیات مالی واقعی (اولویت بالا)

**واقعیت کد:** هیچ فراخوانی API بازپرداخت زرین‌پال وجود ندارد. `record_refund` فقط وضعیت را `REFUNDED` می‌کند و `card_number`/`tracking_code` را ذخیره می‌کند. مبلغ، صحت کارت، تأیید دوم، رسید، reversal و صف اختصاصی وجود ندارد. `refunded_by` ذخیره می‌شود ولی در API دیده نمی‌شود.

**اثر:** ریسک پرداخت دوباره/ثبت اشتباه، عدم تطبیق با درگاه و نبود پاسخگویی.

**پیشنهاد:** اتصال به refund API یا ثبت دستی با تأیید دو مرحله‌ای، مبلغ اجباری، رسید و audit؛ گزارش تسویه.

### ب.۱۱ — گردش درخواست لغو مشتری ناقص است (اولویت متوسط)

**واقعیت کد:** فقط `cancellation_requested` ثبت می‌شود. endpoint رد درخواست، پاسخ به مشتری، یادداشت مدیر یا پاک‌کردن پرچم وجود ندارد. لغو مدیر پرچم را پاک نمی‌کند. اگر مدیر کاری نکند، مشتری تا `COMPLETED` وضعیت «در انتظار بررسی» می‌بیند.

**اثر:** صف کار صندوق مبهم است و مشتری پاسخ روشن نمی‌گیرد.

**پیشنهاد:** actionهای approve/reject با دلیل، پاسخ/اعلان و وضعیت صریح درخواست.

### ب.۱۲ — سیاست سهمیه در لغو پرداخت‌شده (اولویت تصمیم‌گیری)

**واقعیت کد:** لغو سفارش `PAID` سهمیه کد تخفیف و جایزه را آزاد نمی‌کند؛ فقط سفارش `UNPAID` (لغو مدیر یا timeout) آزاد می‌کند. مصرف جایزه در `CustomerRewardUsage` باقی می‌ماند.

**اثر:** مشتری پس از لغو توسط رستوران، کد/جایزه مصرف‌شده را از دست می‌دهد؛ ممکن است ناعادلانه باشد.

**پیشنهاد:** تصمیم صریح کسب‌وکار و در صورت نیاز آزادسازی سهمیه در لغو پرداخت‌شده.

### ب.۱۳ — نبود مدیریت شیفت، صندوق نقدی و تسویه پایان روز (اولویت بالا)

**واقعیت کد:** هیچ مدل/endpoint/گزارشی برای shift، cash drawer، پرداخت نقدی، رسید صندوق، Z-report یا تطبیق پایان روز وجود ندارد. همه پرداخت‌ها آنلاین زرین‌پال هستند و تحلیل فروش فقط aggregate آنلاین است.

**اثر:** برای رستورانی که نقدی یا چند صندوق دارد، عملیات مالی ناقص است.

**پیشنهاد:** مدل Shift، payment method، باز/بستن صندوق، جمع نقدی/آنلاین و گزارش پایان شیفت.

### ب.۱۴ — اختلاف schema با وضعیت‌های واقعی کاتالوگ و CMS (اولویت متوسط)

**واقعیت کد:** duplicate slug و «دسته دارای محصول» در schema با 409 آمده‌اند اما در عمل `422` هستند. `date_to` برخلاف توضیح inclusive است. حذف رسانه ناموجود 204 می‌دهد نه 404. فیلتر `is_active` فقط `"true"` را true می‌کند. `min_quantity` اعمال نمی‌شود. عدم تطابق schema و کد، تست و فرانت را فریب می‌دهد.

**پیشنهاد:** اصلاح schema یا کد و افزودن تست قرارداد برای status codeها.

### ب.۱۵ — `min_quantity` افزودنی در Checkout اعمال نمی‌شود (اولویت متوسط)

**واقعیت کد:** `ProductAddOn.min_quantity` در serializer/DB ذخیره و اعتبارسنجی می‌شود، اما `_price_order_items` فقط `0 <= quantity <= max_quantity` را چک می‌کند. `min_quantity` هیچ‌جا در سفارش استفاده نمی‌شود.

**اثر:** مدیر «حداقل ۲ عدد» تنظیم می‌کند ولی مشتری می‌تواند ۱ عدد سفارش دهد.

**پیشنهاد:** اعمال min در checkout یا حذف فیلد از پنل تا انتظار نادرست ایجاد نشود.

### ب.۱۶ — اعطای جایزه همگام، بدون سقف و بدون پیش‌نمایش (اولویت متوسط)

**واقعیت کد:** `assign_reward_template` همه مشتریان فیلترشده را در یک request می‌سازد، برای هرکدام اعلان و در صورت SMS یک task صف می‌کند. سقف تعداد، صفحه‌بندی، preview، تأیید و جلوگیری از اعطای تکراری ندارد. `customer_ids` ناموجود بی‌صدا حذف می‌شود. `max_uses=null` به پیش‌فرض قالب برمی‌گردد، نه نامحدود.

**اثر:** فیلتر اشتباه می‌تواند هزاران جایزه/پیامک بسازد و request را تایم‌اوت کند.

**پیشنهاد:** preview count، سقف سخت، اجرای async، dedupe اختیاری و گزارش نتیجه per-customer.

### ب.۱۷ — ابطال جایزه فاقد audit/اعلان است و state با is_usable ناسازگار می‌شود (اولویت متوسط)

**واقعیت کد:** `revoke_customer_reward` فقط `is_active=false` می‌کند؛ `revoked_by`/`revoked_at` و اعلان ندارد و usage را آزاد نمی‌کند. `get_reward_state` حذف‌نشده بودن قالب (`template.deleted_at`) را چک نمی‌کند، اما `is_reward_usable` چک می‌کند. بنابراین جایزه با قالب soft-deleted می‌تواند `state=AVAILABLE` ولی `is_usable=false` داشته باشد.

**اثر:** UI متناقض و عدم پاسخگویی درباره ابطال.

**پیشنهاد:** یکسان‌سازی محاسبه state/is_usable، ثبت actor/time و اطلاع‌رسانی.

### ب.۱۸ — کد VIP پس از بازپرداخت باقی می‌ماند و ابطال ندارد (اولویت متوسط)

**واقعیت کد:** آستانه بر اساس `PAID` + `AWAITING_REFUND` است؛ کد پس از صدور حتی اگر سفارش‌ها بعداً `REFUNDED` شوند باقی می‌ماند. endpoint صدور دستی برای مشتری مسدود/غیرفعال هم کار می‌کند. ابطال/بازگرداندن کد وجود ندارد. تولید کد، همه کدها را در پایتون پیمایش می‌کند (با قفل، اما O(n)).

**اثر:** کد VIP ممکن است به مشتری نامناسب یا بازپرداخت‌شده تعلق بگیرد.

**پیشنهاد:** سیاست ابطال/بازارزیابی، بررسی وضعیت مشتری در صدور دستی و تولید seq در دیتابیس.

### ب.۱۹ — کد تخفیف: حذف نرم ولی کد غیرقابل استفاده مجدد (اولویت متوسط)

**واقعیت کد:** `PromoCode.code` unique غیرشرطی است، در حالی که حذف soft است. ساخت دوباره همان کد به `IntegrityError` و `PROMO_CODE_DUPLICATE` می‌خورد. حذف کد فعال بدون هشدار آن را از فروشگاه خارج می‌کند. cross-field validation برای `max_total_uses`/`max_uses_per_customer` و `max_discount_amount` وجود ندارد. `first_order_only` هر سفارش دارای `paid_at` (حتی لغوشده/بازپرداخت‌شده) را «سفارش قبلی» می‌داند.

**اثر:** مدیر نمی‌تواند کد اشتباهی را با همان متن دوباره بسازد؛ محدودیت‌های منطقی ممکن است کد را بی‌اثر کنند.

**پیشنهاد:** unique شرطی روی ردیف‌های زنده، هشدار حذف کد در حال استفاده، اعتبارسنجی cross-field و مستندسازی first_order_only.

### ب.۲۰ — CMS: محتوای بدون schema، حذف idempotent و نبود پاک‌سازی فایل (اولویت متوسط)

**واقعیت کد:** `SiteSection.content` هر آبجکت JSON را می‌پذیرد و هیچ اعتبارسنجی کلید/نوع ندارد. فیلدهای ناشناخته تنظیمات بی‌صدا نادیده گرفته می‌شوند. حذف `MediaAsset` ناموجود 204 می‌دهد. فایل جایگزین/قدیمی پاک نمی‌شود. حذف رسانه، ارجاع‌های SiteSection را اصلاح نمی‌کند.

**اثر:** محتوای خراب، لینک شکسته و storage پر از فایل یتیم.

**پیشنهاد:** JSON Schema برای هر بخش، 404 برای حذف ناموجود، جایگزینی فایل و پاک‌سازی ارجاع‌ها.

### ب.۲۱ — تفسیرپذیری گزارش فروش (اولویت متوسط)

**واقعیت کد:** بازپرداخت به تاریخ `created_at` سفارش نسبت داده می‌شود، نه `refunded_at`. `gross_sales` شامل `REFUNDED` است. `total_discounts` فقط تخفیف کد تخفیف است و جایزه/ارسال را ندارد. آیتم رایگان با quantity در top products می‌آید ولی revenue صفر. AOV و paid count، سفارش‌های refunded را حذف می‌کنند. بازه custom سقف ندارد.

**اثر:** جمع‌ها با هم قابل تطبیق نیستند و گزارش می‌تواند گمراه‌کننده باشد.

**پیشنهاد:** مستندسازی فرمول‌ها در UI، افزودن refund date، تفکیک تخفیف‌ها و سقف بازه.

### ب.۲۲ — نکات امنیتی/قراردادی احراز هویت (اولویت متوسط)

**واقعیت کد:** login خودش CSRF نمی‌خواهد (چون `authentication_classes=[]`)، اما بقیه نوشتن‌ها می‌خواهند. برای درخواست بدون نشست، به دلیل SessionAuthentication معمولاً 403 برمی‌گردد نه 401 مستندشده. throttle ورود با شماره خام + IP است و با تغییر قالب شماره قابل دور زدن است. سایر endpointها throttle ندارند. `max_limit` صفحه‌بندی تنظیم نشده است.

**اثر:** رفتار غیرمنتظره فرانت، امکان brute-force توزیع‌شده با قالب‌های مختلف شماره و ریسک بار روی فهرست‌های بزرگ.

**پیشنهاد:** یکسان‌سازی status codeها/مستندات، throttle بر اساس شماره نرمال‌شده یا حساب، throttle عمومی برای نوشتن‌ها و `max_limit`.

---

### جمع‌بندی اولویت‌های پیشنهادی

1. **امنیت و پاسخگویی:** تفکیک نقش، بررسی `is_blocked` در permission، audit log، محافظت از حساب کارکنان.
2. **یکپارچگی داده و UX صندوق:** اصلاح `date_to`، فیلترهای سفارش، صف درخواست لغو، تاریخچه سفارش مشتری.
3. **مالی:** اتصال/تأیید بازپرداخت، صف بازپرداخت، شیفت و صندوق.
4. **مقیاس‌پذیری:** اجرای async اعطای جایزه، سقف صفحه‌بندی، حذف N+1 تاریخچه پرداخت.
5. **صحت گزارش:** تفکیک تخفیف‌ها، تاریخ بازپرداخت و مستندسازی فرمول‌ها.
