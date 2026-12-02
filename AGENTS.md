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
