# Receivables & Collections: Feature Design and Cursor Build Prompt

> **How to use:** Put this file in the root of your ERP repo (or `/docs`), open Cursor, and tell it:
> *"Read ERP-RECEIVABLES-COLLECTIONS-CURSOR-PROMPT.md fully. Do Phase 0 first and report back before writing any feature code."*

---

## 0. Role and Ground Rules for Cursor

You are a senior full-stack engineer and UI/UX designer extending an **existing, running ERP**. Do not rebuild anything that already exists.

1. **Inspect first.** Before writing code, read the codebase and report: framework and language, router, state management, ORM and database, auth and RBAC implementation, how the side menu is registered, how PDFs are currently generated (if at all), and where the existing **WhatsApp** and **Email** sending code lives.
2. **Reuse, never duplicate.** WhatsApp and email sending already exist in the ERP. Call those existing services/functions. Do not add a new provider, SDK, or credentials flow. If their interface is not suitable, wrap them in a thin adapter and say so.
3. **Match the existing UI.** Use the ERP's current theme (`erp-theme.css` tokens: lavender / lime / ink dashboard style) and its existing components (buttons, cards, tables, modals, sidebar items). Do not introduce a new UI library unless none exists for a needed capability (drag and drop, see section 7).
4. **Follow existing conventions** for folder structure, naming, API style, error handling, validation, and migrations.
5. **Work in phases** (section 12). Stop after each phase with a short summary of what changed and what to test.
6. **Everything is role-aware and audited.** No endpoint without a permission check. Every status change, send, import, and payment confirmation writes an audit record.

---

## 1. Problem Statement

We have a large amount of **money still owed to us** by companies and individuals (employees/contacts) we have worked for. This data exists as a spreadsheet/dataset. We need to:

1. Load that data into the ERP (CSV upload or manual spreadsheet-style entry).
2. See the whole pending-cash list, colour-coded by payment state.
3. Generate a **PDF invoice per row** (or one consolidated invoice per company) with selectable invoice structures.
4. **Send it by WhatsApp or Email** to the right company/person using the ERP's existing channels.
5. Track the receivable until payment is received, then **confirm payment** via checkbox or a Jira-style drag-and-drop board.

---

## 2. Feature Name and Navigation

**Main module name:** **Receivables & Collections**
(Menu label: *Collections*. Icon: wallet or banknote-arrow-down.)

Add as a new top-level item in the side menu, visible to **Super Admin, Admin, and Staff** (with different capabilities, section 3).

### Sub-features (side menu children)

| # | Sub-feature | Route (adapt to existing pattern) | Purpose |
|---|---|---|---|
| 1 | **Overview** | `/collections` | KPIs, ageing, top debtors, recent activity |
| 2 | **Pending Cash List** | `/collections/receivables` | Master table of all receivables, colour-coded, filters, bulk actions |
| 3 | **Collection Board** | `/collections/board` | Jira-style Kanban for moving receivables through stages |
| 4 | **Bulk Import** | `/collections/import` | CSV upload and manual spreadsheet-style grid entry |
| 5 | **Invoice Templates** | `/collections/templates` | Manage invoice structures (layouts) |
| 6 | **Invoices & Dispatch** | `/collections/invoices` | All generated invoices, PDF preview, send history, retries |
| 7 | **Payments** | `/collections/payments` | Confirmed payments log and reconciliation |
| 8 | **Settings** | `/collections/settings` | Numbering, due-date rules, message templates, role rules |

---

## 3. Roles and Permissions

| Capability | Super Admin | Admin | Staff |
|---|---|---|---|
| View all receivables (all companies/branches/tenants) | Yes | Own company/tenant | Only assigned or own-branch |
| Create / edit / delete receivable | Yes | Yes | Create and edit own; no delete |
| Bulk import | Yes | Yes | Configurable (default: manual entry only) |
| Create / edit invoice templates | Yes (global and per-company) | Per-company | No (can only select) |
| Generate PDF invoice | Yes | Yes | Yes |
| Send via WhatsApp / Email | Yes | Yes | Yes |
| Move cards on board up to *Sent / Under Process* | Yes | Yes | Yes |
| **Confirm payment (move to Paid)** | Yes | Yes | **Configurable:** direct, or "request confirmation" which an Admin approves |
| Move card backwards / reopen paid | Yes | Yes | No |
| Write off / mark disputed | Yes | Yes | No |
| Settings, numbering, role rules | Yes | Limited | No |
| View audit log | Yes | Yes (own scope) | No |

Implement via the **existing RBAC system**. Add permission keys such as `collections.view`, `collections.manage`, `collections.import`, `collections.invoice.generate`, `collections.invoice.send`, `collections.payment.confirm`, `collections.templates.manage`, `collections.settings`, `collections.writeoff`.

---

## 4. Status Model and Colour System

One source of truth for statuses (enum plus a config map used by the table, board, badges, charts, and PDFs).

| Status key | Label | Colour (use ERP tokens; hex is a fallback) | Meaning |
|---|---|---|---|
| `pending` | Pending | Amber `#F5A524` | Owed, no invoice yet |
| `invoiced` | Invoice Ready | Blue `#3B82F6` | PDF generated, not sent |
| `sent` | Sent | Lavender/indigo `#7C6CF0` | Delivered via WhatsApp/Email, awaiting response |
| `in_process` | Under Process | Orange `#FB923C` | Client acknowledged, partial payment, or payment processing |
| `paid` | Paid | Green/lime `#22C55E` | Payment confirmed in full |
| `disputed` | Disputed | Grey-violet `#8B8FA3` | Client disputes the amount; needs review |
| `written_off` | Written Off | Slate `#64748B` | Closed as uncollectable |

**Overdue is not a status.** It is a computed flag (`due_date < today` and status not in `paid`, `written_off`). Show it as a **red** badge or red left-border accent **on top of** the status colour, so a card can be "Sent + Overdue".

**Accessibility:** colour is never the only signal. Every badge has a text label and icon. Check contrast in both the table and board.

---

## 5. Data Model

Adapt types to the existing ORM/DB. Add proper indexes (`company_id`, `status`, `due_date`, `party_id`) and soft-delete if the ERP uses it.

### `receivable` (one row per owed amount)
- `id`, `tenant_id` / `company_id` (follow existing multi-tenancy pattern)
- `reference_no` (unique, human readable, e.g. `RCV-2026-000123`)
- `party_type`: `company` | `employee` | `individual`
- `party_id` (FK to existing customers/clients/employees table if present, else nullable) and `party_name` (snapshot)
- `contact_name`, `contact_email`, `contact_phone` (WhatsApp number, E.164)
- `description` (work/service performed), `project_ref`, `work_period_from`, `work_period_to`
- `currency` (default PKR), `amount_total`, `amount_paid` (default 0), `amount_outstanding` (computed)
- `tax_amount`, `tax_rate` (optional; see open question on FBR)
- `work_date`, `due_date`
- `status` (enum above), `board_position` (integer, for stable ordering within a column)
- `assigned_to` (user id), `created_by`, `source` (`manual` | `csv` | `api`), `import_batch_id`
- `notes`, `tags[]`
- timestamps

### `invoice`
- `id`, `invoice_no` (sequential per series, see Settings), `receivable_id` (nullable if consolidated), `template_id`
- `type`: `standard` | `payment_request` | `statement` | `reminder` | `proforma`
- `issue_date`, `due_date`, `currency`, `subtotal`, `tax`, `total`
- `pdf_path` / storage key, `pdf_hash`, `version`
- `status`: `draft` | `final` | `void`

### `invoice_line` (for consolidated invoices)
- `invoice_id`, `receivable_id`, `description`, `qty`, `rate`, `amount`

### `invoice_template`
- `id`, `name`, `type`, `scope` (`global` | `company`), `company_id`
- `layout_config` JSON (logo, colours, header/footer, visible columns, bank details block, terms text, signature block, language/RTL flag)
- `is_default`, `is_active`

### `dispatch_log`
- `id`, `invoice_id`, `receivable_id`, `channel` (`whatsapp` | `email`), `recipient`, `message_snapshot`
- `status` (`queued` | `sent` | `delivered` | `failed`), `provider_response`, `error`, `sent_by`, `sent_at`, `retry_of`

### `receivable_payment`
- `id`, `receivable_id`, `amount`, `paid_on`, `method` (`bank_transfer` | `cash` | `cheque` | `online` | `other`), `reference` (txn/cheque no), `attachment` (proof), `confirmed_by`, `confirmed_at`, `approval_status` (`approved` | `pending_approval` | `rejected`)

### `receivable_status_history`
- `receivable_id`, `from_status`, `to_status`, `changed_by`, `changed_at`, `reason`, `via` (`board` | `checkbox` | `api` | `system`)

### `import_batch`
- `id`, `file_name`, `uploaded_by`, `total_rows`, `valid_rows`, `error_rows`, `status`, `error_report_path`, `created_at`

---

## 6. Screen-by-Screen Design

All screens follow the ERP's lavender / lime / ink theme. Cards with generous radius and soft shadows, ink-coloured primary text, lime for primary actions or positive accents, lavender for active/selected states.

### 6.1 Overview (`/collections`)
- **KPI cards (top row):** Total Outstanding, Overdue Amount, Invoices Sent (this month), Collected (this month), Average Days to Collect.
- **Ageing chart:** stacked bar, buckets Current / 1-30 / 31-60 / 61-90 / 90+ days.
- **Status distribution:** donut using the status colours.
- **Top 10 debtors:** list with amount, oldest due date, quick "Send reminder" action.
- **Recent activity feed:** sent, paid, imported, status changes.
- Scope respects role (Super Admin sees everything, with a tenant/company filter).

### 6.2 Pending Cash List (`/collections/receivables`)
A dense, professional data table (this is the main working screen).

- **Columns:** checkbox, Ref, Party (with company/person icon), Description, Amount, Paid, Outstanding, Due date (red if overdue, with "X days overdue"), Status badge, Invoice (icon showing none/draft/sent), Last sent (channel icon plus time), Assigned to, Actions menu.
- **Row colour cue:** a 4px left border in the status colour, plus a subtle row tint on hover. Overdue rows add a small red dot.
- **Toolbar:** search, filters (status multi-select, overdue only, party type, company, assigned to, date range, amount range), saved views, column visibility, export CSV/XLSX, **Add receivable**, **Import**.
- **Sticky summary bar:** totals for the current filtered set (count, total, outstanding).
- **Row click:** opens a right-side **detail drawer** with the full record, timeline (status history and dispatch log), invoice list, payments, and actions.
- **Row actions:** Generate invoice, Preview PDF, Send WhatsApp, Send Email, Record payment, Mark paid, Mark disputed, Edit, Delete (role-gated).
- **Bulk actions (when rows are checked):** Generate invoices, Send via WhatsApp, Send via Email, Mark as Paid (opens one confirmation modal), Assign to, Change status (validated), Export.
- Pagination or virtualised scrolling for 10k+ rows. Server-side filter, sort, and pagination.

### 6.3 Collection Board (`/collections/board`), Jira-style
See section 7 for the full behaviour spec.

### 6.4 Bulk Import (`/collections/import`)
Two tabs: **CSV Upload** and **Spreadsheet Entry**.

**CSV Upload flow (stepper):**
1. **Upload:** drag a `.csv` / `.xlsx` file. Provide a **downloadable sample template** with the exact headers.
2. **Map columns:** auto-detect headers, let the user map to fields (remember mapping per user). Required: party name, amount, description or work date. Optional: contact email/phone, due date, project ref, tax, notes, status.
3. **Validate and preview:** table showing every row with inline error/warning badges (missing amount, bad phone format, invalid date, duplicate of existing `reference_no` or same party+amount+date). Allow fixing cells inline. Show counts: valid, warnings, errors.
4. **Confirm:** choose handling for duplicates (skip / update / import anyway) and default status. Import runs as a background job with progress.
5. **Result:** summary, link to the new batch filtered in the list, **downloadable error report** for rejected rows. Support rollback/undo of a batch (soft-delete rows by `import_batch_id`) while none have been invoiced.

**Spreadsheet Entry tab (Excel-like grid):**
- Editable grid with keyboard navigation (arrows, Tab, Enter), copy/paste from Excel/Google Sheets, fill-down, add/delete rows, per-cell validation, and frozen header.
- Party column has autocomplete from existing companies/employees (auto-fills contact details); free text creates a new party.
- "Save all" validates the full grid, then inserts. Draft grids persist locally so nothing is lost on refresh.
- Use a proven grid library already in the project if there is one; otherwise propose one (e.g. AG Grid Community, Handsontable licence permitting, or TanStack Table with editable cells) and explain the choice before installing.

### 6.5 Invoice Templates (`/collections/templates`)
Different invoice structures are a core requirement. Ship these **system templates**:

1. **Standard Invoice:** classic itemised invoice (one receivable = one invoice).
2. **Payment Request / Pay-Now:** compact, large amount and bank/payment details, short text. Best for WhatsApp.
3. **Consolidated Statement:** one invoice per company listing many receivables as line items with subtotal, tax, and total.
4. **Reminder / Overdue Notice:** references the original invoice, shows days overdue, firm but polite wording, optional late-fee line.
5. **Proforma / Quotation-style:** for work not yet formally billed.
6. **Employee / Individual Claim:** simplified layout for non-company parties.

**Template editor (admin):** live preview beside a settings panel: logo upload, brand colour (defaults from ERP theme), header and footer text, bank account block, terms and conditions, show/hide columns and tax, signature/stamp image, language (English / Urdu RTL), paper size (A4). Duplicate, activate/deactivate, set default per company. Super Admin can publish global templates; Admin can override per company.

### 6.6 Invoices & Dispatch (`/collections/invoices`)
- Table of all invoices: No, Party, Type, Total, Status (draft/final/void), Issue date, Sent via, Delivery status.
- Actions: Preview PDF (modal viewer), Download, Regenerate (creates new version, keeps old), Void, Send/Resend (WhatsApp or Email), Copy secure link (optional).
- **Send dialog:** choose channel(s), recipient prefilled from contact (editable), message template with placeholders (`{{party_name}}`, `{{amount}}`, `{{invoice_no}}`, `{{due_date}}`, `{{company_name}}`), live preview, attach PDF. Bulk send shows a per-row result summary.
- **Dispatch log** with status, error messages, and one-click retry for failures.

### 6.7 Payments (`/collections/payments`)
- Log of confirmed payments (date, party, receivable, amount, method, reference, confirmed by).
- Pending approvals tab (for Staff-requested confirmations; Admin approves or rejects with reason).
- Supports **partial payments:** outstanding reduces, status becomes `in_process` until fully paid.
- Export for accounting.

### 6.8 Settings (`/collections/settings`)
- Invoice numbering series (prefix, next number, year reset, per-company).
- Default due-date rule (e.g. issue date + N days).
- Default WhatsApp and email message templates per invoice type.
- Role rules: can Staff confirm payments directly? Can Staff import? Require reason on backward moves?
- Optional automatic reminders (off by default): send reminder X days before and Y days after due date, using existing channels, with a daily cap.

---

## 7. Collection Board: Jira-Style Spec

**Columns (left to right):** `Pending` → `Invoice Ready` → `Sent` → `Under Process` → `Paid`
(`Disputed` and `Written Off` appear in a collapsible "Closed / Exceptions" lane at the far right or bottom.)

**Column header:** status colour dot, name, card count, **total amount** in the column, and a WIP-style "+" to add.

**Card content:** party name (bold), reference, amount (outstanding), due date with overdue chip, channel icons (WhatsApp/Email sent), assignee avatar, small tags. Left border in status colour; red accent if overdue.

**Interactions:**
- **Drag and drop** cards between columns and reorder within a column, with smooth animation, a drop-zone highlight, a placeholder where the card will land, and keyboard-accessible dragging (space to lift, arrows to move, space to drop).
- Use **dnd-kit** (preferred) or the library already in the project. Do not use `react-beautiful-dnd` (deprecated). If the stack is not React, choose the equivalent well-maintained library and state why.
- **Optimistic update** with rollback and toast if the server rejects the move.
- **Transition rules (enforced on the server, not just the UI):**
  - Moving to `Invoice Ready` with no invoice: open the "Generate invoice" modal (choose template). Cancelling returns the card.
  - Moving to `Sent` with no dispatch: open the "Send" dialog (channel, message). Allow "Mark as sent manually" for off-system sends.
  - Moving to `Under Process`: optional note or partial-amount entry.
  - **Moving to `Paid`: always opens the "Confirm payment" modal** (amount received, date, method, reference, optional proof upload). Amount below outstanding results in a partial payment and the card stays in `Under Process`, with a toast explaining why.
  - Backward moves and leaving `Paid` need Admin/Super Admin and a mandatory reason.
  - Staff moving to `Paid` follows the Settings rule (direct or request approval; pending-approval cards show a "Awaiting approval" badge and a lock icon).
- **Filters on top:** search, company, assignee, overdue only, date range, amount range, "my cards".
- **Swimlane option:** group by company or assignee.
- **Quick card menu:** open drawer, generate invoice, send, record payment.
- Cards load per column with infinite scroll; the board must stay responsive with 1,000+ cards.

### Checkbox alternative (required alongside drag and drop)
In the Pending Cash List (and optionally on board cards), users can tick one or many rows and click **Mark as Paid**. This opens **the same** Confirm Payment modal (bulk variant: one date/method/reference applied to all, with per-row amount editable). Both paths call the **same backend endpoint and the same validation**, so results and audit entries are identical. Add a "via" field in history (`board` or `checkbox`).

---

## 8. PDF Invoice Generation

- Generate **server-side** using whatever the ERP already uses for PDFs. If nothing exists, propose a approach (e.g. Puppeteer/Playwright HTML-to-PDF or a PDF library) and justify it. HTML/CSS templates driven by `invoice_template.layout_config` are preferred so the editor preview matches the PDF.
- Contents: company letterhead and logo, invoice number, issue and due dates, bill-to block, line items, subtotal, tax, total, amount in words, bank/payment details, terms, optional QR code (payment link or invoice verify), footer, page numbers.
- Support **PKR formatting**, Urdu/RTL text where enabled, and correct Unicode fonts.
- Store PDFs in the ERP's existing file storage; save hash and version. Regenerating makes a new version; never overwrite a sent PDF.
- **Bulk generate:** background job with progress; per-row success/failure.
- Preview in-app (modal with PDF viewer) before sending.

---

## 9. Sending via WhatsApp and Email (reuse existing code)

- Locate the existing WhatsApp and email modules and call them through a small `CollectionsDispatchService` that handles: recipient resolution, template placeholder rendering, attaching the PDF (or sending a secure link if attachments are unsupported), logging to `dispatch_log`, error capture, and retry.
- Validate phone numbers (E.164, Pakistan default `+92`) and email format before sending; block with a clear message if contact data is missing, and offer inline edit.
- Rate-limit bulk sends and send via a queue so the UI is never blocked. Show progress and a final result summary.
- On successful send, status auto-advances `invoiced` → `sent` (unless it was already further along). Failures never change status.
- Never log secrets; store only the message snapshot and provider response.

---

## 10. API Outline (adapt to existing style)

```
GET    /api/collections/overview
GET    /api/collections/receivables            ?status&overdue&company&assignee&q&from&to&page&sort
POST   /api/collections/receivables
GET    /api/collections/receivables/:id
PATCH  /api/collections/receivables/:id
DELETE /api/collections/receivables/:id
POST   /api/collections/receivables/:id/transition      { to, reason?, payment?, invoiceId?, dispatch? }
POST   /api/collections/receivables/bulk-transition     { ids[], to, payment?, reason? }
PATCH  /api/collections/board/reorder                   { id, status, position }

POST   /api/collections/import/parse        (upload, return headers and sample)
POST   /api/collections/import/validate     (mapping, return per-row results)
POST   /api/collections/import/commit       (background job)
GET    /api/collections/import/:batchId
POST   /api/collections/import/:batchId/rollback
GET    /api/collections/import/template.csv

GET/POST/PATCH /api/collections/templates
POST   /api/collections/invoices/generate   { receivableIds[], templateId, consolidated? }
GET    /api/collections/invoices
GET    /api/collections/invoices/:id/pdf
POST   /api/collections/invoices/:id/void
POST   /api/collections/invoices/send       { invoiceIds[], channels[], messageTemplateId?, overrides? }
POST   /api/collections/dispatch/:id/retry

GET    /api/collections/payments
POST   /api/collections/payments            (record payment)
POST   /api/collections/payments/:id/approve | reject

GET/PUT /api/collections/settings
```

All write endpoints: validate input, check permission and tenant scope, run in a transaction, write audit and history rows, and return the updated entity.

---

## 11. Non-Functional Requirements

- **Performance:** server-side pagination; list loads under 1s for 10k rows; board columns paginated.
- **Security:** RBAC on every route, tenant isolation, signed/expiring links for PDFs, file type and size validation on upload (CSV/XLSX max e.g. 10 MB), CSV-injection protection on export (prefix `=`, `+`, `-`, `@`).
- **Integrity:** money stored as integers (paisa) or decimal, never float. Idempotent import commit and send endpoints (no duplicate invoices or messages on double click).
- **Audit:** immutable history for status changes, sends, payments, imports, deletes.
- **UX:** loading skeletons, empty states with a clear next action, confirmation for destructive actions, toasts for results, responsive down to tablet, full keyboard support on board and grid.
- **i18n-ready:** strings externalised if the ERP already does this.
- **Testing:** unit tests for transition rules, import validation, numbering, and payment math; integration tests for the transition and send endpoints; a basic E2E for "import → invoice → send → mark paid".

---

## 12. Build Phases (stop and report after each)

**Phase 0: Discovery.** Report stack, RBAC, menu registration, PDF approach, existing WhatsApp/email services, file storage, and existing table/modal/drawer components. List any conflicts with this spec and ask the questions in section 13 that remain unanswered.

**Phase 1: Foundation.** Migrations/models, status config, permissions, side-menu entry with all sub-routes (stub pages), shared status badge component, audit and history plumbing.

**Phase 2: Pending Cash List and manual entry.** CRUD, table, filters, detail drawer, summary bar, spreadsheet-style manual entry.

**Phase 3: Bulk CSV import.** Full stepper flow, validation, background commit, error report, rollback.

**Phase 4: Templates and PDF.** System templates, template editor with live preview, single and bulk PDF generation, preview modal, invoice numbering.

**Phase 5: Dispatch.** Dispatch service wrapping existing WhatsApp/email, send dialog, bulk send, dispatch log, retry, auto status advance.

**Phase 6: Board and payments.** Kanban with drag and drop, transition rules, Confirm Payment modal, checkbox bulk mark-paid, partial payments, Staff approval flow, Payments page.

**Phase 7: Overview, Settings, polish.** Dashboard KPIs/charts, settings, optional reminders, empty/loading/error states, accessibility pass, tests, short user guide.

---

## 13. Open Questions (answer these, or confirm the stated defaults)

1. **Tax / FBR:** Do these invoices need tax and FBR Digital Invoicing submission, or are they plain payment-request invoices? *Default: plain invoices with optional tax line, no FBR submission.*
2. **Multi-tenancy:** Is the ERP multi-company (Super Admin sees many companies), or one company with many branches/users? *Default: multi-company with company-scoped Admins.*
3. **Who are the parties?** Are the companies/employees already in an existing customers/clients/employees table, or only in the dataset? *Default: link to existing table when it matches, otherwise create a lightweight party record.*
4. **Dataset columns:** What columns does your current dataset have? (Paste the header row.) The CSV template and mapping will be built around it.
5. **Staff payment confirmation:** Can Staff mark payments as received directly, or should an Admin approve? *Default: Staff requests, Admin approves.*
6. **Partial payments:** Do clients pay in instalments? *Default: yes, supported.*
7. **Invoice per row vs consolidated:** Is one invoice per company (many rows) common, or always one per row? *Default: both supported.*
8. **Currency:** PKR only, or also USD or others? *Default: PKR with currency field.*
9. **WhatsApp specifics:** Does the existing WhatsApp integration support sending PDF attachments (document messages), or only text/links? *Cursor will check in Phase 0.*
10. **Language:** Do invoices need Urdu or bilingual layouts? *Default: English, Urdu/RTL optional in templates.*
11. **Automatic reminders:** Do you want scheduled overdue reminders, or manual only? *Default: manual only, automation optional in Settings.*
12. **Existing invoices:** Is there already an invoice module or numbering in the ERP that these should share a series with? *Cursor will check in Phase 0.*

---

## 14. Definition of Done

- A user with the right role can import a CSV, see every row in the colour-coded Pending Cash List, generate a PDF with a chosen template, send it by WhatsApp or Email through the existing services, and confirm payment through **either** the checkbox flow **or** drag and drop on the board.
- Status, history, dispatch log, and payments stay consistent regardless of which path was used.
- Super Admin, Admin, and Staff each see and can do exactly what section 3 defines.
- No duplicate WhatsApp/email code was introduced; the UI matches the existing ERP theme.
- Tests pass and a short usage guide is added to the repo docs.
