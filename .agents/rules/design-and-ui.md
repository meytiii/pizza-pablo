---
trigger: always_on
description: Mandatory UI/UX and motion guidelines uniting design-taste-frontend, impeccable, hallmark, ui-ux-pro-max, ux-ui-agent-skills, high-end-visual-design, emil-design-eng, and Emil Kowalski animation skills.
---

# Design, UI/UX & Motion Directives

All frontend work in this project must adhere to the high-craft design and interaction standards established by the installed skill suite and `initiation.md`:

## 1. Visual Craft Floor & Anti-Slop (Hallmark, Taste, High-End Visual Design)
- **Brand Identity & Theme:** Scandinavian minimalism with warm ivory (`#F4EFE3`), white dominant (65–75%), forest green primary (`#183A2D`, 15–25%), and subtle muted gold accents (`#D6A84B`, 5–10%). Text: Main `#292B27`, Secondary `#777A73`, Borders `#E8E5DC`.
- **No AI Clichés:** Ban generic pill badges above headings/heroes (e.g. rounded chips with pulsing dots or icons like "پخت اصیل ناپلی · مواد اولیه ۱۰۰٪ ارگانیک" or "New Feature"), glassmorphism cards-in-cards, harsh 1px borders, thick black drop shadows, saturated purple/blue gradients, and generic 3-card Bootstrap grids. Allow typography and confident headlines to lead the section without decorative pill chips.
- **Structural Variety:** Design pages with rhythm and clear hierarchy. Avoid repetitive cookie-cutter layouts.
- **RTL & Persian:** Native RTL layout support, clean geometric Persian typography (IranSans), proper punctuation, and Persian digits for customer-facing numbers.

## 2. Component Polish & Accessibility (Impeccable, UI-UX Pro Max, UX-UI Agent Skills)
- **Accessibility:** WCAG AA contrast, explicit focus rings, keyboard navigability, semantic tags, and comfortable touch targets (minimum 44x44px).
- **Design Tokens:** Strict 4px spacing scale, consistent border radiuses, unified elevation via ultra-diffused ambient shadows.
- **State Handling:** Design for every edge state: empty states, loading skeletons, network errors, and form validations.

## 3. Motion, UI Polish & Micro-Interactions (`emil-design-eng`, `animate`, `gestures`, `choreograph`, `mobile-native`)
- **Active `emil-design-eng` Craft Standards:** Always apply `.agents/skills/emil-design-eng/SKILL.md`:
  - **Sub-300ms Custom Easing:** Keep standard UI transitions under `300ms` using custom `ease-out` curves (`cubic-bezier(0.23, 1, 0.32, 1)`), never `ease-in` and never `transition: all`.
  - **Natural Entry & Origin:** Never animate elements from `scale(0)`; enter from `scale(0.95)` with `opacity: 0`. Popovers scale from their trigger (`transform-origin`), while centered modals stay anchored to `center`.
  - **Tactile Press & Hover Safety:** Add `:active` `scale(0.97)` feedback on buttons/pressable elements, and gate hover animations behind `@media (hover: hover) and (pointer: fine)` to prevent sticky mobile tap states.
  - **Compositor-Only & Interruptible:** Animate only `transform`, `opacity`, and restrained `clip-path`; use CSS transitions or physical springs (`stiffness`, `damping`, `mass`) rather than keyframes for interruptible UI/drawers; never animate keyboard-initiated shortcuts.
- **Interruptible Gestures:** Drawer sheets, cart panels, and swipe actions must track the finger 1:1 and remain interruptible mid-flight.
- **Restraint:** Only animate with purpose (feedback, spatial continuity, state shifts). Respect `prefers-reduced-motion`.
- **Toasts & Feedback:** Use Sonner patterns for sleek, non-blocking toast notifications.
- **Review Output Format:** When reviewing UI/motion code under `/emil-design-eng`, output fixes in a markdown table with `| Before | After | Why |` columns.

## 4. Dropdowns — One Component, No Exceptions

Every dropdown, select, picker menu and option list in the frontend is `frontend/app/components/ui/AnimatedDropdown.vue`. Never write a native `<select>`, never hand-roll an option list, and never add a competing dropdown component.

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

- **Contract:** `options` is `Array<{ value, label, description?, disabled?, href? }>`. `v-model` holds the selected `value` and `v-model.number` coerces; `@change` emits the new value, `@select` the whole option. `variant`: `outline` (default), `soft` (`#F3F1ED` fields), `ghost`. `size`: `sm`, `md`, `lg`. `block` fills the width. `align`: `start`, `end`, `center`.
- **Built in, never reimplemented:** teleport to `body`, flipping above the trigger when space is short, viewport clamping, staggered item entry, keyboard navigation, Escape, click-outside, focus return and RTL-aware panel alignment.
- **Constraints:** Pass `:teleport="false"` only inside a popup that owns its own outside-click handling (`DatePicker.vue`). Keep `<label for="...">` working by passing the same `id`. Native `required` no longer applies, so validate in the submit handler. Sizing overrides go through `class` and merge via `tailwind-merge`.

## 5. Search Bars — One Component, No Exceptions

Every search field in the frontend is `frontend/app/components/ui/ExpandableSearchBar.vue`. Never hand-roll a search input, never add a competing search component, and never leave a permanently expanded search field on a page.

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
- **Built in, never reimplemented:** the expand transition (`220ms`/`160ms` `var(--ease-out)`, interruptible CSS, no keyframes), auto-focus, click-outside dismissal, Escape with focus return, Enter submission, `inert` on the collapsed panel, inner icon mirroring, viewport clamping and `prefers-reduced-motion`.
- **Forms:** the component renders no `<form>`, so it nests safely inside an existing filter form. Enter emits `search` and never submits the surrounding form — call the fetch from `@search`.
- **Header use:** submitting the header bar calls `uiStore.openSearch(query)`, which seeds `SearchModal.vue`. Do not bypass the modal.

## 5. Arrow Buttons — One Component, No Exceptions

Any task that adds, edits or touches a call-to-action containing an arrow must use `frontend/app/components/ui/ArrowFillButton.vue`. Never place an `ArrowLeft`/`ArrowRight` inside `GooeyButton` or any other button, and never hand-roll a pill with a trailing arrow.

```vue
import ArrowFillButton from '~/components/ui/ArrowFillButton.vue'

<ArrowFillButton size="lg" btn-text="مشاهده منو" @click="navigateTo('/menu')" />

<ArrowFillButton size="sm" :to="`/orders/${order.id}`" btn-text="پیگیری و جزئیات" />
```

- **Contract:** `btnText` or the default slot supplies the label. `to` renders `NuxtLink`, `href` renders `<a>`, neither renders `<button>` with `type`, `disabled` and `@click`. `size`: `xs`, `sm`, `md`, `lg`. `block` fills the width. `bgColor`, `textColor`, `borderColor`, `fillBgColor`, `fillTextColor`, `hoverFillBgColor`, `hoverFillTextColor`, `arrowColor`, `hoverArrowColor` override the palette; `animationDuration` (ms, default `450`) tunes the fill.
- **Built in, never reimplemented:** the circle-to-pill fill, the `clip-path` label reveal, the two-arrow slide swap, RTL mirroring via `inset-inline-end` plus `scaleX(-1)`, touch press feedback, the focus ring, and the `prefers-reduced-motion` fallback.
- **When to use:** primary and secondary CTAs, hero calls to action, submit buttons and card action pills. Back-navigation links, inline chevrons in list rows and icon-only controls keep their plain link or icon treatment — do not wrap them.
- **Constraints:** geometry flows from CSS custom properties, so choose a `size` and pass layout classes only — never hardcoded height, padding or font size. Keep a real `aria-label` when the visible label is shortened.

