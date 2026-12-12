# BrandEx Workflow — Design System Specification

**Theme:** Neo-Brutalism — BrandEx Theme v1.0  
**Source of Truth:** `app/globals.css` & `app/layout.tsx`

This document defines the canonical visual language, token system, component standards, responsive rules, and usage patterns for BrandEx Workflow. All pages (`/`, `/records`, `/clients`, `/trademark-application`, `/settings`, `/login`, `/not-found`, and error boundaries) share these centralized tokens and `.bx-*` utility classes.

---

## 1. Color Tokens

All palette values are defined on `:root` in `app/globals.css` and exposed to Tailwind CSS v4 via `@theme inline`.

### 1.1 Core Surface & Ink Tokens

| Token | Value | Purpose |
| --- | --- | --- |
| `--bg` | `#F0E8D0` | Primary page canvas background (Warm Cream) |
| `--bg-alt` | `#E8DFC7` | Alternate bands, pagination bars, table row hover, secondary buttons (Deep Cream) |
| `--bg-alt-subtle` | `#F5EEDC` | Odd table row zebra striping |
| `--panel` | `#FAF6EE` | Cards, panels, modals, light text on Near-Black chrome (Off-White) |
| `--surface` | `#FFFFFF` | Form inputs, nested sub-panels, thumbnails |
| `--bg2` / `--black` | `#0C0C0C` | Sticky navbar, footer, borders, hard shadows, primary ink (Near-Black) |
| `--muted` | `#59554C` | Secondary labels, helper copy, metadata timestamps |

### 1.2 Brand & Workflow Accent Tokens

| Token | Value | Companion Tint | Purpose |
| --- | --- | --- | --- |
| `--accent` | `#C94A00` | `--accent-hover: #A83D00` | Primary CTAs, active nav tab, focus outline, BrandEx Burnt Orange |
| `--accent2` | `#0D9970` | — | Links, Approved badges, completion highlights (Bright Teal) |
| `--accent4` | `#0A6B52` | `--accent4-soft: #E5F3EE` | Delivered status, verified success alerts, confirmation CTAs (Dark Teal) |
| `--accent3` | `#D4A800` | `--accent3-soft: #FBF1C7` | Pending/Review stamps, warnings, search highlights, active KPI values (Bold Yellow) |
| `--brand-maroon` | `#7A1F1F` | — | Law firm emblem square in navbar |
| `--brand-gold` | `#C9A227` | — | Law firm emblem accent & navbar subtitle |

### 1.3 Semantic Workflow Tokens

| Token | Value | Companion Tint | Purpose |
| --- | --- | --- | --- |
| `--danger` | `#B91C1C` | `--danger-soft: #FEE2E2` | Rejected stage, destructive delete/exit actions, error alerts |
| `--info` | `#0369A1` | `--info-soft: #E0F2FE` | Dispatched stage, courier slip viewers, informational banners |
| `--filed` | `#6D28D9` | — | Generating Docs badge, Filed analytics series |

### 1.4 Hard Rules

- **No gradients:** Linear, radial, and conic gradients are prohibited.
- **No glassmorphism:** `backdrop-blur-*` and translucent frosted cards are prohibited. Modal overlays use solid opacity `.bx-modal-backdrop` (`rgba(12, 12, 12, 0.72)`).
- **No off-palette Tailwind defaults:** Never use un-tokenized classes like `bg-red-500`, `text-emerald-700`, or `bg-blue-600`; always reference CSS variables or `.bx-*` utility classes.

---

## 2. Typography Rules

Fonts are loaded in `app/globals.css`:
- **Display (`--font-display` / `.bx-display`):** `'Bebas Neue', Impact, sans-serif` — `letter-spacing: 0.04em`, `line-height: 1.05`. Used for `<h1>`, modal headings, KPI totals, and class numbers.
- **Body (`--font-sans`):** `'Space Grotesk', Arial, sans-serif` (weights 400, 500, 600, 700) — `line-height: 1.5`. Default `body` font for all prose, table names, paragraphs, and form inputs.
- **Mono Labels (`--font-mono` / `.bx-label`):** `'DM Mono', ui-monospace, monospace` (weights 400, 500) — uppercase with `letter-spacing: 0.05em`. Used for form labels, table `<th>`, `.bx-badge`, `.bx-btn`, reference codes (`A-001-010`), and navigation items.

### Uppercase & Numerals Discipline

1. **No global `body` uppercase transform:** Body prose, table descriptions, help text, error notices, and long addresses remain in natural/sentence case for legibility.
2. **Selective uppercase:** Applied to `.bx-label`, `.bx-btn`, `.bx-badge`, and domain inputs that intentionally normalize trademark/applicant fields (`.uppercase` on specific case/applicant `<input>` controls).
3. **Numeric alignment:** KPI cards, chart legends, and pagination counts use `tabular-nums` so numbers align vertically.

---

## 3. Border & Shadow Rules

- **Thin Border (`--border-thin`):** `2px solid #0C0C0C` — inputs, buttons, compact cards, table sub-panels.
- **Thick Border (`--border-thick`):** `3px solid #0C0C0C` — main cards, tables, modals, navbar/footer orange dividers.
- **Hard Offset Shadows (Zero Blur, Bottom-Right Only):**
  - `--shadow-xs`: `2px 2px 0 #0C0C0C` (icon buttons, inline alerts, focused inputs)
  - `--shadow-sm`: `3px 3px 0 #0C0C0C` (`.bx-btn`, `.bx-card-sm`, KPI cards)
  - `--shadow`: `5px 5px 0 #0C0C0C` (`.bx-card`, tables, `.bx-btn:hover`)
  - `--shadow-lg`: `8px 8px 0 #0C0C0C` (`.bx-modal`, login frame, error cards)
  - `--shadow-accent`: `4px 4px 0 #C94A00` (active KPI card, bulk action bar)
- **Radius Cap:**
  - Inputs/selects/textareas: **`0px`** (`--radius-input`)
  - Badges, icon buttons, alert boxes, inline preview frames: **`4px`** (`--radius-sm`)
  - Cards, modals, primary buttons, brand emblem containers: **`6px` max** (`--radius`)
  - Circular pills (`rounded-full`) and large radii (`rounded-lg`, `rounded-xl`) are prohibited on BrandEx UI elements.

---

## 4. Button & Card Standards

### 4.1 Cards & Modals

- **`.bx-card`**: `background: var(--panel); border: var(--border-thick); border-radius: var(--radius); box-shadow: var(--shadow);` — primary containers, data tables, auth/error cards, step forms.
- **`.bx-card-sm`**: `background: var(--panel); border: var(--border-thin); border-radius: var(--radius); box-shadow: var(--shadow-sm);` — toolbars, analytics chart cards, CSV & settings sub-cards.
- **`.bx-modal-backdrop` + `.bx-modal`**: Dark matte backdrop (`rgba(12, 12, 12, 0.72)`) + elevated panel with `8px 8px 0 #0C0C0C` shadow.

### 4.2 Buttons (`.bx-btn` & `.bx-btn-icon`)

Base `.bx-btn` provides `DM Mono`, uppercase `0.04em` tracking, `2px` border, `6px` radius, and `3px 3px 0 #0C0C0C` offset shadow.

| Class | Fill / Ink | Intended Action |
| --- | --- | --- |
| `.bx-btn-primary` | `#C94A00` / `#FFFFFF` | Primary submission, save, create, login |
| `.bx-btn-secondary` | `#E8DFC7` / `#0C0C0C` | Cancel, back, secondary actions |
| `.bx-btn-panel` | `#FAF6EE` / `#0C0C0C` | Toolbar toggles, pagination, utility actions |
| `.bx-btn-dark` | `#0C0C0C` / `#FAF6EE` | Active toggles, neutral close/dismiss |
| `.bx-btn-teal` | `#0D9970` / `#FFFFFF` | Approve workflow decision |
| `.bx-btn-info` | `#0369A1` / `#FFFFFF` | Dispatch stage, proof download |
| `.bx-btn-success` | `#0A6B52` / `#FFFFFF` | Confirm delivery, verified actions |
| `.bx-btn-danger` | `#B91C1C` / `#FFFFFF` | Reject stage, delete confirmation |

- **Hover (`:not(:disabled)`):** Translates `(-2px, -2px)` and expands shadow to `--shadow` (`5px 5px 0`).
- **Active (`:not(:disabled)`):** Translates `(2px, 2px)` and collapses shadow (`none`).
- **Disabled (`:disabled`):** `opacity: 0.45` (`0.35` on `.bx-btn-icon`), `cursor: not-allowed`, `box-shadow: none`, `transform: none`.
- **Keyboard Focus (`:focus-visible`):** `2px solid #C94A00` with `2px` offset.

---

## 5. Form & Table Standards

### 5.1 Form Controls (`.bx-input`)

- Always `border: 2px solid #0C0C0C`, `border-radius: 0px`, `background: #FFFFFF`, `color: #0C0C0C`.
- Focus: `border-color: #C94A00; box-shadow: 2px 2px 0 #0C0C0C; outline: none;`.
- Disabled / Read-only: `background: #E8DFC7` (disabled also applies `opacity: 0.65; cursor: not-allowed;`).
- Always pair with a visible `<label className="bx-label block text-[0.7rem] mb-1">`.

### 5.2 Data Tables

- Wrap in `.bx-card overflow-hidden` and `.overflow-x-auto`.
- `<table>` sets `min-w-[760px] w-full border-collapse` on dense multi-column registries (and `min-w-[640px]` on settings tables).
- `<thead>` row: `bg-[var(--black)] text-[var(--panel)] border-b-2 border-[var(--black)]`, `<th>` uses `.bx-label`.
- Zebra striping: even rows `bg-[var(--panel)]`, odd rows `bg-[var(--bg-alt-subtle)]`, hover `hover:bg-[var(--bg-alt)]`, selected row `bg-[var(--accent3-soft)]`.

---

## 6. Badge, Alert & Workflow Status Color Rules

### 6.1 Workflow Stage Badges (`.bx-badge`)

| Stage / Keyword | Background | Text | Icon Tone (`AnimatedCheckmark`) |
| --- | --- | --- | --- |
| `PENDING` / `IN REVIEW` | `var(--accent3)` | `var(--black)` | — |
| `GENERATING` | `var(--filed)` | `#FFFFFF` | — |
| `APPROVED` | `var(--accent2)` | `#FFFFFF` | `approved` (`#0D9970`) |
| `REJECTED` | `var(--danger)` | `#FFFFFF` | `rejected` (`#B91C1C`) |
| `DISPATCHED` | `var(--info)` | `#FFFFFF` | `dispatched` (`#0369A1`) |
| `DELIVERED` | `var(--accent4)` | `#FFFFFF` | `delivered` (`#0A6B52`) |
| Default / Neutral | `var(--panel)` | `var(--black)` | `default` (`#0C0C0C`) |

### 6.2 Alert Banners

- `.bx-alert-success`: `--accent4` border/ink on `--accent4-soft` (`#E5F3EE`)
- `.bx-alert-error`: `--danger` border/ink on `--danger-soft` (`#FEE2E2`)
- `.bx-alert-warning`: `--black` border/ink on `--accent3-soft` (`#FBF1C7`)
- `.bx-alert-info`: `--info` border/ink on `--info-soft` (`#E0F2FE`)

---

## 7. Navigation Standards

- **Header (`Navbar.tsx` / `.bx-nav`):** Sticky `top: 0`, `z-index: 1000`, `min-height: 58px`, `#0C0C0C` background with `3px solid #C94A00` bottom border and `0 4px 0 #0C0C0C` shadow.
  - Brand mark: `38x38px` `rounded-[4px]` frame with `--brand-maroon` fill, `2px solid --brand-gold` border, `Bebas Neue` **R** monogram.
  - Wordmark: `BRANDEX LAW ASSOCIATES` (`#FAF6EE`) + `Trademark & IP Registry` (`--brand-gold`).
  - Route links: `rounded-[4px]` `.bx-label` controls. Active route takes `bg-[var(--accent)] text-white shadow-[2px_2px_0_#000]`.
  - Exit action: `.bx-btn-danger` border/fill (`rounded-[4px]`).
- **Footer (`Footer.tsx` / `.bx-footer`):** Near-Black `#0C0C0C` background with `3px solid #C94A00` top border, `--panel` text, Burnt Orange border highlights on GitHub repository buttons, and Bright Teal `--accent2` CMS badge/link.

---

## 8. Responsive & Mobile Conventions

- **Multi-column forms & modals:** Always stack cleanly to 1 column on mobile (`grid-cols-1 sm:grid-cols-2`, `grid-cols-1 sm:grid-cols-3`, `grid-cols-2 sm:grid-cols-4`).
- **Search & filter bars:** Use `w-full sm:w-auto` on inputs/selects inside flex-wrap toolbars rather than fixed `min-w-60` / `min-w-[220px]` that overflow narrow viewports.
- **Metric tiles:** Chart and summary grids scale cleanly (`grid-cols-2 sm:grid-cols-4` for 4-card metrics, `grid-cols-2 sm:grid-cols-3 lg:grid-cols-6` for 6-stage KPI strips).
- **Tables:** Always enclosed in `overflow-x-auto` so horizontal table scrolling never breaks page width (`body { overflow-x: hidden }`).
- **Modals:** Constrained with `p-4`, `w-full`, and `max-h-[90vh] overflow-y-auto` on tall forms (like Edit Case).
- **Floating notices:** Positioned `right-4 left-4 bottom-20 sm:left-auto sm:max-w-md` so notifications fit comfortably above mobile edges without colliding with the bottom-right FAB.

---

## 9. Examples of Correct Component Usage

### Card with Header & Action Buttons

```tsx
<section className="bx-card p-6">
  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--black)] pb-3">
    <h2 className="bx-display text-2xl">Client Directory</h2>
    <button type="button" className="bx-btn bx-btn-primary px-4 py-2 text-xs">
      Add Client
    </button>
  </div>
  <p className="text-sm text-[var(--muted)]">
    Manage registered client profiles and series codes.
  </p>
</section>
```

### Standard Zero-Radius Form Field

```tsx
<div>
  <label htmlFor="applicant-name" className="bx-label mb-1 block text-[0.7rem]">
    Applicant Name *
  </label>
  <input
    id="applicant-name"
    type="text"
    required
    className="bx-input w-full p-2.5 text-sm uppercase font-bold"
    placeholder="Enter legal entity name"
  />
</div>
```

### Workflow Badge & Icon Action Button

```tsx
<span className="bx-badge bg-[var(--accent4)] px-2.5 py-1 text-[0.68rem] text-white">
  DELIVERED
</span>

<button
  type="button"
  disabled={!canAdvance}
  className="bx-btn-icon bg-[var(--panel)] p-1.5 hover:bg-[var(--accent4-soft)]"
  title="Mark Delivered"
>
  <PackageCheck className="h-3.5 w-3.5 text-[var(--accent4)]" />
</button>
```

### Alert Banner

```tsx
<div role="alert" className="bx-alert-error p-3 text-sm font-semibold">
  Unable to save case changes. Please verify required fields.
</div>
```

---

## 10. Differences Between Original Spec (`THEME.md` v1.0) and Final Implementation

1. **Dark Teal (`#0A6B52` / `--accent4`) Restored:** Documented in original `THEME.md` v1.0 but omitted from `app/globals.css`. Added `--accent4: #0A6B52` and `--accent4-soft: #E5F3EE` in `app/globals.css` and wired Delivered badges, success alerts, and confirmation buttons to it.
2. **Emblem Tokens Added:** Added `--brand-maroon: #7A1F1F` and `--brand-gold: #C9A227` CSS variables (previously only listed with `—` in `THEME.md`).
3. **Semantic Workflow Tokens Formalized:** Added `--danger` (`#B91C1C`), `--info` (`#0369A1`), `--filed` (`#6D28D9`), `--surface` (`#FFFFFF`), `--bg-alt-subtle` (`#F5EEDC`), and `--muted` (`#59554C`) to replace scattered arbitrary hexes (`#dc2626`, `#0284c7`, `#15803d`, `#d97706`, `#FFE066`, `#EBF7F2`).
4. **Footer Chrome Background:** Original `THEME.md` mentioned a cream footer, whereas the shipped `Footer.tsx` uses Near-Black (`#0C0C0C`) with a `3px solid #C94A00` top border matching `.bx-nav`. This dark symmetric framing was preserved and documented accurately.
5. **Typography Uppercase Normalization:** Original `app/globals.css` applied `text-transform: uppercase;` globally on `body`, hurting legibility of legal notes, descriptions, and multi-sentence error messages. Global `body` uppercase was removed while preserving uppercase on `.bx-label`, `.bx-btn`, `.bx-badge`, and explicit domain inputs.
6. **Input & Button Radii Enforced:** Replaced non-system `rounded-lg`, `rounded-xl`, `rounded-full` (Login logo, Navbar emblem, AnimatedCheckmark, Records FAB, Settings/CSV cards) with `0px` on inputs/selects/textareas (`.bx-input`), `4px` on badges/icons/wells, and `6px` max on cards/buttons/modals.
7. **Glassmorphism Removed:** Stripped `backdrop-blur-xs` and `backdrop-blur-[2px]` from modal backdrops in `trademark-application/page.tsx` and `records/page.tsx` in favor of `.bx-modal-backdrop`.
8. **Button Tactile Motion (`2px` vs `3px`):** Implemented `2px` hover/active translate in `.bx-btn` (`-2px,-2px` hover / `+2px,+2px` active) paired with `--shadow-sm` (`3px`) resting and `--shadow` (`5px`) hover for crisp click targets inside dense CMS toolbars and table bars.
