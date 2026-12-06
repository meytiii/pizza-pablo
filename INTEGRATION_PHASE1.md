# Phase 1 — Discovery Inventory

Scope: connect `frontend/` (Nuxt 4, fully mocked) to `backend/` (Django + DRF).
Backend code was **not** modified. Nothing in `frontend/app` was changed in this phase.

---

## 1. OpenAPI schema

| Item | Value |
|---|---|
| Generator | `drf_spectacular` (same code path that serves the URLs) |
| Command | `python manage.py spectacular --format openapi-json --file openapi.json --validate` |
| Validation | `--validate` passed with no warnings |
| Size | 98 paths / **131 operations** / 174 component schemas |

Exported into the repo (versioned, diffable):

| File | Contents | Generated with |
|---|---|---|
| `openapi.json` | both areas combined | default urlconf |
| `openapi.storefront.json` | storefront only | `--urlconf config.api_urls_storefront_schema` |
| `openapi.backoffice.json` | backoffice only | `--urlconf config.api_urls_backoffice_schema` |

### URLs and authentication

| URL | Auth | Source |
|---|---|---|
| `/api/schema/` | **public** | `config/urls.py:24` |
| `/api/docs/` (Swagger UI) | **public** | `config/urls.py:25` |
| `/api/v1/storefront/schema/` · `/docs/` | **public** | `config/urls.py:32` |
| `/api/v1/backoffice/schema/` · `/docs/` | **staff session required** (`IsStaffUser` + `SessionAuthentication`) | `config/urls.py:42` |

**How I obtained it — honest note:** I did not fetch a URL. No backend was running, and Docker's
daemon is not up in this environment, so I could not start Postgres/Redis and boot `runserver`
(it hangs at startup without infra). I generated the schema from source with the CLI, which calls
the exact same `SpectacularAPIView` generator that backs the URLs above. When the stack is up, the
identical document is at `http://127.0.0.1:8000/api/schema/` (no auth) and
`http://127.0.0.1:8000/api/v1/backoffice/schema/` (staff session).

---

## 2. Mock data sources

There is **no** `if (isMock)` branch, no MSW, no json-server, no `$fetch`/axios anywhere. The mock
layer is unconditional and is the only data source.

### 2.1 Centralized fixtures / fake database

| File | Lines | Role |
|---|---|---|
| `frontend/app/services/mockSeed.ts` | 1543 | Initial fixture DB: products, categories, orders, customers, staff, promos, rewards, expenses, shifts, audit logs, CMS sections, settings |
| `frontend/app/services/mockDatabase.ts` | 321 | localStorage-backed DB (`pizza_pablo_mock_db_v1`), auth session (`pizza_pablo_mock_auth_v1`), `MockApiError`, `delayMock`, `resetMockEnvironment` |

### 2.2 Fake API service

| File | Lines | Role |
|---|---|---|
| `frontend/app/services/api.ts` | 5949 | `storefrontApi` (line 1817, 39 methods) + `backofficeApi` (line 3145, 76 methods). Every method `await delayMock(...)` then reads/writes the fixture DB. |
| `frontend/app/services/searchEngine.ts` | 285 | Client-side Persian search/fuzzy/did-you-mean, used by `api.ts` for `getProducts` and `getSuggestions` |

### 2.3 Inline hardcoded domain data

Real domain data that must come from the API:

| File:line | Content |
|---|---|
| `app/stores/cms.ts:21,25,29,33,37,45` | Fee/rule fallbacks: in-zone 50 000, out-zone 100 000, min delivery 0, packaging 0, prep buffer 5, subscription min 5; `isOpen ?? true` (`:17`) |
| `app/components/HeroSection.vue:122-127` | Hardcoded promoted product «اسموکی برگر ویژه» |
| `app/components/HeroSection.vue:79-95` | Stats: 100 %, 25 min, 4.9/5 |
| `app/components/ReservationSection.vue:32-49,80,90,100` | Party sizes, time slots, **fake `setTimeout(800)` submit with no API**, address, phone, hours |
| `app/components/TestimonialsSection.vue:5-33,51` | 3 reviews + «۳٬۵۰۰ مشتری» claim |
| `app/pages/checkout.vue:557` | Pickup address fallback (duplicates CMS address) |
| `app/components/CartDrawer.vue:54,56` | `prep_time_minutes ?? 10`, `status ?? 'AVAILABLE'` fallbacks |
| `app/pages/backoffice/cms.vue:36-47` | `settingsForm` initial values (real fees, phone, hours) rendered until fetch resolves |
| `app/pages/backoffice/login.vue:30-31` | Demo staff phone `09123456789` / password `Test@1234`, rendered in the UI at `:92-96` |
| `app/components/AuthModal.vue:197` | Demo customer phone `09120000000` shown as a hint |
| `app/pages/payment/gateway.vue:43,73` | Gateway title and merchant name |

Decorative/marketing copy (not a data gap): hero phrases, nav links, section headings, 404 game
constants, enum→label dictionaries. `HeroSection.vue`, `ReservationSection.vue` and
`TestimonialsSection.vue` are **orphaned** — not imported by any page.

### 2.4 Env flags / interceptors

None. Zero hits for `useRuntimeConfig`, `process.env`, `import.meta.env`, `isMock`, `VITE_`, feature
flags. `nuxt.config.ts` has no `runtimeConfig` and there is no `.env` file. There is nothing to
toggle off — the mock layer has to be replaced, not disabled.

### 2.5 Direct imports of the mock layer (bypassing `api.ts`)

| File:line | Import |
|---|---|
| `app/stores/auth.ts:3` | `readMockAuthSession` |
| `app/stores/backoffice.ts:3` | `readMockAuthSession` |
| `app/components/backoffice/BackofficeShell.vue:21` | `resetMockEnvironment` (demo-reset button) |
| `app/pages/account.vue:24` | `MockApiError` |
| `app/pages/payment/result.vue:6` | `MockApiError` |

### 2.6 Client-side persistence

| Key | Where |
|---|---|
| `pizza_pablo_mock_db_v1` | `mockDatabase.ts:4` — entire fixture DB |
| `pizza_pablo_mock_auth_v1` | `mockDatabase.ts:5` — customer/staff ids, JWT strings, CSRF string, pending OTPs |
| `pizza_pablo_cart_v1` | `stores/cart.ts:14` — cart items (legitimate client state, stays) |

`BroadcastChannel('pizza_pablo_order_events')` (`api.ts:174`) stands in for the backend's SSE stream.

---

## 3. Screen → mock source → endpoint mapping

All paths are under `/api/v1/`. **Every endpoint below exists in `openapi.json`.**

### 3.1 Storefront

| Screen | Route file | Mock methods used | Endpoint(s) | Method | R/W |
|---|---|---|---|---|---|
| Home | `pages/index.vue` | `cmsStore.fetchAll`, `menuStore.fetchMenu` (via `app.vue:43`) | `cms/restaurant-status/`, `cms/site-sections/`, `cms/media-assets/`, `catalog/menu/` | GET | R |
| Menu / Products | `pages/menu.vue`, `pages/products/index.vue` | `catalog.getMenu`, `catalog.getProducts`, `catalog.getSuggestions`, `catalog.getUpsell`, `catalog.getProductBySlug`, favorites | `catalog/menu/`, `catalog/products/?q&category&min_price&max_price&available&discount&is_main_dish&sort&limit&offset`, `catalog/suggestions/?q&limit`, `catalog/upsell/`, `catalog/products/{slug}/`, `catalog/products/{id}/favorite/` | GET, POST, DELETE | R, W |
| Product detail | `pages/products/[slug].vue` | `catalog.getProductBySlug`, favorites | `catalog/products/{slug}/`, `catalog/favorites/`, `catalog/products/{id}/favorite/` | GET, POST, DELETE | R, W |
| About | `pages/about.vue` | `cmsStore.fetchAll` | `cms/restaurant-status/`, `cms/site-sections/`, `cms/media-assets/` | GET | R |
| Checkout | `pages/checkout.vue` | `cms.refreshStatus`, auth hydrate, `rewards.list('available')`, `orders.previewReward`, `orders.validatePromo`, `auth.createAddress`, `orders.createOrder`, `payments.requestPayment` | `cms/restaurant-status/`, `auth/me/`, `auth/addresses/`, `notifications/unread-count/`, `catalog/favorites/`, `rewards/?status=available`, `orders/preview-reward/`, `orders/validate-promo/`, `auth/addresses/` (POST), `orders/` (POST), `payments/request/` (POST) | GET, POST | R, W |
| Orders list | `pages/orders/index.vue` | `orders.listOrders(50,0)`, `orders.reorder`, `catalog.getProducts` | `orders/?limit&offset`, `orders/{id}/reorder/` (POST), `catalog/products/?limit=100` | GET, POST | R, W |
| Order detail | `pages/orders/[id].vue` | `orders.getOrder`, `orders.requestCancellation`, `orders.reorder`, `payments.retryPayment`, `subscribeOrderStream` | `orders/{id}/`, `orders/{id}/request-cancellation/` (POST), `orders/{id}/reorder/` (POST), `payments/retry/` (POST), `orders/{id}/stream/` (SSE) | GET, POST | R, W |
| Account | `pages/account.vue` | `auth.refreshMe`, `auth.listAddresses`, `orders.listOrders(100)`, `rewards.list`, favorites, `notifications.*`, `auth.updateMe`, address CRUD, `auth.logout` | `auth/me/` (GET, PATCH), `auth/addresses/` (GET/POST), `auth/addresses/{id}/` (PATCH/DELETE), `auth/addresses/{id}/set-default/` (POST), `orders/`, `rewards/`, `catalog/favorites/`, `notifications/`, `notifications/unread-count/`, `notifications/{id}/read/` (POST), `notifications/read-all/` (POST), `auth/token/logout/` (POST) | GET, POST, PATCH, DELETE | R, W |
| Lucky wheel | `pages/lucky-wheel.vue` | `catalog.getLuckyWheel`, `catalog.getProductBySlug` | `catalog/lucky-wheel/?category`, `catalog/products/{slug}/` | GET | R |
| Payment gateway | `pages/payment/gateway.vue` | `payments.getPaymentStatus`, `payments.verifyMockCallback` | `payments/status/{authority}/` (GET); callback is **simulated** | GET | R |
| Payment result | `pages/payment/result.vue` | `payments.getPaymentStatus`, `orders.getOrder`, `payments.retryPayment` | `payments/status/{authority}/`, `orders/{id}/`, `payments/retry/` (POST) | GET, POST | R, W |
| 404 | `pages/[...slug].vue` | none | — | — | — |

### 3.2 Backoffice

| Screen | Route file | Mock methods used | Endpoint(s) | Method | R/W |
|---|---|---|---|---|---|
| Live kitchen | `backoffice/index.vue` | `orders.getLiveOrders`, `getReceipt`, `markPrinted`, `updatePrepTime`, `markReady`, `markCompleted`, `cancelOrder` | `orders/live/`, `orders/{id}/receipt/`, `orders/{id}/mark-printed/`, `orders/{id}/prep-time/`, `orders/{id}/mark-ready/`, `orders/{id}/mark-completed/`, `orders/{id}/cancel/` | GET, POST, PATCH | R, W |
| Orders | `backoffice/orders.vue` | `orders.listOrders`, `getOrder`, `payments.listOrderPayments`, `markReady`, `markCompleted`, `cancelOrder`, `rejectCancellation`, `recordRefund`, `getReceipt` | `orders/?status&payment_status&delivery_type&payment_method&search&date_from&date_to&limit&offset`, `orders/{id}/`, `orders/{order_id}/payments/`, `orders/{id}/mark-ready/`, `mark-completed/`, `cancel/`, `reject-cancellation/`, `refund/`, `receipt/` | GET, POST | R, W |
| Catalog | `backoffice/catalog.vue` | `catalog.listCategories`, `listAddOns`, `listProducts`, `getProduct`, product CRUD, `setProductAddons`, category CRUD, add-on CRUD | `catalog/categories/` (GET/POST), `catalog/categories/{id}/` (PATCH/DELETE), `catalog/categories/{id}/image/` (POST multipart), `catalog/addons/` (GET/POST), `catalog/addons/{id}/` (PATCH/DELETE), `catalog/products/` (GET/POST), `catalog/products/{id}/` (GET/PATCH/DELETE), `catalog/products/{id}/image/` (POST multipart), `catalog/products/{id}/addons/` (PUT) | GET, POST, PATCH, PUT, DELETE | R, W |
| Customers | `backoffice/customers.vue` | `crm.listCustomers`, `getCustomer360`, `listCustomerRewards`, `issueSubscription`, `updateCustomer`, notes CRUD, `rewards.assignReward`, `revokeCustomerReward`, `catalog.listProducts`, `rewards.listTemplates` | `customers/?search&is_blocked&has_subscription&inactive_days&min_orders&max_orders&min_total_spent&min_avg_orders_per_month&min_aov&product_id&min_product_purchases&limit&offset`, `crm/customers/{id}/` (GET/PATCH), `customers/{id}/rewards/`, `customers/{id}/issue-subscription/` (POST), `crm/customers/{id}/notes/` (GET/POST), `crm/customers/{id}/notes/{note_id}/` (DELETE), `rewards/assign/` (POST), `customer-rewards/{id}/revoke/` (POST), `catalog/products/`, `reward-templates/` | GET, POST, PATCH, DELETE | R, W |
| CMS | `backoffice/cms.vue` | `cms.getRestaurantSettings`, `updateRestaurantSettings`, `getAllSiteSections`, `updateSiteSection`, `listMediaAssets`, `createMediaAsset`, `updateMediaAsset`, `deleteMediaAsset` | `cms/restaurant-settings/` (GET/PATCH), `cms/site-sections/` (GET), `cms/site-sections/{key}/` (PUT), `cms/media-assets/` (GET/POST multipart), `cms/media-assets/{id}/` (PATCH/DELETE) | GET, POST, PATCH, PUT, DELETE | R, W |
| Analytics | `backoffice/analytics.vue` | `analytics.getSales` | `analytics/sales/?period&date_from&date_to` | GET | R |
| Finance | `backoffice/finance.vue` | `reports.getDailyReconciliation`, `getProfitLoss`, `getProfitLossSeries`, `exportOrdersCsv`, `exportExpensesCsv` | `reports/daily-reconciliation/?date`, `reports/profit-loss/?period&date_from&date_to`, `reports/profit-loss/series/?granularity&months&period&date_from&date_to`, `reports/export/orders.csv`, `reports/export/expenses.csv` | GET | R |
| Expenses | `backoffice/expenses.vue` | `expenses.list`, `create`, `update`, `delete`, `reports.exportExpensesCsv` | `expenses/?category&search&date_from&date_to&limit&offset`, `expenses/` (POST), `expenses/{id}/` (PATCH/DELETE), `reports/export/expenses.csv` | GET, POST, PATCH, DELETE | R, W |
| POS | `backoffice/pos.vue` | `storefrontApi.catalog.getMenu`, `getProductBySlug`, `cms.getRestaurantSettings`, `orders.createPosOrder`, `getReceipt`, `shifts.getCurrent`, `shifts.open`, `shifts.close` | `catalog/menu/`, `catalog/products/{slug}/`, `cms/restaurant-settings/`, `orders/pos/` (POST), `orders/{id}/receipt/`, `shifts/current/`, `shifts/open/` (POST), `shifts/close/` (POST) | GET, POST | R, W |
| Promo codes | `backoffice/promo-codes.vue` | `promoCodes.listPromoCodes`, `createPromoCode`, `updatePromoCode`, `deletePromoCode` | `promo-codes/?search&is_active&limit&offset`, `promo-codes/` (POST), `promo-codes/{id}/` (PATCH/DELETE) | GET, POST, PATCH, DELETE | R, W |
| Rewards | `backoffice/rewards.vue` | `rewards.listTemplates`, `createTemplate`, `updateTemplate`, `deleteTemplate`, `assignReward`, `catalog.listProducts`, `crm.listCustomers` | `reward-templates/` (GET/POST), `reward-templates/{id}/` (PATCH/DELETE), `rewards/assign/` (POST), `catalog/products/`, `customers/` | GET, POST, PATCH, DELETE | R, W |
| Staff | `backoffice/staff.vue` | `staff.list`, `create`, `update`, `resetPassword` | `staff/?limit&offset`, `staff/` (POST), `staff/{id}/` (PATCH), `staff/{id}/reset-password/` (POST) | GET, POST, PATCH | R, W |
| Audit logs | `backoffice/audit-logs.vue` | `auditLogs.list` | `audit-logs/?action&target_type&target_id&actor_id&date_from&date_to&limit&offset` | GET | R |
| Login | `backoffice/login.vue` | `backofficeStore.login` → `auth.login`, `hydrateSession` → `auth.me` | `auth/login/` (POST), `auth/csrf/` (GET), `auth/me/` (GET), `auth/logout/` (POST) | GET, POST | R, W |

---

## 4. Gap lists

### 4.1 Endpoints no screen consumes (do not wire unless you ask)

| Endpoint | Why unused |
|---|---|
| `GET /storefront/auth/addresses/{id}/` | UI only lists addresses; edit uses PATCH by id |
| `GET /storefront/cms/site-sections/{key}/` | Store loads all sections at once |
| `GET /backoffice/cms/site-sections/{key}/` | Same |
| `GET /backoffice/catalog/categories/{id}/` | List only |
| `GET /backoffice/catalog/addons/{id}/` | List only |
| `GET /backoffice/catalog/products/{id}/addons/` | UI reads add-ons through `GET products/{id}/` and writes with PUT |
| `GET /backoffice/expenses/{id}/` | Mock has it; no page calls it |
| `GET /backoffice/promo-codes/{id}/` | Mock has it; no page calls it |
| `GET /backoffice/shifts/` · `GET /backoffice/shifts/{id}/` | Mock has them; POS uses `current` only |
| `POST /backoffice/auth/change-password/` | Mock has it; no UI for it |
| `GET /storefront/orders/{id}/stream/` | Used by `pages/orders/[id].vue` with a `?stream_token=` from `POST orders/{id}/stream-token/` |
| `GET /backoffice/orders/live/stream/` | Same |
| `POST /storefront/payments/callback/` | Real-gateway callback; currently simulated |
| `GET /health/` | Infrastructure |

### 4.2 UI needs that have no endpoint

| Screen / component | What it needs | Status |
|---|---|---|
| `ReservationSection.vue:35-49` | A reservation/booking submit — currently `setTimeout(800)` then a success toast | **No endpoint exists.** Component is orphaned (not rendered), so nothing ships today |
| `pages/lucky-wheel.vue:232-320` | Recording a spin/win | **Not needed.** The wheel picks a random dish from `GET catalog/lucky-wheel/` with `Math.random()` and opens that product's modal; the CMS copy is «انتخاب تصادفی با گردونه شانس» and no prize is promised, so there is nothing to persist |
| `HeroSection.vue:79-95,122-127` | Stats and "dish of the day" product | **No endpoint.** Orphaned component |
| `TestimonialsSection.vue:5-33` | Customer reviews | **No endpoint.** Orphaned component |
| `backoffice/index.vue:61-68` | Live KPI tiles + overdue flag | Computed in-browser from `orders/live/` — no dedicated endpoint needed |
| `backoffice/pos.vue:106-135` | Cart totals/fees preview before creating the order | Computed in-browser; server recomputes on `POST orders/pos/` — acceptable |

### 4.3 Contract conflicts — reported, not resolved

**C1. `GET /storefront/payments/status/{authority}/` returns no `order_id`. — RESOLVED**
Closed by backend `08ec9e4`: `PaymentPublicSerializer` now exposes `order_id`, and the Zarinpal
callback appends `&order_id=` to `PAYMENT_FRONTEND_RESULT_URL` on both the success and failure paths.
The frontend reads `payment.order_id` (`api/payment/real.ts`) and keeps the URL parameter only as a
fallback for the case where the status call itself fails.

**C2. Storefront `CustomerProfile` has no `is_staff` / `is_superuser`.**
`GET /auth/me/` returns `{id, phone, full_name, birth_date, subscription_code, subscription_issued_at,
is_blocked, created_at, date_joined}`.
The UI uses them: `stores/auth.ts:29` (`isSuperuser` getter) and `pages/account.vue:52`
(«ورود به پنل مدیریت» affordance for staff who are also customers).
Affected: `/account`. **Backend change required** — or the staff-panel shortcut is dropped.

**C3. Storefront `OrderRead` has no refund fields.**
`pages/orders/[id].vue:393-394` displays `order.refund_card_number` / `order.refund_tracking_code`.
`OrderRead` lacks them. (Backoffice `OrderDetailBackoffice` and `ReconciliationOrder` *do* have them,
so only the customer view is affected.) **Backend change required** — or those two lines are removed.

**C4. Storefront `OTPRequestResponse` has no `dev_code`. — RESOLVED**
Closed by backend `08ec9e4`: `POST /auth/otp/request/` returns `dev_code` whenever the SMS
credentials are absent (`common/sms.py:is_sms_sandboxed`), and never otherwise. The frontend needs no
flag of its own — `AuthModal.vue` shows the one-tap fill only for a code the server actually sent,
so a production response cannot produce it.

**C5. SSE is JWT-authenticated, so browser `EventSource` cannot open it. — RESOLVED**
Closed by backend `08ec9e4`: `POST /storefront/orders/{pk}/stream-token/` exchanges the customer's
JWT for a 300-second, customer-and-order-bound token, and `GET /storefront/orders/{pk}/stream/`
accepts it as `?stream_token=`. `pages/orders/[id].vue` re-issues a token and reopens the stream
before expiry, backs off exponentially on failure, and keeps a 60 s safety poll for the case where
Redis pub/sub drops an event. Both streams still require **Redis pub/sub**
(`apps/orders/sse.py`), so Redis is required even though `CACHE_BACKEND=locmem` is the dev default.

**C6. Image uploads are multipart on the backend, base64 in the UI. — RESOLVED**
`POST /backoffice/cms/media-assets/` takes `multipart/form-data` `{file, kind, title, alt_text}`;
`POST /backoffice/catalog/products/{id}/image/` and `.../categories/{id}/image/` take multipart
`image`. The forms keep their file input and hand the service a data URL, which `dataUrlToFile`
(`app/api/media.ts:31`) turns into a `File` inside `FormData`. Product and category images are still
a **second call** after the create/save succeeds, so a failed upload never leaves a half-saved
product.

**C7. Media `file`/`webp_file` are relative URLs, not bare paths. — RESOLVED**
`MediaAsset.file` is an `ImageField`, so DRF serializes it as `MEDIA_URL + path` → `/media/cms/…`.
Resolved in `9dd92f1` by `resolveMediaIn` (`app/api/media.ts`), applied inside `client.ts` so every
response is rewritten before it reaches a store. No component handles the API origin itself.

> Correction: an earlier draft of this file listed `PATCH /backoffice/staff/{id}/` as returning a
> profile without `is_active`/`is_blocked`. That was wrong — the view returns `StaffListSerializer`
> (`apps/accounts/apis/backoffice/staff_views.py:109`), and the schema agrees (`StaffList`). No
> conflict exists there.

### 4.4 Who fixes what

| # | Conflict | Fixable on | Owner | Cost |
|---|---|---|---|---|
| C1 | payment status lacks `order_id` | — | **Resolved in `08ec9e4`** (backend + frontend) | 1 field |
| C2 | storefront profile lacks `is_staff` / `is_superuser` | Backend only. `Customer` inherits `PermissionsMixin` and defines `is_staff` (`apps/accounts/models.py:73`); the serializer just omits them. Frontend alternative is to delete the staff-panel shortcut. | **Resolved in `08ec9e4`** | 2 fields |
| C3 | `OrderRead` lacks refund fields | Backend only. `refund_card_number`, `refund_tracking_code`, `refunded_at` all exist on `Order` (`apps/orders/models.py:128-130`). Frontend alternative is to delete two display lines. | **Resolved in `08ec9e4`** | 3 fields |
| C4 | OTP `dev_code` | — | **Resolved in `08ec9e4`** (backend emits it only when SMS is sandboxed) | — |
| C5 | SSE is JWT-authenticated, `EventSource` cannot send the header | — | **Resolved in `08ec9e4`**: `POST orders/{pk}/stream-token/` + `?stream_token=` | — |
| C6 | uploads are multipart, UI builds base64 | Frontend only. The backend contract is correct. | **Resolved**: `dataUrlToFile` (`app/api/media.ts:31`) posts `FormData`; product/category images go in a second call after save | — |
| C7 | media fields are relative `/media/…` URLs | Frontend only. Resolve against the API origin in the adapter layer. | **Resolved in `9dd92f1`**: `resolveMediaIn` (`app/api/media.ts`) rewrites in `client.ts` before any response reaches a store | — |

C1–C3 are all *additive read-serializer fields*. No model change, no migration, no behaviour change,
and they cannot break an existing consumer — the safest category of backend change there is.

---

## 5. Contract facts

| Topic | Fact |
|---|---|
| **Storefront auth** | JWT bearer. `Authorization: Bearer <access>`. Access 60 min, refresh 7 days, `ROTATE_REFRESH_TOKENS=True`, `BLACKLIST_AFTER_ROTATION=True` — a refresh returns a **new** refresh token and blacklists the old one. No CSRF on JWT requests. |
| **Backoffice auth** | Django session cookie **only** (a customer JWT is rejected). `POST /auth/login/` returns `{user, csrf_token}`; also `GET /auth/csrf/`. Writes need `X-CSRFToken`. Requires `CORS_ALLOW_CREDENTIALS` + `credentials: 'include'`. |
| **Login/logout endpoints** | Storefront: `POST auth/otp/request/`, `POST auth/otp/verify/` → `{user, access, refresh}`, `POST auth/token/refresh/`, `POST auth/token/logout/` (blacklist refresh). Backoffice: `POST auth/login/`, `POST auth/logout/`, `GET auth/me/`. |
| **Success envelope** | **None.** Success responses are the bare serializer object/array. (`{success: true, data: …}` appears only on `/health/` and the two root placeholders.) |
| **Error envelope** | `{ "success": false, "error": { "code": string, "message": string (Persian), "details": object \| array \| null } }` — `common/exception_handler.py`. Validation errors: `details` is a field→messages map (422). |
| **Pagination** | `LimitOffsetPagination`, `PAGE_SIZE=20`, catalog `max_limit=100`. Shape `{count, next, previous, results}`; `next`/`previous` are absolute URLs. Some endpoints return **bare arrays** and must not be paginated client-side: `catalog/favorites/`, `rewards/`, `auth/addresses/`, `cms/media-assets/`, `customers/{id}/rewards/`. `cms/site-sections/` returns a keyed object (`{hero, header, footer, about_us, announcement, lucky_wheel}`). |
| **Dates/times** | ISO 8601 with offset (`2026-12-04T16:45:00+03:30`), `TIME_ZONE=Asia/Tehran`, `USE_TZ=True`. Date-only fields `YYYY-MM-DD`; time-of-day `HH:MM:SS` (the CMS form slices to `HH:MM`). |
| **Money** | Integer **Toman** everywhere. No decimals. |
| **File uploads** | `multipart/form-data`: `image` (product/category), `file` (media asset). |
| **Headers** | Only `Authorization` (storefront) and `X-CSRFToken` (backoffice writes). No API-version header (version is in the path). `LocaleMiddleware` is enabled but every message is hardcoded Persian, so `Accept-Language` changes nothing. |
| **Idempotency** | No `Idempotency-Key` support anywhere. Double-submit prevention must be client-side. |
| **Throttles** | `otp_request` 5/h, `otp_verify` 10/h, `staff_login` 10/h (+ per-IP variants) → expect 429 with the standard envelope. |
| **Naming** | Backend and the existing frontend types are both `snake_case`. No case adapter needed. |

---

## 6. Dev setup

| Item | Value |
|---|---|
| Backend dev URL | `http://127.0.0.1:8000` (`runserver` default) |
| API roots | `/api/v1/storefront/`, `/api/v1/backoffice/` |
| Frontend dev URL | `http://127.0.0.1:3000` (`npm run dev`) |
| CORS | `CORS_ALLOWED_ORIGINS=http://127.0.0.1:3000,http://localhost:3000`, `CORS_ALLOW_CREDENTIALS=True` |
| CSRF trusted | same two origins |
| Database | **PostgreSQL required** — no SQLite fallback (`config/settings.py` DATABASES) |
| Redis | Needed for OTP, daily numbers, SSE, and throttles in a real run; `CACHE_BACKEND=locmem` only removes the cache dependency |
| Infra | `docker compose -f docker-compose.infra.yml up -d` (Postgres 16 + Redis 7) |
| Payment redirect target | `PAYMENT_FRONTEND_RESULT_URL` default `http://127.0.0.1:3000/payment/result` |
| Zarinpal | `ZARINPAL_SANDBOX=True` by default |

**Note:** Docker's daemon is not running on this machine, so I could not boot the backend to make
live calls in this phase. Verification against a running backend (required by Phase 3 step 6 and the
definition of done) needs the infra up first.

---

## 7. What this means for Phase 2

- `frontend/app/services/api.ts` (5949 lines) is replaced wholesale by `app/api/client.ts` + one
  domain module per area; `mockDatabase.ts`, `mockSeed.ts` and `searchEngine.ts` are deleted.
  Search moves to `GET catalog/products/?q=` (server-side full-text + trigram + synonyms).
- No case adapter and no envelope unwrapping for success — only the error normaliser.
- `runtimeConfig.public.apiBase` (+ `apiBaseServer`) is new; nothing reads env today.
- The two mock flags (`NUXT_PUBLIC_MOCK_PAYMENT`, `NUXT_PUBLIC_MOCK_OTP`) and the production guard
  are new; no flag infrastructure exists yet.
