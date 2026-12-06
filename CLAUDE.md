# CLAUDE.md — fastfoody

Two applications live in this repo, plus a browser test suite that drives both:

| Path | What it is |
|------|------------|
| `frontend/` | Nuxt 4 + Vue 3 + Tailwind 4 storefront and admin console (Persian, RTL) |
| `backend/`  | Django + DRF API server (PostgreSQL, Redis, Celery, Zarinpal) |
| `e2e/`      | Playwright suite: 16 scenarios against a live Django + Nuxt, `01`–`11` |

## graphify

A pre-built knowledge graph of **both** applications is in `graphify-out/`. Use it before reading source files — it is the cheap way to answer "where does this live" and "what breaks if I change this".

| File | Use it for |
|------|------------|
| `graphify-out/graph.json` | 4,610 nodes, 9,740 edges, 306 communities. Machine-readable. |
| `graphify-out/GRAPH_REPORT.md` | God nodes, community breakdown, cross-app connections. Read this first. |
| `graphify-out/graph.html` | Interactive visualization — open in a browser. |

- For any codebase, architecture or dependency question, query the graph first: `graphify query "<question>"`, or read `graph.json` and traverse it inline if the CLI isn't installed.
- `graphify path "A" "B"` for module relationships, `graphify explain "<concept>"` for one node.
- Only open source files once the graph tells you which ones matter.
- After structural changes, refresh with `graphify update .` or `/graphify . --update`.

`.graphifyignore` at the repo root keeps `.agents/`, `.claude/`, `node_modules/`, `dist/`, `.output/` and `.nuxt/` out of the graph. Without it the agent skill files under `.agents/skills/` supply two thirds of every node and swamp the community hubs. Keep that file.

The graph is built by full AST extraction, not hand-curation, so it is only as fresh as the last run — check `Graph Freshness` in `GRAPH_REPORT.md` against `git rev-parse HEAD`. If it disagrees with the code, the code wins — rebuild it.

## The most important thing to understand

**The frontend talks to the backend through exactly one module.** Every request goes through `frontend/app/api/client.ts`. No page, store, component or composable may call `$fetch`, `axios`, `useFetch` or `useAsyncData` directly — there are zero such calls today and there must stay zero.

The contract is the OpenAPI schema, exported at the repo root:

| File | Contents |
|------|----------|
| `openapi.json` | both areas, 131 operations, 174 schemas |
| `openapi.storefront.json` | storefront only |
| `openapi.backoffice.json` | backoffice only |

Regenerate after any backend change:

```
cd backend
python manage.py spectacular --format openapi-json --file ../openapi.json --validate
```

If the frontend needs a field the schema does not have, **stop and report it** — do not invent a fallback or substitute fake data. `INTEGRATION_PHASE1.md` records the known gaps and who owns each one.

### Configuration

Base URL and the two mock flags come from runtime config only. Nothing is hardcoded.

| Env var | Default | Purpose |
|---------|---------|---------|
| `NUXT_PUBLIC_API_BASE` | `http://127.0.0.1:8000` | API origin |
| `NUXT_PUBLIC_MOCK_PAYMENT` | `false` | simulated payment gateway |
| `NUXT_PUBLIC_MOCK_OTP` | `false` | simulated OTP delivery |

`frontend/.env.example` is the template. Both guards refuse to run a production build with a mock flag on — one at build time in `nuxt.config.ts`, one at boot in `app/api/config.ts`. Do not weaken them.

## Backend

Django + DRF, PostgreSQL, Redis, Celery. Two API areas, completely separate auth:

| Area | Path | User | Auth |
|------|------|------|------|
| Storefront | `/api/v1/storefront/` | customer | OTP + JWT |
| Backoffice | `/api/v1/backoffice/` | employee / manager | password + session |

Django admin is **disabled** — all admin work goes through the Backoffice API.

### Layering (follow it exactly)

```
models.py  →  selectors.py (reads)  →  services.py (writes)  →  apis/<area>/views.py + serializers.py
```

Views are thin. Business logic belongs in `services.py`, queries in `selectors.py`, and nothing calls the ORM from a view. `common/` holds the shared layer: `BaseModel`, `BusinessException` and its six subclasses, `StorefrontAPIView` / `BackofficeAPIView`, permissions, cache helpers, Redis client, audit log, SMS, WebP image processing.

Apps: `accounts` (customers, staff, OTP, JWT, rewards, audit log), `catalog` (products, categories, add-ons, trigram search), `cms` (restaurant settings, site sections, media), `orders` (order state machine, promo codes, analytics), `payments` (Zarinpal v4, idempotent verify).

### Commands

```
cd backend
pip install -r requirements.txt
docker compose -f docker-compose.infra.yml up -d   # Postgres + Redis
python manage.py migrate
python manage.py runserver
pytest                                             # pytest.ini at backend/
```

PostgreSQL is mandatory — there is no SQLite fallback. Redis is needed for OTP, daily order numbers, SSE and throttles.

There are 25 test files under `backend/tests/`, covering the order flow, payments, SSE, permissions, N+1 queries and governance.

### Read the docs before the code

`backend/README.md` is a full guide (setup, request flow, per-module detail, API reference). Also `backend/PROJECT_CONTEXT.md`, and in `backend/docs/`: `API_DESIGN.md`, `DATABASE_DESIGN.md`, `DECISIONS_AND_ASSUMPTIONS.md`, `DEPLOYMENT.md`, `USER_FLOWS_AND_SCENARIOS.md`, `ADMIN_FLOWS_AND_FEATURES.md`.

## Frontend

```
cd frontend
npm run dev       # nuxt dev, expects the API on :8000
npm run build     # nuxt build
npm run generate  # nuxt generate
npx vue-tsc --noEmit
```

No unit-test runner or linter is configured. Type check and build are the static gates; the browser
suite in `e2e/` is the behavioural one. See [E2E](#e2e) for how to run it.

Production build, runtime config and what the app requires from the backend are in
`frontend/DEPLOYMENT.md`; the backend's outstanding deploy work is in `backend/docs/DEPLOYMENT_GAPS.md`.

```
frontend/app/
  app.vue             root; wires all stores, mounts shell chrome
  pages/              11 storefront routes + 14 backoffice routes
  components/         shell, storefront sections, ui/ primitives, skeletons/
  stores/             9 Pinia stores
  api/                the entire data layer (see below)
  composables/        usePersian (fa-IR formatting), useDialogControl, useCsvDownload
  types/index.ts      every shared interface (type-only)
  utils/              cn, jalali, wheelPhysics, orderLabels, financeLabels
  assets/css/main.css Tailwind entry + RTL base + tokens
```

### The data layer

```
app/api/
  client.ts           the only transport: auth headers, 401 refresh, error normalisation
  config.ts           runtime config + the production mock guard
  errors.ts           ApiError { status, code, message, fieldErrors }
  session.ts          customer JWT + backoffice CSRF, per-area clearing
  media.ts            rewrites /media/... paths against the API origin
  stream.ts           SSE subscription over the session cookie
  services/storefront/  auth, catalog, cms, notifications, orders, payments, rewards
  services/backoffice/  auth, orders, payments, crm, catalog, cms, promo-codes,
                        analytics, expenses, reports, shifts, rewards, staff, audit-logs
  payment/            PaymentProvider interface + mock + real + factory
  otp/                OtpService interface + mock + real + factory
```

Both service barrels export the familiar `storefrontApi` / `backofficeApi` namespaces, so call sites read the same as they always did.

Facts that surprise people:

- **Success responses are not wrapped.** No `{success, data}` envelope on success — the payload is the bare serializer object or array. Only errors use the envelope: `{success: false, error: {code, message, details}}`, normalised into `ApiError`.
- **Pagination is limit/offset**, shape `{count, next, previous, results}`, `PAGE_SIZE=20`, catalog `max_limit=100`. Some endpoints return **bare arrays** (favorites, rewards, addresses, media) — do not paginate those client-side.
- **Backend and frontend both use `snake_case`.** No case adapter exists and none is needed.
- **Media fields come back as `/media/...`**, relative to the API origin. `client.ts` rewrites them before any response reaches a store, so no component handles this.
- **Two exceptions are simulated on purpose**: payment (mock provider, local gateway page) and OTP. Both sit behind an interface, and only the factory in `payment/index.ts` / `otp/index.ts` knows which is active. A screen must never branch on the flag.
- **The OTP dev code works in DEBUG.** When SMS credentials are absent the backend returns `dev_code` on `POST /auth/otp/request/`, and `AuthModal` offers it as a one-tap fill. Production never sends it — do not add a frontend flag to gate it.

## E2E

`e2e/` is a Playwright suite that boots the real Django server and the real Nuxt dev server and drives
them in Chromium. It is the only check that proves a screen works end to end — types and build cannot
see a wrong selector or a broken request.

```
cd e2e
npm install
npx playwright install chromium
npm test              # migrate + seed_e2e, then all 16 scenarios
npx playwright test tests/08-sse-multitab.spec.ts
```

Requirements, all of which the suite assumes rather than creates:

- `backend/venv/Scripts/python.exe` exists (`playwright.config.ts` and `global-setup.ts` hardcode it),
  with `requirements.txt` installed.
- PostgreSQL and Redis are reachable — the suite runs `migrate` and `seed_e2e` against the real
  database, and SSE needs Redis.
- Ports 8000 and 3000 are free. `reuseExistingServer` is `false`, so a stray dev server fails the run.

`seed_e2e` (`backend/common/management/commands/seed_e2e.py`) is idempotent and defines every fixture
the specs rely on: staff logins, the `E2E10` promo, the `جایزه ۲۰٪ E2E` reward, open round-the-clock
hours, and no leftover open cash shift. `ZARINPAL_FAKE_GATEWAY=true` (DEBUG only) serves payment
request/verify locally so no run touches Zarinpal.

Specs are ordered `01`–`11` and share state — `05-pos-kitchen` opens the shift that `06-finance`
closes, for example. Run the whole suite, not one spec, when changing anything they touch.

When a spec fails, fix the frontend to match the contract rather than relaxing the assertion: each
assertion encodes a behaviour the product needs.

## Where to look, by task

| Task | Go to |
|------|-------|
| Frontend data shape | `app/types/index.ts` |
| Frontend API behaviour | `app/api/client.ts`; per-domain request shapes in `app/api/services/` |
| Adding or changing an endpoint call | the matching file in `app/api/services/` — never inline in a page |
| Backend request handling | `apps/<app>/apis/<area>/views.py`, logic in `services.py` |
| Backend order lifecycle | `backend/apps/orders/services.py` — the state machine, ~1,400 lines |
| Backend auth / OTP / JWT | `backend/apps/accounts/{otp,tokens,services}.py` |
| Backend payments | `backend/apps/payments/services.py` + `zarinpal.py` |
| Backend errors / permissions | `backend/common/exceptions.py`, `backend/common/permissions.py` |
| Site copy, banners, hours | frontend `app/stores/cms.ts` ↔ backend `apps/cms/` |
| Cart maths, add-ons | frontend `app/stores/cart.ts` |
| Catalog, filters, search | frontend `app/stores/menu.ts` ↔ backend `apps/catalog/` |
| Modal/drawer behaviour | frontend `app/composables/useDialogControl.ts` |
| Any dropdown, select, picker menu | frontend `app/components/ui/AnimatedDropdown.vue` — the only permitted dropdown |
| Any button with an arrow (CTA) | frontend `app/components/ui/ArrowFillButton.vue` — the only permitted arrow button |

## Conventions that are easy to get wrong

- **RTL is global** on the frontend (`dir="rtl"` in `nuxt.config.ts`). Use logical CSS properties, never hardcoded `left`/`right` spacing.
- **Never format numbers or dates inline** in the frontend — go through `usePersian` for fa-IR digits, currency and Jalali dates.
- **Every dropdown is `AnimatedDropdown`** (`frontend/app/components/ui/AnimatedDropdown.vue`). No native `<select>`, no hand-rolled option lists, no second dropdown component. It owns teleporting to `body`, viewport flipping, keyboard navigation, Escape, click-outside, focus return and RTL alignment — `v-model` plus `@change` replace `<select>` semantics, so move any native `required` into the submit handler. Pass `:teleport="false"` only inside a popup that handles its own outside clicks (`DatePicker.vue`).
- **Every arrow CTA is `ArrowFillButton`** (`frontend/app/components/ui/ArrowFillButton.vue`). No arrow icon inside `GooeyButton`, no hand-rolled pill with a trailing arrow. It owns the circle-to-pill fill, `clip-path` label reveal, two-arrow slide, RTL mirroring, touch press state and reduced-motion fallback. Sizes are `xs`/`sm`/`md`/`lg`; `to`/`href` switch it to `NuxtLink`/`<a>`. Back-navigation links and inline chevrons stay plain.
- **`~/utils/cn` and `~/lib/utils` both export `cn`.** Prefer `~/utils/cn`.
- **`/products` and `/menu` render the same page** — `pages/products/index.vue` re-exports `pages/menu.vue`.
- **No mock data may reach a code path that ships.** A failed request surfaces as an error state, never as placeholder content. The only exceptions are the payment and OTP providers, both flagged and both guarded.
- **`app/stores/cms.ts` still carries invented fee fallbacks** (`inZoneFee ?? 50000`, `outZoneFee ?? 100000`, `isOpen ?? true`). Checkout refuses to submit until `cmsStore.loaded` (`pages/checkout.vue:323`), so a failed CMS request blocks the order instead of charging the wrong total — but the fee shown in the cart drawer and on the product pages before that point is still invented. Removing the fallbacks is an open decision, not a licence to add more.
- **The customer order SSE endpoint authenticates by token, not header.** Browser `EventSource` cannot send an `Authorization` header, so `pages/orders/[id].vue` first POSTs `/orders/{pk}/stream-token/` and passes the short-lived, order-bound token as `?stream_token=`. Tokens live 300 s, so the page re-issues one and reopens the stream before expiry, with backoff on failure and a 60 s safety poll. The backoffice stream rides the session cookie and needs none of this.
- **Backoffice SSE events are named** (`order.created_or_paid`, `order.status_changed`, `order.prep_time_updated`, `order.cancellation_requested`, `order.cancellation_rejected`). Named events never reach `onmessage`; `app/api/stream.ts` registers each one explicitly.
- **three.js is only used by `components/ui/NimbuMirchi.vue`**, reached only from the home page.
- Frontend styling is governed by `frontend/DESIGN_SYSTEM.md`; check it before inventing visual patterns.
- Backend errors must be `BusinessException` subclasses so `common/exception_handler.py` renders the standard envelope. Don't return bare `Response({...}, 400)`.

## Repo

Remote: `https://github.com/meytiii/pizza-pablo`, branch `main`. The always-on rule in `.agents/rules/auto-commit.md` requires a Conventional Commits message plus push after each completed task.

Local agent skills live in `.agents/skills/` (including `graphify`); always-on rules in `.agents/rules/`.
