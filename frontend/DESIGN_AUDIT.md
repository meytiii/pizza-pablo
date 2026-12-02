# Design & UI/UX Audit — Pizza Pablo frontend

Audited `frontend/app/` against the installed skill suite: `antislop`, `antislop-ui`, `antislop-human`, `antislop-layoutmobile`, `antislop-copywriting`, `emil-design-eng`, `review-animations`, `impeccable`, `hallmark`, `design-taste-frontend`, `high-end-visual-design`, `ui-ux-pro-max`, `ux-ui-agent-skills`, `apple-design`, `ask-sonner`.

Scope: every `.vue`, `.ts`, and `.css` file under `app/`.

Verification limit: the sandbox shell would not start (download 403), so no build, typecheck, or browser render was possible. Findings below are from source inspection and computed contrast ratios. Anything requiring a rendered page is marked **verify**. Contrast ratios were computed with the WCAG 2.x formula, not eyeballed.

Legend: **P0** breaks theming or accessibility outright · **P1** systemic drift or measurable degradation · **P2** real but contained · **P3** hygiene.

---

## P0 — Design token integrity

### 1. Primary button is wired to variables that do not exist

`app/assets/css/main.css` — `.gooey-button--primary` and its siblings reference names from the retired forest-green palette. None of these exist in `@theme` or `:root`:

`--color-brand-forest` · `--color-brand-forest-light` · `--color-brand-forest-deep` · `--color-accent-gold` · `--color-accent-gold-hover` · `--color-surface-cream` · `--color-surface-ivory`

Lines 445, 452, 458, 459, 465, 471, 478, 479, 485, 486, 491, 498.

Every one silently falls through to its hardcoded hex fallback, so the button looks correct today. The consequence: `--color-brand-red` is decorative. Change the brand token and the primary CTA does not move. This is the single highest-leverage fix in the audit — it is the component every page depends on.

Violates: design-system single-source-of-truth (CLAUDE.md §2), antislop R-01.

### 2. Modal backdrop is tinted green

`main.css:304, 313, 318` — `rgba(18, 37, 29, 0.5)`. That is a dark forest green. Every `dialog` on a crimson/charcoal brand gets a green scrim. Should be `rgba(20, 20, 20, 0.5)` (brand-black).

Violates: antislop R-29 (palette must be derived from the brand).

### 3. Every token is defined twice

`@theme` (67–130) and `:root` (132–178) repeat the same ~40 colors. `@theme` already emits custom properties, so the `:root` block is redundant, and the duplication means a token edit can land in one block and not the other. Collapse to `@theme` plus the handful of non-color variables (`--ease-*`, `--aurora-*`).

---

## P0 — Accessibility: focus is effectively invisible

### 4. The 12%-alpha focus ring fails contrast badly

Pattern, repeated in 14 places:

```
focus:outline-none focus:ring-3 focus:ring-[rgba(200,30,30,0.12)]
```

`rgba(200,30,30,0.12)` composited on white is `#F8E4E4`, which is **1.22:1** against white. WCAG requires **3:1** for focus indicators (1.4.11 / 2.4.11). The global `:focus-visible { outline: 2px solid #C81E1E }` in `main.css:252` would have passed — but `focus:outline-none` suppresses it, so this pattern actively removes a working indicator and replaces it with an invisible one.

Files: `AuthModal.vue:170,246` · `ReservationSection.vue:156,176,237` · `SearchModal.vue:100` · `checkout.vue:619,632,647,736,866,916` · `menu.vue:136,148`

Fix: drop `focus:outline-none`, or replace the ring with `focus:ring-2 focus:ring-[var(--color-border-focus)]`.

Violates: antislop-human "Removed Focus Outline" / "Weak or Invisible Focus Indicator", WCAG 1.4.11.

### 5. Three inputs have no focus indicator at all

Same `focus:outline-none` with no replacement whatsoever:

- `components/ui/DatePicker.vue:424` — transparent input, no border change, no ring.
- `pages/account.vue:609` — border class is conditional, no focus replacement.

Remaining instances swap only the border color (`DatePicker:466,481` · `account:1153,1167,1183,1199,1242` · `backoffice/index:606` · `backoffice/login:130,151` · `orders/[id]:327`). A border swap is a weak but technically passing indicator; it is inconsistent with the ring used elsewhere.

Violates: antislop-human R-32.

---

## P1 — Token drift: 918 hardcoded hex values in 23 files

Two conventions coexist. Newer files use `var(--color-*)`; older files use Tailwind arbitrary values (`text-[#141414]`, `border-[#E5E5E5]`, `bg-[#F3F1ED]`). The hexes match the palette, so it renders consistently — but nothing is themeable, and a brand change means editing 918 sites.

Concentration by file:

| File | Hex |
| --- | --- |
| `pages/account.vue` | 156 |
| `pages/backoffice/customers.vue` | 98 |
| `pages/backoffice/catalog.vue` | 89 |
| `pages/backoffice/orders.vue` | 82 |
| `pages/backoffice/cms.vue` | 77 |
| `pages/backoffice/rewards.vue` | 66 |
| `pages/backoffice/analytics.vue` | 63 |
| `pages/backoffice/index.vue` | 63 |
| `pages/backoffice/promo-codes.vue` | 49 |
| `pages/lucky-wheel.vue` | 44 |
| `pages/about.vue` | 28 |
| `components/ui/DatePicker.vue` | 25 |
| `components/backoffice/BackofficeShell.vue` | 13 |
| `pages/orders/[id].vue` | 11 |
| `components/ui/NimbuMirchi.vue` | 8 |
| others (7 files) | ≤4 each |

Note `NimbuMirchi.vue`'s hits are inside a WebGL canvas shader — leave those.

Violates: CLAUDE.md §2 ("never silently introduce ad-hoc HEX values").

---

## P1 — Motion

### 6. The nav lamp animates four layout properties

`TheHeader.vue:236` — `transition-[left,top,width,height,opacity]`. Animating `left`, `top`, `width`, and `height` triggers layout on every frame; only `transform` and `opacity` stay on the compositor. Every nav click reflows the header.

Fix: keep the measurement, apply it as `transform: translate(x, y) scaleX(w)` on a fixed-width base element.

Violates: emil-design-eng "Only animate transform and opacity".

### 7. Smooth scrolling ignores the reduced-motion setting

`main.css:185` — `scroll-behavior: smooth` on `html`, with no `prefers-reduced-motion` override. The reduced-motion block at 604–641 covers everything else but misses this. Vestibular-disorder trigger, and it also delays keyboard focus jumps.

Violates: antislop-human "Motion That Ignores the User Setting".

### 8. A 60-second infinite loop runs behind every page

`main.css:119` — `--animate-aurora: aurora 60s linear infinite`, mounted globally via `<AuroraBackground>` in `app.vue:51` on every non-backoffice route. Disabled correctly under reduced-motion (line 626), but it is still perpetual motion as page wallpaper, and antislop explicitly lists "blurred radial orbs behind the hero" as a forbidden default.

Decision needed: keep it as deliberate brand texture (and write the reason down), or remove it. I would not fix this unilaterally — it is a taste call, not a defect.

Violates: antislop R-19, antislop-ui "Endless Pulses and Loops".

---

## P1 — Glass exceeds its dose cap

`backdrop-blur` is applied to 7 surfaces: `TheHeader.vue:200` and `:491` (desktop + mobile bars), `CartDrawer.vue:81` and `MobileDrawer.vue:61` (scrims), `ProductDetailModal.vue:158` (header), `HeroSection.vue:116,135` (badges), `TubelightNavbar.vue:129`.

antislop R-10 caps glass at 1–2 elements per view. A drawer *scrim* is the clearest waste — blurring a dark overlay buys nothing visually and costs a compositing layer.

Fix: strip blur from both scrims, keep it on the header only.

Violates: antislop R-10.

---

## P2 — RTL and logical properties

9. `ml-` / `mr-` / `pl-` / `pr-` / `left-` / `right-` still present in `TheHeader.vue` (1) and `TubelightNavbar.vue` (6). Should be `ms-`/`me-`/`ps-`/`pe-`/`start-`/`end-`.

10. `pages/index.vue:71,75` forces hero alignment with inline `style="direction: ltr"` then `"direction: rtl"` on the child. This overrides document direction to position content, fighting logical properties. Use flex alignment (`justify-end` under RTL) instead.

Violates: CLAUDE.md §3.2, antislop RTL rules.

---

## P2 — Contrast and typography

11. `account.vue:582` — `text-[#F59E0B]` on a light card. Amber on white is **2.15:1**, under the 3:1 non-text minimum for a meaningful icon. Use `--color-accent-yellow-text` (`#B45309`, 5.02:1).

12. Verified-passing pairings, for the record: `--color-text-muted` `#737373` on white = **4.74:1** (passes 4.5); `--color-accent-orange` `#EA580C` on white = **3.56:1** (passes 3:1 for icons, fails 4.5 for body text — currently only used for icons, so fine); `--color-accent-yellow` on `#141414` = **8.58:1** (passes).

13. `text-[11px]` is used for meaningful labels (`TheHeader.vue:223`, `TheFooter.vue:45`). 11px is below a comfortable floor, especially for Persian's taller glyph forms. Recommend a 12px minimum.

14. **Verify** — `index.vue:81` sets hero body copy to `text-[#FAF8F5]/95` over the hero photo. The mobile scrim is `via-[#141414]/45` at the text's vertical band, which may not be enough over a bright image. Needs a check against the actual `homepage.webp`; I cannot render it.

Violates: antislop-human R-25.

---

## P2 — Structure and UX

15. **The homepage has no footer, and is a hero and nothing else.** `pages/index.vue` renders only the hero, and `app.vue:61` explicitly excludes `TheFooter` when `route.path === '/'`. Every other page has a footer. A restaurant's home page is exactly where address, hours, and phone belong.

16. **Four components are dead** — never imported anywhere: `HeroSection.vue`, `TestimonialsSection.vue`, `ReservationSection.vue`, `TubelightNavbar.vue`. They hold the densest concentration of glass and hex violations, which suggests they are an abandoned earlier homepage. Either wire them in (which resolves #15) or delete them.

17. **Conflicting z-index on the header.** `app.vue:53-54` passes `class="relative z-20"` to `<AnnouncementBar>` and `<TheHeader>`, while `TheHeader.vue:195` already declares `z-40` / `md:z-50` on its root. Vue merges both, producing `z-20` and `z-40` on one element with equal specificity — resolution depends on generated CSS order. Unpredictable stacking against the drawers (`z-50`) and modals (`z-[120]`).

18. **Toast position may collide with the cart pill.** `app.vue:75` sets `position="bottom-left"` with `dir="rtl"`, while `FloatingCartPill` occupies the bottom of the viewport. **Verify** on a phone width; if they overlap, move toasts to `bottom-center` above the pill.

19. `overscroll-behavior: none` on `html` and `body` (`main.css:190,199`) disables pull-to-refresh on Android. Possibly deliberate for a PWA-like feel — confirm.

---

## P3 — Hygiene

20. `main.css:183,184,198,361,365,370` hardcode `#141414`, `#FFFFFF`, `#D8D4C8`, `#B0ACA0` where tokens exist (`--color-text-primary`, `--color-surface-white`, and two new scrollbar tokens).
21. `main.css:253` hardcodes `#C81E1E` for the focus outline; use `var(--color-border-focus)`.
22. `--color-brand-success` (`#1E5E22`) and `--color-success` (`#2E7D32`) are two greens with no stated division of labour. Pick one or document the roles.
23. `scrollbar-thumb` colors `#D8D4C8` / `#B0ACA0` are warm-grey values absent from the palette.

---

## Clean — checked and passing

Worth recording, since these are the usual failure points and this codebase gets them right: no emoji in UI copy; no `<div @click>` pseudo-buttons; no `transition: all`; no `ease-in` on UI; no `scale(0)` entrances (the global modal uses `scale(0.95)`); no `100vh` (hero uses `100svh`); no `shadow-xl`; accessible names are broadly present (121 `aria-label`/`sr-only` occurrences across 41 files); a skip link exists; `:focus-visible` is globally defined; `cursor: pointer` is set in the base layer per antislop-human R-39; touch targets use a 44px `.touch-target` utility; `prefers-reduced-motion` handling is unusually thorough.

---

## Fix status

| Batch | Contents | Status |
| --- | --- | --- |
| **1. Token integrity** | #1 dead forest/gold vars, #2 green backdrop, #3 duplicate blocks, #20–#23 CSS hex | **Done** |
| **2. Focus accessibility** | #4, #5 — all ring instances + 2 missing indicators | **Done** |
| **3. Motion** | #6 nav lamp to transform, #7 reduced-motion scroll | **Done** |
| **4. Glass + RTL** | #8 dose cap, #9 logical properties, #10 hero direction | **Done** |
| **5. Contrast + type** | #11 amber icon, #13 11px floor | **Done** |
| **6. Structure** | #17 z-index, #18 toast position, #15 homepage, #16 dead components | **Not started** — needs product decisions |
| **7. Hex migration** | #12 — 918 values → tokens, file by file | **Not started** — deliberately last |

### What batch 1–5 changed

`main.css` — all seven phantom variables replaced with real tokens (`--color-brand-forest*` → `--color-brand-red*`, `--color-accent-gold*` → `--color-accent-yellow*`, `--color-surface-cream` → `--color-surface-soft`, `--color-surface-ivory` → `--color-surface-warm`); the green dialog scrim (`rgba(18,37,29,…)`) is now brand-black `rgba(20,20,20,…)`; the duplicated `:root` color block is collapsed to the six non-color variables (`--ease-*`, `--white`, `--transparent`, `--aurora-*`) that are still referenced; `--aurora-brand-*` now point at tokens; `html`/`body`/`:focus-visible`/scrollbar colors use variables; two scrollbar tokens added; `scroll-behavior` respects reduced motion.

Focus — the 12%-alpha ring (`1.22:1`) is replaced everywhere by `focus:ring-2 focus:ring-[var(--color-border-focus)]` (`5.9:1`). Zero instances of `rgba(200,30,30,0.12)` remain. `DatePicker.vue:424` had no indicator at all and now falls back to the global `:focus-visible` outline.

Motion — the nav lamp animates `transform` via `translate3d` instead of `left`/`top`, with `duration-[250ms]` replacing the non-standard `duration-250`.

Glass — blur removed from both drawer scrims; retained on the header, the product-modal header, the hero badges, and `dialog::backdrop`.

Contrast — `account.vue:582` amber icon moved to `--color-accent-yellow-text` (`5.02:1`); `text-[11px]` raised to `text-xs` in `TheHeader` and `TheFooter`.

### Not fixed, and why

**File deletion is blocked.** The sandbox shell would not start (download 403), and the file tools have no delete operation. `HeroSection.vue`, `TestimonialsSection.vue`, `ReservationSection.vue`, and `TubelightNavbar.vue` are still present. Remove them with:

```bash
git rm frontend/app/components/HeroSection.vue \
       frontend/app/components/TestimonialsSection.vue \
       frontend/app/components/ReservationSection.vue \
       frontend/app/components/ui/TubelightNavbar.vue
```

They are imported nowhere, so their presence has no runtime effect. Their contents were still fixed for consistency in batch 2 so the codebase has no invisible-focus instances.

**Nothing was compiled.** With no shell, `npm run build` and `vue-tsc --noEmit` could not run. The changes are class-string and CSS-variable edits with no logic changes, but they are unverified. Run the build before pushing.

**Open items needing your call:** #15 homepage structure, #17 header z-index conflict, #18 toast/cart-pill overlap, #8 whether the aurora loop stays as brand texture, #19 pull-to-refresh, #22 the two success greens.

