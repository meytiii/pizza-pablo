# Gemini Agent Directives — Pizza Pablo (پیتزا پابلو)

Operating rules and directives for Gemini-based agents working on **پیتزا پابلو (Pizza Pablo)** in `fastfoody`.

---

## 1. Absolute "NO COMMENT" Rule

- **Zero Comments in Code:** Under no circumstances should any comments be written or left in any code file across the codebase (no `//`, `/* */`, `/** */`, `<!-- -->`, `#`).
- **Self-Documenting Standard:** All logic, intent, and constraints must be expressed through explicit naming, modular architecture, and TypeScript typing.
- **No Placeholders:** Complete implementations only. Never leave TODOs, stubs, or comments.

---

## 2. Core Architectural & Design Directives

- **Design System Authority:** Always consult `frontend/DESIGN_SYSTEM.md` for tokens, spacing, typography, and color harmony.
- **Active `emil-design-eng` Skill:** `.agents/skills/emil-design-eng/SKILL.md` (`/emil-design-eng`) is active in local scope for UI craft and motion engineering: avoid `transition: all` and `scale(0)` entries, keep UI transitions `<300ms` with custom `ease-out` curves (never `ease-in`), add `:active` `scale(0.97)` press feedback, gate hover motion with `@media (hover: hover) and (pointer: fine)`, make popovers origin-aware (modals centered), and never animate keyboard-initiated actions.
- **Anti-Slop Craft Standard:** Strictly ban generic AI tropes such as pill badges with pulsing dots/icons floating above section titles and heroes. Let authentic typography and visual hierarchy lead.
- **Modern Nuxt 4 Architecture:** Nuxt 4 Composition API, Tailwind CSS 4 `@theme`, Pinia state management.
- **RTL & Persian Typography:** Native RTL layouts with logical CSS properties and Persian numerals (`۰-۹`).
- **Automated Commit & Push:** Commit with Conventional Commits format and push directly to `main`.
- **Dropdowns:** Every dropdown, select, picker menu and option list is `frontend/app/components/ui/AnimatedDropdown.vue`. Never write a native `<select>`, never hand-roll an option list, and never add a competing dropdown component. It takes `options` (`Array<{ value, label, description?, disabled?, href? }>`) plus `v-model`, emits `@change`/`@select`, and supports `variant` (`outline`/`soft`/`ghost`), `size` (`sm`/`md`/`lg`), `block` and `align`. Teleport, viewport flipping, keyboard navigation, Escape, click-outside, focus return and RTL alignment are built in — do not reimplement them. Pass `:teleport="false"` only inside a popup that owns its own outside-click handling (`DatePicker.vue`), keep `<label for="...">` working by passing the same `id`, and validate in the submit handler since native `required` no longer applies.
- **Mandatory `/caveman` Mode:** `.agents/skills/caveman/SKILL.md` (`full` intensity) is permanently active for all tasks and responses in this repository (excluding code, commits, and docs).
