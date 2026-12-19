pu# FBR Digital Invoicing (DI) API — ERP Implementation & Sandbox Readiness Guide

Based on: **PRAL Technical Specification for DI API — User Manual v1.12** (Issued 7‑Apr‑2025, last updated 24‑Jul‑2025)

This guide consolidates the sandbox testing scenarios (Section 9, page 46) and the business‑activity‑to‑scenario mapping (Section 10, pages 47–51) into an actionable checklist so you can align your ERP's invoicing module with FBR/PRAL's Digital Invoicing (DI) requirements before Sandbox testing.

---

## 1. Core Integration Facts

| Item | Detail |
|---|---|
| Data sharing mode | Real-time Web API (JSON over HTTPS) |
| Security | Bearer token in `Authorization` header, valid 5 years |
| Sandbox vs Production | Same base URLs pattern; routing determined by which token (sandbox vs production) is used |
| Post Invoice (Sandbox) | `https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata_sb` |
| Post Invoice (Production) | `https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata` |
| Validate Invoice (Sandbox) | `https://gw.fbr.gov.pk/di_data/v1/di/validateinvoicedata_sb` |
| Validate Invoice (Production) | `https://gw.fbr.gov.pk/di_data/v1/di/validateinvoicedata` |
| Key difference: Sandbox vs Prod payload | Sandbox requires `scenarioId` field (e.g. `"SN001"`); Production **omits** `scenarioId` entirely |

---

## 2. ERP Data Model — Fields to Support

### 2.1 Invoice Header
- `invoiceType` — "Sale Invoice" / "Debit Note"
- `invoiceDate` — `YYYY-MM-DD`
- `sellerNTNCNIC`, `sellerBusinessName`, `sellerProvince`, `sellerAddress`
- `buyerNTNCNIC` (required, optional only if buyer Unregistered), `buyerBusinessName`, `buyerProvince`, `buyerAddress`
- `buyerRegistrationType` — "Registered" / "Unregistered"
- `invoiceRefNo` — required only for Debit/Credit Note (22 digits for NTN, 28 for CNIC)
- `scenarioId` — **Sandbox only**

### 2.2 Invoice Line Items (array)
- `hsCode`, `productDescription`, `rate`, `uoM`, `quantity`
- `totalValues`, `valueSalesExcludingST`, `fixedNotifiedValueOrRetailPrice`
- `salesTaxApplicable`, `salesTaxWithheldAtSource`, `extraTax`, `furtherTax`
- `sroScheduleNo`, `fedPayable`, `discount`, `saleType`, `sroItemSerialNo`

➡️ Your ERP needs a **Sale Type lookup table** (see Section 4 below) since `saleType` maps directly to the sandbox `scenarioId` for testing purposes, and drives which rate/HS code combos are valid.

### 2.3 Reference Data APIs to Integrate (cache locally, refresh periodically)
| # | Purpose | Endpoint |
|---|---|---|
| 5.1 | Province Code | `GET /pdi/v1/provinces` |
| 5.2 | Document Type | `GET /pdi/v1/doctypecode` |
| 5.3 | Item/HS Code | `GET /pdi/v1/itemdesccode` |
| 5.4 | SRO Item ID | `GET /pdi/v1/sroitemcode` |
| 5.5 | Transaction Type ID | `GET /pdi/v1/transtypecode` |
| 5.6 | UOM | `GET /pdi/v1/uom` |
| 5.7 | SRO Schedule | `GET /pdi/v1/SroSchedule?rate_id=&date=&origination_supplier_csv=` |
| 5.8 | Rate ID (Sale Type → Rate) | `GET /pdi/v2/SaleTypeToRate?date=&transTypeId=&originationSupplier=` |
| 5.9 | HS Code → UOM | `GET /pdi/v2/HS_UOM?hs_code=&annexure_id=` |
| 5.10 | SRO Item ID (by SRO) | `GET /pdi/v2/SROItem?date=&sro_id=` |
| 5.11 | STATL (active/inactive) | `GET /dist/v1/statl` (POST body: regno, date) |
| 5.12 | STATL Registration Type | `GET /dist/v1/Get_Reg_Type` (POST body: Registration_No) |

**Implementation note:** Use 5.8 (`SaleTypeToRate`) dynamically at invoice-creation time rather than hardcoding rates — rates change by date/province/transaction type.

---

## 3. Sandbox Testing Scenarios (Section 9 — full list)

Your ERP must be able to **generate a valid test invoice for every scenario relevant to your declared Business Activity + Sector** (see Section 4). Full scenario catalogue:

| Scenario | Description | Sale/Purchase Type |
|---|---|---|
| SN001 | Goods at standard rate to registered buyers | Goods at Standard Rate (default) |
| SN002 | Goods at standard rate to unregistered buyers | Goods at Standard Rate (default) |
| SN003 | Sale of Steel (Melted and Re-Rolled) | Steel Melting and re-rolling |
| SN004 | Sale by Ship Breakers | Ship breaking |
| SN005 | Reduced rate sale | Goods at Reduced Rate |
| SN006 | Exempt goods sale | Exempt Goods |
| SN007 | Zero rated sale | Goods at zero-rate |
| SN008 | Sale of 3rd schedule goods | 3rd Schedule Goods |
| SN009 | Cotton Spinners purchase from Cotton Ginners (Textile) | Cotton Ginners |
| SN010 | Telecom services rendered/provided | Telecommunication services |
| SN011 | Toll Manufacturing sale by Steel sector | Toll Manufacturing |
| SN012 | Sale of Petroleum products | Petroleum Products |
| SN013 | Electricity Supply to Retailers | Electricity Supply to Retailers |
| SN014 | Sale of Gas to CNG stations | Gas to CNG stations |
| SN015 | Sale of mobile phones | Mobile Phones |
| SN016 | Processing / Conversion of Goods | Processing/Conversion of Goods |
| SN017 | Sale of Goods where FED charged in ST mode | Goods (FED in ST Mode) |
| SN018 | Services where FED charged in ST mode | Services (FED in ST Mode) |
| SN019 | Services rendered or provided | Services |
| SN020 | Sale of Electric Vehicles | Electric Vehicle |
| SN021 | Sale of Cement/Concrete Block | Cement/Concrete Block |
| SN022 | Sale of Potassium Chlorate | Potassium Chlorate |
| SN023 | Sale of CNG | CNG Sales |
| SN024 | Goods sold listed in SRO 297(1)/2023 | Goods as per SRO.297(I)/2023 |
| SN025 | Drugs at fixed ST rate (8th Sch. Table 1, S.81) | Non-Adjustable Supplies |
| SN026 | Sale to End Consumer by retailers | Goods at Standard Rate (default) |
| SN027 | Sale to End Consumer by retailers | 3rd Schedule Goods |
| SN028 | Sale to End Consumer by retailers | Goods at Reduced Rate |

> ⚠️ **Note:** SN026, SN027, SN028 apply **only** if your business is registered as a "Retailer" in your sales tax profile.

---

## 4. Your Applicable Scenarios (from image you uploaded)

The image you attached shows:

> **1 | Manufacturer | All Other Sectors | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024**

This matches **Section 10, Row 1** of the manual: Business Activity = **Manufacturer**, Sector = **All Other Sectors**.

### ✅ Scenarios you must be able to test/generate in Sandbox:

| Scenario | Sale Type | What your ERP invoice screen must support |
|---|---|---|
| SN001 | Goods at Standard Rate (default) | Registered buyer, standard rate (currently 18%), standard sales tax calc |
| SN002 | Goods at Standard Rate (default) | Unregistered buyer (buyerNTNCNIC optional), same rate logic |
| SN005 | Goods at Reduced Rate | Ability to select a reduced-rate `rate` value pulled from SaleTypeToRate (5.8) |
| SN006 | Exempt Goods | 0% / no sales tax line, `salesTaxApplicable` = 0.00 |
| SN007 | Goods at Zero-Rate | `rate` = 0%, distinct from Exempt (zero-rated ≠ exempt for tax logic/refunds) |
| SN015 | Mobile Phones | Dedicated HS Code + UOM combination, likely fixed/notified value logic (`fixedNotifiedValueOrRetailPrice`) |
| SN016 | Processing/Conversion of Goods | Toll/job-work style invoice — verify saleType mapping |
| SN017 | Goods (FED in ST Mode) | `fedPayable` populated, FED calculated within Sales Tax mode |
| SN021 | Cement/Concrete Block | Specific HS Code + likely fixed per-unit FED/levy |
| SN022 | Potassium Chlorate | Special calculated-tax validation applies (see error codes 0103) — verify your tax engine matches FBR's expected formula |
| SN024 | Goods as per SRO.297(I)/2023 | `sroScheduleNo` + `sroItemSerialNo` must be populated correctly, pulled from SRO reference APIs (5.4, 5.7, 5.10) |

Since you are **not** flagged as Retailer, SN026–SN028 are **not applicable** unless your FBR sales tax profile registration changes — don't build those into your default test suite.

---

## 5. Implementation Checklist for Your ERP

### Phase 1 — Data & Config
- [ ] Add `saleType` master table aligned to FBR sale types (Standard/Reduced/Exempt/Zero-rate/FED-ST-mode/etc.)
- [ ] Add local cache tables for Province, HS Code, UOM, SRO Schedule, SRO Item, Transaction Type, Rate — refreshed via reference APIs (Section 5.1–5.10)
- [ ] Add `scenarioId` field on invoice (visible/used only when posting to **Sandbox** endpoints)
- [ ] Add buyer registration type toggle (Registered/Unregistered) with conditional NTN/CNIC requirement
- [ ] Store bearer token securely (env var / secrets manager), separate configs for Sandbox vs Production base URLs

### Phase 2 — Invoice Engine Logic
- [ ] Validate NTN (7 digits) / CNIC (13 digits) formats before submission (error 0002, 0156)
- [ ] Enforce `salesTaxWithheldAtSource` = 0 or equal to sales tax, per business rule (error 0008/0050)
- [ ] Enforce HS Code ↔ Sale Type compatibility check before submission (error 0052)
- [ ] Enforce rate-vs-value rule: if `valueSalesExcludingST` > 20,000 then 5% rate disallowed (error 0079/0170)
- [ ] Implement FED-in-ST-mode calculation separately from standard sales tax (`fedPayable` vs `salesTaxApplicable`)
- [ ] Implement SRO-based item logic: when `saleType` = "Goods as per SRO.297(I)/2023", pull `sroScheduleNo`/`sroItemSerialNo` from cached SRO reference data, not free text
- [ ] Implement Debit/Credit Note flow: require `invoiceRefNo`, enforce note date ≥ original invoice date, enforce value ≤ original invoice value (errors 0029, 0034–0037)
- [ ] Handle date formatting strictly as `YYYY-MM-DD` (errors 0005/0043/0113)

### Phase 3 — API Integration Layer
- [ ] Build a `postinvoicedata` client (Sandbox + Prod variants), returning `invoiceNumber` on success
- [ ] Build a `validateinvoicedata` client for pre-submission validation (dry-run before actual posting)
- [ ] Handle response parsing: `statusCode` "00"=Valid / "01"=Invalid at both header and item (`invoiceStatuses[]`) level
- [ ] Map FBR `errorCode` + `error` message back to user-facing ERP validation messages (see Sales Error Codes Section 7, Purchase Error Codes Section 8)
- [ ] Handle HTTP-level codes: 200 OK, 401 Unauthorized (token issue), 500 Internal Server Error
- [ ] Implement STATL check (5.11/5.12) to verify buyer/seller active registration status & type before invoice submission, where relevant

### Phase 4 — Compliance / Print Requirements
- [ ] Print FBR Digital Invoicing System logo on all invoices/receipts
- [ ] Print QR Code — Version 2.0 (25×25), physical size 1.0 × 1.0 inch
- [ ] Ensure invoice number returned by FBR (`invoiceNumber` / `invoiceNo`) is stored and displayed on the printed invoice

### Phase 5 — Sandbox Test Pass (per your applicable scenarios)
For **each** of SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024:
- [ ] Construct a sample invoice with correct `scenarioId`
- [ ] Call `validateinvoicedata_sb` first — confirm `status: Valid`
- [ ] Call `postinvoicedata_sb` — confirm `invoiceNumber` returned + status Valid at item level
- [ ] Log/store each scenario's request+response pair for your own QA record (PRAL/FBR may ask for evidence during onboarding)
- [ ] Once all pass in Sandbox, remove `scenarioId` field and repeat smoke test against Production endpoints (with production token) before go-live

---

## 6. Key Error Codes to Pre-empt in ERP Validation (highlights)

| Code | Meaning | Prevent by |
|---|---|---|
| 0002 | Invalid buyer reg/NTN format | Client-side regex: 7 or 13 digits |
| 0008 | ST withheld ≠ 0 or ≠ sales tax | Business rule enforcement |
| 0019/0044 | Missing HS Code | Mandatory field validation |
| 0046 | Missing rate | Pull rate via SaleTypeToRate, disallow blank |
| 0052 | HS Code mismatched to sale type | Cross-check HS Code against allowed list per sale type |
| 0079/0170 | Rate 5% disallowed above 20,000 value threshold | Conditional validation in tax engine |
| 0088/0173 | Invoice number format invalid | Enforce alphanumeric + single hyphen pattern |
| 0401/0402 | Seller/Buyer NTN/CNIC token mismatch | Ensure NTN/CNIC used matches the one tied to your bearer token |

(Full lists: Section 7 — Sales Error Codes pgs 36–41; Section 8 — Purchase Error Codes pgs 42–45.)

---

## 7. Open Items to Confirm With PRAL/FBR Before Go-Live
- Confirm your exact **Business Activity + Sector** classification is registered as "Manufacturer / All Other Sectors" in your FBR profile (this determines which scenarios apply to you).
- Confirm current standard/reduced sales tax rate values for your applicable scenarios (rates can change; always fetch via `SaleTypeToRate` rather than hardcoding).
- Confirm your production bearer token and sandbox bearer token are correctly separated in ERP config to avoid accidentally posting test data to Production.

---

*Compiled from PRAL "Technical Specification for DI API" User Manual v1.12 (Issued 7-Apr-2025, Last Updated 24-Jul-2025), Sections 3–10.*
