# CLAUDE.md — fastfoody

Two applications live in this repo:

| Path | What it is |
|------|------------|
| `frontend/` | Nuxt 4 + Vue 3 + Tailwind 4 storefront and admin console (Persian, RTL) |
| `backend/`  | Django + DRF API server (PostgreSQL, Redis, Celery, Zarinpal) |

## graphify

A pre-built knowledge graph of **both** applications is in `graphify-out/`. Use it before reading source files — it is the cheap way to answer "where does this live" and "what breaks if I change this".

| File | Use it for |
|------|------------|
| `graphify-out/graph.json` | 171 nodes, 381 edges, 15 communities. Machine-readable. |
| `graphify-out/GRAPH_REPORT.md` | God nodes, community breakdown, cross-app connections. Read this first. |
| `graphify-out/graph.html` | Interactive visualization — open in a browser. |

- For any codebase, architecture or dependency question, query the graph first: `graphify query "<question>"`, or read `graph.json` and traverse it inline if the CLI isn't installed.
- `graphify path "A" "B"` for module relationships, `graphify explain "<concept>"` for one node.
- Only open source files once the graph tells you which ones matter.
- After structural changes, refresh with `graphify update .` or `/graphify . --update`.

The graph was built 2026-12-02 by manual static extraction of every internal import. If it disagrees with the code, the code wins — rebuild it.

## The most important thing to understand

**The frontend does not talk to the backend.** There is no HTTP client anywhere in `frontend/app` — no `$fetch`, no `axios`, no `useFetch`, no base URL. `frontend/app/services/api.ts` is a ~2,500-line mock implementation that reads and writes an in-browser database (`mockDatabase.ts`, seeded by `mockSeed.ts`).

So there are two parallel worlds:

- `frontend/app/services/api.ts` — `storefrontApi` / `backofficeApi`, mock-backed, what the running site actually uses.
- `backend/` — the real Django API, documented in `backend/README.md` and `backend/docs/`.

A task that says "add an endpoint" needs to be pinned to one of these. Changing the backend will not change what the frontend does.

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

There are 25 test files under `backend/tests/`, covering the order flow, payments, SSE, permissions, N+1 queries and governance.

### Read the docs before the code

`backend/README.md` is a full guide (setup, request flow, per-module detail, API reference). Also `backend/PROJECT_CONTEXT.md`, and in `backend/docs/`: `API_DESIGN.md`, `DATABASE_DESIGN.md`, `DECISIONS_AND_ASSUMPTIONS.md`, `DEPLOYMENT.md`, `USER_FLOWS_AND_SCENARIOS.md`, `ADMIN_FLOWS_AND_FEATURES.md`.

## Frontend

```
cd frontend
npm run dev       # nuxt dev
npm run build     # nuxt build
npm run generate  # nuxt generate
```

No test runner or linter is configured; `vue-tsc` is available for type checks.

```
frontend/app/
  app.vue             root; wires all stores, mounts shell chrome
  pages/              12 storefront routes + 12 backoffice routes
  components/         shell, storefront sections, ui/ primitives, skeletons/
  stores/             8 Pinia stores
  services/           api.ts facade + mockDatabase + mockSeed + searchEngine
  composables/        usePersian (fa-IR formatting), useDialogControl
  types/index.ts      every shared interface (type-only)
  utils/              cn, jalali, wheelPhysics
  assets/css/main.css Tailwind entry + RTL base + tokens
```

## Where to look, by task

Degree counts are from the graph — higher means more of the codebase depends on it.

| Task | Go to |
|------|-------|
| Frontend data shape | `app/types/index.ts` (21 links) |
| Frontend API behaviour | `app/services/api.ts` → `storefrontApi` (:1219) or `backofficeApi` (:2525) — 28 links, highest-risk file in the frontend |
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
| Any search field | frontend `app/components/ui/ExpandableSearchBar.vue` — the only permitted search bar |

## Conventions that are easy to get wrong

- **RTL is global** on the frontend (`dir="rtl"` in `nuxt.config.ts`). Use logical CSS properties, never hardcoded `left`/`right` spacing.
- **Never format numbers or dates inline** in the frontend — go through `usePersian` for fa-IR digits, currency and Jalali dates.
- **Every dropdown is `AnimatedDropdown`** (`frontend/app/components/ui/AnimatedDropdown.vue`). No native `<select>`, no hand-rolled option lists, no second dropdown component. It owns teleporting to `body`, viewport flipping, keyboard navigation, Escape, click-outside, focus return and RTL alignment — `v-model` plus `@change` replace `<select>` semantics, so move any native `required` into the submit handler. Pass `:teleport="false"` only inside a popup that handles its own outside clicks (`DatePicker.vue`).
- **Every arrow CTA is `ArrowFillButton`** (`frontend/app/components/ui/ArrowFillButton.vue`). No arrow icon inside `GooeyButton`, no hand-rolled pill with a trailing arrow. It owns the circle-to-pill fill, `clip-path` label reveal, two-arrow slide, RTL mirroring, touch press state and reduced-motion fallback. Sizes are `xs`/`sm`/`md`/`lg`; `to`/`href` switch it to `NuxtLink`/`<a>`. Back-navigation links and inline chevrons stay plain.
- **Every search field is `ExpandableSearchBar`** (`frontend/app/components/ui/ExpandableSearchBar.vue`). No hand-rolled search inputs, no second search component, no permanently expanded search fields — header triggers, page-level search and backoffice filter forms all use it. A 40px circle expands into the field; `expandDirection` is physical (`left` is correct for RTL), `variant` is `light`/`soft`/`dark`, `v-model` is optional, and `@search` carries the trimmed value. It owns the expand transition, auto-focus, click-outside, Escape with focus return, Enter submission, `inert` on the collapsed panel and reduced-motion fallback. It renders no `<form>`, so it nests inside existing filter forms.
- **`~/utils/cn` and `~/lib/utils` both export `cn`.** Prefer `~/utils/cn`.
- **`/products` and `/menu` render the same page** — `pages/products/index.vue` re-exports `pages/menu.vue`.
- **Layering leak in the frontend:** `pages/account.vue`, `pages/payment/result.vue` and `BackofficeShell.vue` import `services/mockDatabase.ts` directly instead of going through `api.ts`.
- **three.js is only used by `components/ui/NimbuMirchi.vue`**, reached only from the home page.
- Frontend styling is governed by `frontend/DESIGN_SYSTEM.md`; check it before inventing visual patterns.
- Backend errors must be `BusinessException` subclasses so `common/exception_handler.py` renders the standard envelope. Don't return bare `Response({...}, 400)`.

## Repo

Remote: `https://github.com/meytiii/pizza-pablo`, branch `main`. The always-on rule in `.agents/rules/auto-commit.md` requires a Conventional Commits message plus push after each completed task.

Local agent skills live in `.agents/skills/` (including `graphify`); always-on rules in `.agents/rules/`.
