# CLAUDE.md — fastfoody

## graphify

This project has a pre-built knowledge graph in `graphify-out/`. **Use it before reading source files** — it is the cheap way to answer "where does this live" and "what breaks if I change this".

| File | Use it for |
|------|------------|
| `graphify-out/graph.json` | The graph itself (71 nodes, 209 edges, 8 communities). Machine-readable. |
| `graphify-out/GRAPH_REPORT.md` | God nodes, community breakdown, surprising connections, suggested questions. Read this first. |
| `graphify-out/graph.html` | Interactive visualization — open in a browser to explore visually. |

Rules:

- For any codebase, architecture, or dependency question, query the graph first: `graphify query "<question>"`, or read `graph.json` and traverse it inline if the CLI is not installed.
- Use `graphify path "A" "B"` for module relationships and `graphify explain "<concept>"` for a single node.
- Only open source files once the graph tells you which files matter. Do not grep or read the whole tree to orient yourself.
- After substantial structural changes (new page, new store, moved file), refresh the graph with `graphify update .` or `/graphify . --update`.

The graph was built on 2026-12-02 by manual static extraction of every internal `import` in `frontend/app`. If it disagrees with the code, the code wins — rebuild it.

## What this is

`pizza-pablo-frontend` — a Persian (fa-IR), RTL restaurant storefront plus an admin console, built with **Nuxt 4 + Vue 3 + TypeScript + Tailwind CSS 4 + Pinia**.

There is **no backend in this repo**. `frontend/app/services/api.ts` is a 2,500-line facade that reads and writes an in-browser mock database (`mockDatabase.ts`, seeded by `mockSeed.ts`). Any "API" work here means editing that facade, not calling a server.

## Commands

Run from `frontend/`:

```
npm run dev       # nuxt dev
npm run build     # nuxt build
npm run generate  # nuxt generate
npm run preview   # nuxt preview
```

No test runner and no linter are configured. `vue-tsc` is available for type checks.

## Layout

```
frontend/
  nuxt.config.ts        modules: @pinia/nuxt, @nuxt/icon; html lang=fa dir=rtl
  DESIGN_SYSTEM.md      authoritative UI/UX spec — read before styling anything
  app/
    app.vue             root; wires all stores, mounts shell chrome
    pages/              12 storefront routes + 10 backoffice routes
    components/         shell, storefront sections, ui/ primitives, skeletons/
    stores/             8 Pinia stores
    services/           api.ts facade + mockDatabase + mockSeed + searchEngine
    composables/        usePersian (fa-IR formatting), useDialogControl
    types/index.ts      every shared interface (type-only)
    utils/              cn, jalali, wheelPhysics
    assets/css/main.css Tailwind entry + RTL base + tokens
```

## Where to look, by task

Start at the right-hand file instead of searching. Degree counts are from the graph.

| Task | Go to |
|------|-------|
| Anything about data shape | `app/types/index.ts` (21 links) |
| Adding/changing an endpoint | `app/services/api.ts` → `storefrontApi` (:1219) or `backofficeApi` (:2525) (28 links — highest risk file) |
| Formatting a number, price or date | `app/composables/usePersian.ts` (21 links) |
| Site copy, banners, hours, media | `app/stores/cms.ts` (17 links) |
| Cart maths, add-ons, totals | `app/stores/cart.ts` |
| Login / OTP / session | `app/stores/auth.ts` + `app/components/AuthModal.vue` |
| Catalog, filters, categories | `app/stores/menu.ts` |
| Customer-facing order flow | `pages/checkout.vue` → `pages/payment/gateway.vue` → `pages/payment/result.vue` → `pages/orders/[id].vue` |
| Admin order board | `pages/backoffice/index.vue` + `components/backoffice/BackofficeShell.vue` |
| Modal/drawer behaviour | `app/composables/useDialogControl.ts` |
| Shared button / image / skeleton | `app/components/ui/` |

## Conventions that are easy to get wrong

- **RTL is global** (`dir="rtl"` in `nuxt.config.ts`). Use logical CSS properties; do not hardcode `left`/`right` spacing.
- **Never format numbers or dates inline.** Go through `usePersian` so fa-IR digits, currency and Jalali dates stay consistent.
- **`~/utils/cn` and `~/lib/utils` both export `cn`.** Prefer `~/utils/cn`; `lib/utils` is a compatibility shim.
- **`/products` and `/menu` render the same page** — `pages/products/index.vue` re-exports `pages/menu.vue`. A change to `menu.vue` changes both URLs.
- **Layering leak to be aware of:** `pages/account.vue`, `pages/payment/result.vue` and `BackofficeShell.vue` import `services/mockDatabase.ts` directly instead of going through `api.ts`. Preserve that or fix it deliberately — do not assume the facade is the only entry point.
- **three.js is only used by `components/ui/NimbuMirchi.vue`**, reached only from the home page. Keep it out of other routes.
- Styling decisions are governed by `frontend/DESIGN_SYSTEM.md`; check it before inventing new visual patterns.

## Repo

Remote: `https://github.com/meytiii/fastfoody`, branch `main`. The always-on rule in `.agents/rules/auto-commit.md` requires a Conventional Commits message plus push after each completed task.

## Agent skills

Local skills live in `.agents/skills/` (including `graphify`); always-on rules live in `.agents/rules/`.
