    # Digital Invoicing System — FBR Integrated (Sales)
**Product Specification Document**
**Author:** Abdullah | **Role:** Technical Lead / Solutions Architect
**Version:** 0.1 (Draft)
**Status:** For Review

---

## 1. Overview

A web-based ERP-lite platform for SMEs, centered on FBR-compliant digital sales invoicing. Reference product analyzed: **Amal ERP** (Switcher Techno) — subscription-tiered ERP covering Sales, Purchases, Inventory, Accounts, POS, and Reports. This spec adapts that structure, with FBR e-invoicing as the core differentiator rather than an add-on.

### 1.1 Problem Statement
Pakistani businesses above certain thresholds are required by FBR to issue **digitally verifiable sales tax invoices** in real time (via the FBR Digital Invoicing / POS Integration system, using Invoice Reference Numbers, QR codes, and licensed Integrator/PRAL sandbox-to-production submission). Most SME-facing ERPs bolt this on poorly. This product treats FBR compliance as a first-class transaction step, not a report generated after the fact.

### 1.2 Goals
- Every sales invoice is validated and pushed to FBR in real time (or queued/retried on failure) and returns an Invoice Reference Number (IRN) + QR code before the invoice is considered "Posted."
- Full commercial ERP wrapped around it (Sales, Purchases, Inventory, Accounts, Payroll) so it's sellable as a standalone product, not just a compliance tool.
- Multi-tenant, subscription-gated (mirrors the tiering model in the mockups: Basic / Standard / Premium + Addons).

### 1.3 Non-Goals (v1)
- Multi-country tax compliance (Pakistan/FBR only for v1).
- Manufacturing-grade MRP (BOM/Production Orders ship in Premium tier only, simplified).
- Native mobile apps (responsive web first; PWA later).

---

## 2. Reference Mockup Breakdown

From the attached screenshots (Amal ERP), the sidebar IA is:

```
Dashboard
AI Studio                (AI Assistant — chat-based query over business data)
Settings
 ├─ My Company
 ├─ Users & Roles
 ├─ Financial Year
 ├─ Document Settings
 ├─ Print Formats
 ├─ POS Counters
 ├─ Inventory Movement
 └─ Backup
Maintain
 ├─ Chart of Accounts
 ├─ Customers
 ├─ Vendors
 ├─ Banks
 ├─ Items/Products
 ├─ Bulk Item Update
 ├─ Inventory Locations
 ├─ Employees
 ├─ Regions
 ├─ Jobs/Projects
 ├─ Opening Balances
 ├─ Import Charge Templates
 ├─ Units of Measure
 └─ Barcode Labels
Purchases
 ├─ Purchase Order → Goods Receipt (GRN) → Purchase Invoice → Purchase Return
 └─ Non-Tax Purchase Invoice / Return, Import Purchase Invoice
Sales
 ├─ Quotation → Sale Order → Delivery Challan → Sale Invoice → Sale Return
 └─ Non-Tax Sale Invoice / Return
Store
 ├─ Purchase Requisition, Inward/Outward Gate Pass
 ├─ Bill of Materials, Production Order, Material Issue, Production Receipt
 └─ Add/Reduce Stock, Stock Transfer
Receipts (Cash / Bank)
Payments (Cash / Bank)
Journal (General Journal, Cash Book)
Salary (Staff, Advance, Loan, Payroll Run, Final Settlement)
Fixed Assets (Register, Categories, Depreciation Run, Disposal)
Reports (Main, Purchase, Sale, Inventory, Financial, Salary, Fixed Asset, Job, Production)
```

Key UI patterns to replicate:
- **Bottom nav** on mobile: Home / Sales / Purchases / Reports / More.
- **Collapsible left drawer** grouped by domain, single-expand accordion behavior.
- **"Ask AI" floating action button** persistent across all screens.
- **Report screen pattern**: Financial Year selector → filter fields → From/To Date → Transaction Type / View Mode toggle → Export CSV / Print / Generate Report actions, results rendered below.
- **Subscription tier modal** shown on first login/trial, structured as feature checklists per tier.

---

## 3. Subscription Tiers (from mockup, adapted)

| Feature | Basic | Standard | Premium |
|---|---|---|---|
| Users | 2 | 4 (with roles) | 6 |
| Sales & Purchase Invoicing | ✓ | ✓ | ✓ |
| **FBR Digital Invoicing (real-time)** | Manual/batch only | ✓ Real-time | ✓ Real-time + retry SLA |
| Quotations, Sale/Purchase Orders | – | ✓ | ✓ |
| POS + Barcode Scanning | – | ✓ | ✓ |
| Multi-location Inventory | – | ✓ | ✓ |
| Manufacturing (BOM/Production) | – | – | ✓ |
| Multi-Branch / Multi-User | Addon | Addon | Included |
| AI Assistant | ✓ (limited) | ✓ | ✓ (full) |
| Dashboard widgets | Basic | Full (9 widgets) | Full + BI/forecastin

---

## 4. FBR Digital Invoicing — Core Compliance Module

This is the differentiating module and must be designed first.

### 4.1 Regulatory Flow (high level)
1. Business registers as a **Licensed Integrator** or connects through one (PRAL / FBR-approved integrator) — confirm current mechanism via FBR's IRIS/POS integration docs before implementation, as requirements change.
2. Each POS/sales terminal is registered and issued a unique **POS ID**.
3. On invoice creation, the system builds an FBR-compliant payload (buyer/seller NTN, HS codes, tax rates, item-wise sales tax, total value).
4. Payload is submitted to the FBR sandbox/production endpoint.
5. FBR returns an **Invoice Reference Number (IRN)** synchronously; the invoice is stamped with the IRN + a **QR code** encoding it.
6. Invoice print/PDF is not considered final ("Fiscal") until the IRN is attached.
7. Failures must be queued, retried with backoff, and surfaced to the user — an invoice must never be silently sent unfiscalized.

> ⚠️ Confirm exact endpoint specs, payload schema, and current thresholds/mandates directly against FBR's published integration documentation at implementation time — these details change and must not be hardcoded from memory.

### 4.2 System Requirements
- **Invoice State Machine**: `Draft → Pending FBR Submission → Fiscalized (IRN received) → Failed (retry) → Cancelled`.
- **Idempotency**: every submission attempt carries a unique client-generated invoice UUID to prevent duplicate fiscalization on retry.
- **Offline resilience**: if FBR endpoint is unreachable, invoice is issued to the customer as "Provisional" with a locally generated reference and auto-reconciled once connectivity returns (mirrors offline POS requirements).
- **Audit trail**: immutable log of every request/response payload sent to/received from FBR, per invoice, for audit and dispute resolution.
- **QR Code rendering**: printed and digital invoices must render the FBR QR code per spec, alongside item-wise tax breakdown.
- **NTN/STRN validation**: validate buyer and seller tax numbers against expected format before submission (reduces rejection rate).

### 4.3 Data Model (core entities)
```
SalesInvoice
 ├─ id (UUID, client-generated)
 ├─ invoice_number (internal)
 ├─ fbr_irn (nullable until fiscalized)
 ├─ fbr_qr_payload
 ├─ fbr_status: draft | pending | fiscalized | failed | cancelled
 ├─ fbr_submission_log[] (FK → FbrSubmissionLog)
 ├─ customer_id, pos_counter_id
 ├─ line_items[] (item, qty, rate, tax_rate, hs_code)
 ├─ totals (subtotal, tax, discount, grand_total)
 └─ timestamps

FbrSubmissionLog
 ├─ invoice_id
 ├─ request_payload (JSON)
 ├─ response_payload (JSON)
 ├─ http_status
 ├─ attempt_number
 └─ submitted_at
```

---

## 5. Suggested Tech Stack

| Layer | Recommendation | Notes |
|---|---|---|
| Frontend | React + TypeScript, Tailwind | Matches mobile-first drawer/bottom-nav pattern in mockup |
| Backend | Node.js (NestJS) or Django | Needs strong job-queue support for FBR retry logic |
| DB | PostgreSQL | Strong transactional integrity for financial ledger |
| Queue | Redis + BullMQ (or Celery) | For async FBR submission + retry/backoff |
| Auth | JWT + role-based access (per "Users & Roles") | Multi-tenant aware |
| AI Assistant | Claude API (tool-use over your own DB layer, read-only by default) | Matches "Ask AI" / "AI Studio" pattern in mockup |
| Hosting | Any (Pakistan-based latency matters for POS terminals) | Consider local presence for FBR endpoint latency |

---

## 6. Module Build Order (Roadmap)

**Phase 1 — Compliance Core**
- Chart of Accounts, Customers/Vendors, Items
- Sale Invoice (Tax + Non-Tax) with FBR fiscalization pipeline
- Basic dashboard, PDF invoice with QR

**Phase 2 — Commercial Sales Cycle**
- Quotation → Sale Order → Delivery Challan → Invoice → Return
- POS counters + barcode scanning
- Receipts (Cash/Bank)

**Phase 3 — Purchases & Inventory**
- Purchase Order → GRN → Purchase Invoice → Return
- Multi-location inventory, stock transfer, low stock alerts

**Phase 4 — Accounts & Reports**
- General Journal, Cash Book, Payments
- Ledger Report (per mockup: Financial Year → Account → Date range → Transaction Type → Summarized/Detailed view → Export CSV/Print)
- Financial, Sale, Purchase, Inventory report suites

**Phase 5 — Payroll & Fixed Assets**
- Salary Staff, Advance, Loan, Payroll Run, Final Settlement
- Asset Register, Depreciation Run, Disposal

**Phase 6 — Manufacturing & AI (Premium tier)**
- BOM, Production Orders, Material Issue/Receipt
- AI Studio: natural-language querying over sales/inventory/financial data

---

## 7. Non-Functional Requirements
- **Compliance-first uptime**: FBR submission queue must survive backend restarts (persisted queue, not in-memory).
- **Data integrity**: financial tables use double-entry bookkeeping constraints at the DB level, not just app-level validation.
- **Multi-tenancy isolation**: row-level tenant scoping on every table from day one.
- **Auditability**: no hard deletes on financial documents — soft cancel/reverse only.
- **Localization**: PKR currency formatting, Pakistani fiscal year (typically Jul–Jun) as default Financial Year option.

---

## 8. Open Questions for Client/Stakeholder
1. Which FBR integration path — direct Integrator license, or through a licensed PRAL partner/reseller?
2. Target business size/sector (retail POS vs. wholesale/services) — affects HS code and tax-rate complexity.
3. Is offline/provisional invoicing (for shops with unstable internet) a hard requirement for v1?
4. Which subscription billing engine (Stripe/local gateway) for SaaS monetization of the tiers above?

---
*This document is a living spec — update the FBR integration section (§4) against FBR's current published technical documentation before development starts, as invoicing mandates and payload schemas are revised periodically.*
