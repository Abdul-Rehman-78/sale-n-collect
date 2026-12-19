# ERP Financial Dashboard & PDF Reports: Design Specification

**Authors' lens:** Senior Data Analyst + Senior UI/UX Designer
**Scope:** (1) Web dashboard inside the existing ERP, (2) Professional PDF financial reports
**Visual base:** Existing lavender / lime / ink theme (`erp-theme.css`), extended with semantic finance colours
**Currency / locale:** PKR, `en-PK`, FBR / PRAL digital invoicing 

---

## 0. Executive Summary

The current screen mixes four different jobs (sales KPIs, FBR compliance, AI highlights, alerts) into one flat page with no way to drill into a vendor, a month, or a purchase order. The redesign makes **one question per view** and adds a **vendor rail** so any user can pick a vendor and instantly see:

1. **Sales / purchases per month** across the full year
2. **PO pipeline**: draft → released → received → invoiced
3. **Payments**: paid, due, overdue, with aging buckets
4. **FBR status** for that vendor's documents

The same data model drives a **PDF report pack** (Executive Summary, Vendor Statement, PO Register, Payables Aging, FBR Compliance) so web and print always agree.

---

## 1. Diagnosis of the Current Screen

| # | Problem | Why it hurts | Fix |
|---|---------|--------------|-----|
| 1 | Chart shows a **single bucket** (`2026-10`) with a stacked bar | No trend is visible; "trend" chart has no trend | Always render **12 months** (Jan to Dec or rolling 12), empty months shown as zero |
| 2 | Stacked colours (black / lavender / green) have **no legend** | User must guess meaning | Add legend plus tooltip; use fixed semantic colours (Section 4.2) |
| 3 | "Posted eligible **5** / 2 fiscalized" and "Pending FBR **3**" and "Fiscalization **40%**" | Same data told three ways; the numbers are hard to reconcile (2 of 5 = 40%, 3 pending = 1 failed + 2 awaiting) | One **Fiscalization funnel** component: Posted 5 → Fiscalized 2 → Awaiting 2 → Failed 1 |
| 4 | Progress bar under 40% is **red** | Red implies an error; 40% is a metric, not a failure | Use neutral lavender fill; reserve red for failed counts |
| 5 | Black card for "Pending FBR" is the loudest element | Draws the eye to a count of 3 while revenue is quiet | Use ink only for the **single most critical** KPI, and make that choice rule-based (Section 5.3) |
| 6 | Two long sentences of explanation in Highlights | Walls of text on a dashboard | Convert to **action rows** with a count, a verb, and a button |
| 7 | No vendor context | Cannot answer "how much did we buy from Vendor X in March?" | **Vendor rail** (Section 5.2) |
| 8 | No PO / payment visibility | Finance cannot see what is released vs. unpaid | **PO pipeline** and **Payables panel** |
| 9 | Disclaimer text sits above content | Pushes real content down | Move to a footer info icon |
| 10 | Floating black bot button overlaps text | Obscures content in the corner | Move to the bottom-right with safe padding; hide on print |

---

## 2. Users and Jobs To Be Done

| Persona | Primary jobs | Cadence |
|---------|--------------|---------|
| **Owner / CEO** | "Are we growing? Who are my top vendors? What is my cash exposure?" | Daily glance, weekly review |
| **Finance Manager** | "What is overdue? What is due this week? Are POs matching invoices?" | Daily |
| **Accounts Officer** | "Fix failed FBR invoices, record payments, reconcile vendor statements" | Hourly |
| **Procurement** | "Which POs are released but not received? Vendor performance?" | Daily |
| **Auditor / Tax consultant** | "Export period reports with a clear audit trail" | Monthly / yearly |

**Design principle:** *Glance → Scan → Act.* The top row answers "how are we doing" in 3 seconds, the middle answers "why", and the bottom lets users take action.

---

## 3. Information Architecture

```
Finance
├── Overview            (all vendors, company-level)
├── Vendors             (rail + vendor workspace)  ← main new experience
│   ├── Summary
│   ├── Monthly Trend
│   ├── Purchase Orders
│   ├── Payments
│   ├── Invoices & FBR
│   └── Statement
├── Receivables / Sales
├── Payables / Purchases
├── FBR Compliance
└── Reports             (PDF generator + schedule + history)
```

**Global controls (top bar):** Fiscal year selector, Period (Month / Quarter / YTD / Custom), Currency display (Rs / Rs in lakh / Rs in million), Compare toggle (vs prior period / vs same period last year), Export.

---

## 4. Design System

### 4.1 Core palette (carried over from the existing theme)

| Token | Hex | Use |
|-------|-----|-----|
| `--ink-900` | `#111111` | Primary text, critical KPI card |
| `--ink-600` | `#555555` | Secondary text |
| `--ink-400` | `#8A8A8A` | Captions, axis labels |
| `--lavender-100` | `#EDE7FF` | Active tab, selected vendor background |
| `--lavender-300` | `#D9CFFF` | Cards, progress track |
| `--lavender-500` | `#B8A4F4` | Chart series (secondary) |
| `--lavender-700` | `#6B4FD8` | Links, focus ring, primary actions |
| `--lime-100` | `#E4F2CF` | Positive KPI card |
| `--lime-500` | `#BFE08A` | Positive accent |
| `--surface-0` | `#F2F0EC` | Page background |
| `--surface-1` | `#FFFFFF` | Cards |
| `--border` | `#E6E3DD` | Hairlines |

### 4.2 Semantic finance colours (fixed meaning everywhere, web and PDF)

| Meaning | Token | Hex | Where |
|---------|-------|-----|-------|
| Paid / Fiscalized / Received | `--st-ok` | `#1F4D3A` (deep green) | Bars, badges |
| Open / In progress / Released | `--st-info` | `#B8A4F4` (lavender) | Bars, badges |
| Due soon / Awaiting | `--st-warn` | `#E8B04B` (amber) | Badges, aging 1-30 |
| Overdue / Failed | `--st-bad` | `#D64545` (red) | Badges, aging 60+ |
| Draft / Cancelled | `--st-mute` | `#BDBDBD` (grey) | Badges |
| Budget / Prior period | `--st-ref` | `#111111` at 35% (dashed line) | Reference lines |

> **Rule:** Red appears **only** for failed or overdue. Never decoratively.

### 4.3 Typography

| Role | Font | Size / Weight |
|------|------|---------------|
| Display (page title) | Inter / "Inter Tight" | 28 / 600 |
| KPI value | Inter, **tabular-nums** | 32 / 600 |
| Card title | Inter | 15 / 600 |
| Body | Inter | 14 / 400 |
| Table cell | Inter, tabular-nums for numbers | 13 / 400 |
| Caption / axis | Inter | 12 / 400 |

Numbers must use `font-variant-numeric: tabular-nums;` and be **right-aligned** in tables.

### 4.4 Spacing, radius, elevation

- 4px base grid; spacing scale: 4, 8, 12, 16, 24, 32, 48
- Card radius `20px`, chip/button radius `999px`, input radius `12px`
- Elevation: 1px border plus very soft shadow `0 1px 2px rgba(0,0,0,.04)`. No heavy shadows.

### 4.5 Number and date formatting

| Type | Rule | Example |
|------|------|---------|
| Currency, full | `Rs 1,234,567` (setting: lakh grouping `Rs 12,34,567`) | `Rs 22,304` |
| Currency, compact (KPI, chart axis) | K / M / B or Lakh / Crore (user setting) | `Rs 1.2M`, `Rs 12.3 Lakh` |
| Negative | Parentheses in tables `(1,200)`, minus sign in KPIs `−Rs 1,200` | |
| Percent | 1 decimal if under 10%, else 0 decimals | `4.2%`, `40%` |
| Delta | Arrow + value + colour + text (never colour alone) | `▲ 12% vs Sep` |
| Date | `09 Oct 2026` (tables), `Oct 2026` (axes) | |

---

## 5. Web Dashboard

### 5.1 Layout (desktop ≥ 1280px)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ Top bar:  FY 2026 ▾   Period: YTD ▾   Compare ▾        [Generate report] ⤓ │
├──────────────┬─────────────────────────────────────────────────────────────┤
│ VENDOR RAIL  │  Vendor header: Name · NTN · Status · Contact   [Statement] │
│ (280px)      │  Tabs: Summary | Monthly | POs | Payments | FBR | Statement │
│              ├─────────────────────────────────────────────────────────────┤
│ 🔍 Search    │  KPI ROW (4 cards)                                          │
│ Filters ▾    │  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐                │
│              │  │Purchases│ │Open POs│ │Payable │ │Overdue │                │
│ ▣ All vendors│  └────────┘ └────────┘ └────────┘ └────────┘                │
│ ─────────    ├──────────────────────────────┬──────────────────────────────┤
│ ● Vendor A   │  MONTHLY TREND (12 months)   │  PO PIPELINE                 │
│   Rs 1.2M ▲  │  bars = purchases/sales      │  Draft → Released → Received │
│ ○ Vendor B   │  line = payments made        │  → Invoiced → Paid           │
│   Rs 800K ▼  │  toggle: Sales | Purchases   │  (funnel with counts + Rs)   │
│ ○ Vendor C   ├──────────────────────────────┼──────────────────────────────┤
│   ...        │  PAYABLES AGING              │  ACTION QUEUE                │
│              │  Current|1-30|31-60|61-90|90+│  3 FBR pending · View        │
│ Sort: Spend ▾│  stacked bar + table         │  2 POs not received · View   │
│              ├──────────────────────────────┴──────────────────────────────┤
│              │  DETAIL TABLE (tabs: POs | Invoices | Payments)             │
└──────────────┴─────────────────────────────────────────────────────────────┘
```

### 5.2 Vendor Rail (the key addition)

**Purpose:** Select a vendor and every widget on the page re-scopes to that vendor.

**Item anatomy (64px tall):**
```
[Avatar/Initials]  Vendor Name                     ▲ 12%
                   Rs 1.2M YTD · 3 open POs   [● overdue dot]
```

**Behaviour**

| Feature | Spec |
|---------|------|
| Default item | **All vendors** (pinned at top), shows company totals |
| Search | Debounced 200ms; matches name, NTN, code |
| Sort | Spend (default), Outstanding, Overdue first, A to Z |
| Filter chips | Active · Has overdue · Has open PO · FBR issues |
| Selected state | `--lavender-100` background, 3px `--lavender-700` left bar, bold name |
| Overdue indicator | Small red dot plus tooltip "Rs 45,000 overdue" |
| Keyboard | `↑ ↓` to move, `Enter` to select, `/` focuses search |
| URL state | `/finance/vendors/:id?fy=2026&tab=monthly` (deep-linkable, shareable) |
| Virtualisation | Required above 200 vendors |
| Mobile | Rail becomes a **bottom sheet** triggered by a vendor selector chip in the header |
| Collapsed mode | 72px icon-only rail with initials and tooltip |

### 5.3 KPI Row

| Card | Value | Sub-line | Style |
|------|-------|----------|-------|
| **Purchases (YTD)** | Rs total | `▲ x% vs last year` | Lime |
| **Open POs** | Count and Rs value | "x released · y awaiting receipt" | White |
| **Payable** | Rs outstanding | "Next due: 14 Oct, Rs 80,000" | Lavender |
| **Overdue** | Rs overdue | "x invoices · oldest n days" | **Ink if > 0, white if 0** |

**Rule for the ink card:** it is ink only when its value is non-zero. This makes the dark card *mean* something, rather than being decoration. For Sales view, swap in: Gross posted, Collected, Receivable, FBR pending.

**Every KPI is clickable** and filters the detail table below.

### 5.4 Monthly Trend (answers "sales per month through the year")

- **Type:** Clustered bars (12 months) plus a line overlay
- **Bars:** Sales or Purchases (toggle). **Line:** Payments made / received
- **Axis:** Always Jan to Dec of the selected fiscal year (Pakistan FY option: Jul to Jun, setting `fiscal_year_start_month`)
- **Future months:** Rendered as faint dashed placeholders, not zero bars
- **Reference:** Dashed line for the same month last year when Compare is on
- **Hover tooltip:** Month, amount, # documents, delta vs previous month, top 3 items
- **Click on a bar:** Filters the detail table to that month and shows a chip "Mar 2026 ✕"
- **Below chart:** Mini table (Month | Amount | Δ MoM | Docs) collapsible, for accessibility and quick copy

### 5.5 PO Pipeline

```
 Draft ──▶ Released ──▶ Partially received ──▶ Received ──▶ Invoiced ──▶ Paid
  2          6               2                    4            3           3
 Rs 120K    Rs 940K         Rs 310K              Rs 600K      Rs 480K     Rs 410K
```

- Horizontal segmented funnel; each segment is clickable
- Under it: **"Released but not received"** list (PO #, vendor, expected date, days late)
- Late POs (expected date passed) get an amber or red badge
- 3-way match indicator on each PO: PO ↔ GRN ↔ Invoice (✓ / ⚠ / ✗)

### 5.6 Payments and Aging

**Aging buckets (by due date):** Current · 1 to 30 · 31 to 60 · 61 to 90 · 90+

- Stacked horizontal bar with amounts, plus a table underneath
- **Payment status badges:** `Paid` · `Partially paid` · `Due in x days` · `Overdue x days`
- **Row actions:** Record payment · Download remittance advice · View invoice
- **Upcoming payments strip:** next 7 / 14 / 30 days timeline, useful for cash planning

### 5.7 FBR Compliance panel (kept, redesigned)

Replace the 3 separate cards and long text with **one funnel**:

```
Posted 5  ─▶  Fiscalized 2 (40%)  ─▶  Awaiting IRN 2  ─▶  Failed 1
```

- Fill colours: green / lavender / amber / red
- Beneath: **Top errors** table (Code | Message | Count | Fix link). Example: `0300: line amounts invalid for PRAL (1)`
- Primary action: **"Fix failed (1)"** then **"Fiscalize remaining (2)"**
- "Analytics use posted documents only. Not legal or tax advice." moves to an `ⓘ` tooltip in the card header
- Compliance trend chart: 12 months, stacked (Fiscalized / Awaiting / Failed), same semantic colours

### 5.8 Action Queue (replaces the pink banner and Highlights text)

Each row: **icon · count · plain-language message · button**.

```
🔴 1  invoice failed FBR (code 0300)              [Fix now]
🟠 2  invoices awaiting fiscalization             [Fiscalize]
🟠 2  POs released, not received (1 is late)      [View POs]
🟣 3  payments due within 7 days · Rs 240,000     [Schedule]
```

**Sort order:** severity first, then amount. Max 5 visible plus "View all". The AI button ("Enhance with AI") generates a narrative summary on demand; the default state is **deterministic rules**, which are fast, cheap, and auditable.

### 5.9 Detail Table

- Tabs: **Purchase Orders · Invoices · Payments**
- Sticky header, sticky first column, right-aligned numerics, zebra off, hairline rows
- Column chooser, density toggle (comfortable / compact), CSV / XLSX export
- Row click opens a **right-side drawer** (not a page change) with full document, timeline, attachments and audit trail

**PO table columns:** PO # · Date · Vendor · Status · Expected · Amount · Received % · Invoiced % · Paid % · Match

### 5.10 States (every widget must define these)

| State | Treatment |
|-------|-----------|
| Loading | Skeleton blocks matching the final layout (no spinners on cards) |
| Empty | Illustration-free message plus the next action ("No POs for this vendor in 2026. Create PO") |
| Error | Inline card error with Retry; never blank the whole page |
| Partial data | Banner "Data as of 09 Oct 2026, 14:05 · Refresh" |
| No permission | Card hidden, not disabled (role-based) |

### 5.11 Responsiveness

| Breakpoint | Layout |
|------------|--------|
| ≥ 1280 | Rail + 2-column content |
| 768–1279 | Collapsed icon rail + 1-column content |
| < 768 | Vendor chip + bottom sheet; KPIs scroll horizontally; tables become card lists |

### 5.12 Accessibility (WCAG 2.2 AA)

- Contrast ≥ 4.5:1 for text (check lavender-on-lavender combinations)
- Never rely on colour alone: badges carry text, deltas carry arrows
- Charts have a data-table alternative and `aria-label` summaries
- Visible focus ring (`--lavender-700`, 2px offset 2px)
- Hit targets ≥ 40px; `prefers-reduced-motion` respected

---

## 6. Data Analyst Specification

### 6.1 Core entities

```
vendors(id, code, name, ntn, strn, payment_terms_days, status)
purchase_orders(id, po_no, vendor_id, po_date, expected_date, status, currency, total_amount)
po_lines(id, po_id, item_id, qty, unit_price, tax_amount, line_total)
goods_receipts(id, po_id, grn_date, received_qty_total)
vendor_bills(id, bill_no, vendor_id, po_id, bill_date, due_date, total, status, fbr_irn, fbr_status)
payments(id, vendor_id, bill_id, pay_date, amount, method, reference)
sales_invoices(id, customer_id, inv_date, total, status, fbr_irn, fbr_status, fbr_error_code)
dim_date(date, year, fiscal_year, quarter, month, month_name, is_month_end)
```

### 6.2 PO status model

`draft → released → partially_received → received → invoiced → paid` (plus `cancelled`, `closed`)

- **Released** = approved and sent to vendor
- **Late** = `status IN (released, partially_received) AND expected_date < today`
- **3-way match** = |PO qty − GRN qty| = 0 and |PO value − bill value| ≤ tolerance (default 1%)

### 6.3 Metric dictionary (single source of truth)

| Metric | Definition | Notes |
|--------|------------|-------|
| **Gross posted (sales)** | Σ `total` of posted sales invoices in period | Includes tax; show net as sub-metric |
| **Purchases** | Σ `total` of posted vendor bills in period | By `bill_date` |
| **Open PO value** | Σ `po.total − billed` where status in (released, partially_received, received) | |
| **Payable (outstanding)** | Σ `bill.total − Σ payments` | As of today |
| **Overdue** | Payable where `due_date < today` | |
| **Days payable outstanding (DPO)** | `Avg payable ÷ Purchases × days` | Show on vendor summary |
| **Fiscalization rate** | `fiscalized ÷ posted eligible` | 2 ÷ 5 = 40% |
| **MoM %** | `(this − prev) ÷ prev` | Show "n/a" if prev = 0 |
| **Vendor concentration** | Top-N vendor spend ÷ total spend | Flag if top 1 > 40% |
| **On-time delivery %** | POs received by `expected_date` ÷ POs due | Procurement view |

### 6.4 Monthly series query (pattern)

```sql
-- 12 rows guaranteed via dim_date, even when a month has no documents
SELECT d.month, d.month_name,
       COALESCE(SUM(b.total), 0)    AS purchases,
       COALESCE(SUM(p.amount), 0)   AS payments,
       COUNT(DISTINCT b.id)         AS docs
FROM dim_date d
LEFT JOIN vendor_bills b
       ON date_trunc('month', b.bill_date) = d.date
      AND b.status = 'posted'
      AND (:vendor_id IS NULL OR b.vendor_id = :vendor_id)
LEFT JOIN payments p
       ON date_trunc('month', p.pay_date) = d.date
      AND (:vendor_id IS NULL OR p.vendor_id = :vendor_id)
WHERE d.is_month_start AND d.fiscal_year = :fy
GROUP BY d.month, d.month_name
ORDER BY d.month;
```

### 6.5 Aging query (pattern)

```sql
SELECT CASE
         WHEN due_date >= CURRENT_DATE THEN 'current'
         WHEN CURRENT_DATE - due_date <= 30 THEN '1-30'
         WHEN CURRENT_DATE - due_date <= 60 THEN '31-60'
         WHEN CURRENT_DATE - due_date <= 90 THEN '61-90'
         ELSE '90+' END AS bucket,
       SUM(outstanding) AS amount, COUNT(*) AS bills
FROM v_open_bills
WHERE (:vendor_id IS NULL OR vendor_id = :vendor_id)
GROUP BY 1;
```

### 6.6 API contract (suggested)

| Endpoint | Returns |
|----------|---------|
| `GET /api/finance/vendors?search=&sort=&filter=` | Rail items: id, name, ytd, delta, openPOs, overdueAmount |
| `GET /api/finance/vendors/:id/summary?fy=` | KPI values and deltas |
| `GET /api/finance/vendors/:id/monthly?fy=&type=sales\|purchases` | 12-point series |
| `GET /api/finance/vendors/:id/po-pipeline?fy=` | Stage counts and values, late list |
| `GET /api/finance/vendors/:id/aging` | Bucket totals and rows |
| `GET /api/finance/fbr/summary?period=` | Funnel counts, top errors |
| `POST /api/finance/reports` | `{type, vendorId, period, format:'pdf'}` returns job id |
| `GET /api/finance/reports/:id` | Status and download URL |

Use `vendorId = all` for company-level. Responses carry `asOf` timestamp and `currency`.

### 6.7 Performance and data quality

- Pre-aggregate with a **materialized view / nightly rollup** `fact_vendor_month(vendor_id, month, purchases, payments, docs)`, refreshed on posting events
- Rail list: single query with window functions, cached 60 seconds
- Reconciliation checks surfaced as a **Data health** badge (e.g., "2 bills have no PO", "1 payment unallocated")
- All amounts stored as integer minor units or `NUMERIC(18,2)`; never floats
- Exclude draft and cancelled documents from totals, and say so in the footnote

### 6.8 Insight rules (deterministic "Highlights")

| Rule | Trigger | Message |
|------|---------|---------|
| Spend spike | Month > 1.5× trailing 3-month average | "March spend is 62% above average" |
| Concentration | Top vendor > 40% | "Vendor A is 46% of purchases" |
| Late PO | Released PO past expected date | "PO-1042 is 6 days late" |
| Overdue | Any bill past due | "Rs 45,000 overdue to Vendor B" |
| Cash crunch | Due in 14 days > cash balance | "Payables due next 14 days exceed cash" |
| FBR failure | `fbr_status = failed` | "1 invoice failed (code 0300)" |

AI enhancement then *rewrites* these facts into prose; it never invents numbers.

---

## 7. PDF Financial Reports

### 7.1 Report catalogue

| # | Report | Audience | Pages |
|---|--------|----------|-------|
| R1 | **Executive Financial Summary** | Owner, board, investors | 2–3 |
| R2 | **Vendor Statement** | Vendor, accounts | 1–2 |
| R3 | **Purchase Order Register** | Procurement, audit | 2+ |
| R4 | **Payables Aging** | Finance manager | 1–2 |
| R5 | **Monthly Sales & Purchases Analysis** | Management | 2–3 |
| R6 | **FBR Compliance Report** | Tax / compliance | 1–2 |
| R7 | **Annual Vendor Review** | Procurement, owner | 3–4 |

### 7.2 Page specification

| Item | Spec |
|------|------|
| Size | **A4 portrait** (landscape for registers with 8+ columns) |
| Margins | 18mm top / 16mm sides / 20mm bottom |
| Grid | 12 columns, 4mm gutter, 4mm baseline |
| Header (pages 2+) | Logo left; report title and period right; hairline below |
| Footer | Company · "Generated 09 Oct 2026, 14:05 PKT by {user}" · `Page x of y` · report ID |
| Colour mode | Works in colour and **greyscale** (patterns or labels, not colour alone) |
| Fonts | Inter (or Helvetica fallback); embed fonts; numbers use tabular figures |
| Accessibility | Tagged PDF, document title and language set, selectable text, bookmarks per section |

### 7.3 Cover / title block (first page, compact, not a full cover page)

```
[Logo]                                         Financial Summary
                                               FY 2026 · Jan–Oct
Company legal name                             Prepared for: Management
NTN · STRN · Address                           Generated: 09 Oct 2026
──────────────────────────────────────────────────────────────────
```

Use a full cover page only for R7 (annual review) and investor packs.

### 7.4 R1 Executive Summary layout (page 1)

1. **Headline strip:** 4 KPI tiles (Sales, Purchases, Net position, Outstanding payables), each with a delta vs prior period
2. **Key messages (3 bullets, 1 line each):** generated from Section 6.8 rules
3. **Monthly trend chart:** bars plus payments line, full width, 55mm tall
4. **Two-column row:** Top 5 vendors (horizontal bars) · Payables aging (stacked bar)
5. **Footnotes:** basis of preparation (posted documents only, tax-inclusive, currency PKR), data as-of time

**Page 2:** PO pipeline table, FBR compliance summary, exceptions list (overdue, late POs, failed invoices).

### 7.5 R2 Vendor Statement layout

```
Vendor: ABC Traders (V-0012)   NTN: 1234567-8       Statement period: 01 Jan – 09 Oct 2026
────────────────────────────────────────────────────────────────────────────────────────
Date        Document        Reference     Debit      Credit      Balance
01 Jan      Opening balance                                       120,000
14 Jan      Bill  B-1001    PO-0450                  85,000       205,000
20 Jan      Payment PV-220  Cheque 4411   100,000                 105,000
...
────────────────────────────────────────────────────────────────────────────────────────
                                           Closing balance        Rs 80,000

Aging:  Current 40,000 | 1–30: 25,000 | 31–60: 15,000 | 61–90: 0 | 90+: 0
Remit to / bank details · Signature block (optional)
```

### 7.6 Table standards

- Header row: ink text on `lavender-100`, 9pt semibold, uppercase optional
- Body: 9pt, hairline `#E6E3DD` row dividers, **no vertical lines**
- Numbers right-aligned, tabular figures; negative in parentheses
- Totals row: top border 1pt ink, semibold; grand total has a lavender-100 fill
- Repeat header on every page; never split a row across pages
- Status uses text badges with colour (`PAID`, `OVERDUE`) so greyscale still works
- Zero values show `–`, unknown values show `n/a`

### 7.7 Chart standards for PDF

| Chart | Use | Rules |
|-------|-----|-------|
| Vertical bars | Monthly trend | 12 months, labels `Jan…Dec`, gridlines light, start axis at 0 |
| Line | Payments or cumulative | Max 2 lines, direct labels instead of a legend where possible |
| Horizontal bars | Top vendors | Sorted descending, value labels at bar ends |
| Stacked bar | Aging / FBR status | Fixed semantic colours, segment values labelled if wide enough |
| **Avoid** | 3D, pie with more than 4 slices, dual-axis, gradients | |

Charts rendered as **vector** (SVG to PDF) or at 300 dpi. Colour pairs checked for greyscale distinction.

### 7.8 Tone and content rules

- Plain English; define abbreviations on first use (DPO, IRN, GRN)
- Every page answers "so what?": a one-line takeaway under each chart title
- Always print **period, basis, currency, as-of time**
- Include **Basis of preparation** and **Disclaimer** ("Management information, not audited. Not legal or tax advice.") in a small footer block, not at the top

### 7.9 Implementation notes (matches your existing stack)

| Option | When | Notes |
|--------|------|-------|
| **ReportLab (Python)** | Server-side batch, scheduled reports | Platypus `SimpleDocTemplate`, `Table` with `repeatRows=1`, custom `PageTemplate` for header/footer, `NumberedCanvas` for "Page x of y", register Inter TTF |
| **HTML → PDF (Playwright / WeasyPrint)** | When you want the web and PDF to share CSS | Use `@page { size: A4; margin: 18mm 16mm 20mm }`, `break-inside: avoid` on rows and cards, a print stylesheet that hides rail and buttons |
| **Charts** | Both | Render with Matplotlib (ReportLab) or the same chart lib server-side; use the palette in Section 4 |

**Recommended:** HTML to PDF with a dedicated `/reports/print/:type` route, because it guarantees the web dashboard and PDF match visually. Use ReportLab for high-volume, simple documents (vendor statements).

**Report job flow:** `POST /reports` → queue → render → store in object storage → notify user → download link (expires 7 days) → entry in **Report history** (who, when, parameters, checksum).

### 7.10 Report QA checklist

- [ ] Totals on PDF = totals on dashboard for the same filters (automated test)
- [ ] Opening plus movements = closing balance on statements
- [ ] Fonts embedded, text selectable, file under 2MB for typical report
- [ ] Greyscale print remains readable
- [ ] Long vendor names truncate with ellipsis, never overlap
- [ ] 0-row, 1-row, and 500-row cases render correctly
- [ ] Urdu or non-Latin vendor names render if used (check font fallback)

---

## 8. Interaction Details

| Interaction | Behaviour |
|-------------|-----------|
| Select vendor | Rail highlights; content cross-fades (150ms); URL updates; scroll position of the detail resets |
| Change fiscal year | All widgets refetch; rail metrics update |
| Click chart bar | Filters the table; chip shows the active filter; `Esc` clears |
| Generate report | Modal: choose report, vendor (default = current selection), period, include charts; shows a preview of parameters; progress toast then download |
| Export table | Respects current filters and visible columns |
| Keyboard shortcuts | `/` search vendors, `g v` vendors, `g r` reports, `?` shortcut help |
| Motion | 150–200ms ease-out; none under `prefers-reduced-motion` |

---

## 9. Component Inventory (build list)

| Component | Notes |
|-----------|-------|
| `VendorRail`, `VendorRailItem` | Virtualised list, search, chips |
| `KpiCard` | variants: `lime`, `lavender`, `white`, `ink`; delta slot; click handler |
| `MonthlyTrendChart` | Bars plus line, compare overlay, click-to-filter |
| `PoPipeline` | Segmented funnel with counts and value |
| `AgingBar` | Stacked horizontal bar with table |
| `FbrFunnel` | 4 segments plus top-errors list |
| `ActionQueue`, `ActionRow` | Severity icon, count, message, CTA |
| `StatusBadge` | Semantic variants (Section 4.2) |
| `DataTable` | Sticky header and column, column chooser, density |
| `DetailDrawer` | Document view, timeline, audit trail |
| `ReportDialog`, `ReportHistory` | Job status, download, re-run |
| `DeltaChip` | Arrow, value, tooltip with the comparison basis |

---

## 10. CSS Extension (add to `erp-theme.css`)

```css
:root{
  --st-ok:#1F4D3A; --st-info:#B8A4F4; --st-warn:#E8B04B;
  --st-bad:#D64545; --st-mute:#BDBDBD;
  --rail-w:280px; --rail-w-collapsed:72px;
}
.fin-layout{display:grid;grid-template-columns:var(--rail-w) 1fr;gap:24px;align-items:start}
.vendor-rail{position:sticky;top:16px;max-height:calc(100vh - 32px);overflow:auto;
  background:var(--surface-1);border:1px solid var(--border);border-radius:20px;padding:12px}
.vendor-item{display:grid;grid-template-columns:40px 1fr auto;gap:12px;align-items:center;
  padding:10px 12px;border-radius:14px;cursor:pointer;position:relative}
.vendor-item:hover{background:#F7F5FF}
.vendor-item[aria-selected="true"]{background:var(--lavender-100);font-weight:600}
.vendor-item[aria-selected="true"]::before{content:"";position:absolute;left:0;top:10px;bottom:10px;
  width:3px;border-radius:3px;background:var(--lavender-700)}
.num{font-variant-numeric:tabular-nums;text-align:right}
.badge{display:inline-flex;gap:6px;align-items:center;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600}
.badge--ok{background:#DDEFE6;color:var(--st-ok)}
.badge--info{background:var(--lavender-100);color:var(--lavender-700)}
.badge--warn{background:#FBEFD5;color:#8A5A00}
.badge--bad{background:#FBE1E1;color:#A32727}
.badge--mute{background:#EEE;color:#555}
@media (max-width:1279px){.fin-layout{grid-template-columns:var(--rail-w-collapsed) 1fr}}
@media (max-width:767px){.fin-layout{grid-template-columns:1fr}.vendor-rail{display:none}}
@media print{.vendor-rail,.topbar,.fab,button{display:none!important}.fin-layout{display:block}
  .card{break-inside:avoid;box-shadow:none}}
```

---

## 11. Implementation Roadmap

| Phase | Deliverable | Effort |
|-------|-------------|--------|
| **1: Foundations** | Tokens, `StatusBadge`, `KpiCard`, `DataTable`, metric dictionary, `fact_vendor_month` rollup | 3–4 days |
| **2: Vendor workspace** | Vendor rail, vendor summary API, KPI row, monthly trend, URL state | 4–5 days |
| **3: PO and payments** | PO pipeline, aging, payments table, detail drawer | 4–5 days |
| **4: FBR and actions** | FBR funnel, top errors, action queue, deterministic insights | 2–3 days |
| **5: PDF reports** | R1, R2, R4 first; report dialog, job queue, history | 5–6 days |
| **6: Polish** | States, a11y audit, responsive pass, performance, QA checklist | 3 days |

---

## 12. Acceptance Criteria

1. Selecting any vendor updates **all** widgets in under 800ms (p95) with cached rollups.
2. The monthly chart always shows 12 months and matches the PDF for the same filters.
3. A user can answer within 10 seconds: "Which POs are released but not received, and what do we owe this vendor?"
4. Red is used only for failed or overdue states.
5. PDFs are legible in greyscale and pass a tagged-PDF accessibility check.
6. All dashboard totals reconcile with the ledger (automated nightly check).
7. Every KPI and chart has a defined empty, loading, and error state.

---

## 13. Open Questions (decide before build)

1. Fiscal year: Jan–Dec or Jul–Jun?
2. Number grouping: international (`1,234,567`) or lakh/crore (`12,34,567`)?
3. Is the same dashboard used for **customers** (sales side)? If yes, reuse the rail as "Parties" with a Customers/Vendors switch.
4. Should payments support partial allocation across multiple bills? (Affects the statement and aging logic.)
5. Report delivery: download only, or scheduled email to vendors and management?
6. Multi-company or multi-branch filter required?
