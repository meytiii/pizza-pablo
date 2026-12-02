# Graph Report — fastfoody

Built by graphify on 2026-12-02. **Revised the same day**: the first build covered `frontend/` only and missed the Django backend entirely. This version covers both applications.

Corpus: 171 nodes, 381 edges, 15 communities — 71 frontend files (`frontend/app`) and 100 backend files (`backend/`).

> Build mode: **manual static extraction**. Every edge was resolved from a real `import` / `from ... import` statement found with ripgrep, so all 381 edges are `EXTRACTED` — none are guessed. The `graphifyy` Python package could not run in the build session (sandbox unavailable), so AST parsing, Louvain clustering and the analysis sidecar were reproduced by hand. Re-run `/graphify . --update` once Python + `graphifyy` are installed to regenerate natively.

## The headline finding

**The two halves are not connected.** There is not a single edge between a frontend node and a backend node, and that is not a gap in the extraction — it is the architecture. `frontend/app` contains no HTTP client at all: no `$fetch`, no `axios`, no `useFetch`, no base URL. `frontend/app/services/api.ts` is a mock that reads an in-browser database.

So the repo contains a mock-backed Nuxt app and a real Django API that the app does not call. Any task phrased as "add an endpoint" is ambiguous until it is pinned to one side.

## Corpus

```
Corpus: 171 files
  code:    171 files (.vue, .ts, .py)
  docs:      0 (frontend/DESIGN_SYSTEM.md, backend/README.md and backend/docs/ read but not modelled)
  papers:    0
  images:    0
  video:     0
```

Excluded: `node_modules`, `.output`, `public/`, `.git`, `.agents`, Django `migrations/`, `__init__.py`, `apps.py`, `wsgi.py`, `asgi.py`, `manage.py`. The 25 files in `backend/tests/` are aggregated into one node.

Token cost: 0 in / 0 out (structural extraction only; no LLM was used).

## God nodes

Ranked by total degree. Frontend and backend are listed separately because the two graphs share no nodes.

### Backend (highest fan-in)

| # | Node | File | Degree |
|---|------|------|--------|
| 1 | `domain exceptions` | `backend/common/exceptions.py` | 17 |
| 2 | `accounts services` | `backend/apps/accounts/services.py` | 15 |
| 3 | `common/views` (`StorefrontAPIView`, `BackofficeAPIView`) | `backend/common/views.py` | 14 |
| 4 | `common/serializers` | `backend/common/serializers.py` | 13 |
| 5 | `orders services` | `backend/apps/orders/services.py` | 11 |
| 6 | `common/audit` | `backend/common/audit.py` | 11 |
| 7 | `orders backoffice views` | `backend/apps/orders/apis/backoffice/views.py` | 10 |
| 8 | `common/permissions` | `backend/common/permissions.py` | 9 |
| 9 | `orders models` | `backend/apps/orders/models.py` | 9 |
| 10 | `BaseModel` | `backend/common/models.py` | 5 |

`common/exceptions.py` is the true centre of the backend: every app's exception module and most services import from it. Changing an exception class signature touches all five apps.

### Frontend

| # | Node | File | Degree |
|---|------|------|--------|
| 1 | `storefrontApi` / `backofficeApi` | `frontend/app/services/api.ts` | 28 |
| 2 | `Domain Types` | `frontend/app/types/index.ts` | 21 |
| 3 | `usePersian` | `frontend/app/composables/usePersian.ts` | 21 |
| 4 | `GooeyButton` | `frontend/app/components/ui/GooeyButton.vue` | 17 |
| 5 | `useCmsStore` | `frontend/app/stores/cms.ts` | 17 |
| 6 | `useAuthStore` | `frontend/app/stores/auth.ts` | 16 |
| 7 | `useMenuStore` | `frontend/app/stores/menu.ts` | 12 |
| 8 | `useCartStore` | `frontend/app/stores/cart.ts` | 11 |
| 9 | `useDialogControl` | `frontend/app/composables/useDialogControl.ts` | 9 |
| 10 | `mockDatabase` | `frontend/app/services/mockDatabase.ts` | 8 |

## Communities

### Frontend

**0 — App Shell & Layout** (9 nodes): `app.vue` and the persistent chrome — header, footer, announcement bar, cart drawer, cart pill, mobile drawer, search and auth modals.

**1 — Storefront Pages & Sections** (19 nodes): 12 customer routes plus the 7 section components they compose. Loose cohesion — pages share `ProductCard` and the stores but are otherwise independent.

**2 — Backoffice Console** (10 nodes): `BackofficeShell` plus 9 admin routes. The tightest frontend community: 8 of 9 pages import the shell, all 9 talk to `backofficeApi`.

**3 — State (Pinia Stores)** (8 nodes): `cart`, `cms`, `auth`, `backoffice`, `menu`, `favorites`, `notifications`, `ui`. Internal edges matter: `auth` hydrates `favorites` and `notifications`; `cart` reads `cms`.

**4 — API & Mock Backend** (4 nodes): `api.ts` over `mockDatabase`, `mockSeed`, `searchEngine`. This is a simulation, not an HTTP layer.

**5 — UI Primitives** (8 nodes): near-leaves — they import almost nothing internal, which is what makes them safe to restyle.

**6 — Loading Skeletons** (5 nodes): all compose `SkeletonBlock`.

**7 — Utilities, i18n & Types** (8 nodes): `types/index.ts`, `usePersian`, `useDialogControl`, `cn`, `jalali`, `wheelPhysics`, the `lib/utils` shim, `main.css`.

### Backend

**8 — Accounts & Auth** (22 nodes): customers, staff, OTP, JWT, rewards, audit log, and both API surfaces for them. The largest backend community.

**9 — Catalog** (15 nodes): products, categories, add-ons, favourites, trigram search with Persian text normalization, menu caching.

**10 — CMS** (12 nodes): restaurant settings, site sections, media. Note `apis/serializers.py` is shared by both storefront and backoffice — one of the few shared modules in the backend.

**11 — Orders & SSE** (16 nodes): the order state machine, promo codes, analytics, reporting, and the Server-Sent Events module.

**12 — Payments** (13 nodes): Zarinpal v4 integration with idempotent verification, plus the callbacks into orders.

**13 — Common Infrastructure** (14 nodes): `BaseModel`, base views, permissions, exceptions, exception handler, cache, Redis, audit, SMS, image processing, OpenAPI helpers, deploy checks, staging seed.

**14 — Config & Tests** (8 nodes): settings, URL trees, Celery, the two OpenAPI schemas, and the aggregated test suite.

## Surprising connections

1. **Zero frontend ↔ backend edges.** The strongest structural fact in the repo, and the one most likely to waste an agent's time if it isn't known.

2. **`backend/common/audit.py` → `backend/apps/accounts/models.py`.** The shared infrastructure layer imports upward into an app. `AuditLog` lives in `accounts` while the helper that writes it lives in `common`, so `common` is not a leaf.

3. **`backend/apps/accounts/services.py` → `apps/orders/sse.py` and `→ apps/cms/selectors.py`.** The accounts service reaches into two other apps — and both imports are function-local, deliberately deferred to avoid a circular import at module load.

4. **`backend/apps/catalog/services.py` → `backend/apps/accounts/models.py`.** Catalog writes touch the `Customer` model (favourites), so the two most "independent" apps are coupled.

5. **`backend/apps/payments/services.py` → `apps/orders/services.py`.** Payment verification calls `mark_order_paid` and `revalidate_order_for_payment`, then publishes an SSE event. Payments depends on orders; orders never depends on payments.

6. **`pages/products/index.vue` → `pages/menu.vue`** (frontend). A route re-exports another route — `/products` and `/menu` are the same page.

7. **`pages/account.vue`, `pages/payment/result.vue` and `BackofficeShell.vue` → `mockDatabase`.** Three UI files bypass the API facade and touch the database module directly.

8. **`AuroraBackground` has degree 0.** Dead component.

9. **URL wiring is invisible to import analysis.** `config/api_urls_storefront.py` and `api_urls_backoffice.py` mount app routers via `include("apps...")` strings, and `config/celery.py` discovers tasks by autodiscovery. Neither produces an import edge, so the graph under-reports how routing and task dispatch are connected.

## Suggested questions

1. Which files must change if `BusinessException` gains a required argument?
2. How does an order travel from placement to a paid, tracked order?
3. Why does `common/` import from `apps/accounts/`?
4. Which backend modules have no tests?
5. What does the frontend actually call, and where would a real HTTP client have to go?
6. Where is the boundary between `selectors.py` and `services.py`, and is it respected everywhere?
7. Which frontend components are dead code?

## Honesty notes

- All edges are `EXTRACTED`. No `INFERRED` or `AMBIGUOUS` edges exist, because no semantic/LLM extraction was run.
- `backend/tests/` is one aggregated node, not 25. Its edges point at the five modules the suite imports most.
- Dynamic imports are recorded: `app.vue` loads `MobileDrawer` and `CartDrawer` through `defineAsyncComponent`, marked `renders`.
- Bare-package imports (`vue`, `pinia`, `three`, `django`, `rest_framework`, …) are external and were not turned into nodes.
- Files with no internal imports (`TestimonialsSection.vue`, `TubelightNavbar.vue`, `AuroraBackground.vue`, `payments/zarinpal.py`, `common/sms.py`, `common/redis_client.py`, `common/checks.py`) appear as isolated or near-isolated nodes. That reflects reality, not missing data.
- `frontend/nuxt.config.ts`, `backend/config/settings.py` and `backend/manage.py` are entry points that nothing imports; `settings.py` is modelled anyway because everything depends on it at runtime.
