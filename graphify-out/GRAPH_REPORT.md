# Graph Report — fastfoody

Built by graphify on 2026-12-02 from `frontend/app` (71 files, 209 internal edges, 8 communities).

> Build mode: **manual static extraction**. Every edge below was resolved from a real `import`/`re-export` statement found with ripgrep, so all 209 edges are `EXTRACTED` — none are guessed. The `graphifyy` Python package could not run in the build session (sandbox unavailable), so AST parsing, Louvain clustering and the analysis sidecar were reproduced by hand instead of by graphify's own extractor. Re-run `/graphify . --update` once Python + `graphifyy` are installed to regenerate natively.

## Corpus

```
Corpus: 71 files
  code:     71 files (vue, ts)
  docs:      0
  papers:    0
  images:    0
  video:     0
```

Excluded from the scan: `frontend/node_modules`, `frontend/.output`, `frontend/public`, `frontend/svg`, `frontend/img`, `.git`, `.agents`. `frontend/nuxt.config.ts` was read but is not modelled as a node because nothing in `app/` imports it.

Token cost: 0 in / 0 out (structural extraction only; no LLM was used).

## God nodes

Ranked by total degree (imports in + out). These are the files a task will almost always touch, and the ones worth reading first when you need to understand a change's blast radius.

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

`api.ts` alone is imported by 24 of the 71 files — roughly a third of the codebase. Changing its signature is the single highest-risk edit in this project.

## Communities

**0 — App Shell & Layout** (9 nodes): `app.vue` plus the persistent chrome — header, footer, announcement bar, cart drawer, cart pill, mobile drawer, search and auth modals. Everything here is mounted once and lives for the whole session.

**1 — Storefront Pages & Sections** (19 nodes): the 12 customer-facing routes and the 7 section components they compose (`HeroSection`, `SpecialOffers`, `CategoryNav`, `ProductCard`, `ProductDetailModal`, `ReservationSection`, `TestimonialsSection`). Cohesion is moderate: pages share `ProductCard` and the stores but otherwise stay independent.

**2 — Backoffice Console** (10 nodes): `BackofficeShell` plus 9 admin routes. This is the tightest community in the graph — 8 of the 9 pages import the shell, and all 9 talk to `backofficeApi`.

**3 — State (Pinia Stores)** (8 nodes): `cart`, `cms`, `auth`, `backoffice`, `menu`, `favorites`, `notifications`, `ui`. Note the internal edges: `auth` hydrates `favorites` and `notifications`; `cart` reads `cms`; `favorites` and `notifications` both depend on `auth`.

**4 — API & Mock Backend** (4 nodes): `api.ts` (2,500+ lines) over `mockDatabase`, `mockSeed` and `searchEngine`. There is no HTTP server in this repo — the entire backend is simulated in the browser and persisted locally.

**5 — UI Primitives** (8 nodes): `GooeyButton`, `LazyImage`, `LazySection`, `SkeletonBlock`, `DatePicker`, `NimbuMirchi` (three.js), `TubelightNavbar`, `AuroraBackground`. These are leaves — they import almost nothing internal, which is what makes them safe to restyle.

**6 — Loading Skeletons** (5 nodes): five skeleton components, all of which do nothing but compose `SkeletonBlock`.

**7 — Utilities, i18n & Types** (8 nodes): `types/index.ts`, `usePersian` (fa-IR formatting), `useDialogControl`, `cn`, `jalali`, `wheelPhysics`, the `lib/utils` shim and `main.css`.

## Surprising connections

These are real edges in the graph that cut across the expected layering:

1. **`pages/products/index.vue` → `pages/menu.vue`** — a route imports another route and re-exports it. `/products` and `/menu` render the same page. Editing `menu.vue` silently changes two URLs.

2. **`pages/account.vue` → `mockDatabase`, `pages/payment/result.vue` → `mockDatabase`, `BackofficeShell` → `mockDatabase`** — three UI-layer files import the database module directly instead of going through `api.ts`. This bypasses the facade entirely (e.g. `MockApiError`, `readMockAuthSession`, `resetMockEnvironment`). It is the one place where the store → api → db layering leaks.

3. **`CartDrawer` → `SkeletonBlock`** — the drawer imports the raw shimmer primitive directly rather than using a skeleton component. It is the only non-skeleton consumer of `SkeletonBlock` outside community 6.

4. **`lib/utils.ts` → `utils/cn.ts`** — two import paths resolve to the same `cn()` helper (`~/utils/cn` and `~/lib/utils`). Harmless today, but it means a grep for one path will miss call sites using the other.

5. **`NimbuMirchi` (three.js) is reachable only from `pages/index.vue`** — a ~0.19 MB WebGL dependency is loaded by the home page alone. Any bundle-size work starts here.

6. **`AuroraBackground` has degree 0** — it exists in the UI primitives folder but nothing imports it. Dead component.

7. **`stores/ui.ts` has 4 inbound edges and zero outbound** — it is imported by `AnnouncementBar`, `MobileDrawer`, `SearchModal` and `TheHeader`, and depends on nothing. It is the only store with no dependencies, which makes it the safest place to add shared UI state.

## Suggested questions

1. What breaks if I change the shape of `storefrontApi`?
2. How does an order get from checkout to the backoffice live board?
3. Why do three UI files import `mockDatabase` directly instead of going through `api.ts`?
4. Which files must I re-check when I change `useCmsStore`?
5. How does `/products` differ from `/menu`?
6. What is the shortest path from `AuthModal` to the mock database?
7. Which components are dead code?

## Honesty notes

- All edges are `EXTRACTED` from import statements. No `INFERRED` or `AMBIGUOUS` edges exist in this build, because no semantic/LLM extraction was run.
- Dynamic imports are included: `app.vue` loads `MobileDrawer` and `CartDrawer` through `defineAsyncComponent`, and those edges are recorded as `renders`.
- Unresolved by design: bare-package imports (`vue`, `pinia`, `lucide-vue-next`, `three`, `vue-sonner`, `clsx`, `tailwind-merge`) are external and were not turned into nodes.
- `frontend/app/components/ui/TubelightNavbar.vue` and `AuroraBackground.vue` have no inbound internal edges; `TestimonialsSection.vue` has none either. They are either dead or composed only via Nuxt auto-imports — verify before deleting.
