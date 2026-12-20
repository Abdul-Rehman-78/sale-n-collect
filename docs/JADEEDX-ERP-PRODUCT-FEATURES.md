# Amekit Sales and Collect — product feature inventory

**Audience:** market research, positioning, and competitive comparison.  
**Product:** Amekit Sales and Collect, a multi-tenant web ERP for Pakistani SMEs.  
**Operator:** Jadeedx (PVT) Limited. Support: support@erp.salesandcollect.com.  
**As of:** 21 October 2026.  
**Scope:** features that exist in the current product. Older draft specs (including subscription tiers and a separate “AI Studio”) are not the source of truth.

Use the maturity labels below when comparing Amekit Sales and Collect with other ERPs. A screen in the sidebar is not the same as a finished module.

| Label | Meaning |
| --- | --- |
| **Live** | Usable end to end in the company workspace. |
| **Live, lighter editor** | Create, edit, post, and print work, on an older shared document form. |
| **Ops-only** | Available to the platform operator (superadmin), not to a normal company user. |
| **Listed, not shipping** | Visible in navigation with a “Launching soon” banner. Do not sell these as current features. |
| **Out of scope** | Not in the product. |

Currency is **PKR**. Numbers use Western digits (0–9) in every language. The product is **Pakistan / FBR Digital Invoicing** only. There is no multi-country tax engine.

Public marketing price on the website is **Rs 49,999 per user, billed annually**. The app itself does not run subscription billing or lock features behind plans. A company sees every module the platform has switched on for that company.

---

## 1. What the product is

Amekit Sales and Collect is a browser ERP whose core job is **FBR-compliant sales tax invoicing**, wrapped in day-to-day commercial operations: sales documents, purchases, catalog and stock movement, collections follow-up, payroll, and analytics.

A sale invoice is drafted, reviewed, posted, then **validated and submitted to PRAL** (the FBR Digital Invoicing gateway). A successful submission stores the FBR invoice number and QR, and the printed tax invoice can show them. Failure is visible on the invoice, on the home dashboard, and in Insights, with the PRAL response kept as an audit trail.

The same tenant can also run purchase documents, a product catalog, stock movements, a receivables chase module that is separate from FBR invoices, and a small payroll. Accounting postings are created in the background when tax invoices post. The general journal, cash book, fixed assets, and the classic report pack are still placeholders.

**Delivery**

- Web app (desktop and phone browsers). Layout is responsive; there is no native iOS or Android app.
- Installable **PWA** on supported browsers (Chrome/Android one-tap where the browser allows it; iOS uses Share → Add to Home Screen). Offline use is a cached shell, not a full offline ERP. FBR submit is blocked when the device is offline.
- Hosted as a multi-tenant SaaS. Each company is a tenant. Data is scoped to that company.
- Light theme by default, with a dark mode toggle.

**Languages**

| Locale | Script | Layout |
| --- | --- | --- |
| English | Latin | LTR. This is the complete UI. |
| Roman Urdu | Latin | LTR, same layout as English. |
| اردو | Arabic script (Noto Naskh Arabic) | RTL, with the sidebar on the right. |

The public marketing site is trilingual. Inside the ERP, English is complete. Roman Urdu and اردو cover the shell and a large part of sales, purchases, and shared screens. **Add Inventory** and **Collections** stay in English. Login, signup, and legal pages stay in English and left-to-right.

---

## 2. Who uses it

| Role | What they can do |
| --- | --- |
| **Platform superadmin** | One active platform operator. Creates and configures companies, FBR tokens, module switches, AI providers, email/WhatsApp templates, and approval requests. Can open a company and work inside it (“acting company”). |
| **Company admin** | Full access to the modules enabled for that company. Invites staff, sets print formats, company profile, and financial years. |
| **Company staff** | Only the permissions an admin assigns. Missing permission means no access. Delete is off unless assigned. |

Company users join by **invitation link**, not open signup. The public signup page stays closed. Login is email and password, with show/hide password, forgot-password **6-digit OTP** by email and WhatsApp, and a password-change notice by email (the new password is not emailed).

Optional modules (Insights, Collections, inventory quick entry, store, payroll, and others) can be turned on or off per company by the superadmin. **Sales, purchases, and settings stay on** for every company.

---

## 3. Home dashboard (live)

Route: `/`. Period toggle in the header: **Daily / Weekly / Monthly**.

**Top row**

- Sales (period total)
- Invoice count
- Customer count
- Posted invoices still waiting for FBR

Each of the last three has a small sparkline. A banner leads with pending FBR fiscalization and links to the sale-invoice list. The banner turns red only when there are FBR failures.

**Also on the home screen**

- Sales overview bar chart
- Recent activity
- Second KPI row: purchases, fiscalization rate, average invoice, top customer

Figures follow posted sale invoices and returns, and net posted purchase invoices (purchase orders and goods receipts are not added into “spend”).

---

## 4. Sales (live)

Sales is a core module. Document numbers look like `SI-0024`, `QT-0007`, `SO-0003`, `DC-0012`, `SR-0001`, `NTS-0004`.

### 4.1 Document chain

| Document | Number prefix | Typical next step | Stock on post | FBR |
| --- | --- | --- | --- | --- |
| Quotation | QT | Convert to sale order | No | No |
| Sale order | SO | Convert to delivery challan | No | No |
| Delivery challan | DC | Convert to sale invoice | Stock out | No |
| Sale invoice | SI | Post, then FBR | Stock out | Yes |
| Non-tax sale invoice | NTS | Post, then FBR | Stock out | Yes (tax defaults off) |
| Sale return | SR | Post, then FBR | Stock in | Yes |

Quotation, sale order, and delivery challan use the same invoice-style editor as the sale invoice (lines, totals, party, print) without the FBR row. Sale returns use the older shared document form.

If an earlier document in the chain already moved stock (for example a posted delivery challan), the later sale invoice does not move stock a second time.

### 4.2 Sale invoice (the flagship screen)

**Draft → Review → Post → FBR validate, then post.**

- Customer is required to post. A draft can be saved without one.
- Customers can be added inline, including **NTN, STRN, and address**, which FBR needs. Duplicate customers with the same name + NTN + CNIC + registration type are hidden.
- Header fields include **PO number** and **delivery challan number**.
- Line items: pick a catalog item, type a new description (a SKU is generated), or quick-add a catalog item from the line menu.
- Typed sale-invoice lines can auto-save into the catalog. The Items page can pause that and sync leftovers. Catalog rows are deduped by SKU and name.
- **HS code** per line, with debounced auto-fill from the FBR HS tariff once the item name is at least 3 characters. Manual HS entry still works. Review and Save draft re-check HS against the item name.
- **UOM** short labels (default pcs). FBR unit of measure is mapped for the fiscal payload.
- Quantity stepper, rate, default **18%** tax. **Value ex ST** is quantity × rate.
- Changing **sale type** selects the matching FBR rate and tax percent. **Exempt goods** forces tax to 0.
- Per-line FBR details (sale type, rate, further tax, and related fields) sit in an expander.
- Amounts use thousands separators. For company users, the grand total also shows a compact **amount in words** in PKR (for example “17 lakh 70 thousand 616”).
- Optional per-invoice **print template**.
- **CSV import of lines** on the invoice.
- Notes and discount in one expandable column; totals on the right.
- Items with catalog stock tracking show **left in stock** or **over stock** under quantity while editing. That hint is a preview. Catalog stock quantity is a stored field; real movement is the stock ledger created on post (see Inventory).
- List page: totals for all / posted / fiscalized / FBR failed, filters (status, FBR, date), search, 15/25/50/100 rows, CSV export and a slimmer **line CSV** for reporting.
- Row actions: open, email, and delete when allowed.
- **Delete** is available to company admins (and to staff if granted) for drafts and for posted invoices that are **not** FBR-fiscalized and **not** FBR-pending. Posted delete reverses stock and ledger. Fiscalized invoices stay.

**Print**

- Tax invoice layout: seller and buyer side by side; invoice no, date, PO, challan; line columns for item, HS code, UOM, qty, rate, tax %, sales tax, further tax, total.
- Buyer block does not print registration type or buyer STRN.
- Seller NTN and STRN under the company name.
- Notes and company footer sit at the bottom of the A4 page.
- Totals: sales tax, further tax, grand total, then amount in words.
- PDF file name is `{invoice number}_{customer short name}`.
- Print preview on Review uses the same layout, with a placeholder FBR number and QR until fiscalization.

**Snapshot download**

A zip named `{invoice number}_{customer short name}_snapshot.zip` containing:

- on-screen invoice image
- FBR audit-trail text (request and response)
- invoice PDF (same layout as in-app print)

Company admins lose the audit-trail copy/download if the superadmin turns **FBR audit trail** off for that company.

### 4.3 FBR Digital Invoicing (differentiator)

FBR is a step in the invoice, not a later report.

- Live **PRAL** sandbox and production APIs when the company has bearer tokens. Without a token, a simulator is used.
- Flow is **validate, then post**, with one token.
- Fiscal JSON follows the official PRAL header + line items. NTN is normalized to 7 digits, CNIC to 13.
- Seller identity comes from the logged-in company’s profile (name, NTN/CNIC, STRN, address, province, FBR POS id).
- After fiscalize, the invoice shows separate **validate** and **post** audit rows (request and response).
- Known PRAL outcomes are surfaced to the user (malformed body, seller NTN vs token, sale type vs scenario, line amounts, HS vs sale type, buyer registration, reduced rate without SRO, unit of measure vs HS, and others).
- **Goods at reduced rate** omits a zero extra-tax field. SRO 297(I)/2023 keeps the wire string PRAL expects.
- Provinces are stored on seller and buyer (Punjab, Sindh, Khyber Pakhtunkhwa, Balochistan, Islamabad, Gilgit-Baltistan, Azad Jammu and Kashmir). **Province-based rate lookup and separate PRA / SRB / KPRA / BRA modules are not built.**

**Who configures FBR**

Company admins do not get an FBR settings screen. The platform superadmin sets sandbox and production tokens per company. Once a production token is saved, company users’ invoices fiscalize to **production** only. Sandbox scenarios and “Confirm sandbox” are a superadmin testing path before go-live.

**Sandbox scenarios in the product (SN001–SN028)**

The scenario catalog covers the PRAL Digital Invoicing sandbox set, including:

- Standard-rate goods to registered and unregistered buyers
- Steel melting / re-rolling, ship breaking
- Reduced rate, exempt, zero-rated
- 3rd Schedule goods
- Cotton ginners, telecom, toll manufacturing
- Petroleum, electricity to retailers, gas to CNG, mobile phones
- Processing / conversion of goods
- FED charged in sales-tax mode (goods and services)
- Services (including ICT)
- Electric vehicles, cement / concrete block, potassium chlorate, CNG
- SRO 297(I)/2023 goods
- Drugs at a fixed sales-tax rate (non-adjustable supplies)
- Retailer end-consumer scenarios (standard, 3rd Schedule, reduced rate)

Choosing a sandbox scenario replaces the invoice lines with one fixture line (HS, rate, quantity, unit) and locks the scenario buyer. The user can still edit the catalog line, HS, and sale type. The scenario id is sent only while the invoice is in sandbox.

---

## 5. Purchases (live)

Purchases are a core module.

| Document | Prefix | Role | Stock on post |
| --- | --- | --- | --- |
| Purchase order | PO | Order ahead. Optional if the bill is entered directly. | No. Converts to goods receipt. |
| Goods receipt (GRN) | GRN | Stock received against a PO. | Stock in. Converts to purchase invoice. |
| Purchase invoice | PI | Vendor tax invoice. Direct entry, or after PO → GRN. | Stock in |
| Purchase return | PR | Return against a posted purchase invoice. | Stock out |
| Non-tax purchase invoice | NTP | Cash or market buys with no sales tax. | Stock in |
| Non-tax purchase return | NPR | Return of a non-tax purchase. | Stock out |
| Import purchase invoice | IMP | Imported goods with customs and import charges. | Stock in |

Purchase order, goods receipt, purchase invoice, non-tax purchase invoice, and import purchase invoice use the purchase editor (same family of layout as sale invoices: party, lines, totals, lists, CSV). Purchase returns use the older shared form.

**Import a supplier bill (PDF or photo, max 2 MB)**

- Digital PDFs go through a text extraction chain.
- Scans and handwriting go through a vision chain.
- Extraction stops at **needs review**. A person matches the vendor and lines to the catalog, then a draft PO, GRN, or purchase invoice is created.
- Uploading the same file again opens the existing import. The file is kept for later viewing.
- AI providers for this (and other AI features) are configured by the superadmin, not by pasting keys into the company.

**Other purchase tools**

- **Import charge templates** for import purchase invoices.
- List filters, KPIs, and CSV export follow the sale-invoice list pattern.
- CSV import of customers and items (see Inventory) feeds both sales and purchase documents.
- Posting a purchase invoice, non-tax purchase invoice, or import purchase writes a simple ledger entry: inventory and input tax debited, accounts payable credited.

---

## 6. Catalog and inventory (live)

### 6.1 Items / products

Maintain → Items/Products: name, Urdu name, SKU, barcode, HS code, tax rate, sale rate, purchase rate, and optional stock tracking.

- Sale rate on a catalog item fills the **rate** on a sale-invoice line (per unit).
- Bulk item update is a separate screen.
- **Barcode labels** print a simple card per item (name, barcode or SKU, SKU). This is not a label designer.

### 6.2 Add Inventory

A standalone module (on by default):

- **Quick entry:** spreadsheet-style rows. Paste tab- or newline-separated data. Item name and sale rate (PKR, per unit) are required. Optional stock checkbox and stock quantity. HS code auto-fills the same way as invoice lines. Save up to 200 rows; duplicate names are skipped. New items appear in sale and purchase dropdowns.
- **CSV import** of customers or items, with a downloadable template. The same wizard is also under Settings → CSV Import.

This module’s screens stay in English.

### 6.3 Stock ledger

Posting a document that is marked stock-in or stock-out writes **stock moves** at a location (default location if none is chosen):

- Sale invoice, non-tax sale invoice, delivery challan, outward gate pass, material issue, purchase return: stock out
- Purchase invoice, non-tax purchase invoice, import purchase, goods receipt, sale return, inward gate pass, production receipt: stock in
- Add/reduce stock and stock transfer have their own move reasons
- A later document does not move stock again if an earlier posted document in the convert chain already did

Deleting a posted, non-fiscalized document reverses those moves.

The “stock qty” field on the item is the quantity used for the on-invoice “left in stock” hint and for quick entry. It is not a full warehouse valuation report.

### 6.4 Store and production (live, lighter editor)

These documents exist and can be created, posted, and printed on the older form. They are not at the same UI level as sale invoices.

| Document | Prefix | Stock |
| --- | --- | --- |
| Purchase requisition | REQ | No |
| Inward gate pass | IGP | In |
| Outward gate pass | OGP | Out |
| Bill of materials | (master) | — |
| Production order | PRD | No |
| Material issue | MIS | Out |
| Production receipt | PRC | In |
| Add/reduce stock | ADJ | Adjustment |
| Stock transfer | TRF | Out of one location, into another |

This is a simple production and stores flow, not MRP.

### 6.5 Other masters (live)

| Master | Use |
| --- | --- |
| Customers | Buyers for sales documents. NTN, STRN, CNIC, address, province, email, phone. |
| Vendors | Suppliers for purchase documents. Same identity fields. |
| Chart of accounts | Account master. Posting uses a small fixed set (receivable, payable, sales, tax, inventory) when those accounts exist. |
| Banks | Bank master. |
| Inventory locations | Where stock moves are recorded. One default location. |
| Units of measure | UOM list used on lines. |
| Regions | Region master. |
| Jobs / projects | Job master. |
| Employees | People master, also used by payroll. |
| Opening balances | Opening balance document (prefix OB). |

---

## 7. Print formats (live)

Maintain → Print Formats.

- Live preview of a sale invoice (not a separate “demo” heading).
- On large screens, settings and preview scroll independently.
- Logo upload (PNG, JPG, WebP, SVG, max 500 KB). Logo can sit left or right, with a size control. The same logo appears in the sidebar when uploaded.
- Toggles: PO number, delivery challan, notes, seller/buyer address, seller NTN, seller STRN.
- FBR block alignment: left, center, or right.
- Editable notes label.
- Named templates, one company default for new invoices. A single invoice can still pick another template. There is no “set as default” inside the invoice editor.

---

## 8. Collections (live, separate from FBR)

Collections is its own module (on by default, superadmin can turn it off). It tracks **money owed** and chases it. It does **not** replace the FBR sale invoice and does not fiscalize to PRAL.

Screens stay in English.

| Screen | What it does |
| --- | --- |
| Overview | Module home. |
| Pending Cash List | Work list: filter, search, add a receivable, email or WhatsApp the collection invoice, mark paid. |
| Collection Board | One horizontal Kanban row for every status, including Disputed and Written Off. |
| Bulk import | CSV or spreadsheet grid. Optional CNIC or NTN column. |
| Invoice templates | Six structures plus one shared branding setup. |
| Invoices & dispatch | Generate and send. |
| Payments | Confirm payment (amount, channel, notes). |
| Settings | Collection email / WhatsApp copy. |

**A receivable needs:** party name, WhatsApp phone, amount (PKR), invoice date, due date, and a description of the service. CNIC (13 digits) or NTN (7 digits) is optional and is omitted from the invoice when blank.

**Statuses:** Pending → Invoice Ready → Sent → Under Process → Paid, plus Disputed and Written Off. Overdue is derived from the due date.

**Invoice structures** (one shared logo, address, phone, email, header, and footer):

1. Standard invoice
2. Payment request (compact, suited to WhatsApp)
3. Consolidated statement
4. Reminder / overdue notice
5. Proforma
6. Employee / individual claim

If a party has several unpaid invoices, the user can pick them and **merge into one send** (up to 50). Sending uses email (Resend) and WhatsApp (Meta template with a PDF). Marking paid records amount, payment channel, and notes.

---

## 9. Payroll (live)

A working salary module, separate from the unfinished “Salary” report page.

| Screen | What it records |
| --- | --- |
| Staff | Name, CNIC, phone, role, monthly salary, pay day (1–28), joining date. |
| Advance | Staff advances, later deducted in a payroll period. |
| Overtime | Overtime rows. |
| Loan | Staff loans. |
| Payroll run | Monthly run. Shows paid status, paid date, days until pay, advance deductions, and overtime. |
| Final settlement | Settlement records. |

This is operational payroll for a small staff, not a full HRIS (no attendance device integration, leave policy engine, or statutory return filing).

---

## 10. Insights and AI (live when enabled)

Superadmin turns this on per company under **Modules → Insights**, with sub-switches for **Ask AI** and **Export business report**.

### 10.1 Insights dashboard (`/ai`)

Default period is the financial year that contains today (July start).

- Tabs: **Sales & FBR** and **Purchases** (purchases include a supplier-share donut).
- KPI cards, monthly revenue trend, fiscalization-rate chart, ranked customers or vendors.
- A short essentials strip (gross sales, FBR backlog, net purchase-invoice spend, link home). It does not duplicate the full home dashboard.
- FBR queue lists failures by PRAL code, with drill-down to invoices.
- Rule-based highlights (the numbers are calculated, not invented by a model).
- Optional **Enhance with AI** rewrites those highlights when a platform LLM is configured.
- Period presets include daily, monthly, and yearly (financial-year picker).
- **Ask your data** answers from read-only tools, not from free-form SQL.

Ask-your-data tools cover: period bounds, sales summary, FBR queue, top FBR errors, top customers, purchase summary, open purchase orders, goods receipts without a purchase invoice, top vendors, PDF-import funnel, document list summary, document search, and document detail.

Limit: **30 questions per company per day**. Answers are meant to lead with figures.

### 10.2 Business analysis report

**Generate report** exports PDF and Excel for the selected period.

- PDF: Chromium HTML with charts.
- Excel: workbook with charts on the chart sheets.
- Sections follow what the user is allowed to see: sales, FBR (rate, queue, environment note), purchases (net purchase-invoice spend, open POs).
- Optional AI executive paragraph, capped at **5 generations per company per day**, and only if Ask AI is enabled.

### 10.3 ERP assistant

A floating assistant on ERP screens when Ask AI is allowed.

- Collapsed control is a sparkles button. The panel can be maximized.
- Page-aware, **read-only** questions about sales, purchases, documents, and Insights metrics.
- Up to three suggestion chips for the current page.
- When a platform LLM is configured, the assistant picks tools semantically. If no provider is set, or routing fails, it falls back to keywords.
- It does not post invoices, change masters, or talk to FBR.

### 10.4 Where AI is configured

Superadmin → Settings → AI Providers: provider priority, encrypted API keys with fallbacks, per-company overrides, and capability routing (purchase-pdf extraction, insights narration, business-report narration, assistant routing and synthesis).

Company users do not manage provider keys.

---

## 11. Email and WhatsApp (live)

**Email**

- Transactional email via **Resend** (signup OTP, password reset OTP, welcome, password-changed notice, user invites, document sends).
- Optional company SMTP, with the password encrypted at rest.
- Document email: compose dialog, To/CC, subject (PO number preferred when present), AI-drafted body, send log and status badge.
- Sale-invoice email attaches the **invoice PDF**.
- Automation rules can send on create, approval, post, or FBR fiscalized, plus optional due-date reminders. Manual send is always available.

**WhatsApp (Meta Cloud API, best-effort)**

WhatsApp never blocks the email or the user’s main action. Templates include:

- Signup and password-reset OTP (copy-code button)
- Invite
- Password changed
- Welcome
- Document PDF (sale documents and collection invoices)

Company profile can preview the document email and WhatsApp text. The superadmin template screen previews every email and WhatsApp template and can send a test through the real sender.

---

## 12. Company settings (live)

| Area | Contents |
| --- | --- |
| Profile | Name, avatar (illustrated, not a photo upload), phone, language, change password, sign out. |
| My Company → details | Legal name, NTN/CNIC, STRN, business address, province. Message previews for email and WhatsApp. |
| My Company → accounting | Financial years (default story is July–June; dates are editable). Document rules are shown as read-only policy: PKR, prefixed numbers, FBR required on final sale tax invoices, drafts can be previewed. |
| Users & roles | Invite, activate/deactivate login, reset password, staff permission grid. No in-app user delete. |
| Platform approvals | Company admins submit requests; the superadmin works the queue. |
| Language | English, Roman Urdu, اردو, with a live preview. |
| Print formats | See section 7. |
| CSV import | Customers or items. |

FBR tokens are **not** on this menu for company users.

---

## 13. Platform console (ops-only)

The operator’s sidebar is Companies, Approvals, and Settings.

**Companies**

- Search by name, tenant id, NTN/STRN, company email/phone, and user emails.
- Filters for payment, date added, users, and sort.
- Row color for FBR phase: green when production token and production environment are set, amber for sandbox or in progress, red when there are no FBR tokens.
- Sandbox progress: done when every assigned scenario has been fiscalized.
- Per company: profile, onboarding date, payment frequency (monthly/yearly), amount, last paid, sandbox status, activate or deactivate sign-in. This is an **ops record**, not an invoicing or subscription engine.
- **FBR tab:** sandbox and production tokens, scenario picker, confirm sandbox, then “start testing” which opens that company’s sale invoice.
- **Sale invoice tab:** the company’s invoice list while the operator is acting inside the company.
- **Modules:** turn Insights (and Ask AI / export), Collections, inventory, store, payroll, and other non-core groups on or off. FBR audit trail can be switched off.
- Invitation link copied as “Invitation link to {company} ERP”.

**Other operator tools**

- Approval queue
- AI providers
- Email and WhatsApp template previews and test sends
- Static tax-regulation notes (from FBR reference material), linked from Settings
- Acting-company bar at the bottom of the ERP, with exit. The bar calls out when sandbox testing is active on a sale invoice.

---

## 14. In the menu, not shipping

These routes show a **Launching soon** banner. Treat them as roadmap, not as current product, in any comparison or sales claim.

| Menu | Routes |
| --- | --- |
| Receipts | Cash / bank receipts |
| Payments | Cash / bank payments |
| Journal | General journal, cash book |
| Fixed assets | Register, categories, depreciation run, disposal |
| Reports | Main, purchase, sale, inventory, financial, ledger, salary, fixed asset, job, production |

Background ledger rows are still written when a sale or purchase invoice posts (receivable or payable, sales or inventory, tax). Users cannot browse a general ledger or cash book yet. The live substitutes for “reports” are the **home dashboard**, **Insights**, the **business analysis PDF/Excel**, and **document list CSV exports**.

---

## 15. Explicit gaps

Useful when a competitor checklist asks “does it have X?”.

| Topic | Current state |
| --- | --- |
| Subscription billing, plan tiers, in-app upgrade | Not built. Marketing states an annual per-user price. Feature access is by company module switches. |
| Open self-signup | Page exists and stays closed. Companies are onboarded by the operator; users join by invite. |
| Native mobile apps | Not built. Responsive web + PWA. |
| Offline ERP / offline FBR | Not built. Offline is a cached shell. Fiscalize requires internet. |
| POS counter | Removed. `POS id` on the company is the FBR POS identifier only. |
| Provincial tax (PRA, SRB, KPRA, BRA) as its own filing | Not built. Province is a field on the party and on the FBR payload. |
| Multi-country tax or multi-currency | Not built. PKR and FBR only. |
| Full accounting UI | Chart of accounts exists. Invoice posting writes simple journals. Journal entry, cash book, and financial statements are not shipping. |
| Fixed assets and depreciation | Not shipping. |
| Bank reconciliation, receipts, payments | Not shipping. Collections payments are a receivables chase, not a cash book. |
| Warehouse valuation, batch/expiry, serial numbers | Not built. Stock is quantity moves by item and location. |
| MRP / capacity planning | Not built. BOM and production documents are simple. |
| Attendance, leave, EOBI/PESSI returns | Not built. Payroll is salary, advance, overtime, loan, run, settlement. |
| FBR purchase annex / withholding statements | Not a filing module. |
| Customer-facing portal | Not built. Customers receive PDF by email or WhatsApp. |
| Public API for third parties | Not a company-facing product API. |
| In-app command palette (Ctrl/Cmd+K) | Shown on the marketing site as a concept. It is not an ERP shortcut. |

---

## 16. End-to-end flows to cite in research

These are the flows a buyer actually completes today.

1. **Sell and fiscalize.** Create a customer → sale invoice lines (catalog or typed, HS suggested) → review and print preview → post → FBR validate and post → tax invoice PDF with IRN and QR → email or WhatsApp the PDF → snapshot zip for the file.
2. **Quote through delivery.** Quotation → sale order → delivery challan (stock out) → sale invoice (stock not moved twice) → FBR.
3. **Buy from a bill.** Upload a supplier PDF or photo → review matches → draft purchase invoice (or PO / GRN) → post → stock in and a payable journal.
4. **Buy in advance.** Purchase order → goods receipt → purchase invoice.
5. **Load the catalog.** Quick-entry grid or CSV → items show up on every sale and purchase line picker.
6. **Chase cash that is not an FBR invoice.** Add a receivable → generate a collection invoice → send WhatsApp or email → mark paid on the list or the board. Merge several open items for one party into one send.
7. **Pay staff.** Staff record → advances / overtime / loans → monthly payroll run → final settlement when someone leaves.
8. **See the business.** Home dashboard for the day/week/month → Insights for the financial year, FBR failures, and top parties → PDF or Excel business analysis.
9. **Ask.** Assistant or “Ask your data” for read-only questions on sales, purchases, documents, and FBR queue.
10. **Go live on FBR.** Operator saves sandbox token → runs assigned scenarios on a test invoice → saves production token → company users fiscalize to production only.

---

## 17. How to describe it in one paragraph

Amekit Sales and Collect is a Pakistani, PKR, multi-tenant web ERP whose main job is FBR Digital Invoicing: draft, print, and submit sales tax invoices to PRAL, with HS-code help, audit trail, and PDF delivery by email and WhatsApp. Around that it runs quotations, orders, delivery challans, the purchase cycle (including PDF bill capture), a product catalog with stock movements, a separate collections desk, payroll, and an Insights workspace with an optional read-only AI assistant and a business-analysis export. General ledger UI, cash and bank vouchers, fixed assets, and the classic report pack are still marked launching soon. Provincial sales-tax portals, POS, native apps, and in-app subscription billing are not part of the product.
