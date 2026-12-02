# Pizza Pablo (پیتزا پابلو) — Agent Directives & Active Skills

This document establishes universal operating guidelines, skills suite configuration, and mandatory development standards for **پیتزا پابلو (Pizza Pablo)** across the `fastfoody` repository.

---

## 1. Absolute "NO COMMENT" Rule

> [!IMPORTANT]
> **Under NO circumstances may any agent or developer write, generate, or leave comments in any code in this repository.**

- **Zero Comments in Code:**
  - No single-line comments (`//`)
  - No multi-line comments (`/* ... */`)
  - No documentation or JSDoc comments (`/** ... */`)
  - No template or markup comments (`<!-- ... -->`)
  - No stylesheet or preprocessor comments
  - No script or configuration comments (`# ...` in code)
- **Self-Documenting Code:** Code must be completely self-documenting through clean naming, modular structure, and strict TypeScript types.
- **No Placeholders:** Never write `// TODO`, `// FIXME`, or placeholder comments.

---

## 2. Project Tech Stack & Architecture

- **Frontend (`frontend/`):** Nuxt 4 + Vue 3 + TypeScript + Tailwind CSS 4 + Pinia
- **Design System:** Scandinavian minimalism, warm ivory (`#F4EFE3`), white dominant (`#FFFFFF`), forest green (`#183A2D`), muted gold (`#D6A84B`).
- **Active Design Engineering Skill:** `emil-design-eng` (`.agents/skills/emil-design-eng/SKILL.md`, `/emil-design-eng`) is permanently active alongside the frontend skill suite for UI polish, tactile press feedback (`scale(0.97)`), sub-300ms `ease-out` transitions, compositor-only animation (`transform`/`opacity`), origin-aware popovers, and interruptible gestures.
- **Anti-Slop Directives:** Never use floating pill badges above titles/heroes (e.g. rounded chips with pulsing dots or icons). Keep typography confident and editorial.
- **Typography & Localization:** Native RTL support, clean modern Persian typography (IRANYekanX / IRANYekan), Persian digits for customer-facing numbers.
- **Authoritative Source of Truth:** Consult `frontend/DESIGN_SYSTEM.md` before making any visual, styling, or component modifications.

### 2.1. Dropdowns — One Component, No Exceptions

> [!IMPORTANT]
> **Every dropdown is `frontend/app/components/ui/AnimatedDropdown.vue`.** Never write a native `<select>`, never hand-roll an option list, and never add a competing dropdown component. This covers filters, sort menus, form selects, pickers and navigation menus.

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

- `options`: `Array<{ value, label, description?, disabled?, href? }>`. `v-model` holds the selected `value`; `v-model.number` coerces. `@change` fires with the new value, `@select` with the whole option.
- `variant`: `outline` (default), `soft` (`#F3F1ED` fields), `ghost`. `size`: `sm`, `md`, `lg`. `block` fills the width. `align`: `start`, `end`, `center`.
- The panel teleports to `body`, flips above the trigger when space is short, and clamps to the viewport. Keyboard navigation, Escape, click-outside, focus return and RTL alignment are built in — do not reimplement them.
- Pass `:teleport="false"` only inside a popup that owns its own outside-click handling (`DatePicker.vue`).
- Keep `<label for="...">` working by passing the same `id`. Native `required` no longer applies; validate in the submit handler. Sizing overrides go through `class` and merge via `tailwind-merge`.

### 2.2. Search Bars — One Component, No Exceptions

> [!IMPORTANT]
> **Every search field is `frontend/app/components/ui/ExpandableSearchBar.vue`.** Never hand-roll a search input, never add a competing search component, and never leave a permanently expanded search field on a page. This covers header triggers, page-level search, and backoffice filter forms.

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

- A `40px` circular `Search` trigger expands into a `h-10` pill holding the input and a submit icon. `v-model` is optional — without it the bar manages and clears its own value on close. `@search` emits the trimmed value on Enter or the submit icon; `update:modelValue`, `open` and `close` are also emitted.
- `expandDirection`: `left` (default, correct for RTL) or `right` — physical, not logical. `width` defaults to `280`. `variant`: `light`, `soft` (`#F3F1ED` backoffice fields), `dark` (storefront header). Also accepts `placeholder`, `label`, `defaultOpen`, `disabled`.
- The expand transition, auto-focus, click-outside dismissal, Escape with focus return, Enter submission, `inert` on the collapsed panel, inner icon mirroring, viewport clamping and `prefers-reduced-motion` are built in — do not reimplement them.
- The component renders no `<form>`, so it nests safely inside an existing filter form. Enter emits `search` and never submits the surrounding form — call the fetch from `@search`. In the header, `@search` calls `uiStore.openSearch(query)` to seed `SearchModal.vue`.

---

## 3. Automated Git Commit & Push Protocol

Upon completing any discrete task, feature implementation, bug fix, or refactoring:
1. Compose a Conventional Commits message (`<type>: <summary>` and detailed body).
2. Stage and commit changes.
3. Push directly to `main` branch (`git push origin main`).

---

## 4. Mandatory Caveman Communication Mode

- **`/caveman` Always On:** `.agents/skills/caveman/SKILL.md` (`full` intensity default) is permanently active across all tasks and responses in this project.
- **Scope:** Chat responses stay terse and compressed with full technical substance; code, commit messages, and documentation keep standard formatting (with zero comments in code).
