# Claude Agent Directives — Pizza Pablo (پیتزا پابلو)

This document establishes project-specific instructions and operating rules for Claude-based coding agents working on the `frontend/` application of **پیتزا پابلو (Pizza Pablo)** in the `fastfoody` repository.

It is the Claude counterpart to `frontend/GEMINI.md` and `frontend/AGENT.md`. Visual authority always belongs to `frontend/DESIGN_SYSTEM.md`; where those files disagree on styling, the design system wins.

---

## 1. Project Understanding & Repository Architecture

### 1.1. Project Overview
**Pizza Pablo (پیتزا پابلو)** is a restaurant and online ordering platform for a single-location Iranian fast-food restaurant. It ships a customer-facing storefront and a staff backoffice dashboard in one Nuxt application. The visual identity is a white-dominant canvas carrying Crimson Red (`#C81E1E`) and Obsidian Black (`#141414`) brand weight, with Flame Orange (`#EA580C`) and Amber Yellow (`#F59E0B`) accents. The interface is Persian-first and right-to-left, with localized Persian numerals (`۰-۹`) and Toman pricing.

### 1.2. Technology Stack
- **Framework:** Nuxt 4 (`app/` directory convention), Vue 3.5 Composition API with `<script setup lang="ts">`, TypeScript.
- **Styling:** Tailwind CSS 4 through the `@tailwindcss/vite` plugin. Tokens live in `app/assets/css/main.css` inside the `@theme` block. There is no `tailwind.config.js` and no legacy JS config.
- **State:** Pinia via `@pinia/nuxt` — `cart`, `auth`, `menu`, `cms`, `backoffice`, `favorites`, `notifications`, `ui`.
- **Supporting packages:** `@nuxt/icon` plus Font Awesome, Hugeicons, Phosphor, Remix and Lucide sets, `three` for visual effects, `vue-sonner` for toasts, `vue-router`, `clsx` and `tailwind-merge`.
- **Data access:** typed client in `app/services/api.ts`; domain types in `app/types/index.ts`.
- **Localization:** `dir="rtl"` and `lang="fa"` are set in `nuxt.config.ts` `app.head`; Persian formatting helpers live in `app/composables/usePersian.ts` (`toPersianDigits`, `formatToman`, `formatTime`); Jalali helpers live in `app/utils/jalali.ts`.

### 1.3. Directory Conventions
- `app/components/` — reusable UI; primitives belong in `app/components/ui/`, loading states in `app/components/skeletons/`, backoffice chrome in `app/components/backoffice/`.
- `app/pages/` — route-level views only.
- `app/composables/` — reactive logic and headless behavior.
- `app/stores/` — Pinia stores; all shared client state belongs here, not in page components.
- `app/services/` — API client plus `mockDatabase.ts` / `mockSeed.ts`, which are local-development fixtures only.
- `app/utils/` — pure helpers (`jalali`, `wheelPhysics`, `cn`).
- `app/assets/css/main.css` — `@font-face` declarations for IRANYekan (loaded from `public/fonts/`) and the `@theme` token block.

Routes in use: storefront (`/`, `/menu`, `/products`, `/products/[slug]`, `/checkout`, `/orders`, `/orders/[id]`, `/lucky-wheel`, `/about`, `/account`, `/payment/gateway`, `/payment/result`) and backoffice (`/backoffice`, `login`, `orders`, `catalog`, `customers`, `cms`, `analytics`, `promo-codes`, `rewards`).

### 1.4. Commands
```bash
npm install
npm run dev
npm run build
npm run generate
npm run preview
npx vue-tsc --noEmit
```

The backend is a Django REST API served at `/api/v1/storefront/` and `/api/v1/backoffice/`; consult `backend/PROJECT_CONTEXT.md` for the contract rather than guessing endpoint shapes.

### 1.5. Core References
- **`frontend/DESIGN_SYSTEM.md`:** authoritative source for color, typography, spacing, elevation, components, responsive behavior and motion.
- **`initiation.md`:** business requirements, feature scope and brand constraints.
- **`reference.png`:** visual benchmark for composition and section rhythm.
- **`frontend/AGENT.md`:** universal engineering standards for all agents.
- **`backend/PROJECT_CONTEXT.md`:** verified API, data model and business-rule reference.

The palette in the root `AGENTS.md` (forest green and muted gold) is stale. The current system is crimson, obsidian black, flame orange and amber yellow as defined in `DESIGN_SYSTEM.md` and `main.css`. Never reintroduce the old green values.

---

## 2. Mandatory Design-System Compliance Rule

> [!IMPORTANT]
> **Before implementing, modifying, refactoring, or removing ANY frontend UI/UX element, you MUST consult `frontend/DESIGN_SYSTEM.md` and ensure that your proposed change strictly complies with its rules.**

This rule is strictly non-negotiable and applies unconditionally to:
- Creating new pages, layouts, or routes.
- Modifying or refactoring existing views and components.
- Selecting colors, background surfaces, text treatments, or borders.
- Applying margin, padding, column gaps, and layout grids.
- Choosing font sizes, weights, line heights, and letter spacing.
- Structuring desktop, tablet, and mobile responsive adaptations.
- Configuring animation timings, physics springs, transitions, and hover states.
- Formatting customer-facing prices, numerals, dates, and currency labels.
- Ensuring touch targets, contrast ratios, and keyboard accessibility.

### 2.1. Handling Design Conflicts & Extensions
If a request requires a pattern not covered by, or conflicting with, `frontend/DESIGN_SYSTEM.md`:
1. **Identify the conflict:** name the specific discrepancy against the existing tokens.
2. **Explain the reason:** state why the proposed pattern deviates (contrast, spacing scale, brand harmony).
3. **Align before proceeding:** never silently introduce ad-hoc hex values, arbitrary pixel spacing, or unapproved effects.
4. **Extend deliberately:** when an approved change establishes a new reusable rule, update `frontend/DESIGN_SYSTEM.md` first, then apply it.

---

## 3. Frontend Development Directives

### 3.1. Code Quality & Architecture
- **Read before writing:** inspect existing components, composables and stores before creating anything. Never rebuild a button, modal, drawer or input that already exists.
- **Layering:** pages orchestrate; components render; composables hold behavior; stores hold shared state; `app/services/api.ts` holds transport. Do not call `$fetch` directly from a page when a store or service already owns that endpoint.
- **No unnecessary dependencies:** the stack already covers styling, icons, motion, toasts and 3D. Do not add libraries for problems the stack solves.
- **Strict typing:** no `any`; extend `app/types/index.ts` when the API contract grows.
- **Mock fixtures stay in development:** `mockDatabase.ts` and `mockSeed.ts` exist for local work; production paths must go through `api.ts`.

### 3.2. RTL & Persian Typography Standards
- RTL is configured globally in `nuxt.config.ts`; never set `dir` per component. Use CSS logical properties (`margin-inline-start`, `padding-inline-end`, `inset-inline-start`). Hardcoded `left`, `right`, `margin-left`, `margin-right` are prohibited.
- Use `IRANYekan` for all text, and route every customer-facing number through `usePersian` (`formatNumber`, `formatToman`) instead of formatting inline.
- Mirror directional icons (arrows, forward chevrons); keep non-directional icons (search, cart, user, star) un-mirrored.
- Prices are integer Toman on the wire; format them for display, never for storage.

### 3.3. Motion & Micro-Interactions
- **Springs and easing:** physics springs (`stiffness: 300`, `damping: 30`) for interruptible drawers and gestures; strong custom `ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) under `300ms` for state changes. Never `ease-in`, never `transition: all`.
- **Tactile and entry discipline:** pressables use `:active { transform: scale(0.97) }`; entrances start from `scale(0.95)` + `opacity: 0`, never `scale(0)`; popovers are origin-aware via `transform-origin`; modals stay centered; hover transforms are gated behind `@media (hover: hover) and (pointer: fine)`.
- **Performance and restraint:** animate only `transform` and `opacity` (restrained `clip-path`), prefer CSS transitions over keyframes for interruptible UI, never animate keyboard-initiated shortcuts, use Sonner for non-blocking feedback, and respect `prefers-reduced-motion`.
- When reviewing motion, report findings in a `Before | After | Why` table.

### 3.4. Dropdowns & Select Controls

> [!IMPORTANT]
> **Every dropdown in the frontend is `app/components/ui/AnimatedDropdown.vue`.** Never write a native `<select>`, never hand-roll an option list, and never add a competing dropdown component. This covers filters, sort menus, form selects, pickers and navigation menus.

```vue
import AnimatedDropdown from '~/components/ui/AnimatedDropdown.vue'

<AnimatedDropdown
  id="ord-status"
  v-model="filters.status"
  :options="statusOptions"
  label="وضعیت سفارش"
  variant="soft"
  block
  class="py-2.5"
  @change="fetchOrders(true)"
/>
```

| Prop | Use |
| --- | --- |
| `options` | `Array<{ value, label, description?, disabled?, href? }>` |
| `v-model` | Selected `value`; `v-model.number` coerces to `Number` |
| `@change` / `@select` | New value / whole option; `change` fires only on a real change |
| `variant` | `outline` (default), `soft` (`#F3F1ED` fields), `ghost` |
| `size` | `sm`, `md` (default), `lg` |
| `block`, `align` | Full width; panel `start` (default), `end`, `center` |
| `teleport` | `true` by default; `false` only inside a popup that owns its own outside-click handling (`DatePicker.vue`) |

- The panel teleports to `body`, flips above the trigger when space is short, and clamps to the viewport. Keyboard navigation, Escape, click-outside, focus return and RTL alignment are built in — do not reimplement them.
- Keep the page's `<label for="...">` working by passing the same `id`. Native `required` no longer applies; validate in the submit handler.
- Sizing overrides go through `class` and merge via `tailwind-merge`.

### 3.5. Arrow Buttons

> [!IMPORTANT]
> **Every call-to-action that shows an arrow is `app/components/ui/ArrowFillButton.vue`.** Never put `ArrowLeft`/`ArrowRight` inside `GooeyButton`, and never hand-roll a pill with a trailing arrow. This applies to every new CTA that needs an arrow, anywhere in the storefront or backoffice.

```vue
import ArrowFillButton from '~/components/ui/ArrowFillButton.vue'

<ArrowFillButton
  size="lg"
  btn-text="مشاهده منو"
  aria-label="مشاهده منو و سفارش آنلاین"
  @click="scrollToMenu"
/>
```

| Prop | Use |
| --- | --- |
| `btnText` / default slot | Button label |
| `to` / `href` | Render `NuxtLink` / `<a>`; omit both to render a `<button>` |
| `type`, `disabled` | Button-only attributes |
| `size` | `xs` (card action rows), `sm`, `md` (default), `lg` (hero) |
| `block` | Full width |
| `bgColor`, `textColor`, `borderColor` | Surface and label colors |
| `fillBgColor`, `fillTextColor`, `hoverFillBgColor`, `hoverFillTextColor` | Circle and hover-fill colors |
| `arrowColor`, `hoverArrowColor` | Arrow colors; default to the fill text colors |
| `animationDuration` | Fill duration in ms, default `450` |

- The fill-on-hover choreography, `clip-path` label reveal, two-arrow slide, RTL mirroring, touch press state, focus ring and reduced-motion fallback are built in — do not reimplement them.
- Use it for primary/secondary CTAs, hero buttons, submit buttons and card action pills. Back-navigation links, inline list chevrons and icon-only controls stay plain.
- Geometry flows from CSS custom properties: pick a `size` and pass layout classes only, never hardcoded height, padding or font size.

### 3.6. Search Bars

> [!IMPORTANT]
> **Every search field in the frontend is `app/components/ui/ExpandableSearchBar.vue`.** Never hand-roll a search input, never add a competing search component, and never leave a permanently expanded search field on a page. This covers header triggers, page-level search, and backoffice filter forms.

```vue
import ExpandableSearchBar from '~/components/ui/ExpandableSearchBar.vue'

<ExpandableSearchBar
  v-model="filters.search"
  expand-direction="left"
  :width="300"
  variant="soft"
  placeholder="کد سفارش، کد اشتراک VIP، موبایل یا نام"
  label="جستجوی سفارش"
  @search="fetchOrders(true)"
/>
```

| Prop | Use |
| --- | --- |
| `v-model` | Optional controlled value; omit it for a self-managed field that clears when closed |
| `expandDirection` | `left` (default, correct for RTL) or `right`; physical, not logical |
| `width` | Expanded panel width in px, default `280` |
| `variant` | `light` (light surfaces), `soft` (`#F3F1ED` backoffice fields), `dark` (storefront header) |
| `placeholder`, `label` | Field placeholder and accessible name |
| `defaultOpen`, `disabled` | Start expanded; disable the trigger |

- **Events:** `search` carries the trimmed value on Enter or the submit icon; `update:modelValue` fires per keystroke; `open` / `close` report state changes.
- **Built in, never reimplemented:** the collapse/expand transition, auto-focus, click-outside dismissal, Escape with focus return, Enter submission, `inert` on the collapsed panel, RTL-aware inner mirroring, viewport clamping and `prefers-reduced-motion` fallback.
- **Forms:** the component renders no `<form>`, so it nests inside an existing filter form without nesting forms. Enter emits `search` and never submits the surrounding form — call the fetch from `@search`.
- **Header use:** submitting the header bar calls `uiStore.openSearch(query)`, which seeds `SearchModal.vue`; do not bypass the modal.

---

## 4. Anti-Slop & Professional Craft Standards

### 4.1. Absolute "NO COMMENT" Rule & Zero-Slop Hygiene
- **No comments in any code, under any condition:** no `//`, `/* */`, `/** */`, `<!-- -->`, or `#` commentary. Code must be self-explanatory through naming, modularity and strict types. No `TODO` or `FIXME` placeholders either.
- **No cliché layouts:** no generic 3-card grids, saturated neon gradients, glassmorphism cards-in-cards, or floating pill badges above titles and heroes.
- **No synthetic placeholders:** ship complete implementations. Do not stub templates or mask missing logic with fake data.

### 4.2. Natural Copywriting
- Write warm, appetizing, concise Persian copy for customer surfaces.
- Strip corporate AI vocabulary (testament, pivotal, delve, landscape, tapestry, vibrant, nestled) from both UI copy and documentation.

### 4.3. Communication Efficiency
- Keep chat responses dense and high-signal. Drop filler, redundant apologies, and unrequested overviews.
- Code, commit messages and documentation keep standard formatting.

### 4.4. Verification Before Reporting Done
- After a change, run `npm run build` or `npx vue-tsc --noEmit` when the edit touches types or component contracts, and say what was actually executed.
- Never report a green build or a passing check that was not run. If verification was skipped, state it plainly.
- Check RTL rendering, mobile breakpoints and focus states for any visual change before calling it finished.

---

## 5. Automated Git Commit & Push Workflow

Whenever completing a task, feature, bugfix, or documentation milestone, commit and push the changes:

1. **Write a comprehensive commit message:**
   - **Summary:** imperative Conventional Commits title (`feat`, `fix`, `docs`, `refactor`, `style`, `chore`).
   - **Body:** why the change was made, which files and components were touched, and confirmation of design-system compliance.
2. **Stage and commit:** stage only the files you changed. Never stage `.env`, secrets, `node_modules/`, `.nuxt/`, `.output/`, or caches. Run `git commit -m "<Summary>" -m "<Description>"`.
3. **Push to main:** push to `main` on `https://github.com/meytiii/fastfoody` with `git push origin main`, then report the commit hash.
