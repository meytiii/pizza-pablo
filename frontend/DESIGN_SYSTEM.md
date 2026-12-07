# Pizza Pablo (پیتزا پابلو) UI/UX Design System & Visual Specification

> **Version:** 1.0.0  
> **Status:** Authoritative / Implementation-Ready  
> **Frontend Stack:** Nuxt 4 + Vue 3 + TypeScript + Tailwind CSS 4 + Pinia  
> **Backend Integration:** Django REST Framework  
> **Target Platforms:** Mobile Web (Primary / Mobile-First), Tablet, Desktop  
> **Localization:** Native Persian (RTL) with localized Persian numerals (`۰-۹`) and English/Latin compatibility  
> **Primary References:** `reference.png` (Visual Architecture), `initiation.md` (Project Directives & Constraints)  

---

## 1. Design Philosophy & Visual Identity

### 1.1. Core Identity: Bold Culinary Energy Meets Modern Clarity
The **Pizza Pablo (پیتزا پابلو)** digital experience pairs crisp, spacious **white-dominant clarity** with bold, appetizing **crimson red** and **obsidian black** brand dominance, accented by **flame orange** and **amber yellow**. It rejects cluttered, neon-lit fast-food clichés in favor of confident typography, structured contrast, and vibrant food photography.

- **White-Dominant Clarity (65–75%):** Spacious, uncrowded `#FFFFFF` canvases with generous whitespace that elevate food photography.
- **Dominant Brand Red & Black (15–25%):** Deep Crimson Red (`#C81E1E`) and Charcoal Obsidian Black (`#141414`) drive primary actions, dark hero/footer containers, and authoritative visual hierarchy.
- **Warm Neutral Surfaces:** Soft Warm White (`#FAF8F5`) and Soft Stone (`#F3F1ED`) provide comfortable section alternating without dulling the white canvas.
- **Orange & Yellow Accents (5–10%):** Flame Orange (`#EA580C`) and Amber Yellow (`#F59E0B`) highlight ratings, hot tags, promotional badges, and secondary calls-to-action.

### 1.2. Visual Personality
- **Appetizing & Fresh:** Real, unpretentious food photography featuring studio lighting, clean circular ceramic plates, and natural ingredients.
- **Calm & Orderly:** Strict 4px spacing rhythm, uniform card elevations, and predictable layout structures.
- **Accessible & Inclusive:** Native right-to-left (RTL) layout from the ground up, WCAG AA color contrast, explicit keyboard focus rings, and touch targets exceeding 44×44px.
- **Tactile & Fluid:** Physical spring transitions (stiffness: 300, damping: 30) on interactive sheets, non-blocking Sonner toast feedback, and crisp micro-interactions.

### 1.3. Relationship to `reference.png`
`reference.png` serves as the primary visual benchmark for layout sequencing, composition, and component architecture:
1. **Preserved from Reference:**
   - The organic curved hero mask transitioning into food dish display.
   - High-contrast hero section with obsidian black brand background and light food presentation.
   - Category navigation pills with circular icon containers.
   - Product cards featuring circular overhead food photography, clean typography, 5-star rating, price, and CTA.
   - Two-row / 4-column product grid with category filter tabs.
   - Mobile application promo banner with floating device perspectives.
   - Table reservation form block paired with address and contact details.
   - Customer review cards and carousel presentation.
   - Editorial blog article layout.
   - Multi-column obsidian black footer with newsletter subscription and social links.
2. **Adapted for Pizza Pablo (`initiation.md` Directives):**
   - **Color Shift:** Dominant **Crimson Red (`#C81E1E`)** and **Obsidian Black (`#141414`)** establish bold appetite appeal on crisp white surfaces, supported by **Flame Orange (`#EA580C`)** and **Amber Yellow (`#F59E0B`)** for ratings, badges, and energetic highlights.
   - **Navigation Architecture:** Replaced the full-width edge-to-edge navbar with a modern **Floating Island Navigation** container (dock style) on desktop, and a streamlined top bar paired with a floating cart pill on mobile.
   - **Typography & Localization:** Replaced English Latin display serifs with **IRANYekanX / IRANYekan** — a clean, geometric modern Persian & Latin typeface — supporting native RTL alignment, Persian numerals (`۰-۹`), and Tomans (`تومان`) currency formatting.
   - **Interactive E-Commerce Flows:** Extended beyond the reference's static landing display to define the full interactive e-commerce suite: Slide-out Cart Drawer, Single-Page Checkout, and Product Detail Modals.

### 1.4. Absolute Anti-Patterns (Banned AI Slop & Outdated Clichés)
- **NO Glassmorphism Cards-in-Cards:** No semi-transparent layered frosted glass boxes stacked upon frosted glass.
- **NO Harsh Black Drop Shadows:** Banned `rgba(0,0,0,0.25)` or `shadow-xl` default styles. Only ultra-diffused ambient shadows are permitted.
- **NO Saturated Blue/Purple Gradients:** No AI-generated neon gradients or high-tech glows.
- **NO Generic 3-Card Bootstrap Grids:** Layouts must follow the responsive 4-column desktop / 2-column mobile system with asymmetrical accents where appropriate.
- **NO Obtrusive Decorative Noise:** No decorative blob vectors, floating geometric confetti, or synthetic AI clutter.

---

## 2. Color System

### 2.1. Primary Palette Specifications

| Token Name | Hex Code | RGB | Purpose & Usage Guidelines |
| :--- | :--- | :--- | :--- |
| `--color-brand-red` | `#C81E1E` | `rgb(200, 30, 30)` | **Primary dominant brand color**. Used for primary buttons on light surfaces, active indicators, key badges, and focus rings. |
| `--color-brand-red-deep` | `#991B1B` | `rgb(153, 27, 27)` | Deep ember red for hover/pressed states on red buttons and high-contrast accents. |
| `--color-brand-red-light` | `#DC2626` | `rgb(220, 38, 38)` | Brighter crimson for subtle highlights and active borders. |
| `--color-brand-red-soft` | `#FEF2F2` | `rgb(254, 242, 242)` | Soft blush tint for red pill badges and subtle alert containers. |
| `--color-brand-black` | `#141414` | `rgb(20, 20, 20)` | **Dominant dark brand color**. Used for dark hero sections, primary dark buttons, active cards, and major headers. |
| `--color-brand-black-deep` | `#0B0B0B` | `rgb(11, 11, 11)` | Deep obsidian tone for footer background and high-contrast dark surfaces. |
| `--color-brand-black-light` | `#262626` | `rgb(38, 38, 38)` | Hover state for Obsidian Black buttons and dark card surfaces. |
| `--color-accent-orange` | `#EA580C` | `rgb(234, 88, 12)` | **Secondary accent (Flame Orange)**. Hot tags, secondary CTAs, promotional highlights, and interactive accents. |
| `--color-accent-orange-hover` | `#C2410C` | `rgb(194, 65, 12)` | Hover/pressed state and accessible text (`5.18:1`) for orange elements. |
| `--color-accent-orange-soft` | `#FFF7ED` | `rgb(255, 247, 237)` | Soft orange tint for badge backgrounds and callout pills. |
| `--color-accent-yellow` | `#F59E0B` | `rgb(245, 158, 11)` | **Supporting accent (Amber Yellow)**. Review stars, promotional badges, selected tab highlights, and warm accents. |
| `--color-accent-yellow-hover` | `#D97706` | `rgb(217, 119, 6)` | Hover/pressed state for yellow elements. |
| `--color-accent-yellow-text` | `#B45309` | `rgb(180, 83, 9)` | Accessible amber-yellow text (`5.02:1`) on white/light surfaces. |
| `--color-accent-yellow-soft` | `#FFFBEB` | `rgb(255, 251, 235)` | Soft yellow tint for badge backgrounds and highlight pill containers. |
| `--color-surface-warm` | `#FAF8F5` | `rgb(250, 248, 245)` | **Warm off-white sections**. App promo section, reservation background, subtle alternating section fills. |
| `--color-surface-soft` | `#F3F1ED` | `rgb(243, 241, 237)` | Subtle tinted card background and secondary input backgrounds. |
| `--color-surface-white` | `#FFFFFF` | `rgb(255, 255, 255)` | **Primary canvas background (65–75%)**. Main page fill, product cards, dialogs, forms. |

### 2.2. Neutral & Text Colors

| Token Name | Hex Code | Purpose |
| :--- | :--- | :--- |
| `--color-text-primary` | `#141414` | Headings, dish names, primary body copy, price tags. High contrast (18.5:1 against white). |
| `--color-text-secondary` | `#525252` | Supporting descriptions, ingredients list, category subtitle, metadata. Contrast (7.7:1 against white). |
| `--color-text-muted` | `#737373` | Input placeholders, disabled text, breadcrumb separators. Contrast (4.7:1 against white). |
| `--color-text-inverse` | `#FFFFFF` | Text on Obsidian Black and Crimson Red backgrounds, hero section typography. |
| `--color-border-subtle` | `#E5E5E5` | Primary card borders, table dividers, input boundaries, category pill outlines. |
| `--color-border-focus` | `#C81E1E` | Form input focus ring, selected state borders. |

### 2.3. Semantic & Feedback Colors

| Token Name | Hex Code | Purpose |
| :--- | :--- | :--- |
| `--color-success` | `#2E7D32` | Order confirmed badge, item added confirmation, in-stock indicators. |
| `--color-success-bg` | `#EDF7ED` | Success toast and alert background container. |
| `--color-warning` | `#EA580C` | Low stock notices, dietary alerts, pending payment status. |
| `--color-warning-bg` | `#FFF7ED` | Warning alert container. |
| `--color-danger` | `#C81E1E` | Form validation errors, remove-from-cart actions, out-of-stock badge. |
| `--color-danger-bg` | `#FEF2F2` | Error toast and validation message background. |
| `--color-info` | `#026AA7` | Delivery radius notices, operational info badges. |
| `--color-info-bg` | `#E1F5FE` | Informational callout background. |

### 2.4. Elevation & Ambient Shadow Tokens
To prevent heavy, dirty shadows, all elevations utilize ultra-diffused multi-stop shadows with subtle neutral charcoal ambient occlusion:

```css
/* Zero-elevation: Flat borders */
--shadow-flat: none;

/* Low-elevation: Product cards, category pills, buttons */
--shadow-sm: 0 1px 3px rgba(20, 20, 20, 0.05), 0 1px 2px rgba(0, 0, 0, 0.03);

/* Default-elevation: Card hover, floating island header, quick cart pill */
--shadow-md: 0 4px 16px rgba(20, 20, 20, 0.07), 0 2px 6px rgba(0, 0, 0, 0.04);

/* High-elevation: Slide-out cart drawer, product details modal, reservation form */
--shadow-lg: 0 12px 32px rgba(20, 20, 20, 0.10), 0 4px 12px rgba(0, 0, 0, 0.05);

/* Deep-elevation: Dropdown menus, tooltips, popovers */
--shadow-dropdown: 0 8px 24px rgba(20, 20, 20, 0.12);
```

---

## 3. Typography System

### 3.1. Font Families & Loading
1. **Unified Website Font (Persian & Latin):** `IRANYekan` / `IRANYekanX`
   - Stack: `'IRANYekan', 'IRANYekanX', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
   - Scope: Applied globally across all UI surfaces (`html`, `body`, form controls, buttons, headings, body copy, prices, and Latin/English strings) via `--font-sans`, `--font-persian`, and `--font-latin`.
   - Characteristics: Clean, geometric, contemporary legibility with balanced Persian and Latin glyph proportions, optimized for digital displays and menus.
   - Self-Hosting: Hosted locally in `frontend/public/fonts/` (`IRANYekan-Thin.ttf` `100`, `IRANYekan-Light.ttf` `300`, `IRANYekan-Regular.ttf` `400`, `IRANYekan-Medium.ttf` `500`, `IRANYekan-Bold.ttf` `700`, `IRANYekan-ExtraBold.ttf` `800`, `IRANYekan-Black.ttf` `900`, `IRANYekan-ExtraBlack.ttf` `950`) and loaded via `@font-face` with `font-display: swap`.
2. **Numerals:** Localized Persian numerals (`۰-۹`) must be rendered for customer-facing prices, preparation times, calorie counts, and phone numbers via `font-feature-settings: "ss01"` or explicit Persian number formatting utilities.

### 3.2. Typographic Hierarchy Scale

| Level | Size (Desktop) | Size (Mobile) | Line Height | Weight | Letter Spacing | Purpose & Usage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Display Hero** | `48px` (`3.0rem`) | `32px` (`2.0rem`) | `1.25` | `700` (Bold) | `-0.02em` | Hero section main headline (`تجربه طعم‌های اصیل...`) |
| **Heading 1** | `36px` (`2.25rem`) | `26px` (`1.625rem`) | `1.3` | `700` (Bold) | `-0.015em` | Major section headers ("منوی غذاها", "رزرو میز") |
| **Heading 2** | `28px` (`1.75rem`) | `22px` (`1.375rem`) | `1.35` | `600` (SemiBold) | `-0.01em` | Category section titles, modal headers, card group titles |
| **Heading 3** | `20px` (`1.25rem`) | `18px` (`1.125rem`) | `1.4` | `600` (SemiBold) | `0` | Product card titles, blog card headlines, drawer headers |
| **Heading 4** | `17px` (`1.0625rem`) | `16px` (`1.0rem`) | `1.4` | `500` (Medium) | `0` | Subsection titles, form group headings |
| **Body Large** | `18px` (`1.125rem`) | `16px` (`1.0rem`) | `1.6` | `400` (Regular) | `0` | Hero intro paragraphs, blog excerpt intros |
| **Body Default** | `15px` (`0.9375rem`) | `14px` (`0.875rem`) | `1.6` | `400` (Regular) | `0` | Standard body text, product descriptions, reviews |
| **Body Small** | `13px` (`0.8125rem`) | `12px` (`0.75rem`) | `1.5` | `400` (Regular) | `0` | Nutritional notes, helper text, input hints |
| **Caption / Badge** | `12px` (`0.75rem`) | `11px` (`0.6875rem`) | `1.4` | `500` (Medium) | `+0.01em` | Star rating text, category tags, timestamps |
| **Price Display** | `20px` (`1.25rem`) | `17px` (`1.0625rem`) | `1.2` | `700` (Bold) | `0` | Product pricing (`۱۲۵٬۰۰۰ تومان`) |
| **Button Text** | `15px` (`0.9375rem`) | `14px` (`0.875rem`) | `1.0` | `600` (SemiBold) | `0` | CTA buttons, pill buttons, filter tabs |

---

## 4. Layout & Spacing System

### 4.1. 4px Baseline Spacing Scale
All margins, paddings, and component dimensions derive strictly from an increment-of-4 scale:

| Token | Pixels | Rem Value | Example Usage |
| :--- | :--- | :--- | :--- |
| `--space-1` | `4px` | `0.25rem` | Badge padding, micro gap between star icon & rating text |
| `--space-2` | `8px` | `0.5rem` | Icon-to-label spacing, compact button padding, item gaps |
| `--space-3` | `12px` | `0.75rem` | Card internal content gaps, mobile grid column gap |
| `--space-4` | `16px` | `1.0rem` | Default component padding, input field padding, mobile margins |
| `--space-5` | `20px` | `1.25rem` | Card body padding, navigation item spacing |
| `--space-6` | `24px` | `1.5rem` | Desktop grid gutters, drawer padding, card header margin |
| `--space-8` | `32px` | `2.0rem` | Section subtitle bottom margin, form row gaps |
| `--space-10` | `40px` | `2.5rem` | Medium section block spacing |
| `--space-12` | `48px` | `3.0rem` | Mobile section vertical spacing |
| `--space-16` | `64px` | `4.0rem` | Tablet section vertical spacing |
| `--space-20` | `80px` | `5.0rem` | Standard desktop section padding |
| `--space-24` | `96px` | `6.0rem` | Major desktop landing section padding (Hero to Menu) |

### 4.2. Container & Grid Specifications
- **Maximum Content Width:** `1280px` (`max-w-7xl`), centered with `margin-inline: auto`.
- **Desktop Page Margins:** `32px` (`px-8`) on viewports `1024px+`.
- **Tablet Page Margins:** `24px` (`px-6`) on viewports `768px - 1023px`.
- **Mobile Page Margins:** `16px` (`px-4`) on viewports `<768px`.
- **Desktop Grid (Product Menu):** 4 equal columns with `24px` gutter (`grid-cols-4 gap-6`).
- **Tablet Grid (Product Menu):** 3 equal columns (`grid-cols-3 gap-5`) or 2 columns (`grid-cols-2 gap-4`).
- **Mobile Grid (Product Menu):** 2 balanced columns with `12px` gutter (`grid-cols-2 gap-3`).

---

## 5. Responsive Strategy & Breakpoints

### 5.1. Standard Breakpoints

```css
--breakpoint-sm: 640px;   /* Large phones / mini tablets */
--breakpoint-md: 768px;   /* Standard tablets (iPad portrait) */
--breakpoint-lg: 1024px;  /* Laptops / desktop displays */
--breakpoint-xl: 1280px;  /* Full desktop standard container */
--breakpoint-2xl: 1536px; /* Ultra-wide monitors */
```

### 5.2. Viewport-Specific Behavior Matrix

| Surface | Desktop (≥ 1024px) | Tablet (768px – 1023px) | Mobile (< 768px) |
| :--- | :--- | :--- | :--- |
| **Navigation** | Floating centered island header with full link list, search, cart, and "سفارش آنلاین" CTA. | Condensed floating island header; navigation links collapse into drawer menu. | Fixed minimal top bar (logo + menu toggle) + Floating quick-cart pill (bottom-left in RTL). |
| **Hero Section** | Split layout: Right side headline & CTAs, left side organic curved mound with cutout plate. | Vertical stack: Headline on top, centered dish plate underneath. | Compact stack: Tight headline, food plate centered with scaled dimensions (max `280px`). |
| **Category Bar** | Horizontal carousel with next/prev arrows showing 6–8 visible category pills. | Touch-scrollable horizontal carousel with subtle fade indicators. | Native horizontal swipe carousel without visible scrollbars (`scrollbar-none`). |
| **Special Dishes** | Conveyor belt on obsidian black: the discounted products loop past on a kaiten-style stage, 8–10 plates at up to `150px` each (§6.15). | Same belt with the plate cap reduced to `96–150px`. | Belt keeps its loop and overhangs both viewport edges; controls, caption and legend stack beneath it. |
| **Menu Grid** | 4 columns (`grid-cols-4`), spacious card layout. | 3 or 2 columns. | Strict 2-column balanced grid (`grid-cols-2 gap-3`). |
| **Product Detail** | Centered modal dialog or dedicated page view with dual-column layout. | Centered modal with adjusted image ratio. | Bottom sheet drawer opening to `90vh` height with swipe-down dismissal. |
| **Cart Experience**| Slide-out right-side (in RTL: left-side) drawer (`420px` width) with backdrop dim. | Slide-out drawer (`380px` width). | Full-screen or bottom sheet drawer (`100%` width). |

---

## 6. Component Design Guidelines

### 6.1. Header & Navigation

#### A. Desktop Floating Island Header
- **Container:** Centered floating container (`max-w-5xl`), placed `16px` below top viewport edge (`top-4`).
- **Styling:** Background `rgba(255, 255, 255, 0.92)` with `backdrop-filter: blur(12px)`.
- **Border & Radius:** `border: 1px solid var(--color-border-subtle)` (`#E5E5E5`), `border-radius: 9999px` (full pill shape).
- **Shadow:** `var(--shadow-md)` (soft ambient elevation).
- **Height & Padding:** Height `64px`, horizontal padding `24px` (`px-6`).
- **Elements (RTL Order):**
  1. *Right:* Brand Logo (Crimson red & black emblem + "پیتزا پابلو" in IRANYekanX Bold).
  2. *Center:* Navigation items ("صفحه اصلی", "منوی غذا", "درباره ما", "رزرو میز", "تماس"). Neutral text `#141414`, hover color `#C81E1E` with subtle dot indicator.
  3. *Left:* Search trigger icon button + Cart button with amber yellow badge (`#F59E0B`) + Primary "سفارش آنلاین" pill button.

#### B. Mobile Top Bar & Floating Cart Pill
- **Top Bar:** Fixed top bar, height `56px`, white background with subtle border-b `#E5E5E5`. Contains Hamburger Menu trigger, centered brand logo, and search icon.
- **Floating Cart Pill:** Fixed at bottom-start (bottom-left in RTL) `16px` above screen bottom.
  - Height: `52px`, Pill radius `9999px`.
  - Color: Crimson Red `#C81E1E`, text White `#FFFFFF`.
  - Content: Cart Icon + Persian item count badge in Amber Yellow (`#F59E0B`) + Total price in Tomans.
  - Shadow: Deep elevation `0 8px 24px rgba(200, 30, 30, 0.25)`.

### 6.2. Hero Section
- **Background:** Split layout. Right side (RTL start) features a dark Obsidian Black (`#141414`) curved container (`border-radius: 0 0 64px 0` in RTL, inverted from reference), flowing into crisp White canvas on the left.
- **Customer Social Proof Badge:** Rounded pill with overlapping customer avatars, 5 Amber Yellow stars, and bold counter ("+۳٬۵۰۰ نظر رضایت‌بخش").
- **Headline:** IRANYekanX Bold, `48px`, White `#FFFFFF`, with line-height `1.25`.
- **Action Buttons:**
  - Primary CTA: "سفارش آنلاین" (Pill shape, Crimson Red `#C81E1E` or Amber Yellow `#F59E0B` accent on dark surface, bold text).
  - Secondary CTA: "مشاهده ویدیو" (Circular outlined play icon + regular text).
- **Food Display Visual:** Clean cutout ceramic dish resting on a soft warm surface mound with subtle shadow.

### 6.3. Category Navigation Carousel
- **Container:** White section with horizontal scroll / carousel controls.
- **Category Pill:**
  - Container: Rounded-2xl (`16px`), background `#F3F1ED`, border `1px solid #E5E5E5`.
  - Content: Top circular icon/illustration container (`48×48px`), bottom category title (e.g. "برگرها", "پاستا", "ساندویچ", "سالادها", "نوشیدنی").
  - Hover state: Background `#FAF8F5`, subtle border color change.
  - Active state: Background `#C81E1E`, icon background `#FFFFFF`, text `#FFFFFF`.
  - Carousel Controls: Circular buttons (`40×40px`) with Crimson Red or Obsidian Black outline or fill.

### 6.4. Product Cards (Main Menu Grid)
- **Container Dimensions:** Minimum width `100%`, flex column layout, `border-radius: 16px`.
- **Surface & Border:** Pure White background (`#FFFFFF`), border `1px solid var(--color-border-subtle)` (`#E5E5E5`).
- **Padding:** `16px` (`p-4`) on desktop; `12px` (`p-3`) on mobile.
- **Image Treatment:**
  - Aspect ratio: `1:1` square container.
  - Presentation: High-resolution overhead circular food photography on neutral/transparent plate.
  - Hover micro-interaction: Image smoothly scales up `scale(1.04)` over `200ms` with `overflow: hidden`.
- **Content Hierarchy:**
  1. *Category / Diet Tag:* Small muted text (e.g. "غذای ارگانیک" / "تند").
  2. *Product Title:* IRANYekanX SemiBold `16px` (`14px` mobile), color `#141414`, single line with ellipsis.
  3. *Rating:* 5 stars in Amber Yellow (`#F59E0B`) + average score in Persian digits (`۴.۸`).
  4. *Price & Action Row:*
     - Price: IRANYekanX Bold `17px`, Crimson Red `#C81E1E` or Main Text `#141414`, followed by "تومان".
     - Action Button: Compact pill button "افزودن" (Add) with plus icon, or full-width button.
     - On desktop: Secondary button transforms to Crimson Red on hover.
     - On mobile: Circular `36×36px` quick-add button with `+` icon for effortless one-tap ordering.

### 6.5. Product Details Modal / Bottom Sheet
- **Presentation:** Centered modal dialog (`max-w-2xl`) on desktop; full bottom sheet (`90vh`) on mobile.
- **Header:** Sticky top bar with product name, close `×` button, and dietary badges.
- **Media:** Large hero food dish photography with ingredient highlights.
- **Customization Options:**
  - Radio options for size / portion (Single, Double, Combo).
  - Checkboxes for add-ons (extra cheese, special sauce, extra avocado).
  - Special instructions textarea (`border: 1px solid #E5E5E5`, focus `#C81E1E`).
- **Sticky Footer Action:** Stepper quantity counter (`- 1 +`) + "افزودن به سبد خرید" CTA button displaying total calculated price in Persian digits.

### 6.6. Slide-Out Cart Drawer
- **Placement:** Opens from the start edge (left side in RTL, right side in LTR).
- **Width:** `420px` on desktop; `100%` on mobile.
- **Backdrop:** Semi-transparent dark overlay `rgba(20, 20, 20, 0.50)` with `backdrop-filter: blur(4px)`.
- **Sections:**
  1. *Drawer Header:* "سبد خرید شما" (Your Cart) + item count badge + close icon.
  2. *Item List (Scrollable):*
     - Thumbnail image (`64×64px` rounded-xl).
     - Title, selected modifiers, and unit price.
     - Quantity stepper (`- 1 +`) with minimum touch size `32×32px`.
     - Delete action icon with confirmation.
  3. *Drawer Footer (Sticky):*
     - Subtotal row.
     - Delivery fee / Tax row (or "محاسبه در مرحله بعد").
     - Total payable row in bold `20px` typography.
     - Primary Action Button: "تکمیل و پرداخت" (Checkout) in Crimson Red `#C81E1E`.

### 6.7. Single-Page Checkout Form
- **Layout:** 2-column on desktop (`2/3` form details, `1/3` sticky order summary); 1-column stack on mobile.
- **Steps / Accordion Panels:**
  1. *Customer Information:* Full name, mobile phone number (with SMS verification support).
  2. *Delivery Address:* Map selector / address input, apartment, postal code, delivery notes.
  3. *Delivery Time:* "سریع‌ترین زمان ممکن" (ASAP) or scheduled delivery slot picker.
  4. *Payment Method:* Online payment gateways (Saman, Mellat, ZarinPal), cash on delivery.
- **Form Input Design:**
  - Height `48px`, border-radius `12px`, border `1px solid #E5E5E5`.
  - Background `#FFFFFF` (or `#F3F1ED` in inactive state).
  - Focus state: `border-color: #C81E1E`, box-shadow `0 0 0 3px rgba(200, 30, 30, 0.12)`.
  - Error state: `border-color: #C81E1E`, error text `12px` below input.
  - Textareas are never user-resizable (`resize: none`) and grow only with their content via the global `v-autogrow` directive; the `rows` attribute sets the minimum height.

### 6.8. Table Reservation Section
Directly adapting the reservation card from `reference.png`:
- **Card Background:** Crisp White (`#FFFFFF`) with subtle border `#E5E5E5` and high ambient shadow `var(--shadow-lg)`.
- **Form Fields:** 2-column grid for Name, Email, Phone, Date, Time, Party Size, and Notes textarea.
- **Submit Button:** Full-width Crimson Red `#C81E1E` pill button "ثبت درخواست رزرو".
- **Companion Column:** Restaurant physical address, phone numbers, working hours, and appetizing roasted food platter photograph.

### 6.9. Customer Testimonials & Reviews
- **Section Rhythm:** Warm Neutral background (`#FAF8F5`).
- **Cards:** Asymmetrical cards — 1 active card in Obsidian Black (`#141414` with white text) and companion cards in White (`#FFFFFF`).
- **Content:** Patron avatar (`48×48px`), decorative quote icon in Flame Orange (`#EA580C`) or Amber Yellow (`#F59E0B`), review text, patron name, and verified diner badge.
- **Navigation:** Next / Previous circular arrow buttons.

### 6.10. Footer
- **Background:** Deep Obsidian Black (`#0B0B0B`).
- **Typography:** Headings in Amber Yellow `#F59E0B` or White `#FFFFFF`; links and body in `#A3A3A3`.
- **Columns (4 Columns on Desktop, 1 on Mobile):**
  1. *Brand Info:* Logo + mission statement + address, email, phone.
  2. *Quick Links:* Menu, About, Table Reservation, FAQ, Terms.
  3. *Opening Hours:* Weekdays and weekends schedule.
  4. *Newsletter:* Email input field + "عضویت" button + Social icons (Instagram, Telegram, LinkedIn).
- **Bottom Bar:** Copyright notice and legal licensing info with border-t `rgba(255, 255, 255, 0.08)`.

### 6.11. Dropdowns & Select Controls
The single implementation is `app/components/ui/AnimatedDropdown.vue`. No native `<select>`, no hand-rolled option lists, no second dropdown component anywhere in the storefront or backoffice.

| Aspect | Specification |
| :--- | :--- |
| **Trigger** | Button with the selected label and a trailing `ChevronDown` that rotates `180deg` over `200ms` `var(--ease-out)` while open. |
| **Trigger variants** | `outline` — white surface, `--color-border-subtle` border, brand-red border on hover. `soft` — `--color-surface-soft` (`#F3F1ED`) fill for backoffice form fields. `ghost` — transparent, warm hover only. |
| **Sizes** | `sm` (`h-9`, `text-xs`), `md` (`h-10`, `text-sm`), `lg` (`h-12`, `text-sm`). Page-specific overrides pass through `class` and merge via `tailwind-merge`. |
| **Panel** | White surface, `rounded-xl`, `--color-border-subtle` border, `--shadow-dropdown` elevation, `max-height` capped with internal scroll. |
| **Entry motion** | Panel enters with the `t-pop` transition (`opacity` + `translateY(6px)` + `scale(0.96)`, `transform-origin` anchored to the trigger edge). Options stagger in at `24ms` intervals, sliding `10px` from the inline start; both are disabled under `prefers-reduced-motion`. |
| **Placement** | Panel teleports to `body`, aligns to the logical inline start by default (RTL-aware), flips above the trigger when space below is short, and clamps inside a `12px` viewport margin. |
| **States** | Hover and keyboard-active options share `--color-surface-warm`; the selected option uses brand red with bold weight; disabled options drop to `45%` opacity with no pointer events. |
| **Accessibility** | `aria-haspopup="listbox"`, `aria-expanded`, `aria-controls`, `role="listbox"`/`role="option"`, `aria-selected`, `aria-activedescendant`. Arrow keys, Home/End, Enter/Space, Escape and Tab are handled; focus returns to the trigger on close. |
| **Form integration** | `v-model` holds the selected `value` and `v-model.number` coerces; `@change` mirrors native change semantics. Pass the original `id` so `<label for="...">` keeps working, and move native `required` validation into the submit handler. |
| **Nested popups** | Pass `:teleport="false"` only inside a popup that owns its own outside-click handling (see `DatePicker.vue`). |

### 6.12. Arrow Fill Buttons
The single implementation is `app/components/ui/ArrowFillButton.vue`. Every call-to-action that carries an arrow uses it — never put an `ArrowLeft`/`ArrowRight` inside `GooeyButton`, and never hand-roll a pill with a trailing arrow.

```vue
import ArrowFillButton from '~/components/ui/ArrowFillButton.vue'

<ArrowFillButton
  size="lg"
  btn-text="مشاهده منو"
  aria-label="مشاهده منو و سفارش آنلاین"
  @click="scrollToMenu"
/>
```

| Aspect | Specification |
| :--- | :--- |
| **Anatomy** | Pill with the label and a filled circle at the inline end holding the arrow. The circle is `--af-fill-bg`, the arrow `--af-fill-text`. |
| **Hover** | The circle expands to fill the pill over `450ms` `cubic-bezier(0.785, 0.135, 0.15, 0.86)`; the label cross-fades to `--af-fill-text-hover` through a `clip-path` reveal while the arrow swaps to an incoming copy sliding in from the inline start. Hover is gated behind `@media (hover: hover) and (pointer: fine)`. |
| **Touch** | Non-mouse pointers run the same fill through `data-pressed`, released `animationDuration` ms after `pointerup`. |
| **Sizes** | `xs` (`2rem`, `11px`, card action rows), `sm` (`2.75rem`, `12px`, secondary CTAs), `md` (`3.25rem`, `15px`, default), `lg` (`3.5rem`, `16px`, hero CTAs). |
| **Render target** | `<NuxtLink>` with `to`, `<a>` with `href`, otherwise `<button>` with `type`, `disabled` and `@click`. |
| **Colors** | `bgColor`, `textColor`, `borderColor`, `fillBgColor`, `fillTextColor`, `hoverFillBgColor`, `hoverFillTextColor`, `arrowColor`, `hoverArrowColor`; the defaults are brand red with a white circle. |
| **RTL** | The circle sits at `inset-inline-end`; the arrow glyph and its slide animation are mirrored with `scaleX(-1)` under `:dir(rtl)`, so one `ArrowRight` source renders as a forward-pointing left arrow in Persian. |
| **Accessibility** | `aria-label` passes through, `:focus-visible` renders the 2px brand-red ring, and `prefers-reduced-motion` disables every transition. |
| **Scope** | Primary/secondary CTAs, hero buttons, submit buttons and card action pills. Back-navigation links, inline list chevrons and icon-only controls keep their plain treatment. |

### 6.13. Blur Reveal Headings
The single implementation is `app/components/ui/BlurReveal.vue`. Section and page titles below the hero reveal word by word out of a blur as they enter the viewport. The home hero `<h1>` keeps its own `hero-copy-enter-*` treatment and must not use this component.

```vue
import BlurReveal from '~/components/ui/BlurReveal.vue'

<BlurReveal
  as="h2"
  class="text-2xl sm:text-3xl font-extrabold text-white"
  :segments="[
    { text: 'پیشنهادهای تخفیف‌دار و' },
    { text: 'ویژه', class: 'text-[var(--color-brand-red-light)]' },
  ]"
/>
```

| Aspect | Specification |
| :--- | :--- |
| **Anatomy** | The title is split into words, each rendered as an `inline-block` span. A `sr-only` copy of the full string carries the accessible name; the animated spans are `aria-hidden`. |
| **Why words, not characters** | Persian is cursive. Splitting a word into `inline-block` characters breaks letter joining and renders isolated letterforms. Word units keep shaping, wrapping and RTL order intact — this is a deliberate deviation from per-character implementations. |
| **Entry motion** | Each word transitions from `opacity: 0`, `blur(12px)` and `translateY(10px)` to rest over `300 / speedSegment` ms `var(--ease-out)`, staggered `30 / speedReveal` ms apart. Delays ride on `transition-delay`, so the sequence is interruptible and needs no keyframes. |
| **Trigger** | `IntersectionObserver` at `threshold: 0.2` when `inView` is set (default). Elements already inside the viewport on mount reveal on the next frame; without observer support, or with `inView: false`, they reveal immediately. |
| **Text input** | `text` for plain strings; `segments` (`Array<{ text, class }>`) when part of the title needs its own colour, as in the special-offers accent. Segments are joined with a space for the accessible copy. |
| **Props** | `as` (tag, default `p`), `delay` (ms), `speedReveal` (stagger scale, default `1.5`), `speedSegment` (duration scale, default `0.5`), `trigger`, `inView`, `once` (default `true`), `letterSpacing` (logical inline-end margin). |
| **Reduced motion** | `prefers-reduced-motion: reduce` drops blur and translate, collapses the stagger to zero and leaves a single `180ms` opacity fade, per §7.3. |
| **Scope** | Section titles and page `<h1>`s across the storefront. Dialog titles, card titles, backoffice form labels and the home hero stay static. |

---

### 6.14. Shining Brand Text
The single implementation is `app/components/ui/ShiningText.vue`. Every rendering of the Pizza Pablo wordmark — desktop header, mobile drawer header and the home hero `<h1>` — carries a light band that sweeps across the glyphs.

```vue
import ShiningText from '~/components/ui/ShiningText.vue'

<ShiningText :text="brandName" class="text-base font-bold tracking-tight text-white" />
```

| Aspect | Specification |
| :--- | :--- |
| **Anatomy** | One element whose own text is the wordmark. `background-clip: text` paints the base colour (`currentColor` at 70% through `color-mix`) and a moving highlight through the glyphs. |
| **Sweep** | A transparent → shine → transparent band (`32% → 68%` of a `200%`-wide background) crosses the word during the first 70% of the cycle, then rests off-canvas for the remaining 30%. Default cycle `4200ms`, `linear`, infinite. |
| **Props** | `text` (required), `as` (tag, default `span`), `duration` (ms, default `4200`), `shineColor` (default `#FFFFFF`), `baseColor` (default `color-mix(in srgb, currentColor 70%, transparent)`). The hero and the mobile drawer lift the base to 84% so the larger wordmark stays crisp; the drawer shines in `var(--color-brand-red)` because its wordmark sits on white. |
| **RTL** | `:dir(rtl)` mirrors both the gradient angle (`110deg` → `70deg`) and the travel direction, so the light moves with the reading direction. |
| **Paint box** | `padding-block: 0.1em` with a matching negative `margin-block` expands the clipped paint box for Persian ascenders and descenders without shifting the line box. |
| **Reduced motion** | The sweep is dropped and the wordmark renders in its inherited colour, per §7.3. |
| **Motion note** | This is the only element that animates `background-position`; it is confined to one short wordmark, the same way §6.13 confines a `filter: blur()` reveal to section titles. |

### 6.15. Conveyor Belt (Special Dishes)
The single implementation is `app/components/PizzaConveyor.vue`, mounted by `app/components/SpecialOffers.vue` in place of the old four-card row. It supersedes the §5.2 "Special Dishes" entry: the discounted products ride a continuously looping belt on the obsidian section.

| Aspect | Specification |
| :--- | :--- |
| **Anatomy** | One `section` on `var(--color-brand-black)`. A stadium loop is drawn as an SVG band between two projected rails, and each plate is a `button` placed by a perspective projection where the back lane shrinks to `kb` and the depth axis is foreshortened by `TILT = 0.8`. |
| **Geometry** | Plates sit `1.35 × d` apart on a loop of `n × 1.35 × d`. The plate diameter is capped at `150px` on desktop and clamped to `96–150px` below `1024px`. Products repeat until the loop holds at least eight plates, so three specials still fill the belt. |
| **Motion** | Cruise `24px/s` through a damped velocity ramp. The belt eases to rest whenever a plate is lifted, the pointer is over the stage or the dialog is open, and resumes on release. Lift is a `stiffness 330 / damping 23` spring on `transform`. |
| **Interaction** | Hover or focus lifts a plate and reveals its chip. A `6px` horizontal drag spins the belt and carries release inertia, scaled `1×` on the front lane and `1 / kb` on the back lane. On touch, the first tap lifts and the second opens. |
| **Tiers** | Each plate is ringed by price tier — amber `#F59E0B`, flame `#EA580C`, crimson light `#DC2626`, crimson `#C81E1E`, deep crimson `#991B1B` — and the legend names the cheapest plate in each tier. |
| **Surfaces** | Belt, rail, island and shadow colours are `color-mix()` derivations of `--color-brand-black`, `--color-surface-warm` and `--color-accent-yellow`, declared as `--pc-*` custom properties on the section. The tier rings are the only literal hex values. |
| **Dialog** | A portal to `body`, not a native `<dialog>`: the plate is the shared element, so the figure animates from the plate rect into the dialog and back on dismiss. Focus moves to the close button, the page behind is scroll-locked, and Escape, backdrop click and the close button all dismiss. |
| **Add to cart** | The dialog's primary action mirrors §6.4: a product with add-ons closes the belt and opens the product modal, otherwise the item is added straight to the cart with the receipt animation. |
| **Accessibility** | The stage is a labelled `group` with `aria-roledescription="میز گردان"`. Plates are `button`s with roving `tabindex`, arrow keys step the belt, `Home`/`End` jump to the ends, and the caption is an `aria-live` region naming the lifted plate. |
| **Reduced motion** | Cruise stops, lift snaps to its target, the dialog skips its shared-element animation and every transition collapses, per §7.3. |
| **Performance** | A single `requestAnimationFrame` loop writes `transform` and `z-index` straight to the plate nodes. It is cancelled when the section leaves the viewport or the tab is hidden. |

---

## 7. Interaction & Motion Design

### 7.1. Motion Principles (`emil-design-eng` & Emil Kowalski Philosophy)
Animations must never be decorative fluff; they exist to provide **spatial orientation**, **tactile feedback**, **state continuity**, or **perceived speed** (aligned with `.agents/skills/emil-design-eng/SKILL.md`).

1. **Frequency & Restraint:** Never animate keyboard-initiated or high-frequency actions. Prefer instant/crisp state changes over slow flourish, keeping standard UI transitions under `300ms`.
2. **One System, Two Directions:** Every transition resolves to the tokens in §7.4 — no component invents its own curve or duration. Arrivals use `--ease-out`; departures use `--ease-in` and always run **shorter** than the arrival they reverse. `ease-in` is reserved for exits only — never for an entrance, hover, or state change. Never use `transition: all`.
3. **Origin, Entry & Tactile Rules:** Start popovers/dialogs from `scale(0.96)` + `opacity: 0` + `translateY(6–8px)` (never `scale(0)`), anchor popovers to their trigger (`transform-origin`) while keeping centered modals anchored to `center`, and provide `:active` `scale(0.97)` press feedback on interactive controls.
4. **Compositor-Only & Touch Safety:** Animate only `transform` and `opacity` (plus restrained `clip-path` reveals, `grid-template-rows` for disclosure, and the `filter: blur()` word reveal in §6.13), prefer CSS transitions over keyframes for interruptible elements, and gate hover animations behind `@media (hover: hover) and (pointer: fine)`.
5. **Interruptible Gestures:** Drawer sheets and modals must track the user's touch 1:1. Swiping down on a mobile bottom sheet or dragging the cart drawer must allow interrupting, reversing, or releasing mid-flight without snapping glitches.
6. **Named Transitions:** Never hand-roll `enter-active-class` / `enter-from-class` strings on a component. Use the shared transition names in §7.4 so timing stays coherent across the app.

### 7.2. Micro-Interaction Specifications

| Interaction | Target Element | Transformation / Transition | Timing / Physics |
| :--- | :--- | :--- | :--- |
| **Button Active** | All buttons | `scale(0.97)` on active press | `90ms var(--ease-in)` |
| **Card Hover** | Product cards, Blog cards | `translateY(-3px)`, shadow `var(--shadow-md)` (fine pointer only) | `180ms var(--ease-out)` |
| **Dish Image Hover**| Product card thumbnail | `scale(1.04)` inside overflow hidden (fine pointer only) | `250ms var(--ease-out)` |
| **Pill Filter Tab** | Category tabs | Background color shift + subtle scale | `160ms var(--ease-out)` |
| **Drawer Slide** | Cart Drawer / Mobile Nav | `translateX(±100%)` from the inline-start edge | `340ms var(--ease-drawer)` in, `230ms var(--ease-in)` out |
| **Modal Scale** | Product modal / Dialog | `opacity: 0 -> 1`, `scale(0.96) -> 1`, `translateY(8px) -> 0` | `260ms var(--ease-out)` in, `180ms var(--ease-in)` out |
| **Page Change** | Route navigation | Fade out, then fade + `translateY(8px)` in | `90ms var(--ease-in)` out, `260ms var(--ease-out)` in |
| **List Item Add/Remove** | Cart lines, grouped lists | `translateY(10px) + scale(0.98)` | `300ms var(--ease-out)` both ways |
| **Toast Entrance** | Sonner notifications | Slide up `16px` + fade in | `Spring (stiffness: 400, damping: 28)` |

### 7.3. Reduced Motion Support
When `prefers-reduced-motion: reduce` is detected:
- All transform movements are disabled (`transform: none !important;`).
- Transitions collapse to simple opacity fades (`duration: 160–200ms`).
- Entrance staggers collapse to a single simultaneous fade (`animation-delay: 0ms`).
- Decorative loops (shimmer, aurora, hero image scale, confirmation ring) are removed entirely.
- Sheet gestures snap immediately to target state.

### 7.4. Motion Tokens & Named Transitions

Tailwind's own `transition-*` utilities are re-pointed at `--ease-out` / `180ms` in `main.css`, so a plain `transition-colors` already obeys this system.

| Token | Value | Use |
| :--- | :--- | :--- |
| `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Every arrival: entrances, hovers, state changes, page-in |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | Every departure: exits, dismissals, page-out — always shorter |
| `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | Reversible/looping transitions that have no clear start or end |
| `--ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | Sheets and drawers travelling across the viewport |
| `--default-transition-duration` | `180ms` | Baseline for all `transition-*` utilities |
| `--default-transition-timing-function` | `var(--ease-out)` | Baseline curve for all `transition-*` utilities |

Named `<Transition name="…">` classes, all defined in `main.css`:

| Name | Motion | Use |
| :--- | :--- | :--- |
| `t-fade` | Opacity only | Content swaps that must not move (tab panels) |
| `t-scrim` | Opacity only | Full-screen backdrops behind drawers and sheets |
| `t-pop` | Fade + `translateY(6px)` + `scale(0.96)` | Dropdowns, popovers, anchored menus |
| `t-drawer` | `translateX(±100%)`, RTL-aware | Side drawers pinned to the inline-start edge |
| `t-sheet` | `translateY(100%)` | Bottom sheets |
| `t-rise` | Fade + `translateY(18px)` | Floating elements and scroll-revealed sections |
| `t-collapse` | `grid-template-rows: 0fr → 1fr` + fade | Disclosure panels and dismissible bars |
| `page` | Fade out, fade + rise in | Route transitions (`nuxt.config.ts`) |
| `list` | Fade + `translateY` + move | `TransitionGroup` item add/remove/reorder |

One-shot entrance utilities: `.enter-rise`, `.enter-fade`, `.enter-pop` (with `--i` for stagger, capped at 9 steps of `34ms`).

### 7.5. Scroll Reveal (`v-reveal`)

Content below the fold arrives through the `v-reveal` directive (`app/plugins/reveal.client.ts`), not through per-page hand-rolled observers. It reuses the `t-rise` motion exactly: `opacity 240ms` + `transform 300ms`, both `var(--ease-out)`, travel `18px`.

| Usage | Effect |
| :--- | :--- |
| `v-reveal` | One block reveals as it enters the viewport |
| `v-reveal.stagger` | Direct children reveal in sequence, `60ms` apart |
| `v-reveal="{ delay, stagger, distance }"` | Explicit overrides; `stagger` may be any step, `distance` any travel |

- Elements above the fold on first paint are never hidden — the directive only hides what the visitor has not reached yet.
- Reveal fires once per element. It never re-animates on scroll-back.
- Server-rendered markup carries no hidden state, so crawlers and no-JS visitors see the full page.
- Reduced motion collapses the reveal to a `180ms` opacity fade with no travel and no stagger.
- Storefront marketing and content surfaces use it. Operational backoffice screens do not — they visit their skeletons instead.


---

## 8. Iconography & Visual Assets

### 8.1. Icon Style Guidelines
- **Family:** Consistent outline icons with geometric rounded terminals (e.g., Phosphor Light or Lucide Light).
- **Stroke Width:** Uniform `1.5px` (or `1.75px` on small 16px icons). Never mix thick filled icons with thin line icons.
- **Sizing Tokens:**
  - `--icon-xs`: `14px` (inline rating stars, badge icons)
  - `--icon-sm`: `18px` (button icons, input field icons)
  - `--icon-md`: `24px` (navigation actions, drawer controls)
  - `--icon-lg`: `32px` (category highlights, feature icons)
- **Optical Sizing:** these are *ink* sizes, not box sizes. Artwork that leaves padding inside its viewBox is scaled up until the drawn pixels match the token — a wheel glyph at 87% fill needs a 21px box to render an 18px wheel. Never "fix" mismatched icon numbers by making them all equal.
- **Color:** Default icons inherit text color (`currentColor`) or brand Crimson Red (`#C81E1E`); rating stars use Amber Yellow (`#F59E0B`); hot/promo accents use Flame Orange (`#EA580C`).

### 8.2. Food Photography Directives
Food imagery is the cornerstone of the entire application:
- **Clean Studio Lighting:** Soft, diffused natural light from a 45-degree angle; no harsh digital flashes or heavy post-processing filters.
- **Neutral / White Ceramic Plates:** Food must be presented on clean ceramic or stoneware dishes that contrast cleanly with the food itself.
- **Overhead Angle (Top-Down 90° or 75°):** Standardizes all dish images, making visual comparison in the menu grid effortless.
- **Transparent / Clean Cutouts:** Menu thumbnails must feature precise circular or transparent cutouts to seamlessly blend with card backgrounds.

---

## 9. Accessibility (a11y) & UX Standards

### 9.1. WCAG 2.1 AA Compliance Requirements
- **Color Contrast Ratios:**
  - Normal text (`#141414` on `#FFFFFF`): **18.5:1** (Exceeds AAA).
  - Secondary text (`#525252` on `#FFFFFF`): **7.7:1** (Exceeds AAA).
  - Crimson Red (`#C81E1E` on `#FFFFFF`): **5.65:1** (Meets AA).
  - Flame Orange text (`#C2410C` on `#FFFFFF`): **5.18:1** (Meets AA).
  - Amber Yellow (`#F59E0B`): Strictly reserved for decorative graphics, stars, and badges paired with dark text (`#141414`); use `#B45309` for yellow-amber text on white.
- **Touch Target Sizes:**
  - All interactive elements (buttons, quantity toggles, category pills, form checkboxes) must measure **at least 44×44px** of clickable/tappable area.
- **Keyboard Navigation & Focus Indicators:**
  - Logical tab order matching visual RTL reading direction (right to left, top to bottom).
  - Explicit high-visibility focus ring for buttons, links, dropdown triggers and every other non-text control:
    ```css
    :focus-visible {
      outline: 2px solid var(--color-brand-red);
      outline-offset: 2px;
    }
    ```
  - **Text fields take the same ring, drawn as a halo instead of an offset outline.** A detached outline around a bordered input reads as a second border, so `input`, `textarea` and `select` turn their own border brand-red and grow a `3px` halo at `14%` brand red. Both are declared once, globally, in `app/assets/css/main.css`; never add `focus:ring-*`, `focus:outline-none` or `focus:border-*` to a field, and never change a field's border colour on focus in a component.
  - A field whose border belongs to a wrapper — the phone field in `AuthModal.vue`, the control in `DatePicker.vue` — carries `field-shell` on the wrapper and `field-inset` on the inner control, so the halo lands on the shell and the control draws nothing. `OtpInput.vue` marks its overlay input `field-inset` for the same reason.
- **Semantic HTML & Screen Reader Support:**
  - Landmark elements used throughout: `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, `<footer>`.
  - Cart counter and dynamic price updates must declare `aria-live="polite"`.
  - Icon-only buttons must declare descriptive `aria-label` attributes in Persian (e.g. `aria-label="افزودن به سبد خرید"`).

---

## 10. RTL & Localization Guidelines

### 10.1. Global Document Configuration
```html
<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <title>پیتزا پابلو | طعم اصیل و باکیفیت</title>
</head>
```

### 10.2. Logical CSS Properties
Never use hardcoded directional CSS properties. Always use CSS logical properties:

| Deprecated Physical Property | Required Logical Property |
| :--- | :--- |
| `margin-left` / `margin-right` | `margin-inline-start` / `margin-inline-end` |
| `padding-left` / `padding-right` | `padding-inline-start` / `padding-inline-end` |
| `left` / `right` | `inset-inline-start` / `inset-inline-end` |
| `border-left` / `border-right` | `border-inline-start` / `border-inline-end` |
| `text-align: right` / `text-align: left` | `text-align: start` / `text-align: end` |

### 10.3. Icon Mirroring Rules
- **Mirror in RTL:** Directional arrow icons that indicate progression, back, next, or sequential flow (`arrow-left`, `arrow-right`, `chevron-right`, `chevron-left`) must automatically mirror across the horizontal axis:
  ```css
  [dir="rtl"] .icon-directional {
    transform: scaleX(-1);
  }
  ```
- **Do NOT Mirror in RTL:** Non-directional icons (search, cart, user, heart, star, phone, clock, checkmark, camera) must remain un-mirrored.

### 10.4. Mixed Text & Number Formatting
- **Persian Numbers Utility:** Use the `Intl.NumberFormat('fa-IR')` API for currency formatting and order numbers.
- **LTR Isolation:** Phone numbers (e.g. `+98 21 8888 7777`), URLs, email addresses, and payment tracking codes must be enclosed in `<bdi>` or styled with `direction: ltr; display: inline-block;` to avoid punctuation reversal bugs.

---

## 11. Design Tokens Reference (CSS Custom Properties)

```css
:root {
  /* Brand Colors */
  --color-brand-red: #C81E1E;
  --color-brand-red-deep: #991B1B;
  --color-brand-red-light: #DC2626;
  --color-brand-red-soft: #FEF2F2;
  --color-brand-black: #141414;
  --color-brand-black-deep: #0B0B0B;
  --color-brand-black-light: #262626;
  --color-accent-orange: #EA580C;
  --color-accent-orange-hover: #C2410C;
  --color-accent-orange-text: #C2410C;
  --color-accent-orange-soft: #FFF7ED;
  --color-accent-yellow: #F59E0B;
  --color-accent-yellow-hover: #D97706;
  --color-accent-yellow-text: #B45309;
  --color-accent-yellow-soft: #FFFBEB;

  /* Surfaces & Backgrounds */
  --color-surface-white: #FFFFFF;
  --color-surface-warm: #FAF8F5;
  --color-surface-soft: #F3F1ED;

  /* Neutrals & Text */
  --color-text-primary: #141414;
  --color-text-secondary: #525252;
  --color-text-muted: #737373;
  --color-text-inverse: #FFFFFF;
  --color-border-subtle: #E5E5E5;
  --color-border-focus: #C81E1E;

  /* Feedback */
  --color-success: #2E7D32;
  --color-warning: #EA580C;
  --color-danger: #C81E1E;
  --color-info: #026AA7;

  /* Spacing Scale */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-10: 40px;
  --space-12: 48px;
  --space-16: 64px;
  --space-20: 80px;
  --space-24: 96px;

  /* Border Radii */
  --radius-xs: 4px;
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-xl: 24px;
  --radius-2xl: 32px;
  --radius-full: 9999px;

  /* Shadows */
  --shadow-sm: 0 1px 3px rgba(20, 20, 20, 0.05), 0 1px 2px rgba(0, 0, 0, 0.03);
  --shadow-md: 0 4px 16px rgba(20, 20, 20, 0.07), 0 2px 6px rgba(0, 0, 0, 0.04);
  --shadow-lg: 0 12px 32px rgba(20, 20, 20, 0.10), 0 4px 12px rgba(0, 0, 0, 0.05);
  --shadow-dropdown: 0 8px 24px rgba(20, 20, 20, 0.12);

  /* Typography */
  --font-family-persian: 'IRANYekan', 'IRANYekanX', system-ui, sans-serif;
  --font-family-latin: 'IRANYekan', 'IRANYekanX', system-ui, sans-serif;

  /* Animation & Physics */
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in: cubic-bezier(0.4, 0, 1, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
  --default-transition-duration: 180ms;
  --default-transition-timing-function: var(--ease-out);

  /* Z-Index Hierarchy */
  --z-base: 0;
  --z-card: 1;
  --z-sticky-nav: 50;
  --z-floating-cart: 60;
  --z-drawer-backdrop: 80;
  --z-drawer-content: 90;
  --z-modal-backdrop: 100;
  --z-modal-content: 110;
  --z-toast: 150;
}
```

### 11.2. Frontend Stack & Tailwind CSS 4 Integration

The complete frontend implementation stack is:
- **Nuxt 4:** Utilizing the latest Nuxt 4 directory structure (`app/` directory convention), auto-imports, high-performance SSR/SSG rendering, and server API routes.
- **Vue 3:** Single File Components (`.vue`) utilizing `<script setup lang="ts">`, Composition API, and typed props/emits.
- **TypeScript:** Strict type contracts for models (`MenuItem`, `Category`, `CartItem`, `OrderPayload`).
- **Tailwind CSS 4:** CSS-first configuration using `@theme` in `app/assets/css/main.css`. Zero JS configuration file needed.
- **Pinia:** Centralized reactive state stores for the shopping cart (`useCartStore`), product filters (`useMenuStore`), and checkout flow (`useCheckoutStore`).

#### Tailwind CSS 4 `@theme` Configuration Blueprint:
```css
@import "tailwindcss";

@theme {
  /* Brand Colors */
  --color-brand-red: #C81E1E;
  --color-brand-red-deep: #991B1B;
  --color-brand-red-light: #DC2626;
  --color-brand-red-soft: #FEF2F2;
  --color-brand-black: #141414;
  --color-brand-black-deep: #0B0B0B;
  --color-brand-black-light: #262626;
  --color-accent-orange: #EA580C;
  --color-accent-orange-hover: #C2410C;
  --color-accent-orange-soft: #FFF7ED;
  --color-accent-yellow: #F59E0B;
  --color-accent-yellow-hover: #D97706;
  --color-accent-yellow-soft: #FFFBEB;

  /* Surface Colors */
  --color-surface-white: #FFFFFF;
  --color-surface-warm: #FAF8F5;
  --color-surface-soft: #F3F1ED;

  /* Neutrals & Text */
  --color-text-primary: #141414;
  --color-text-secondary: #525252;
  --color-text-muted: #737373;
  --color-text-inverse: #FFFFFF;
  --color-border-subtle: #E5E5E5;

  /* Typography */
  --font-sans: 'IRANYekan', 'IRANYekanX', system-ui, sans-serif;
  --font-persian: 'IRANYekan', 'IRANYekanX', system-ui, sans-serif;
  --font-latin: 'IRANYekan', 'IRANYekanX', system-ui, sans-serif;

  /* Custom Elevation Shadows */
  --shadow-ambient-sm: 0 1px 3px rgba(20, 20, 20, 0.05), 0 1px 2px rgba(0, 0, 0, 0.03);
  --shadow-ambient-md: 0 4px 16px rgba(20, 20, 20, 0.07), 0 2px 6px rgba(0, 0, 0, 0.04);
  --shadow-ambient-lg: 0 12px 32px rgba(20, 20, 20, 0.10), 0 4px 12px rgba(0, 0, 0, 0.05);
}
```

---

## 12. Do's & Don'ts

### 12.1. Approved Practices (DO)
- **DO** maintain 65–75% pure white backgrounds to allow the food photography to stand out vibrantly.
- **DO** use Crimson Red (`#C81E1E`) and Obsidian Black (`#141414`) as the dominant brand colors for primary calls-to-action, headers, and dark hero/footer containers.
- **DO** use Flame Orange (`#EA580C`) and Amber Yellow (`#F59E0B`) with discipline — for ratings, promotional badges, hot tags, and energetic highlights.
- **DO** use localized Persian numerals (`۰-۹`) for all customer-facing prices and counters.
- **DO** use CSS logical properties (`margin-inline`, `padding-inline`, `inset-inline`) throughout all stylesheets.
- **DO** ensure all clickable and tappable elements meet the minimum 44×44px touch target requirement.
- **DO** use non-blocking Sonner toasts with clear feedback when items are added to the cart.
- **DO** maintain a balanced 2-column grid on mobile with consistent 12px gaps.

### 12.2. Prohibited Practices (DON'T)
- **DON'T** introduce colors outside the established palette (no random purples, blues, or neon greens).
- **DON'T** use overly saturated neon reds or pure `#000000` everywhere — stick to `#C81E1E` and `#141414` on crisp `#FFFFFF` canvases.
- **DON'T** use glassmorphism with heavy backdrop blurs on nested cards.
- **DON'T** use thick, dark black drop shadows (`shadow-xl` or `rgba(0,0,0,0.3)`).
- **DON'T** use hardcoded `left`, `right`, `margin-left`, or `margin-right` in any CSS rule.
- **DON'T** mix icon sets or use heavy filled icons next to delicate outline icons.
- **DON'T** allow English or Latin digits in customer-facing menu prices.
- **DON'T** use abrupt linear animations or disorienting page transitions.
- **DON'T** use native `<select>` elements or hand-rolled dropdown/option markup.
- **DON'T** hand-roll a button with an arrow icon — every arrow CTA is `ArrowFillButton`.

---

## 13. Design Compliance Checklist

Before committing any frontend code or component modification, verify compliance against this checklist:

- [ ] **Color Palette:** Does the component strictly use established color tokens (`#C81E1E`, `#141414`, `#EA580C`, `#F59E0B`, `#FAF8F5`, `#FFFFFF`)?
- [ ] **Whitespace & Scale:** Are all margins, paddings, and heights multiples of 4px from the spacing scale?
- [ ] **Typography:** Is IRANYekanX / IRANYekan used with appropriate weight (400, 500, 600, 700)?
- [ ] **Numeral Localization:** Are all prices, review counts, and quantities formatted using Persian digits?
- [ ] **RTL Direction:** Does the layout flow naturally from right to left? Are logical properties (`inline-start`/`inline-end`) used?
- [ ] **Icon Mirroring:** Are directional arrows mirrored correctly, while non-directional icons remain un-mirrored?
- [ ] **Touch Targets:** Are all mobile buttons and interactive controls at least 44×44px in size?
- [ ] **Focus Rings:** Does keyboard navigation reveal a clean `2px solid #C81E1E` focus ring?
- [ ] **Dropdowns:** Is every dropdown, select and option list built with `AnimatedDropdown` rather than a native `<select>` or hand-rolled markup?
- [ ] **Arrow Buttons:** Is every CTA that shows an arrow built with `ArrowFillButton` rather than an arrow icon inside `GooeyButton` or custom markup?
- [ ] **Contrast:** Does text meet or exceed the 4.5:1 WCAG AA contrast threshold against its background?
- [ ] **Motion & Feedback:** Are state changes accompanied by crisp, purposeful spring micro-interactions without violating `prefers-reduced-motion`?
- [ ] **Shining Brand Text:** Is every rendering of the Pizza Pablo wordmark built with `ShiningText` rather than hand-rolled gradient text?
- [ ] **Empty & Error States:** Are error messages, empty cart states, and loading skeletons accounted for?

