# ERP UI Theme — Integration Guide

Soft lavender / lime / ink design system (inspired by the Medspa memberships dashboard).
Use this document to restyle an existing ERP: colours, typography, layout shell, sidebar, cards, buttons, tables, and more.

**Companion files**
- `erp-theme.css` — ready-made CSS (all classes below are defined there, prefixed `erp-`)
- `erp-theme-demo.html` — visual reference page

---

## 1. Quick start (3 steps)

1. Copy `erp-theme.css` into your project's static/styles folder.
2. Link it **after** your existing CSS:
   ```html
   <link rel="stylesheet" href="/css/erp-theme.css">
   ```
3. Add the class `erp` to `<body>` (or to a wrapper `<div>` if migrating screen-by-screen), then swap markup to the `erp-*` classes below.

> Dark mode: `<html data-theme="dark">`.

---

## 2. Design tokens

### Colours

| Token | Hex | Used for |
|---|---|---|
| `--erp-backdrop` | `#C2C2C2` | Page behind the app shell (optional) |
| `--erp-shell` | `#F1F0EC` | App background |
| `--erp-surface` | `#FFFFFF` | Cards, sidebar, dropdowns |
| `--erp-surface-2` | `#F4F3F0` | Table header, inputs, chips, hover |
| `--erp-border` | `#E7E5E0` | Row dividers |
| `--erp-ink` | `#131313` | Primary text, dark card, primary button |
| `--erp-ink-2` | `#5E5E5A` | Secondary text |
| `--erp-ink-3` | `#9A9993` | Muted text, table headings |
| `--erp-lime` | `#D9EDBF` | Highlight card (revenue), AI assist box |
| `--erp-lime-strong` | `#8BD450` | Toggle ON dot, good score, checkmarks on dark |
| `--erp-violet` | `#B7A4F4` | Featured card |
| `--erp-violet-soft` | `#DCD2FB` | Active nav item, Gold badge |
| `--erp-violet-deep` | `#6B47DC` | Chart bars, links, progress, highlights |
| `--erp-danger` / `-bg` | `#D93A3D` / `#FBE3E3` | Alerts, overdue, low score |
| `--erp-success` | `#3E9B3A` | Positive text |

### Typography
- Font: **Inter** (400 / 500 / 600 / 700), fallback `system-ui`.
- Headings use weight **500** with tight tracking (`-0.02em`) — not bold.
- Scale: `11.5 / 13 / 14.5 / 18 / 28 / 40px` (xs, sm, md, lg, h1, KPI).

### Shape & spacing
- Radius: `10 / 16 / 24 / 32px` and `999px` (pill). **Cards = 24px, buttons/badges/tabs = pill, inputs = pill.**
- Spacing scale: `4 / 8 / 12 / 16 / 20 / 24 / 32px`.
- Shadows are almost none — separation comes from colour contrast (white cards on a warm grey shell).

---

## 3. Layout shell

```html
<body class="erp">
  <div class="erp-app">            <!-- grid: 250px sidebar + content -->
    <aside class="erp-sidebar">…</aside>
    <main class="erp-main">
      <div class="erp-topbar">…</div>
      <section class="erp-grid erp-grid-kpi">…</section>     <!-- 4 cards -->
      <section class="erp-grid erp-grid-split">…</section>   <!-- table + side panel -->
    </main>
  </div>
</body>
```

Breakpoints: ≤1200px KPI grid → 2 cols, split → 1 col. ≤860px sidebar stacks above content.

---

## 4. Components

### 4.1 Sidebar
White rounded panel, sticky, full height. Active item = soft lavender pill.

```html
<aside class="erp-sidebar">
  <div class="erp-brand">● YourERP</div>
  <div class="erp-workspace">
    <div class="erp-avatar-sq">L</div>
    <div><div>Company name</div><div class="erp-muted">City</div></div>
  </div>

  <div class="erp-nav-label">Workspace</div>
  <nav class="erp-nav">
    <a href="/overview">Overview</a>
    <a href="/sales">Sales <span class="erp-count">19</span></a>
    <a href="/invoices" class="is-active">Invoices</a>
  </nav>

  <div class="erp-sidebar-foot">
    <div class="erp-assist">
      <b>Assistant</b>6 invoices are overdue. Draft reminders?
      <button class="erp-btn erp-btn-sm">Review list</button>
    </div>
  </div>
</aside>
```
Rules: one `is-active` at a time; counts go in `.erp-count`; settings/help/user sit in `.erp-sidebar-foot`.

### 4.2 Cards
Base `.erp-card` (white, 24px radius, 20px padding). Colour variants:

| Class | Look | Use for |
|---|---|---|
| `erp-card` | white | default |
| `erp-card erp-card-lime` | lime | hero KPI (revenue) |
| `erp-card erp-card-violet` | lavender | featured / recommended |
| `erp-card erp-card-ink` | black, white text | premium / top tier |

```html
<div class="erp-card erp-card-lime">
  <div class="erp-card-head"><span class="erp-card-title">Monthly revenue</span></div>
  <div class="erp-kpi">$38,388</div>
  <p><span class="erp-delta">↑ $2,980</span> <span class="erp-sub">vs August</span></p>
</div>
```

**Plan / tier card:** `.erp-tier-price`, `.erp-tier-list`, `.erp-tier-foot`, `.erp-progress` (see demo file). Add `<span class="erp-badge erp-badge-featured">Most popular</span>` in the header of the featured one.

**KPI row tip:** one wide lime card + three equal cards (white → violet → ink) gives the signature look.

### 4.3 Buttons
All buttons are pill-shaped.

```html
<button class="erp-btn erp-btn-primary">+ New campaign</button>   <!-- black -->
<button class="erp-btn">View list</button>                         <!-- white -->
<button class="erp-btn erp-btn-sm">Small</button>
<button class="erp-btn erp-btn-icon">🔔</button>                   <!-- 44px round -->
```
Rule: **one primary (black) button per screen area.** Everything else is white/soft.

### 4.4 Search, tabs, toggles
```html
<label class="erp-search"><input placeholder="Search…"><span class="erp-kbd">⌘K</span></label>

<div class="erp-tabs">
  <button class="erp-tab is-active">All <b>412</b></button>
  <button class="erp-tab is-danger">At risk <b>12</b></button>
</div>

<label class="erp-toggle"><input type="checkbox" checked><span></span></label>
```
Toggle ON = black track + lime dot. OFF = grey track.

### 4.5 Badges
`erp-badge` + one of: `-gold`, `-silver`, `-platinum`, `-featured`, `-danger`, `-success`.
Map to your ERP statuses, e.g. Paid → `-success`, Overdue → `-danger`, Draft → default, VIP → `-platinum`.

### 4.6 Data table
```html
<div class="erp-table-wrap">
  <table class="erp-table">
    <thead><tr><th>Member</th><th>Tier</th><th>Last visit</th><th>Retention</th></tr></thead>
    <tbody>
      <tr>
        <td><div class="erp-cell-person"><img class="erp-avatar" src="…"><div>Name<div class="erp-muted">Sub-text</div></div></div></td>
        <td><span class="erp-badge erp-badge-gold">Gold</span></td>
        <td class="erp-date-late">14 Jul</td>
        <td><div class="erp-meter is-bad"><div class="erp-meter-bar"><span style="width:38%"></span></div><b>38</b></div></td>
      </tr>
    </tbody>
  </table>
</div>
```
- Header row = rounded grey bar, small muted text. No vertical borders; thin horizontal dividers only.
- Meter states: `is-good` (lime), `is-mid` (violet), `is-bad` (red + red number).
- Pagination: `.erp-pager` with round buttons, active = black.

### 4.7 Alert card
```html
<div class="erp-alert">
  <div class="erp-alert-icon">!</div>
  <div><b>$1,640 at risk</b><div class="erp-sub">12 members inactive 60+ days</div></div>
  <div class="erp-alert-actions">
    <button class="erp-btn erp-btn-primary erp-btn-sm">Draft offer</button>
    <button class="erp-btn erp-btn-sm">View list</button>
  </div>
</div>
```

### 4.8 List rows (automations, activity, tasks)
`.erp-row` → `.erp-row-icon` (round, lavender or `is-lime`) + `.erp-row-body` (`.erp-row-title`, `.erp-muted`) + a toggle or chevron. Add `is-off` to grey out disabled items.

### 4.9 Stacked bars (mini chart)
Pure CSS: `.erp-bars > .erp-bar > i.s-plat | i.s-gold | i.s-silver`. For real charts (Chart.js / Recharts / ApexCharts) use the same palette: `#6B47DC`, `#DCD2FB`, `#FFFFFF` on lime, and rounded bar ends (radius ≈ 7px).

---

## 5. Mapping to typical ERP modules

| ERP screen | Suggested layout |
|---|---|
| Dashboard | KPI row (lime + 3 cards) → table + right panel |
| Customers / Vendors | Tabs (All / At risk / Inactive) + data table with meters |
| Invoices / Payments | Table with status badges; alert card for overdue total |
| Inventory | KPI cards for stock value / low stock; table with `is-bad` meters for low stock |
| Settings / Automations | List rows with toggles |
| Reports | White cards with charts in the violet palette |

---

## 6. Do / Don't

**Do**
- Use sentence case everywhere ("Draft win-back offer", not "DRAFT WIN-BACK OFFER").
- Keep 16px gaps between cards and 20px inner padding.
- Use colour for meaning: lime = good/highlight, violet = featured/active, red = needs attention, black = top priority action.

**Don't**
- Add heavy shadows or borders around cards.
- Use more than one black card per row or more than one primary button per panel.
- Use bold (700) headings — stay at 500.

---

## 7. Migration checklist

- [ ] Link `erp-theme.css` and add `class="erp"` to the wrapper
- [ ] Replace sidebar markup (4.1)
- [ ] Replace top bar: title + search + primary button
- [ ] Convert dashboard stat boxes to cards (4.2)
- [ ] Restyle tables (4.6) and status text → badges (4.5)
- [ ] Replace checkboxes used as on/off settings with toggles (4.4)
- [ ] Update chart colours to the palette
- [ ] Test at 1440px, 1024px and 390px widths
- [ ] Check text contrast (white on `--erp-ink`, ink on lime/violet)

---

## 8. Prompt for an AI coding assistant (Cursor / Claude Code)

> Restyle this ERP using the design system in `erp-theme.css` and `ERP-UI-INTEGRATION.md`.
> Add `erp` class to the root, link the stylesheet after existing CSS, and convert the sidebar, top bar, stat boxes, tables, buttons, status labels and on/off settings to the `erp-*` components. Keep all existing logic, routes and data bindings unchanged — only change markup/classes/styles. Do one module at a time, starting with the dashboard.

---

## 9. Framework notes

- **Tailwind:** copy the colour tokens into `tailwind.config.js` under `theme.extend.colors` (e.g. `erp: { ink: '#131313', lime: '#D9EDBF', violet: '#B7A4F4', ... }`) and use `rounded-3xl` for cards, `rounded-full` for buttons.
- **React/Vue/Blade:** wrap each component block above in a reusable component (`<Card variant="lime">`, `<Badge tone="gold">`, `<Toggle>`), keeping the same class names.
- **Bootstrap/MUI/Ant:** load the theme last and override via the CSS variables, or map the variables to the library's theme object.
