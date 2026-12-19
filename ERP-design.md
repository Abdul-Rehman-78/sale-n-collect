# Design specification — rounded, color-led ERP application UI

> **Purpose:** define a complete, standalone visual system for a **web-first ERP application** with a secondary, native-like mobile PWA companion. This is an implementation contract for an LLM coding/design agent.
>
> **Product scope:** the application's requirements determine modules, data, navigation destinations, and wording. Apply this visual system to those requirements without inventing business functionality.
>
> **Adaptation note:** this document evolves an earlier consumer-app version of the same design language into an ERP context. Every color, radius, spacing, type, and icon token in §§4–6 is unchanged and remains mandatory. What changes is structural: navigation moves from a floating bottom capsule to a **persistent sidebar** (with an off-canvas drawer on mobile), the primary canvas moves from a 390 px phone frame to a desktop workspace, and new sections define ERP-specific screens (dashboards, data tables, record detail, forms) and a library of **custom global form components** (input, search bar, select, date picker, counter, increment/decrement, and supporting controls) built from the same tokens. Where a rule below narrows or supersedes an equivalent rule from the consumer template, that is called out explicitly rather than left as a silent contradiction.

## 1. Agent contract

Read §§1–6 before implementing. Use §§7–13 for shell, screens, and components, §14 for the master component contract, §§15–16 for responsive/PWA behavior, and §§19–21 for verification and content guidance. The geometry appendix provides concrete layout targets.

1. Meet the application's real functionality and accessibility requirements.
2. Preserve the color palette, shape language (rounded cards, pill buttons, circular controls), spacing scale, typography, iconography, and component anatomy defined here.
3. Treat **desktop/web as the primary target**. The mobile PWA is a companion surface for approvals, lookups, notifications, and light data entry — not a second full product to design from scratch.
4. Navigation is a **sidebar** on every viewport: persistent (expanded or collapsed to an icon rail) on tablet/desktop, an off-canvas drawer on mobile. Do not reintroduce a floating bottom tab capsule.
5. If real content cannot fit, wrap, grow, paginate, or scroll the component before shrinking typography, clipping content, or removing essential information.
6. Render metrics, status claims, unread notifications, assistance, and actions only when supported by real application state.
7. All production wording, names, amounts, statuses, and domain icons come from the target product. Layout examples (Purchase Orders, Invoices, Vendors, Inventory, Approvals) are illustrative, not required features.
8. Do not introduce a design-system library's default colors, radii, form borders, shadows, or button shapes. Map components to these tokens explicitly.
9. This document is self-contained. Implement and validate against its tokens, component rules, geometry, and acceptance criteria.

## 2. Baseline viewports and coordinate system

### 2.1 Desktop baseline (primary)

Use a **1440 × 900 CSS-pixel baseline viewport** for the standard desktop composition. All dimensions in this document are CSS pixels unless another unit is explicitly given.

- Sidebar: fixed 272 px expanded / 72 px collapsed to a rail, full viewport height, docked to the left edge.
- Content region: everything to the right of the sidebar. Top bar 72 px tall, full width of the content region.
- Page gutters inside the content region: 40 px at 1280+, 32 px at 1024–1279, 28 px at 768–1023.
- Narrative content (dashboards, forms, detail panels) caps at **1200 px** max-width within the content region, matching the consumer template's desktop cap.
- **Data tables and list views are the documented exception:** they may use the full content-region width up to **1600 px** before scrolling horizontally, since additional visible columns are genuinely useful. Do not force the 1200 px narrative cap onto a table and truncate columns prematurely.
- Geometry coordinates in this document start at the upper-left of the *content region*, not the browser viewport, unless stated otherwise.

### 2.2 Mobile PWA baseline (companion)

Use a **390 × 844 CSS-pixel baseline viewport** for the mobile companion composition, unchanged from the consumer template.

- Main content: 20 px side gutters, 350 px available width.
- Bottom controls (focused-form CTA only — there is no bottom tab bar): 16 px side gutters, 358 px available width.
- Baseline top-bar content begins near y58; these positions account for a top safe-area allowance plus header padding and are not additional offsets to apply after safe-area padding.
- Layout dimensions describe default-size content. Production layouts must accommodate actual safe areas, longer content, text enlargement, and different viewport heights.

### 2.3 Application canvas and system UI

The app canvas is white and fills the available viewport. Let the browser and operating system provide status information, camera-cutout handling, navigation gestures, and other system UI. Do not draw a fake clock, battery, camera island, home indicator, phone enclosure, or gray outer frame. Apply actual safe-area insets once, as specified in §16.

## 3. Visual thesis and immutable signatures

**Visual thesis:** a bright white, friendly operational interface organized through generous rounded shapes, restrained outline iconography, confident black typography, and a small set of flat pastel and dark-green surfaces — applied at ERP density without turning into a gray, sharp-cornered admin template.

**Content hierarchy (desktop):** persistent sidebar → page context (breadcrumb/title + primary action) → key metrics or current status → operational records (table or cards) → detail/drawer for a single record. A focused create/edit flow replaces the record list with title → context → fields → one continuation action, same as the mobile template.

**Interaction thesis:** immediate quiet press feedback; clear persistent selection; brief purposeful route and panel transitions. No animated decorative curves, bouncing cards, parallax, or dramatic entry sequences — ERP screens are used for hours at a time and must stay calm.

The following signatures MUST remain recognizable at every viewport:

- Pure white page; warm pale-neutral input surfaces; very light outlined white rows and table containers.
- Broad cards with roughly 24 px corners, 16 px field/tile corners, and genuinely pill-shaped buttons and search fields.
- Pale lime `#C6F08C`, forest `#274B3F`, orange `#FE8C4E`, lilac `#E2A6EE`, and blue `#B9D4F2` used in the roles defined in §4.
- Black primary pill with white label and an inset lime circular icon at its trailing end.
- **Persistent white rounded sidebar; a black selected destination row containing both icon and label; a lime-accented "create" action pinned near the top of the sidebar.** On mobile, the same sidebar opens as a full-height off-canvas drawer.
- Large readable text, sentence case, tight headline leading, and substantially smaller gray supporting text.
- Thin rounded outline icons with one consistent stroke family.
- A single thin organic curve, used sparingly for a dashboard welcome hero or a meaningful empty state — never on every screen, and never as a chart, axis, or data visualization.
- Flat cards, fields, and table rows. Only the sidebar (desktop, via a hairline border) and the mobile drawer/modal/menu overlays (via elevation) separate themselves from the canvas — ordinary content never carries a shadow.
- Deliberate white space at the *page* level even though row and cell density inside tables is intentionally higher than the consumer template's.

**Do not add:** glass effects, gradients, textured backgrounds, blue default buttons, heavy borders, small-radius dashboard panels, fabricated charts or KPI cards not backed by real data, multiple decorative illustrations, uppercase eyebrow labels, a phone frame on desktop, or a stretched/miniaturized phone layout used as the desktop design.

**Explicitly superseded from the consumer template:** the floating bottom navigation capsule (replaced by the sidebar, §7); "a generic sidebar is not the default layout" (the sidebar is now the default and required layout); the blanket ban on row checkboxes and three-dot menus on `RecordRow` (still true for the curated dashboard card list, but bulk-select checkboxes and row action menus are correct and expected on the `DataTable`, §9).

## 4. Color system

### 4.1 Palette

Use the following flat color tokens consistently. Do not introduce gradients or subtle texture variations into these surfaces. This palette is unchanged from the consumer template, with four additions for ERP status/selection/overlay needs (§4.1.1).

| Token | Hex | Use |
|---|---|---|
| `canvas` / `surface` | `#FFFFFF` | Page, sidebar, row interiors, circular secondary controls, table container |
| `ink` | `#141414` | Main text, black buttons, active navigation, selected sidebar row, selected date |
| `forest` | `#274B3F` | Primary/active-status hero surfaces |
| `lime` | `#C6F08C` | Welcome hero, sidebar create accent, selected choice, selected menu option |
| `orange` | `#FE8C4E` | Attention card, strong warning accent |
| `lilac` | `#E2A6EE` | Helpful context banner, identity circle variant |
| `blue` | `#B9D4F2` | Identity circle variant, step markers |
| `field` | `#F3F4EF` | Input blocks, unselected choice tiles, table header row, sidebar hover |
| `success-tint` | `#EFF9DE` | Status pills, list icon wells, selected table row background |
| `progress-green` | `#90D23C` | Small progress capsules; visibly stronger than `lime` |
| `toggle-off` | `#E9EAE4` | Off-switch track |
| `muted` | `#737373` | Supporting text on white |
| `muted-on-field` | `#6C6F68` | Small gray labels on warm-neutral fields, table header labels |
| `muted-on-lime` | `#4D5E3F` | Metric qualifiers and selected-tile descriptions on lime |
| `muted-on-lilac` | `#514454` | Secondary assistance-banner copy on lilac |
| `success-ink` | `#346B20` | Success labels, address helper/pin |
| `on-forest` | `#F7FAF3` | Dark-card title/badge, text on a filled black surface (selected sidebar item) |
| `on-forest-muted` | `#D9E9DE` | Supporting line on dark card |
| `border-subtle` | `#E6E7E2` | Rows, table dividers, sidebar hairline |
| `border-control` | `#DCDDD7` | White outlined circles, context selector, input hover border |
| `error-ink` | `#A33224` | Validation errors, destructive status |
| `error-tint` | `#FFF1ED` | Error/destructive status surface |

#### 4.1.1 ERP additions

| Token | Hex | Use |
|---|---|---|
| `warning-tint` | `#FFE9D9` | Pale warning/pending status pill background |
| `warning-ink` | `#A84E12` | Text/icon on `warning-tint`, or standalone warning text on white |
| `selection-tint` | `#EFF9DE` | Selected table row, selected list-card background (alias of `success-tint` — kept as a distinct token because its *role* is selection, not status) |
| `scrim` | `rgba(20,20,20,0.45)` | Backdrop behind a modal or the mobile off-canvas sidebar drawer |

### 4.2 Role constraints

- Lime is a large positive/start/selection surface and action accent. It is not a universal tiny accent applied to every icon.
- Forest carries the dominant active status. Use light text on it.
- Orange means attention, not automatically failure or danger. Pair it with readable black text on its full-strength card fill; use `warning-tint` + `warning-ink` for smaller status pills so orange isn't shouting from every table row.
- Lilac describes helpful assistance/context, not an error.
- Blue appears in identity/step markers, not as a primary button color.
- Pale status green (`success-tint`) differs from the strong `lime` card fill; it also does double duty as the row/menu **selection** tint (`selection-tint`) — keep both readings in mind when auditing a screen with both a "Confirmed" status pill and a checked table row nearby.
- Use black on lime, orange, lilac, and blue. Do not put small white text on these bright fills.
- Bind secondary text to its surface: `muted` on white, `muted-on-field` on neutral fields/unselected tiles/table headers, `muted-on-lime` on lime, `muted-on-lilac` on lilac. Orange-card metadata remains ink. Do not apply one gray indiscriminately to every pastel background.
- Do not hard-code colorful cards, status pills, or KPI values when the corresponding state/data does not exist.

**Contrast calibration:** calculated sRGB contrast is approximately 14.25:1 for ink/lime, 7.96:1 for ink/orange, 9.70:1 for white/forest, 5.89:1 for success-ink/success-tint, 16.91:1 for ink/selection-tint, 4.76:1 for warning-ink/warning-tint, and 17.48:1 for on-forest/ink (selected sidebar row). `#737373` on white is about 4.74:1, but on `#F3F4EF` only 4.29:1 — use `muted-on-field` there instead, which gives approximately 4.62:1. Recheck actual rendered pairings, including opacity and focus states.

## 5. Typography, spacing, and shape tokens

### 5.1 Typeface

Use one modern proportional sans-serif family, double-storey lowercase `a`, open counters, neutral numeral shapes, no serif/monospace/italic styling, no decorative tracking. Body and headings belong to the same visual family.

Use a locally hosted **Inter** family with real 400/500/600/700 weights as the implementation default. Keep the same primary family across platforms.

```css
font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
```

Load the chosen font consistently across platforms. Include matching glyph coverage for the currencies and languages the product uses. Do not silently substitute currency symbols. Do not synthesize heavy weights or condense text with transforms. For monetary and quantity table columns, set `font-variant-numeric: tabular-nums` so digits align vertically down a column.

### 5.2 Type scale

Sizes are CSS font size / line height. The mobile roles are unchanged from the consumer template; the desktop/dense roles are new and cover dashboards, tables, and the sidebar.

| Role | Size / leading | Weight | Tracking | Examples |
|---|---|---:|---:|---|
| Welcome-hero display | 30 / 34 (mobile) · 40 / 44 (desktop) | 700 | -0.8 px | First-use / empty-workspace hero headline |
| Active-status headline | 24 / 28 (mobile) · 32 / 36 (desktop) | 600 | -0.55 px | Primary status hero headline |
| Dashboard KPI value | 26 / 30 (mobile) · 30 / 34 (desktop) | 700 | -0.8 px | Revenue, open orders, low-stock count |
| Page title | 20 / 24 | 600 | -0.35 px | Top bar page heading, modal title |
| Section/page heading | 18 / 22 | 600 | -0.35 px | Section heading, focused-form title |
| Record/entity title | 16 / 20 | 600 | -0.25 px | Vendor, customer, item names |
| Primary action label | 16 / 20 | 600 | -0.2 px | Black pill buttons |
| Form value (comfortable) | 16 / 20 | 500 | -0.2 px | Stacked-label fields on record detail |
| Amount inside form | 20 / 24 | 600 | -0.4 px | Cash value, quantity |
| Body / supporting line | 14 / 18 | 400 | -0.1 px | Date, metadata, helper text |
| Emphasized body | 14 / 18 | 600 | -0.15 px | Instruction title, attention text |
| Table cell (primary) | 14 / 20 | 500 | -0.1 px | Entity name, primary column value |
| Table cell (secondary) | 14 / 20 | 400 | -0.1 px | Metadata column |
| Table cell (numeric) | 14 / 20, tabular-nums | 600 | 0 | Amount, quantity columns |
| Table header label | 12 / 16 | 600 | -0.1 px | Column headings |
| Field/section label | 12 / 16 | 400 | 0 | Persistent field labels |
| Status/badge chip text | 12 / 16 | 600 | -0.1 px | Confirmed, Pending, history badge |
| Sidebar nav label | 14 / 18 | 500 | -0.15 px | Module/destination labels (wider row than mobile dock label) |
| Sidebar section label | 12 / 16 | 500 | 0 | Sentence-case group heading, e.g. "Operations" |
| Initials / step numeral | 16 / 20 | 600 | -0.2 px | Avatar initials, instruction numbers |

Body hierarchy must remain visible. Do not make field labels, values, and helper text all 16 px bold. Table rows in particular must keep the primary/secondary/numeric distinction above — a table where every column looks identical loses scannability, which is the entire point of a table.

### 5.3 Spacing, radii, and control-size tokens

| Token | Value | Usage |
|---:|---:|---|
| `space-1` | 4 | Fine inline gaps, progress gaps |
| `space-2` | 8 | Stacked fields/rows; option gaps |
| `space-3` | 12 | Avatar-to-title, icon-to-content, table cell vertical padding |
| `space-4` | 16 | Card/field inset; major intra-section gap; sidebar expanded padding |
| `space-5` | 20 | Mobile page gutter |
| `space-6` | 24 | Section separation, button label inset |
| `space-8` | 32 | Desktop section/page space |
| `radius-field` | 16 | Form blocks, option tiles, helpful banner, icon wells, md/lg controls |
| `radius-control-sm` | 10 | Compact (32 px) inputs, selects, and search bars in toolbars/filter bars |
| `radius-card` | 24 | Heroes, KPI/summary cards, dashboard list cards, table container |
| `radius-desktop-hero` | 28 | Extended desktop welcome hero only |
| `radius-pill` | 9999 | Buttons, chips, search bars, selection oval, sidebar create action |
| `radius-circle` | 50% | Identity avatars, number markers, circular icon controls |
| `border-width` | 1 | Subtle contours; do not use 2 px normal borders |
| `icon-stroke` | 1.65 | Default 20 px outline icons |
| `control-height-sm` | 32 | Compact inputs/selects/counters — toolbars, filter bars, inline table edit |
| `control-height-md` | 40 | Default form control height |
| `control-height-lg` | 48 | Prominent standalone fields, quantity steppers on order lines |
| `sidebar-width-expanded` | 272 | Desktop sidebar, expanded |
| `sidebar-width-rail` | 72 | Desktop sidebar, collapsed to icon rail |
| `sidebar-item-height` | 44 | Sidebar/drawer nav row |
| `topbar-height` | 72 (desktop) / 56 (mobile) | Content-region top bar |
| `table-row-height` | 52 (default) / 40 (compact) / 56 (comfortable) | DataTable row, density-switchable |
| `table-header-height` | 44 | DataTable header row |
| `drawer-shadow` | `0 12px 32px rgba(20,20,20,.16)` | Mobile off-canvas sidebar, side-panel drawer |
| `modal-shadow` | `0 24px 64px rgba(20,20,20,.20)` | Centered modal dialogs |
| `menu-shadow` | `0 8px 24px rgba(20,20,20,.12)` | Select/date-picker/search-suggestion popovers |

Cards, fields, tiles, step circles, table rows, and primary CTA pills have no visible elevation shadow. Only the sidebar (hairline border, not shadow, on desktop), and the overlay surfaces above (drawer, modal, menu, toast) carry elevation, because they are the only things that visually float above the flat canvas.

### 5.4 Consolidated CSS tokens

```css
:root {
  color-scheme: light;
  --color-canvas: #fff;
  --color-surface: #fff;
  --color-ink: #141414;
  --color-forest: #274b3f;
  --color-lime: #c6f08c;
  --color-orange: #fe8c4e;
  --color-lilac: #e2a6ee;
  --color-blue: #b9d4f2;
  --color-field: #f3f4ef;
  --color-success-tint: #eff9de;
  --color-success-ink: #346b20;
  --color-progress: #90d23c;
  --color-toggle-off: #e9eae4;
  --color-muted: #737373;
  --color-muted-on-field: #6c6f68;
  --color-muted-on-lime: #4d5e3f;
  --color-muted-on-lilac: #514454;
  --color-on-forest: #f7faf3;
  --color-on-forest-muted: #d9e9de;
  --color-border: #e6e7e2;
  --color-control-border: #dcddd7;
  --color-error: #a33224;
  --color-error-tint: #fff1ed;
  --color-warning-tint: #ffe9d9;
  --color-warning-ink: #a84e12;
  --color-selection-tint: #eff9de;
  --color-scrim: rgba(20, 20, 20, 0.45);
  --font-ui: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px;
  --space-5: 20px; --space-6: 24px; --space-8: 32px;
  --radius-field: 16px;
  --radius-control-sm: 10px;
  --radius-card: 24px;
  --radius-desktop-hero: 28px;
  --radius-pill: 9999px;
  --page-gutter: 20px;
  --icon-size: 20px;
  --icon-stroke: 1.65;
  --target-min: 44px;
  --control-height-sm: 32px;
  --control-height-md: 40px;
  --control-height-lg: 48px;
  --sidebar-width-expanded: 272px;
  --sidebar-width-rail: 72px;
  --sidebar-item-height: 44px;
  --topbar-height-desktop: 72px;
  --topbar-height-mobile: 56px;
  --table-row-height: 52px;
  --table-row-height-compact: 40px;
  --table-row-height-comfortable: 56px;
  --table-header-height: 44px;
  --cta-height: 56px;
  --drawer-shadow: 0 12px 32px rgb(20 20 20 / 16%);
  --modal-shadow: 0 24px 64px rgb(20 20 20 / 20%);
  --menu-shadow: 0 8px 24px rgb(20 20 20 / 12%);
  --duration-press: 120ms;
  --duration-state: 160ms;
  --duration-route: 200ms;
  --duration-panel: 220ms;
  --ease-ui: cubic-bezier(.2, .8, .2, 1);
  --z-sidebar: 10;
  --z-topbar: 20;
  --z-menu: 40;
  --z-drawer: 50;
  --z-modal: 60;
  --z-toast: 70;
}
```

## 6. Iconography and decorative assets

### 6.1 Icon inventory

Use one outline SVG family, preferably locally controlled SVGs. Match the icon anatomy, optical sizes, and stroke rules below. Default: 20 × 20 view box, approximately 1.65 px stroke, rounded caps/joins, no fill except where needed for the solid plus.

| Icon | Visible construction | Placement / size |
|---|---|---|
| Bell | Domed top, short flat lower rim, small clapper | 20 inside 44 outlined circle |
| Menu (hamburger) | Three equal horizontal rounded strokes | 20 in mobile top bar, opens drawer |
| Grid / modules | 2×2 rounded squares | 18–20, sidebar section or app switcher |
| Cube | Isometric box with upper diamond and vertical central edge | 18–20 in nav, record wells, table icon cells |
| Wallet | Rounded rectangular wallet, upper folded line, side closure | 20 in nav/finance module |
| Person | Separate circular head, open shoulder arc | 20 in nav/HR module, avatar fallback |
| Plus | Equal perpendicular strokes, rounded ends | 24–26 in create circle; 20 in CTA end-cap |
| Minus | Single horizontal stroke, rounded ends, same weight as plus | 16–18 in counter/decrement button |
| Northeast arrow | Diagonal shaft with top/right arrowhead | 18–20 in hero circle |
| Forward arrow | Horizontal shaft and right arrowhead | 20 in form CTA end-cap |
| Close | Two diagonal strokes | 20 inside 44 outlined circle |
| Chevron down | Simple open V | 14, select/date-picker triggers, sidebar group expand |
| Chevron left/right | Simple open V, rotated | 16, pagination, calendar month nav, sidebar collapse |
| Search | Circle with short diagonal handle | 18–20, search bar leading icon |
| Filter | Three horizontal lines of decreasing length with small circular handles | 18, table toolbar |
| Sort | Two small opposing chevrons/arrows stacked | 14, sortable table column headers |
| Calendar | Rounded rectangle, two short top tabs, thin header rule | 18–20, date-picker trigger and header |
| Kebab (more) | Three small vertical dots, equal spacing | 18, table row actions — table context only, not the consumer record row |
| Checkbox | Rounded-square outline, checked state solid ink with white tick | 18, table bulk-select, multi-select menu |
| Clipboard | Rounded board, small top clip, two short interior rules | 18 in assist banner |
| Check | Simple tick, no enclosing circle | 12–16 in history chip, status pill, selected menu option |
| Storefront | Small building front with scalloped awning and doorway | 14–16 inside context/workspace selector |
| Upload | Upward arrow into a horizontal tray | 18–20, file-upload control |

Icons remain crisp SVGs; do not use emoji, font glyphs with platform-dependent shapes, or rasterized icon captures.

**ERP note on chevrons and kebab menus:** the consumer template banned "omnipresent chevrons" and "three-dot menus" on its curated `RecordRow`. That still holds for short, curated lists (dashboard "recent activity", instruction rows). It does **not** apply to functional wayfinding chevrons (breadcrumb separators, pagination, calendar navigation, sidebar group expand/collapse) or to row-action kebab menus on the `DataTable`, both of which are standard, necessary ERP affordances and are specified in §§9 and §13.

### 6.2 Tiny illustrated avatar

Unchanged from the consumer template: roughly 28–36 px diameter, pale lime rim, warm peach inner field, a brown face, dark rounded hair silhouette, dark green/brown shoulders. It is the only figurative illustration in the UI. Use the real product avatar at this size when a person is associated with a record (assignee, approver, last edited by); use the illustrated placeholder only as a true fallback, never as decoration. It now also appears in the sidebar footer identity row (§7.5) and in assignee columns/cells in the `DataTable`.

### 6.3 Organic hero curves

- One open Bézier-like stroke per hero, about 1.4 px wide, no fill, no endpoint marker.
- Clip to the rounded card. Place above the card background but below text, avatars, and action buttons.
- `aria-hidden="true"`; `pointer-events: none`. It is decorative, never a route map, metric, or progress visualization.

```html
<!-- Active-status hero: position absolute, inset 0, behind all content. -->
<svg viewBox="0 0 700 240" aria-hidden="true" focusable="false">
  <path d="M260 46 C350 24 400 92 500 122 C570 143 615 110 635 68 C655 28 685 22 700 18"
        fill="none" stroke="#C6F08C" stroke-width="1.4"
        stroke-linecap="round" vector-effect="non-scaling-stroke" />
</svg>

<!-- Welcome/empty-workspace hero: same layering, clipped by card overflow. -->
<svg viewBox="0 0 700 340" aria-hidden="true" focusable="false">
  <path d="M290 250 C382 258 460 324 556 300 C632 282 642 200 700 176"
        fill="none" stroke="#F7FAF3" stroke-width="1.4"
        stroke-linecap="round" vector-effect="non-scaling-stroke" />
</svg>
```

**ERP frequency note:** in the consumer template the curve appeared on nearly every home screen. In an ERP, screens are dominated by tables and forms that people use for hours, so the curve is now used **sparingly**: the dashboard welcome hero for a new or empty workspace (§11), and optionally a single "no data yet" empty state per module. Do not add it to KPI cards, table containers, or every panel — that would reintroduce decorative noise this system otherwise avoids.

## 7. Application shell: sidebar navigation and top bar

This section replaces the consumer template's floating bottom dock. One semantic navigation component, `AppSidebar`, is used at every viewport; only its presentation changes (§15).

### 7.1 Sidebar anatomy (desktop, expanded — 272 px wide)

```text
┌ Sidebar (272 × 100vh, white, 1px right border) ──────┐
│ Workspace switcher            (space-4 inset, 64h)   │
│ ──────────────────────────────────────────────────── │
│ [ + New … ]  black pill, lime end-cap  (space-4)     │
│ ──────────────────────────────────────────────────── │
│ Overview                                    (44h)     │
│ ▣ Dashboard                    ← selected, black row  │
│                                                        │
│  Operations                    section label (12/16)  │
│  Sales orders                                 (44h)    │
│  Purchase orders                              (44h)    │
│  Inventory                     ▾ expandable   (44h)    │
│    Items                                      (40h)    │
│    Warehouses                                 (40h)    │
│                                                        │
│  Finance                                              │
│  Invoices                                     (44h)    │
│  Payments                                     (44h)    │
│                                                        │
│  Reports                                              │
│  ...                                                  │
│                                          (scrolls)     │
│ ──────────────────────────────────────────────────── │
│ ◐ Ada Lovelace · Finance lead   ⚙          (64h)      │
└────────────────────────────────────────────────────────┘
```

- **Header (64 px):** 40 px identity/workspace mark (circle or rounded-square logo container, radius-field), 12 px gap, workspace name 14/18 semibold, chevron-down for a workspace switcher menu. Bottom hairline `border-subtle`.
- **Create action:** a `PrimaryPillButton` sized to the sidebar's inner width (272 − 2×16 = 240 wide, 44 high): black fill, white 14/18 semibold label ("+ New sales order" or product-appropriate default action), lime 32 px circular end-cap with a black plus, 6 px inset — a direct, sidebar-width translation of the consumer template's black-pill-with-lime-circle signature. In collapsed rail mode this becomes a standalone 44 px lime circle with the plus, matching the original floating create-circle proportions exactly.
- **Nav list:** grouped by section. Section label: 12/16 medium, `muted-on-field`, sentence case (never uppercase, preserving §3's ban on eyebrow labels), 24 px above the group, 8 px below.
- **Nav item (44 px row, full sidebar inner width):** leading 20 px icon in a 44 px-tall touch zone, 12 px gap, 14/18 label, optional trailing chevron for an expandable group, optional trailing count badge (small pill, `field` fill, 12/16 `muted-on-field` text) for e.g. pending-approval counts.
  - **Resting:** transparent background, `ink` icon/label at 90% of full ink emphasis (use `muted` if the product wants a quieter resting state; keep contrast ≥4.5:1 either way).
  - **Hover:** `field` background fill, radius-field, no movement.
  - **Selected:** full-width `ink` (black) background, radius-field, white (`on-forest`) icon and label — the same "black surface holds both icon and label" signature as the consumer dock's selected Home item, simply reshaped from an oval to a row. Exposes `aria-current="page"`.
  - **Expandable group:** parent row behaves like a normal item but toggles a nested list instead of navigating; children are indented 32 px, 40 px row height, 13/18 text, same hover/selected treatment at smaller scale.
- **Footer (64 px):** current-user identity row — 36 px avatar (lilac/blue variant per §6.2), 14/18 name, 12/16 role or email in `muted`, trailing 32 px settings/overflow `IconCircle`. Top hairline `border-subtle`.
- **Collapse toggle:** a small 32 px `IconCircle` at the header's trailing edge (or as the last footer control) toggles expanded ↔ rail. Persist the choice (e.g. `localStorage`) per §14.1's rule against browser storage — this is a UI-state convenience, not product data, so it is an acceptable use.

### 7.2 Sidebar, collapsed to an icon rail (72 px wide)

- Same vertical structure; labels hide, icons center in the 44 px row (72 − 2×14 padding = 44).
- Selected state becomes a black **rounded square** (radius-field) behind the icon only, same white-on-black treatment.
- Hovering a rail item shows a small white tooltip (radius 8, `menu-shadow`, 12/16 text) with the item's label, offset 8 px to the right.
- The create action collapses to the standalone 44 px lime circle described above.
- Expandable groups in rail mode open as a flyout menu anchored to the item (same visual spec as §12's select/date-picker menu popovers) rather than an inline nested list.

### 7.3 Mobile: off-canvas drawer (same component, different presentation)

- Triggered by a 44 px hamburger `IconCircle` at the left of the mobile top bar (§7.4).
- The drawer is the same `AppSidebar` markup rendered at its **expanded** width, capped at `min(85vw, 320px)`, sliding in from the left over a `scrim` backdrop, `drawer-shadow` on its trailing edge, `z-drawer`.
- Entrance/exit: transform `translateX`, `duration-panel` (220 ms), `ease-ui`; respect reduced-motion by cross-fading instead of sliding.
- Dismiss on: tapping the scrim, pressing Escape, selecting a destination (auto-close after navigation), or the drawer's own close control (44 px `IconCircle`, top-right of the drawer header).
- Focus trap while open; focus returns to the hamburger button on close. `aria-modal="true"`, `role="dialog"`, labelled by the workspace name.
- The floating bottom tab capsule from the consumer template does **not** appear anywhere in the ERP product.

### 7.4 Top bar

The top bar replaces the consumer template's `IdentityHeader` as persistent chrome; user identity itself now lives in the sidebar footer (§7.1) rather than repeating on every page.

**Desktop (72 px, full content-region width):**
- Left: breadcrumb or page title (§13.2), 20/24 semibold for a single title, 14/18 for a breadcrumb trail.
- Right: global `SearchBar` (§12.2, 320–400 px wide, compact height), 12 px gap, notification `IconCircle` (44, white, `border-control` outline, orange unread dot per the original bell rule), optional secondary icon buttons (help, settings) if the product needs them.
- Sticky, opaque white background, `z-topbar`; a 1 px `border-subtle` bottom hairline appears once the page scrolls beneath it (scroll shadow is optional and must stay restrained — no heavy drop shadow).

**Mobile (56 px):**
- Left: 44 px hamburger `IconCircle` (opens the drawer).
- Center/left-aligned: page title, 16/20 semibold, truncates with an accessible full-text title attribute rather than wrapping the bar to two lines.
- Right: 44 px search `IconCircle` (expands to a full-width search field or pushes to a search page — product's choice) and 44 px notification `IconCircle` with the same unread-dot rule.

### 7.5 Dashboard greeting (optional, content — not chrome)

The consumer template's warm "identity header" greeting (avatar, name, date/context line) is preserved, but demoted from global chrome to an **optional first block of dashboard page content**, since ERP chrome must stay persistent and compact. Where a product wants it: 44 px avatar, 12 px gap, 16/20 title ("Good morning, Ada"), 14/18 muted subtitle (date or workspace context), directly at the top of the dashboard's content column, above any KPI cards.

## 8. Dashboard / overview screen

Replaces the consumer template's "active overview." Composed from the same primitives (`PrimaryStateHero`, `MetricCard`, `AttentionCard`, `RecordRow`) with ERP-flavored content.

```text
[Dashboard greeting — optional]
16px
┌──────────────────────────────┐  ┌───────────────────┐
│ Forest status hero            │  │ Lime KPI card      │
│ (workflow/period summary)     │  └───────────────────┘
│                                │        12px
│                                │  ┌───────────────────┐
└──────────────────────────────┘  │ Orange attention    │
        8 columns                 └───────────────────┘
                                          4 columns
24px
Section heading                                 Underlined link
┌────────────────────────────────────────────────────────┐
│ Recent activity — RecordRow card list (see §11)          │
└────────────────────────────────────────────────────────┘
```

- **Status hero (`PrimaryStateHero`):** forest fill, radius-card, min-height 240 (desktop) / 202 (mobile), padding 28/16. Use it for one genuinely primary, time-bound status: an open fiscal period, an in-progress month-end close, an active approval cycle. Headline 32/36 (desktop), a short category pill top-left, a northeast-arrow `IconCircle` top-right linking to the detail view, and — where the product has a real staged workflow — the same segmented progress rail from the consumer template (§8 original geometry), now labeled with real stage names, not colored blocks alone.
- **KPI cards (`MetricCard`):** reuse verbatim — label, dominant value (30/34 desktop), qualifier. Typical ERP examples: open sales orders, days sales outstanding, low-stock SKUs, pending approvals. Never invent a KPI the product doesn't compute.
- **Attention card (`AttentionCard`):** reuse verbatim for one real, actionable issue — overdue invoices, a failed sync, items below reorder point.
- **Recent activity / records:** use `RecordRow` cards (§11), not the dense `DataTable`, for a short curated list (5–8 items) on the dashboard. The full `DataTable` belongs on a dedicated list screen (§9). This is the documented split: card-per-row for curated/short lists, dense table for full CRUD lists.
- On mobile, this section collapses to a single column in the original consumer order: hero → KPI → attention → recent activity.

## 9. List and data table screen

The core, new ERP pattern — a module's primary "browse everything" screen (all purchase orders, all customers, all inventory items).

### 9.1 Structure

```text
Breadcrumb / page title                                  [ + New PO ]
Toolbar: [ Search  ] [ Filters ▾ ] [ Status ▾ ]           [ ⇅ Columns ]
┌──────────────────────────────────────────────────────────────────┐
│ ☐  PO number ⇅   Vendor        Status      Total ⇅     Date ⇅  ⋮ │  header, 44h
├──────────────────────────────────────────────────────────────────┤
│ ☐  PO-2049        Acme Supply   ● Approved   $4,820.00  Sep 12  ⋮ │  row, 52h
│ ☐  PO-2048        Nord Traders  ● Pending     $980.50   Sep 11  ⋮ │
│ …                                                                  │
└──────────────────────────────────────────────────────────────────┘
Showing 1–20 of 248        Rows per page [20 ▾]      ◂  1 2 3 …  ▸
```

### 9.2 Toolbar (`TableToolbar`)

- Height 56–64. Left cluster: compact `SearchBar` (§12.2, 240–320 px), one or more filter `Select` triggers (§12.3, outline-pill variant, e.g. "Status ▾", "Vendor ▾"), an optional date-range filter (§12.4).
- Right cluster: a "Columns" or density toggle (optional, `IconCircle`), and the primary black `PrimaryPillButton` for creating a new record, right-aligned, always visible without scrolling the toolbar.
- **Bulk-action state:** once one or more row checkboxes are checked, the toolbar's left cluster is replaced (not stacked) by: selected count ("12 selected"), a Clear link (14, underlined `muted`), and the available bulk actions as secondary buttons (e.g. "Export", "Approve", "Delete" in `error-ink` text). The primary create button stays in place at the right.

### 9.3 Table container and rows (`DataTable`)

- Container: white, radius-card (24), 1 px `border-subtle` outline, no shadow. Unlike `RecordRow`, this is **one continuous container** with internal row dividers — the correct ERP adaptation for dense, scannable multi-row data (§3, superseded-rules note).
- Header row: `field` background, `table-header-height` (44), `muted-on-field` 12/16 semibold labels, sticky on vertical scroll (`z-topbar` scope, i.e. below the page top bar but above table body). Sortable columns show a small sort icon (§6.1) that appears on hover and stays visible (filled state) once active; `aria-sort` reflects state.
- Body row: `table-row-height` (52 default; offer 40/56 as a density preference, §5.3), 1 px `border-subtle` bottom divider, no border between header and first row beyond the header's own bottom edge.
  - **Hover:** very pale neutral fill (reuse the consumer template's "Clickable record" hover rule), full row, no bounce.
  - **Selected (checkbox checked):** `selection-tint` background, persists independent of hover.
  - **Leading checkbox column** (bulk select): 18 px checkbox, `ink` when checked with a white tick, appears at 44 px column width; a header checkbox toggles all rows on the current page (with an "select all N" follow-up link when the dataset exceeds the page).
  - **Leading icon/entity cell:** optional 32–36 px icon well (`success-tint` fill, radius-field, matching the consumer `RecordRow` icon well concept) when a visual entity marker is useful (item thumbnail, module glyph).
  - **Status column:** `StatusBadge` pill, 12/16 semibold, `success-tint`/`success-ink` for positive/complete states, `warning-tint`/`warning-ink` for pending/in-progress, `error-tint`/`error-ink` for rejected/overdue, `field`/`muted-on-field` for neutral/draft. A small leading dot or check icon is optional and only meaningful when the product distinguishes "confirmed" from "in progress" visually, not decoratively.
  - **Numeric columns:** right-aligned, 14/20 semibold, tabular-nums.
  - **Trailing actions cell:** a 32 px kebab `IconCircle` opens a small `menu-shadow` popover (view/edit/duplicate/archive) — this is the explicitly permitted ERP exception to the consumer template's no-kebab rule (§3, §6.1).
- **Empty state:** center-aligned within the container, a muted 14/18 message plus a single relevant action ("No purchase orders yet — Create one"), no fabricated onboarding illustration reused from the welcome hero.
- **Loading state:** skeleton rows — neutral `field`-tint blocks matching each column's approximate content width and the row's real height, no shimmering gradient, no layout shift once real data arrives.

### 9.4 Pagination (`Pagination`)

- Left: "Showing 1–20 of 248" 14, `muted`.
- Center/right: "Rows per page" `Select` (compact, values 10/20/50/100), then page controls — previous/next as 32 px `IconCircle` chevrons (§12.6's increment/decrement primitive, reused verbatim as a prev/next pair) flanking either page-number pills (current page = small black pill, others = ghost text buttons) or a simple "Page 3 of 13" label for very large datasets where number pills would be too wide.

### 9.5 Mobile equivalent

Below 768 px, the `DataTable` collapses to a single column of `RecordRow` cards (§11) — the exact geometry already defined by the consumer template (74 px row, 44 px icon well, top line name/value, bottom line status pill + metadata) — plus the toolbar's search and primary filter collapse into a compact bar above the list, and bulk actions/kebab become a per-card overflow `IconCircle` instead of a hover-revealed column, since hover doesn't exist on touch.

## 10. Record detail and forms

Two related patterns: a **full-page focused form** (create/edit a record from scratch, or a record's own dedicated page) and a **drawer/modal quick form** (create/edit without leaving a list's context). Both reuse the consumer template's field components unchanged.

### 10.1 Full-page focused form

Structure, field components (`FieldSurface`, `ChoiceTileGroup`, `ValueSettingSurface`), the lilac `AssistBanner`, and the bottom continuation `PrimaryPillButton` are unchanged from the consumer template's §9 — see §19 for the carried-over geometry. Two ERP-specific extensions:

- **Tabs:** when a record has multiple logical sections (Overview, Line items, Documents, Activity), use the `Tabs` component (§13.3) directly below the page/context header, above the field stack. Only the active tab's fields are in the DOM (or `hidden`) to keep the form's accessibility tree sane.
- **Multi-column fields:** on tablet/desktop (≥700 px form width), two short related fields may share a row with 16 px gap, each column `(width − 16) / 2`, per the consumer template's §13.4 rule — now the *default* expectation for ERP forms (vendor + terms, quantity + unit, start date + end date) rather than an occasional exception.
- **Sidebar/desktop composition:** center the form column at a 760 px max-width, per the consumer template's §13.4, within the content region (to the right of `AppSidebar`). Do not add a price/summary/map sidebar the product doesn't need; where a record genuinely has secondary metadata (created by, last modified, audit trail, attachments), place it in a narrower **right-hand meta panel** (280–320 px, `field` background panel or simple bordered column, 14/18 label-value pairs) alongside the main field column — this is the one documented desktop-only addition to the form pattern, because ERP records commonly carry this kind of provenance data that a consumer checkout form never had.

### 10.2 Drawer / modal quick form

For fast create/edit without navigating away from a list:

- **Right-side drawer (preferred for anything beyond ~4 fields):** slides in from the right, full viewport height, width 420–480 (up to 640 for line-item-heavy forms like a purchase order), `drawer-shadow`, `z-drawer`, `scrim` behind it. Header: 44 px close `IconCircle` + centered or left title (20/24), same as the focused-form header. Footer: sticky, white, 1 px top `border-subtle`, a secondary ghost/outline "Cancel" text button and the primary black pill action, right-aligned.
- **Centered modal (for short, single-purpose forms — rename, confirm, quick status change):** white, radius-card, `modal-shadow`, `z-modal`, max-width 480–560, same header/footer convention as the drawer, vertically and horizontally centered over the `scrim`.
- **Mobile:** both collapse to a full-screen sheet (slides up from the bottom or simply becomes the full viewport), reusing the mobile focused-form header/footer geometry from §19.2 unchanged.
- Focus trap, Escape to close (confirms discard only if the form has unsaved changes — do not silently discard real input), focus returns to the triggering control on close.

## 11. Empty, first-use, and zero-result states

The consumer template's lime "first-use overview" hero and three-step instruction rows are preserved as a **workspace-level onboarding pattern** — genuinely appropriate for an ERP's first-run experience (set up company profile, invite your team, connect accounting) — but are no longer a per-module pattern.

- **Workspace welcome hero:** unchanged geometry and proportions from the consumer template's §10.1 (lime fill, 30/34 or 40/44 headline, content-sized black CTA with lime end-cap, off-white curve). Shown once, on first login to an empty workspace, or from an explicit "Getting started" entry — not on every empty module.
- **Instruction rows:** unchanged geometry from §10.2 (circular numbered markers in lilac/blue/orange, 44 px, white outlined rows). Content becomes setup steps, not delivery-app steps.
- **Per-module empty states** (an individual list with zero records, or zero search results) use the compact `DataTable`/`RecordRow` empty-state rule from §9.3 instead — a short message plus one action, no hero, no numbered steps. Reserve the full welcome hero for the workspace level; a filtered zero-results state is never dressed up as onboarding.

## 12. Custom global form components

These are the ERP system's reusable input primitives. Every one of them is built from the tokens in §§4–5 — none introduces a new radius, color, or shadow outside that set except the documented `radius-control-sm` for compact sizes. Each control ships in **sm (32) / md (40) / lg (48)** heights per §5.3 unless noted.

### 12.1 Global text input (`TextField`)

- **Container:** `field` fill, no visible border at rest (consumer template's `FieldSurface` rule), radius `radius-control-sm` at sm / `radius-field` at md–lg.
- **Two label layouts**, both valid, chosen per context:
  - *Stacked* (default for record-detail forms): 12/16 `muted-on-field` label above a 16/20 value, matching the consumer template's `FieldSurface` exactly.
  - *Inline-compact* (default for toolbars/filter bars/sm size): label as placeholder text or a small leading inline label, single 14/20 value line.
- **Anatomy:** optional 20 px leading icon (`muted`, e.g. a currency or unit glyph), value text, optional trailing content (unit suffix, clear button, inline badge), optional 12/16 helper text below.
- **States:**
  | State | Treatment |
  |---|---|
  | Resting | `field` fill, no border |
  | Hover | `border-control` 1 px border appears, fill unchanged |
  | Focus | Fill turns white, 1.5 px `ink` border, plus a 2 px ink focus ring offset 2 px (matches §17's focus rule) |
  | Filled | Unchanged from resting/hover beyond showing the value |
  | Error | White fill, 1 px `error-ink` border, small error icon trailing, helper text switches to `error-ink` |
  | Disabled | `field` fill at reduced opacity, `muted` text, no pointer, no hover/focus treatment |
- Required fields mark the label with a plain trailing `*` in `muted` — never a loud red asterisk, consistent with the system's calm tone.
- Textarea is the same component with a taller, non-resizable-below-content box; multi-line value text keeps the 16/20 or 14/20 sizing.

### 12.2 Global search bar (`SearchBar`)

- **Shape is the differentiator:** unlike other inputs, the search bar always uses `radius-pill`, reinforcing the system's "search = pill" association (the same pill language as buttons and chips).
- Sizes: sm (36, toolbar/table filter) and md (40–44, global top-bar search).
- **Resting:** `field` fill, 20 px leading search icon in `muted`.
- **Focus:** fill turns white, 1.5 px `ink` border + focus ring (as §12.1), leading icon turns `ink`; a suggestions/results panel may open below.
- Once text is entered, a small trailing clear "×" appears in a 20 px circular hover target.
- The global top-bar search may show a trailing muted keyboard-shortcut chip (e.g. "⌘K") when a shortcut is wired up, and can expand into a full-screen **command palette**: a centered `Modal` with the same `SearchBar` pinned at the top and grouped results (by module/record type) below — an optional, explicitly ERP-flavored extension.
- **Results/suggestions panel:** white, radius 16–20, `border-control`, `menu-shadow`, grouped with 12/16 `muted-on-field` section labels, each result row 40–44 high; the keyboard-highlighted row uses the same pale hover fill as table rows (not lime, which is reserved for confirmed selections elsewhere).

### 12.3 Global select / dropdown menu (`Select`)

Two trigger variants, sharing one menu:

- **Filled variant** (form context): same container as `TextField` — `field` fill, stacked or inline label, trailing 14 px chevron-down.
- **Outline-pill variant** (compact/contextual — filter bars, the workspace switcher): white background, 1 px `border-control`, `radius-pill`, optional small leading icon, medium-weight value text, trailing chevron. This is the consumer template's `ContextSelector` formalized as the compact `Select` variant.
- **Menu panel:** opens below the trigger (flips above if there's insufficient space), white, radius 16–20, `border-control`, `menu-shadow`, 4–8 px offset, `z-menu`.
  - Option row: 40–44 high, 14–16 text, hover = pale neutral fill.
  - **Selected option:** full `lime` fill with a trailing 14 px check icon — reusing the consumer template's existing "selected option lime" rule verbatim.
  - **Multi-select:** selected values render as small removable chips (white/`field` pill, 12/16 text, small trailing "×") inside the trigger; the menu shows a leading checkbox per option instead of a single check.
  - **Searchable/combobox:** for long option lists (vendors, SKUs, customers), pin a small `TextField`(sm) at the top of the menu that filters the list live.
  - **Loading:** 2–3 skeleton rows or a small spinner + "Loading…" text.
  - **Empty:** a single muted "No results" row, no icon required.

### 12.4 Global date picker (`DatePicker`)

- **Trigger:** identical anatomy to `Select`'s two variants, with a leading 20 px calendar icon replacing/joining the chevron; value shown in the product's real locale format.
- **Calendar panel:** white, radius 16–20, `border-control`, `menu-shadow`.
  - Header: 16/20 semibold month/year label, prev/next 32 px `IconCircle` chevrons either side (§12.6), an optional "Today" text link styled exactly like the consumer template's underlined section-header link.
  - Grid: 7-column, weekday header row (12/16 `muted-on-field`, short sentence-case labels), day cells as 36 × 36 circular targets.
  - **Today:** thin `ink` outline ring on the circle, unfilled.
  - **Selected:** filled `ink` circle, white numeral — the same black-surface/white-content signature used for the selected sidebar row and the selected mobile Home item.
  - **Range picker:** two date inputs above the calendar sharing a row (per §10.1's two-short-fields rule), in-range days get a `selection-tint` band connecting the filled start/end circles; desktop shows two months side by side, mobile shows one at a time.
  - Optional footer: quick-range preset chips left ("Today", "This week", "Last 30 days" — small outline pills), Cancel (ghost text) / Apply (small black pill) right.
- Full keyboard support: arrow keys move by day, Enter selects, Escape closes, following the standard ARIA date-picker/grid dialog pattern.

### 12.5 Global counter / quantity stepper (`Counter`)

A composite control for a directly-editable numeric value flanked by step buttons — order-line quantities, reorder thresholds, any bounded numeric setting.

- **Container:** `field` fill, radius per size (`radius-control-sm` at sm, `radius-field` at md/lg), height 32/40/48.
- **Anatomy:** decrement button (leading) — numeric value (center) — increment button (trailing), flush with the container's two ends (echoing the black-pill-with-inset-circle end-cap signature, here in a neutral, non-CTA context).
  - Buttons: square-ish, inset ~4 px from the container edge so their outer corners follow the container radius, 16–18 px minus/plus icon, `ink` on transparent, hover = pale neutral fill on that button's zone only, pressed = brief opacity/darken response, disabled at min/max = `muted` icon, no pointer events.
  - Value: center-aligned, 16/20 semibold (20/24 at lg), directly editable via keyboard entry in addition to the buttons; select-all on focus is recommended. Clamp to product-defined min/max and step (default step 1; decimal steps like 0.5 are product-configurable). An optional unit suffix ("kg", "pcs") sits inline after the value in small `muted` text.
- No visible divider between the value and the buttons — flush padding and the icon/hover affordance alone distinguish the zones, keeping the flat aesthetic.
- **Accessibility:** implement as a native numeric input (`inputmode="numeric"`) with the buttons as `aria-label`led controls ("Decrease quantity" / "Increase quantity"), or a full ARIA `spinbutton` if a native input isn't used; expose `aria-valuemin`/`aria-valuemax`/`aria-valuenow`. Each button keeps a padded 44 × 44 effective hit area even when its visible glyph sits inside a 28–32 px zone. Press-and-hold to auto-repeat, with gentle acceleration, is optional for wide ranges.

### 12.6 Global increment/decrement control

The standalone primitive that the `Counter` is built from, also used independently wherever a value needs to be nudged without full text entry — pagination controls, a calendar's month navigation, a compact table-cell quantity edit.

- **Paired, flanking a static value** (no direct text entry) — e.g. a tight table cell: `[–]  3  [+]`, 24–28 px buttons, 14/18 centered value, total width ≈72–88, height 28–32.
- **Single icon-button**, used alone next to a value elsewhere (prev/next page, prev/next calendar month): this is simply the existing `IconCircle` secondary-control pattern at its 32 px size, with a minus or plus (or chevron, for prev/next) glyph — no new visual vocabulary, a direct reuse of §6.1's icon rules and the consumer template's white-outline-circle secondary control.
- Same hover/press/disabled states as `Counter`'s buttons (§12.5); same 44 × 44 padded hit-area requirement.

### 12.7 Supporting global controls (brief)

These already exist in the consumer template and are formalized here as globally reusable, unchanged:

| Control | Spec source | ERP note |
|---|---|---|
| Checkbox | New — 18 px rounded-square, `ink` fill + white tick when checked, `border-control` outline unchecked | Used for `DataTable` bulk select and `Select` multi-select options |
| Radio | New — 18 px circle, `ink` filled dot when selected | Used inside `ChoiceTileGroup` and plain radio lists |
| Toggle switch | Consumer template §9.5, unchanged | Settings, boolean form fields |
| Tag / chip | New — small pill, `field` or white fill, 12/16 text, optional trailing "×" | `Select` multi-select values, active filter chips in `TableToolbar` |
| File upload | New — dashed `border-control` `field`-fill drop zone, radius-field, centered upload icon + "Drop files or browse" 14/18, uploaded files list as small row chips | Attachments on record detail |

## 13. Structural ERP components

Screen-level building blocks that appear across modules, all built from the same flat/rounded language.

### 13.1 Breadcrumb

- 14/20 text trail: `Inventory  ›  Purchase orders  ›  PO-2049`. Separator is a small `muted` chevron or slash — a **functional** wayfinding chevron, distinct from the decorative row chevrons the consumer template bans (§6.1 note).
- All segments but the last are `muted`, clickable, underline only on hover; the last (current page) is `ink` semibold, not a link.

### 13.2 Page header

- Sits directly below the top bar, in normal content flow (not sticky by default): breadcrumb (optional) above a 20/24 (or 22/28 for a top-level module) page title, with the primary action button(s) right-aligned on the same row as the title.

### 13.3 Tabs

- A pill-track segmented control: `field`-fill track, `radius-pill`, small internal padding.
- Each tab: 36 px height, 14/18 medium label. **Selected:** `ink` fill, white text — the same black-surface signature again. **Resting:** transparent, `ink`/`muted` text. **Hover:** pale neutral fill.
- Horizontal scroll with edge fade if tabs overflow the available width; never wrap tabs to a second row.

### 13.4 Toast / notification

- Bottom-right stack on desktop, bottom-center (above safe area) on mobile. Radius-field, `menu-shadow`, white or a status tint (`success-tint`/`warning-tint`/`error-tint`) matching its ink pairing, leading status icon, 14/20 message, optional text action link, auto-dismiss with a manual close `×`. Stack with 8 px gaps, newest on top.

### 13.5 Filter bar and active-filter chips

- Filters chosen from `TableToolbar` selects render as removable `Tag` chips in a row beneath the toolbar when more than a trivial number are active, each with its label ("Status: Approved") and a trailing "×"; a trailing "Clear all" text link appears once ≥2 filters are active.

## 14. Reusable component contract and domain translation

Use shared primitives and variants. Do not implement unrelated ad hoc CSS for a screen that a listed component already covers.

| Component | Required slots/variants | Transferable role |
|---|---|---|
| `AppSidebar` | Header/switcher, create action, grouped nav items (with nested groups), footer identity, expanded/rail/drawer presentations | Primary application navigation, every viewport |
| `TopBar` | Breadcrumb/title, search, notifications, (mobile) hamburger | Persistent page chrome |
| `IdentityAvatar` | Initials/image, color variant, size | Sidebar footer, dashboard greeting, assignee cells |
| `IconCircle` | Icon, outline/filled variant, size 32/44, accessible label | Secondary control, prev/next, close, notification |
| `CategoryPill` | Label, dark/light outline | Short current-state/category label |
| `PrimaryStateHero` | Badge, headline, optional action/context/progress, sparse decorative curve | Ongoing/active workflow status |
| `WelcomeHero` | Badge, headline, supporting text, primary CTA, curve | Workspace first-use / meaningful empty state |
| `MetricCard` | Label, value, qualifier | Genuine KPI |
| `AttentionCard` | Label, message, metadata, action | Actual issue or next step |
| `SectionHeader` | Heading, optional underlined link | Content grouping |
| `RecordRow` | Leading icon well, title, status, metadata, trailing value | Curated/short list item — dashboard, mobile list |
| `DataTable` | Header row, sortable columns, checkbox/status/numeric cells, row actions, empty/loading state | Full CRUD list for a module |
| `TableToolbar` | Search, filters, bulk actions, primary create action | List-screen controls |
| `Pagination` | Range label, page-size select, prev/next, page indicator | List-screen paging |
| `Breadcrumb` | Segment trail, current-page emphasis | Wayfinding |
| `Tabs` | Segmented options, selected state | Record-detail sections |
| `StatusBadge` | Text, optional leading icon, tint/ink variant per status family | Truthful status, not decoration |
| `InstructionRow` | Colored numbered circle, title, description | Onboarding/setup steps |
| `AssistBanner` | Icon, title, description, reversible action | Real import/autofill assistance |
| `TextField` | Label, input, optional icon/helper/error | Any editable text/number value |
| `SearchBar` | Icon, input, clear, optional results panel | Toolbar and global search |
| `Select` | Trigger (filled/outline), menu, single/multi, searchable | Any bounded choice |
| `DatePicker` | Trigger, calendar panel, single/range | Any date/date-range value |
| `Counter` | Decrement/value/increment, min/max/step | Bounded numeric quantity |
| `IncrementDecrement` | Paired or single step control | Pagination, calendar nav, inline qty edit |
| `ChoiceTileGroup` | Exclusive options with icon/title/descriptor | Real type/mode/tier choice |
| `ValueSettingSurface` | Labeled value and related switch/select | Related value/boolean or value/choice controls |
| `Drawer` / `Modal` | Header, body, sticky footer actions | Quick create/edit, confirmations |
| `Toast` | Icon, message, optional action, dismiss | Transient feedback |
| `PrimaryPillButton` | Label, plus/forward icon, loading/disabled | Start/continue/create action |

**Product mapping examples:** use the status hero for an open fiscal period or approval cycle, KPI cards for real computed metrics, the attention card for a pending exception, `DataTable` for a module's full record list, `RecordRow` for the dashboard's short "recent activity" list, and the form/drawer pair for create and quick-edit. Choose only patterns that express real information in the application.

## 15. Responsive layout contract

Desktop is the primary target; treat the rows below in that priority order even though they're listed narrow-to-wide for readability. Across every width, keep the same tokens and components — only arrangement, sidebar presentation, and table density change.

| Viewport width | Page layout | Sidebar/navigation | Gutters / max content |
|---|---|---|---|
| 320–767 | Mobile PWA companion, single column, `DataTable` → `RecordRow` list | Off-canvas drawer via hamburger | 20 px body |
| 768–1023 | Tablet, composed content, table density may drop to compact (40 px rows) | Collapsed icon rail by default, expandable to an overlay drawer | 28 px gutters, content max 920 (narrative) / full width (tables) |
| 1024–1279 | Desktop, persistent sidebar | Expanded 272 px sidebar (or user-collapsed rail) | 32 px gutters, narrative content max 1120, tables max 1440, grid gap 20 |
| 1280–1919 | Desktop, primary target | Expanded 272 px sidebar | 40 px gutters, narrative content max 1200, tables max 1600, grid gap 24 |
| 1920+ | Wide desktop | Expanded sidebar; content still caps per above rather than stretching | Center the capped content region; do not stretch tables/forms to fill ultra-wide monitors |

The main max-width excludes the sidebar and page gutters. Use `width: min(calc(100% - 2 * gutter), max-width)` or an equivalent layout.

Content-fit rules override breakpoint aesthetics:

- If the top bar's title/search/notifications don't fit at a given width, prioritize title and notifications; let the global search collapse to an icon that expands on tap before removing either of the other two.
- Sidebar section labels, item labels, and badge counts must never truncate silently — wrap a long module name onto a second line inside its 44 px-minimum row before clipping it.
- A `DataTable` that doesn't fit its container scrolls horizontally within the table's own `overflow-x` region; the page itself never scrolls sideways.
- Choice tiles, KPI cards, and instruction rows keep the consumer template's stacking rules at narrow widths.
- Large text/zoom must not make a fixed-height composition a clipping constraint anywhere, including inside the sidebar and table rows.

## 16. Mobile PWA behavior and safe areas

### 16.1 Safe areas and viewport ownership

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#ffffff">
```

```css
.app-shell {
  min-height: 100vh;
  min-height: 100dvh;
  background: var(--color-canvas);
  color: var(--color-ink);
  font-family: var(--font-ui);
}

.mobile-topbar {
  position: sticky;
  top: 0;
  z-index: var(--z-topbar);
  min-height: var(--topbar-height-mobile);
  padding-top: env(safe-area-inset-top, 0px);
  background: var(--color-canvas);
}

.mobile-drawer {
  position: fixed;
  inset: 0 auto 0 0;
  width: min(85vw, 320px);
  z-index: var(--z-drawer);
  padding-top: env(safe-area-inset-top, 0px);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  box-shadow: var(--drawer-shadow);
  transform: translateX(-100%);
  transition: transform var(--duration-panel) var(--ease-ui);
}
.mobile-drawer[data-open="true"] { transform: translateX(0); }

.mobile-drawer-scrim {
  position: fixed;
  inset: 0;
  background: var(--color-scrim);
  z-index: calc(var(--z-drawer) - 1);
}

.mobile-focus-action {
  position: fixed;
  left: max(16px, env(safe-area-inset-left, 0px));
  right: max(16px, env(safe-area-inset-right, 0px));
  bottom: max(12px, calc(env(safe-area-inset-bottom, 0px) + 6px));
  min-height: var(--cta-height);
}
```

- Desktop no longer needs bottom safe-area padding rules for navigation, since the sidebar is edge-docked, not floating over content.
- The mobile focused-form bottom CTA is unchanged from the consumer template — it is the one fixed bottom element still present, and it has no dock to conflict with anymore.
- For an overlay drawer/footer, measure its actual rendered height (e.g. `ResizeObserver`) rather than trusting a stale constant, exactly as the consumer template required for its dock.

### 16.2 Scrolling, browser bars, keyboard, and drawer behavior

- Let content scroll vertically with native browser behavior; never lock the body or set global `overflow: hidden`.
- Preserve entered form data and scroll position when closing the drawer, a select/date-picker menu, or a quick-edit drawer/modal. Back navigation returns predictably to the originating task.
- When a software keyboard appears, keep the focused field, its helper/error text, and (for a focused form) the bottom CTA all reachable — move the CTA into flow if visual-viewport anchoring can't be verified.
- Do not disable pinch zoom or broadly intercept OS back gestures; the drawer's Escape/back-gesture handling should close the drawer rather than navigate away, one level at a time.
- Keep actual PWA manifest/name/icons aligned with the target brand; installed/standalone presentation is a deployment concern, not a design one — no fake browser chrome.
- Do not promise offline capability or automatic saving unless the product implements it.

## 17. Interaction and state extensions

Extends the consumer template's interaction table with sidebar, table, and the new global components. Retain the same visual language as the resting components throughout.

| Component | Hover / pointer | Pressed | Focus | Disabled / loading |
|---|---|---|---|---|
| Primary black pill | Ink lightens to `#222222`; no lift | Scale 0.985, 120 ms | Ring around entire pill | Preserve dimensions; spinner + label, same hit area |
| Sidebar item (unselected) | `field` fill, radius-field, no movement | No layout movement | Visible ring around row | Disable only when product state requires |
| Sidebar item (selected) | Keep black fill | Keep selection | Distinct ring outside the black fill | Never erase current-route meaning |
| Table row | Very pale-neutral fill, full row | No bounce/lift | Whole interactive row indicated | Skeleton preserves row/column geometry |
| Table header (sortable) | Sort icon appears | — | Ring around header cell | — |
| `TextField` / `Select` / `DatePicker` trigger | `border-control` outline appears | N/A | White fill + ink border + ring | Muted surface, readable text, no pointer |
| `Counter` step button | Pale fill on that zone | Brief opacity response | Ring on the focused button | Muted icon at min/max bound |
| Menu/calendar option | Pale neutral fill | Brief opacity response | Ring around option | Skeleton rows while loading |
| Drawer / modal | N/A | N/A | Focus trapped inside; first focusable element receives focus on open | Scrim blocks interaction with the page behind |
| Toast | Slight neutral fill on hover (if dismissible) | Brief opacity response | Full visible ring on the close control | Auto-dismiss timer pauses on hover/focus |

- Focus ring: 2 px `ink` ring with 3 px white separation, unchanged. On dark surfaces (selected sidebar row, forest hero), ensure a contrasting outer ring remains visible.
- State transitions 160 ms; route/panel transitions 200–220 ms with a small optional movement (drawer slide, menu fade+scale). Respect reduced-motion: remove transform movement, keep immediate state changes.
- Validation: associate concise helper text with its field in `error-ink`; an `AttentionCard` is never a substitute for inline field validation.
- Loading: stable skeleton geometry in neutral tints everywhere (table rows, menu options, KPI cards), no animated gradient, no layout shift when real data arrives.

## 18. Accessibility and content behavior

Extends the consumer template's accessibility contract.

- Effective interactive target at least 44 × 44 px, including every `Counter`/`IncrementDecrement` button and every collapsed sidebar-rail icon, via padded hit wrappers where the visible control is smaller.
- `AppSidebar` is a `<nav>` landmark with an accessible name (e.g. "Primary"); the current route exposes `aria-current="page"` in both expanded and rail presentations. Provide a "Skip to content" link as the first focusable element on every page, since a persistent sidebar otherwise sits between keyboard users and the main content on every page load.
- `DataTable` uses real table semantics (`<table>`/`role="table"` with row/column relationships, `<th scope="col">` for headers), `aria-sort` on sortable columns, and an accessible name for the bulk-select checkbox column and each row-action menu.
- `Select`, `DatePicker`, and searchable/multi-select variants follow the standard ARIA combobox/listbox or grid-dialog patterns; keyboard users must be able to open, navigate, select, and close every one without a pointer.
- `Counter`/`IncrementDecrement` exposes value semantics (native numeric input or `role="spinbutton"` with `aria-valuemin`/`max`/`now`) and accessible names on both step buttons.
- Drawer and modal trap focus, are labelled, restore focus to their trigger on close, and are announced via `aria-modal="true"`.
- Status uses text plus, where appropriate, an icon; color is never the sole meaning — this applies to `StatusBadge` in both its card and table forms.
- Support text enlargement and zoom without horizontal page overflow or a disappearing sidebar/action; keep DOM order logical even where desktop visually reorders modules (e.g. hero before KPI cards in markup, regardless of CSS grid placement).
- Use real localized formatting for currency/date/time and `tabular-nums` alignment in numeric table columns.
- No all-caps, gratuitous exclamation points, invented urgency, or fabricated status claims anywhere in the adapted product.

## 19. Carried-over mobile geometry (PWA companion)

The following mobile geometry from the consumer template is **unchanged** and still governs the mobile PWA's focused-form fields, choice tiles, and toggle — these are core design-language components, not consumer-app-specific ones.

### 19.1 Focused form (mobile)

| Element | x | y | width | height |
|---|---:|---:|---:|---:|
| Close button | 20 | 58 | 44 | 44 |
| Context selector | 182 | 106 | 188 | 32 |
| Lilac assist banner | 20 | 146 | 350 | 60 |
| Undo pill | 302 | 160 | 56 | 32 |
| First field | 20 | 244 | 350 | 68 |
| History/status chip | 224 | 276 | 128 | 24 |
| Second field | 20 | 320 | 350 | 64 |
| Helper field | 20 | 392 | 350 | 84 |
| Choice tile one | 20 | 515 | 111.3 | 92 |
| Choice tile two | 139.3 | 515 | 111.3 | 92 |
| Choice tile three | 258.7 | 515 | 111.3 | 92 |
| Value/setting block | 20 | 620 | 350 | 72 |
| Off switch | 304 | 642 | 48 | 28 |
| Bottom CTA | 16 | 748 | 358 | 56 |
| CTA end-cap | 324 | 754 | 44 | 44 |

### 19.2 Mobile record card (`RecordRow`, dashboard and collapsed table)

| Element | Value |
|---|---|
| Row frame | 350 × 74, radius 24, 1 px `border-subtle`, white |
| Leading icon well | 44 × 44, `success-tint`, radius-field, ~12 px from left |
| Status pill | ~84 × 24, `success-tint`/`success-ink` (or the warning/error pairing per §9.3) |
| Row gap | 8 px |

### 19.3 New mobile shell geometry

| Element | Value |
|---|---|
| Top bar | 56 h, hamburger 44×44 at x16, title from x72, search+bell 44×44 each at trailing edge |
| Drawer width | `min(85vw, 320px)`, full height |
| Drawer header | Close 44×44 top-right, workspace switcher as §7.1 |
| Drawer nav item | 44 h, full drawer inner width, same states as desktop sidebar item |
| Drawer footer | 64 h, identity row as §7.1 |

## 20. Fidelity and QA acceptance contract

### 20.1 Validation method

1. Render the primary desktop composition at 1440 × 900 first, then the mobile companion at 390 × 844, then the responsive widths in §15.
2. Check geometry first: sidebar width/states, top bar height, table row/header heights, control heights (32/40/48), and action insets.
3. Verify type scale, icon anatomy/stroke, exact color tokens (including the four ERP additions), and that the decorative curve appears only where §6.3 permits.
4. Test real product content: long vendor/item names, large monetary values, empty tables, zero search results, localized text, and a workspace with far more nav destinations than fit in one screenful (confirm the sidebar scrolls, not clips).
5. Check that safe-area handling adapts the mobile drawer/top bar/CTA without adding fake system UI or overlapping content.
6. Keep a repeatable visual-regression baseline of the approved implementation for future changes.

**Layout tolerances:** aim for key frame positions and sizes within 2 CSS px of the geometry targets, and internal spacing within 1–2 px, for default-size content. Validate text wrapping and hierarchy rather than treating antialiasing differences as layout errors.

### 20.2 Required visual checks

- [ ] Sidebar is 272 px expanded / 72 px rail; selected item is a full-width (or rail-square) black surface with white icon+label.
- [ ] Sidebar create action is a black pill with a lime, inset-plus end-cap (expanded) or a standalone lime circle (rail).
- [ ] No floating bottom tab capsule exists anywhere in the product.
- [ ] Mobile navigation is an off-canvas drawer opened by a hamburger icon, with a `scrim` and `drawer-shadow`, not a bottom bar.
- [ ] Card 24, field/control 16 (or 10 at sm), full-pill button/search bar, and circle shapes remain visually distinct.
- [ ] Lime, forest, orange, lilac, blue, warm field-neutral, pale status-green, and the new pale warning tint are distinct, specified colors.
- [ ] No added shadows on ordinary cards/fields/table rows; only sidebar (hairline border), and drawer/modal/menu/toast (elevation) carry any visible separation from the canvas.
- [ ] `DataTable` shows bulk-select checkboxes and a row kebab menu; the curated `RecordRow` list (dashboard, mobile) does not.
- [ ] Selected `Select`/menu option is lime-filled with a check; selected calendar date is a filled black circle with a white numeral.
- [ ] `Counter` buttons sit flush at the two ends of its field container; the value is directly editable, not display-only.
- [ ] Breadcrumb/pagination/calendar chevrons are present and functional; decorative chevrons on curated list rows are not.
- [ ] Table numeric columns are right-aligned with tabular figures; status columns use tint+ink pairs, not full-strength color fills.
- [ ] Off-switch thumb sits on the left at rest; label sits outside the track.
- [ ] Decorative curve appears at most once per screen and only on a welcome/empty-state hero, never on a KPI card or table.
- [ ] Deliberate white space remains at the page level even though table/sidebar row density is higher than the consumer template's.

### 20.3 Responsive and behavioral checks

Test widths 320, 360, 390, 430, 600, 768, 1024, 1280, 1440, 1680, 1920; include the mobile 390 × 844 baseline, short landscape, and long real content. Test text enlargement, keyboard navigation, reduced motion, focus-trap behavior in the drawer/modal, and installed standalone mode.

- [ ] Sidebar collapses to a rail (tablet) or a drawer (mobile) without losing any destination.
- [ ] A `DataTable` degrades to a `RecordRow` list below 768 px without losing columns' information — moved into the card's metadata line instead.
- [ ] Last content and focused fields can scroll above any fixed control (mobile CTA, sticky table header).
- [ ] No fake OS chrome in production; actual safe areas are applied once, in the drawer/top bar/CTA only.
- [ ] Desktop content region caps at 1200 (narrative) / 1600 (tables) rather than stretching to fill an ultra-wide monitor.
- [ ] No lost form data on routine picker/drawer/back transitions.
- [ ] Focus, labels, selected/current states, contrast, and touch targets remain usable at every tested width.

## 21. Content and text-fit contract

Use real product content. Extends the consumer template's table with ERP-specific rows.

| Component | Content structure | Fit behavior |
|---|---|---|
| Sidebar item | Short module/destination name | Wrap onto a second line inside the 44 px-minimum row before clipping |
| Page title / breadcrumb | Module + record identifier | Truncate the middle of a very long record identifier with a full-text tooltip/title attribute; never truncate the module name |
| KPI card | Short label, dominant value, one qualifier | Grow the card for large or localized values; never shrink the value's weight |
| `DataTable` cell | Entity name, status, compact metadata, numeric value | Wrap or ellipsize with a title attribute per column type; never shrink numeric columns below the tabular-nums baseline |
| `StatusBadge` | One or two words | Content-sized pill width; never wrap a status label |
| `TextField` / `Select` / `DatePicker` | Persistent label, editable value, optional helper/status | Values remain readable and editable; preserve label association at every size |
| `Counter` | Short unit suffix, numeric value | Grow the container before the value overlaps a step button |
| Assistance banner | Short explanation of a real change, supporting text, reversal if supported | Move the action to another row when text needs more space |
| Instruction/onboarding row | One concise action title plus one explanatory line | Keep the two-level hierarchy; allow wrapping |

Use sentence case, concise language, localized dates and numbers, the proper currency symbol, en dashes for ranges, and spaced middle dots between compact metadata items. Do not add decorative strikethrough pricing, extra badges, marketing promises, or fabricated urgency.

## 22. Compact handoff to an implementing agent

```text
Implement the target ERP product using this document as its visual contract.
Treat desktop/web as primary (1440x900 baseline); the mobile PWA is a
companion surface, not a second product.

Shell: a white, rounded-language sidebar (272px expanded / 72px rail) is
the ONLY navigation pattern, on every viewport. Mobile presents the same
sidebar as an off-canvas drawer behind a hamburger icon. There is no
floating bottom tab capsule. Selected destinations are a black surface
holding both icon and label; the sidebar's create action is a black pill
with an inset lime circular plus, collapsing to a standalone lime circle
in rail mode.

Keep the flat token system: pure white canvas, warm-neutral field fills,
24px card / 16px field radii (10px for compact sm controls), full-pill
buttons/search bars, the five accent colors in their defined roles, and
one outline icon family. Only the sidebar (hairline border) and overlay
surfaces (drawer/modal/menu/toast) carry elevation; ordinary content
stays flat.

New ERP screens: a dashboard (status hero + KPI/attention cards + a
short curated RecordRow list), a DataTable list screen (toolbar, dense
rounded table with real checkboxes/status pills/row actions, pagination),
and record detail/forms (full-page or a right-side drawer, with tabs and
an optional metadata panel on desktop).

Build every form control from the shared global-component set: TextField,
SearchBar (always pill-shaped), Select (filled and outline-pill variants,
lime-selected menu options), DatePicker (black-filled selected date),
Counter, and the IncrementDecrement primitive it's built from — each in
sm/md/lg sizes, none introducing a color, radius, or shadow outside the
defined token set.

Preserve semantics and accessibility, including a skip-link past the
persistent sidebar and full keyboard support for every menu/picker.
Wrap/grow/paginate/scroll before clipping or shrinking. Do not fabricate
metrics, statuses, notifications, or business features.
Validate at the desktop baseline, the mobile companion baseline, and the
responsive widths in §15 against the defined tokens, geometry, component
rules, and QA contract before finishing.
```
