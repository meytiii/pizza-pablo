# Pizza Pablo (پیتزا پابلو) — Agent Directives & Active Skills

This document configures the project-level agent skills and mandatory development directives for Google Antigravity and Antigravity IDE for **پیتزا پابلو (Pizza Pablo)** across the `fastfoody` repository.

---

## 1. Project Tech Stack & Aesthetics

- **Frontend:** Nuxt 4 + Vue 3 + TypeScript + Tailwind CSS 4 + Pinia
- **Backend:** Django + Django REST Framework (Python)
- **Design Philosophy:** Scandinavian minimalism, warm, inviting, premium, and approachable.
- **Color Palette:**
  - White dominant (65–75%): `#FFFFFF`
  - Warm Ivory (accents & alternate sections): `#FAF8F5`
  - Forest Green (primary brand, 15–25%): `#C81E1E`
  - Muted Gold (accents, 5–10%): `#F59E0B`
  - Main Text: `#141414` | Supporting Text: `#777A73` | Borders: `#E5E5E5`
- **Typography & Localization:** Native RTL support, clean modern Persian typography (IRANYekanX / IRANYekan), Persian digits for customer-facing numbers.
- **Strict Anti-Patterns:** No glassmorphism, no neon glows, no excessive gradients, no heavy drop shadows, no generic 3-card AI templates.

---

## 2. Mandatory Design-System Compliance Rule

> [!IMPORTANT]
> **Before implementing, modifying, refactoring, or removing ANY frontend UI/UX element, you MUST consult [`frontend/DESIGN_SYSTEM.md`](file:///c:/Users/Mahdi/Desktop/Stuf/Github/fastfoody/frontend/DESIGN_SYSTEM.md) and ensure that your proposed change strictly complies with its rules.**

This rule applies to all new pages, existing pages, components, layouts, typography, colors, spacing, responsive behaviors, animations, and accessibility.

### 2.1. Dropdowns — One Component, No Exceptions

> [!IMPORTANT]
> **Every dropdown is `app/components/ui/AnimatedDropdown.vue`.** Never write a native `<select>`, never hand-roll an option list, and never add a competing dropdown component. This covers filters, sort menus, form selects, pickers and navigation menus.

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

## 3. Active Skills Suite

The following skills are installed in `.agents/skills/` and active for Antigravity & Antigravity IDE:

| Skill | Slash Command / Trigger | Primary Responsibility |
| :--- | :--- | :--- |
| **graphify** | `/graphify` | Codebase architecture, module dependencies, knowledge graph navigation |
| **impeccable** | `/impeccable` | Frontend craft floor, design polish, tokens, responsive design |
| **hallmark** | `/hallmark` | Anti-AI-slop design system, structural variety, avoiding generic LLM UI |
| **ui-ux-pro-max** | `/ui-ux-pro-max` | Comprehensive UI/UX guide, layout logic, ergonomics, design systems |
| **ux-ui-agent-skills** | `/ux-ui-agent-skills` | Token-driven accessible UI, WCAG compliance, structured design audits |
| **taste / design-taste-frontend** | `/design-taste-frontend` | Elite editorial frontend taste, purposeful sections, equal edges |
| **high-end-visual-design** | `/high-end-visual-design` | Agency-grade luxury layouts, diffused ambient depth, airy hierarchy |
| **antislop** | `/antislop` | Zero generic AI slop in code, UI, copywriting, and mobile layouts |
| **humanizer** | `/humanizer` | Natural, human-written copy; eliminating corporate AI buzzwords |
| **caveman** | `/caveman` | Ultra-dense, token-efficient technical communication |
| **emil-design-eng** | `/emil-design-eng` | Emil Kowalski UI polish, tactile feedback, sub-300ms easing, compositor motion, review checklist |
| **emilkowalski/skills** | `/animate`, `/choreograph`, etc. | Fluid motion, physics springs, interruptible gestures, mobile feel |

---

## 4. Skill Invocation & Execution Rules

1. **Architecture & Discovery:**
   - Use `graphify` (`/graphify`) to trace relationships between Django backend endpoints and Nuxt frontend components.

2. **UI & Component Design:**
   - Always verify implementations against `frontend/DESIGN_SYSTEM.md`.
   - Run frontend implementations through `antislop` and `hallmark` to prevent repetitive, templated layouts.
   - Employ `impeccable`, `ui-ux-pro-max`, and `high-end-visual-design` to enforce the Scandinavian minimalist aesthetic and strict spacing tokens (4px base scale).
   - Ensure native RTL handling and accessibility (WCAG AA).

3. **Motion & Interactivity (`emil-design-eng`):**
   - Apply `.agents/skills/emil-design-eng/SKILL.md` (`/emil-design-eng`) alongside `animate`, `choreograph`, and `gestures`: physics-based springs (`stiffness: 300`, `damping: 30`), custom `ease-out` curves under `300ms`, `:active` `scale(0.97)` feedback, `scale(0.95)` + `opacity: 0` entrances (never `scale(0)`), origin-aware popovers, `@media (hover: hover) and (pointer: fine)` hover gating, compositor-only properties (`transform`/`opacity`), and zero animation on keyboard shortcuts. Never use `transition: all` or `ease-in`.

4. **Copywriting & Communication:**
   - Strip AI jargon with `humanizer` and `antislop-copywriting` to keep menu descriptions and interface copy warm, appetizing, and human.
   - Maintain concise, high-signal technical communication adhering to `caveman` efficiency.

5. **Absolute "NO COMMENT" Rule:**
   - Under no circumstances may any agent write or leave comments in any code (no single-line `//`, multi-line `/* */`, JSDoc `/** */`, template `<!-- -->`, or CSS comments).
   - All code must be completely clean, self-documenting, and free of commentary from now on.

---

## 5. Automated Git Commit & Push Protocol

Upon completing any task, feature, fix, or documentation update, all agents MUST automatically commit and push the changes:

1. **Commit Message Standards:**
   - **Summary:** Conventional Commits header (`feat:`, `docs:`, `fix:`, `refactor:`, etc.).
   - **Detailed Body:** Comprehensive explanation of what was changed, why, files affected, and design-system compliance verification.
2. **Execution:**
   - Stage appropriate files via `git add`.
   - Commit via `git commit -m "<Summary>" -m "<Description>"`.
   - Push directly to `main` branch: `git push origin main` (`https://github.com/meytiii/fastfoody`).

