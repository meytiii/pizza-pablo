# Gemini Agent Directives — Pizza Pablo (پیتزا پابلو)

This document establishes project-specific instructions and operating rules for Gemini-based AI coding agents working on **پیتزا پابلو (Pizza Pablo)** in the `fastfoody` codebase.

---

## 1. Project Understanding & Repository Architecture

### 1.1. Project Overview
**Pizza Pablo (پیتزا پابلو)** is a restaurant and online ordering platform featuring a customer-facing web application and an administrative management dashboard. The user experience emphasizes high-quality food photography, bold crimson-red and obsidian-black accents on a white canvas, clean typography, and responsive, fluid interactions.

### 1.2. Technology Stack
- **Frontend (`frontend/`):** Nuxt 4 + Vue 3 + TypeScript + Tailwind CSS 4 + Pinia state management.
- **Backend (`backend/`):** Django + Django REST Framework (Python), PostgreSQL / SQLite.
- **Localization:** Native Persian (RTL) interface with localized Persian numerals (`۰-۹`) and English/Latin capability.

### 1.3. Core References
- **`frontend/DESIGN_SYSTEM.md`:** The authoritative, single source of truth for all UI, UX, styling, component design, color, typography, spacing, and interaction rules.
- **`initiation.md`:** Business requirements, feature specifications, brand identity, and project constraints.
- **`reference.png`:** Primary visual reference benchmark for page composition, section rhythms, and layout structures.

---

## 2. Mandatory Design-System Compliance Rule

> [!IMPORTANT]
> **Before implementing, modifying, refactoring, or removing ANY frontend UI/UX element, you MUST consult [`frontend/DESIGN_SYSTEM.md`](file:///c:/Users/Mahdi/Desktop/Stuf/Github/fastfoody/frontend/DESIGN_SYSTEM.md) and ensure that your proposed change strictly complies with its rules.**

This rule is **strictly non-negotiable** and applies unconditionally to:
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
If a user prompt or task requires a pattern not explicitly covered or seemingly conflicting with `frontend/DESIGN_SYSTEM.md`:
1. **Identify the conflict:** State the specific discrepancy between the request and the design system tokens.
2. **Explain the reason:** Detail why the proposed pattern deviates from established tokens (e.g. contrast, spacing scale, brand color harmony).
3. **Align before proceeding:** Never silently introduce ad-hoc HEX colors, arbitrary spacing pixels, or unapproved visual effects into the codebase.
4. **Extend deliberately:** When an approved architectural change establishes a new reusable design rule, update `frontend/DESIGN_SYSTEM.md` first to preserve single-source-of-truth integrity.

---

## 3. Frontend Development Directives

### 3.1. Code Quality & Architecture
- **Layered Nuxt 4 Structure:**
  - Modern Nuxt 4 directory structure (`app/` convention for components, pages, composables).
  - `components/`: Pure, reusable, accessible UI elements adhering strictly to design tokens.
  - `pages/`: Route-level views orchestrating page layouts and data fetching.
  - `composables/`: Reusable reactive business logic and headless API hooks.
  - `stores/`: Pinia state management for cart state, user session, and checkout progress.
  - Styling: Tailwind CSS 4 CSS-first `@theme` configuration without legacy JavaScript configs.
- **Read Before Writing:** Always inspect existing components and composables before creating new ones. Never reinvent an existing button, modal, or input component.
- **No Unnecessary Dependencies:** Rely on the established stack. Do not introduce extraneous animation, styling, or icon libraries when existing packages fulfill the requirement.

### 3.2. RTL & Persian Typography Standards
- Always enforce `dir="rtl"` and use CSS logical properties (`margin-inline-start`, `padding-inline-end`, `inset-inline-start`). Hardcoded `left`, `right`, `margin-left`, or `margin-right` in stylesheets are prohibited.
- Use `IRANYekanX` / `IRANYekan` for all text and localized Persian numerals (`۰-۹`) for all prices and quantities.
- Mirror directional icons (progress arrows, forward chevrons) while keeping non-directional icons (search, cart, user, star) un-mirrored.

### 3.3. Motion & Micro-Interactions (`emil-design-eng` & Emil Kowalski Philosophy)
- **Active Local Skill:** Follow `.agents/skills/emil-design-eng/SKILL.md` (`/emil-design-eng`) for every frontend build and UI review (using the structured `Before | After | Why` review table format when reviewing UI motion).
- **Springs & Easing:** Use physics-based springs (`stiffness: 300`, `damping: 30`) for interruptible drawers/gestures, and strong custom `ease-out` curves (`cubic-bezier(0.23, 1, 0.32, 1)`) kept under `300ms` for UI state changes. Never use `ease-in` or `transition: all`.
- **Tactile & Entry Discipline:** Give pressable controls `:active { transform: scale(0.97); }` (`active:scale-[0.97]`), never enter from `scale(0)` (start from `scale(0.95)` + `opacity: 0`), make popovers origin-aware (`transform-origin`), keep modals centered, and gate hover transforms behind `@media (hover: hover) and (pointer: fine)`.
- **Performance & Restraint:** Animate only compositor properties (`transform`, `opacity`, restrained `clip-path`), prefer CSS transitions over keyframes for interruptible UI, never animate keyboard-initiated shortcuts, use Sonner toasts for non-blocking feedback, and respect `prefers-reduced-motion`.

### 3.4. Dropdowns & Select Controls
- **Single Component Rule:** Every dropdown, select, picker menu and option list is `app/components/ui/AnimatedDropdown.vue`. Never write a native `<select>`, never hand-roll an option list, and never add a competing dropdown component.
- **Usage:**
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
- **Contract:** `options` is `Array<{ value, label, description?, disabled?, href? }>`; `v-model` holds the selected `value` and `v-model.number` coerces; `@change` emits the new value and `@select` the whole option. `variant` is `outline` (default), `soft` (`#F3F1ED` fields) or `ghost`; `size` is `sm`, `md`, `lg`; `block` fills the width; `align` is `start`, `end` or `center`.
- **Behaviour:** The panel teleports to `body`, flips above the trigger when space is short, clamps to the viewport, and already handles keyboard navigation, Escape, click-outside, focus return and RTL alignment. Do not reimplement them.
- **Constraints:** Pass `:teleport="false"` only inside a popup that owns its own outside-click handling (`DatePicker.vue`). Keep `<label for="...">` working by passing the same `id`; native `required` no longer applies, so validate in the submit handler. Sizing overrides go through `class` and merge via `tailwind-merge`.

### 3.5. Search Bars
- **Single Component Rule:** Every search field is `app/components/ui/ExpandableSearchBar.vue`. Never hand-roll a search input, never add a competing search component, and never leave a permanently expanded search field on a page.
- **Usage:**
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
- **Contract:** a `40px` circular `Search` trigger expands into a `h-10` pill with the input and a submit icon. `v-model` is optional — without it the bar manages and clears its own value on close. `@search` emits the trimmed value on Enter or the submit icon; `update:modelValue`, `open` and `close` are also available.
- **Props:** `expandDirection` (`left` default — the correct direction for this RTL product; physical, not logical), `width` (default `280`), `variant` (`light`, `soft` for `#F3F1ED` backoffice fields, `dark` for the storefront header), `placeholder`, `label`, `defaultOpen`, `disabled`.
- **Behaviour:** the expand transition, auto-focus, click-outside dismissal, Escape with focus return, Enter submission, `inert` on the collapsed panel, inner icon mirroring, viewport clamping and `prefers-reduced-motion` are built in. Do not reimplement them.
- **Forms:** the component renders no `<form>`, so it nests safely inside an existing filter form. Enter emits `search` and never submits the surrounding form — call the fetch from `@search`. In the header, `@search` calls `uiStore.openSearch(query)` to seed `SearchModal.vue`.

---

## 4. Anti-Slop & Professional Craft Standards

### 4.1. Absolute "NO COMMENT" Rule & Zero-Slop Hygiene
- **Absolute "NO COMMENT" Rule:** Absolutely NO comments in any code files under any conditions (no `//`, `/* */`, `/** */`, `<!-- -->`, `#`). All code must be 100% self-explanatory with clean naming, modular logic, and strict types. Never write or leave comments in code.
- **No Cliché Layouts:** Ban generic 3-card Bootstrap grids, saturated neon gradients, and nested glassmorphism cards.
- **No Synthetic Placeholders:** Write production-ready code with complete implementations. Do not leave placeholder functions, stubbed empty templates, or synthetic mock data masking real logic.

### 4.2. Natural Copywriting (`humanizer`)
- Eliminate formulaic AI corporate buzzwords (*testament, pivotal, delve, landscape, tapestry, vibrant, nestled within*).
- Deliver warm, authentic, concise, and appetizing Persian culinary copy.

### 4.3. Communication Efficiency (`caveman`)
- Provide dense, high-signal technical explanations. Eliminate conversational filler, redundant apologies, and unrequested boilerplate overviews.

---

## 5. Automated Git Commit & Push Workflow

Whenever completing a task, feature, bugfix, or documentation milestone, you MUST automatically commit and push your changes to the repository:

1. **Write Comprehensive Commit Message:**
   - **Summary (first line):** Clear imperative title using Conventional Commits format (`feat`, `fix`, `docs`, `refactor`, `style`, `chore`).
   - **Detailed Description (body):** Explain why changes were made, detail all modified files/components, and confirm design-system and architectural compliance.
2. **Stage & Commit:**
   - Ensure clean staging without accidental files (`.env`, secrets, caches).
   - Execute `git commit -m "<Summary>" -m "<Description>"`.
3. **Push to Main:**
   - Push immediately to the `main` branch of the remote repository (`https://github.com/meytiii/fastfoody`):
     ```bash
     git push origin main
     ```
   - Verify push success and report the commit hash to the user.

