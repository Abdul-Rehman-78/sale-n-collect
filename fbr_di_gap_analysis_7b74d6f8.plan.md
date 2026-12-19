---
name: FBR DI Gap Analysis
overview: The ERP already looks like an invoicing product, but it is not FBR-ready. Compared with DI API v1.12 and the compliance report, fiscalization is still a local simulator with stubbed tax fields. Live PRAL endpoints, reference APIs, sandbox scenarios, and locked correction workflows are missing.
todos:
  - id: freeze-field-map
    content: "Lock developer field map: DI v1.12 JSON ↔ Document/DocumentLine/Company/Party columns; add missing tax/SRO/saleType/province/scenario/registration fields"
    status: pending
  - id: fbr-connector
    content: Replace FbrSimulator with validate+post client (sandbox/prod URLs, Bearer token, real invoiceNumber parsing)
    status: pending
  - id: reference-apis
    content: Integrate 12 FBR reference APIs and STATL/Get_Reg_Type; stop hardcoded PCS/SN001/saleType
    status: pending
  - id: state-machine
    content: Fiscal lock, Debit Note + invoiceRefNo, 72h cancel, timeout=unknown, 24h offline queue
    status: pending
  - id: sandbox-suite
    content: Automate assigned SN fixtures (start SN001/SN002) against sandbox before any production token
    status: pending
isProject: false
---

# FBR Digital Invoicing — Current vs Spec Gap Analysis

**Sources compared**
- [FBR_DI_API_Technical_Specification_v1.12.md](c:\Users\HI\Desktop\JadeedX\Projects\erp\FBR_DI_API_Technical_Specification_v1.12.md) (API contract)
- [FBR_Digital_Invoicing_ERP_Compliance_Report.md](c:\Users\HI\Desktop\JadeedX\Projects\erp\FBR_Digital_Invoicing_ERP_Compliance_Report.md) (SRO/STGO/onboarding DoD)
- [fbr_invoicing_template.md](c:\Users\HI\Desktop\JadeedX\Projects\erp\fbr_invoicing_template.md) (print/payload field contract already in the repo)
- Live code: [`src/lib/fbr.ts`](src/lib/fbr.ts), [`src/actions/documents.ts`](src/actions/documents.ts), [`src/types/database.ts`](src/types/database.ts), [`src/lib/document-print.ts`](src/lib/document-print.ts)

**Verdict:** This is a **Track A taxpayer ERP** with a **simulated** FBR layer. FBR will not accept it as integrated until sandbox `validate`/`post` succeed with real tokens. UI completeness is not the acceptance gate (compliance report §Core Conclusion).

```mermaid
flowchart LR
  subgraph now [Current app]
    UI[Invoice editor]
    Sim[FbrSimulator]
    DB[(Supabase Document)]
    UI --> Sim --> DB
  end
  subgraph required [Required by MD files]
    Tax[Tax classification engine]
    Ref[12 Reference APIs]
    Val[validateinvoicedata]
    Post[postinvoicedata]
    Rec[Immutable IRN plus exact JSON]
    UI2[Invoice editor] --> Tax --> Ref --> Val --> Post --> Rec
  end
```

---

## What is already done (keep)

These pieces match the *shape* of the specs, not live FBR:

- Sale invoice create / post / print with seller NTN, buyer NTN/STRN/address, line qty/rate/tax, HS stored on lines, UOM on lines.
- Payload **key names** in `buildFbrPayload` already follow DI v1.12 (`invoiceType`, `sellerNTNCNIC`, `buyerRegistrationType`, `hsCode`, `saleType`, `furtherTax`, etc.).
- Persist `FbrSubmissionLog` request/response strings + attempt number ([`src/lib/fbr.ts`](src/lib/fbr.ts)).
- Local IRN + QR image on print; FBR logo in print view.
- Draft → posted → fiscalized/failed/provisional/cancelled **local** status.
- Offline button writes `PROV-{number}`; dashboard retries failed/provisional/pending sales docs.
- NTN/STRN format checks on party create; print derives Registered/Unregistered from NTN presence.
- Ledger/stock posting on sale/purchase invoices (ERP accounting, not FBR).

**Supabase** is used as the **database** (`getSupabase()` in [`src/lib/supabase/server.ts`](src/lib/supabase/server.ts)). It is **not** FBR connectivity.

---

## Critical mismatch: still simulated

[`FbrSimulator.submit`](src/lib/fbr.ts) never calls `https://gw.fbr.gov.pk/...`. No `Authorization: Bearer` token, no sandbox vs production env split, no `validateinvoicedata` step.

Fake IRN format is `IRN-YYYYMMDD-XXXXXX`. Real FBR numbers look like `7000007DI1747119701593`. Fake QR is a local JSON data-URL, not FBR’s QR 2.0 / 25×25 contract.

That single fact fails compliance DoD: fiscalization, sandbox acceptance, and “receive FBR invoice number”.

---

## Field-level: payload vs DI API v1.12

| Spec field | App today | Gap |
|---|---|---|
| `invoiceType` | Mapped from ERP type (`Sale Invoice` / `Sale Return`) | No **Debit Note**; Credit Note not a first-class API type |
| `sellerProvince` / `buyerProvince` | Inferred from address string | Must come from Province reference API (`stateProvinceDesc`) |
| `buyerRegistrationType` | Heuristic: NTN present → Registered | Must use **Get_Reg_Type** / STATL |
| `invoiceRefNo` | `Document.sourceId` (internal convert id) | Must be original **FBR invoice number** (22/28 digits rules) |
| `scenarioId` | Always `"SN001"` | Sandbox: assigned SN; **omit in production** |
| `hsCode` | Stored; **hidden** on sale invoice UI | Required; must match Item/HS API + sale type |
| `rate` | `"${taxRate}%"` typed by user | Must be `ratE_DESC` from SaleTypeToRate API |
| `uoM` | Line has `pcs`/`kg` but payload hardcodes `"PCS"` | Must be FBR UOM / HS_UOM description |
| `saleType` | Hardcoded `"Goods at standard rate"` | Required; drives SN001–SN028 |
| `furtherTax` `extraTax` `fedPayable` `salesTaxWithheldAtSource` | Always `0` | Required calculations; errors 0080/0095/0102–0105 |
| `sroScheduleNo` `sroItemSerialNo` | Empty | Required for SRO scenarios (0077–0078) |
| `fixedNotifiedValueOrRetailPrice` | Set to unit `rate` | Separate notified/retail price (3rd schedule / SN008/027) |
| Line `discount` | Header discount only; item discount `0` | Item-level discount in API |
| Extra header totals in payload | `grandTotal`, `totalFurtherTax`, … | Harmless extras; official contract is header + `items[]` only |

**Not in DB at all:** scenario, sale type, SRO, further/extra/FED/withheld per line, buyer registration type, province codes, business nature/sector, FBR token, sandbox vs prod flag.

---

## Workflow / compliance matrix (report §4 and §15)

| Evaluation area | Status |
|---|---|
| ERP registration (provider, version, sector, hosting IPs) | Not modeled |
| Auth token server-side, sandbox ≠ prod | Missing |
| Schema validation before submit | Partial local NTN only |
| Tax classification engine (HS × SaleType × UOM × rate × SRO) | Missing — single editable tax % |
| Reference data sync (12 APIs) | Missing |
| Validate-then-Post | Post-only simulator |
| Persist exact JSON + FBR number | Log exists; IRN is fake |
| QR + prescribed invoice | Print exists; QR spec/size conflict unresolved (7×7 mm vs 1×1 in) |
| Fiscalized lock | **Missing** — `saveDocument` can rewrite lines after fiscalize |
| 72-hour edit/cancel via FBR (STGO 01/2026) | Missing |
| Debit/credit notes + 180-day window | Missing (`sale_return` ≠ Debit Note) |
| Offline identified + upload within **24h of restoration** | Provisional flag only; no SLA/queue worker |
| Idempotent retry (timeout ≠ new invoice) | Re-submits simulator; no FBR idempotency key |
| Audit reconstruct original transmission | `FbrSubmissionLog` yes; `AuditEvent` no user/UI |
| 6-year retention / backups | JSON backup of some tables only |
| SN001–SN028 automated fixtures | Always SN001 |
| Monitoring / reconciliation | Dashboard retry button only |
| Licensed Integrator (Track B) | Out of scope unless you apply as LI (PKR 10M capital, P@SHA/ICAP, etc.) |

---

## Sandbox gate (the actual FBR test)

FBR assigns scenarios by **business nature × sector**. The product currently can only pretend SN001 (standard-rate goods, registered buyer) — and even that uses wrong UOM casing and non-API saleType text (`"Goods at standard rate"` vs spec `"Goods at Standard Rate (default)"`).

Until a real sandbox token exists, **no scenario can be marked passed**.

Purchase invoices: ERP module exists; DI v1.12 documents **sales** Post/Validate plus purchase **error codes**, not a separate purchase post URL. Do not treat purchase fiscalization as in-scope until PRAL confirms.

---

## Recommended build order (if you approve implementation next)

Follow the compliance report’s phases; do **not** keep stuffing FBR rules into [`document-editor-form.tsx`](src/components/document-editor-form.tsx).

1. **Compliance model** — tenant FBR config (NTN, province, sector, sandbox/prod token location, scenario set); line fields for saleType/SRO/further/extra/FED/withheld; invoice state machine with fiscal lock.
2. **FBR connector** — replace `FbrSimulator` behind existing `FbrAdapter`: Bearer token, `_sb` vs prod URLs, **validate** then **post**, parse `validationResponse` (inspect status string **and** every `invoiceStatuses[]` item, not only `statusCode == "00"`), persist real `invoiceNumber`.
3. **Reference APIs** — cache provinces, HS, UOM, SaleTypeToRate, HS_UOM, SRO, STATL, Get_Reg_Type; drive dropdowns from those values.
4. **Scenario QA** — fixtures for assigned SNs (start SN001 + SN002); map ERP tax % to FBR `rate`/`saleType`.
5. **Reliability** — durable retry, unknown-on-timeout, 24h offline upload, no duplicate IRN.
6. **Fiscal UX** — lock fiscalized docs; Debit Note with `invoiceRefNo` = FBR number; 72h cancel policy; HS visible on sale lines; UOM from FBR not hardcoded PCS.
7. **First customer onboarding** — PRAL/LI registration, IP whitelist, assigned scenarios, production token. Licensed Integrator application stays a **separate company** track.

**Immediate freeze (report “next step”):** a developer FBR spec for schema, states, field map, SN matrix, error map, idempotency, offline, audit — then code. The two MD files plus [`fbr_invoicing_template.md`](c:\Users\HI\Desktop\JadeedX\Projects\erp\fbr_invoicing_template.md) are already that contract; the gap is implementation.

---

## Out of this analysis

No code changes in this step. After you approve, implementation should start at the fiscalization service (`src/lib/fbr.ts` + new reference client + schema fields), not more invoice-chrome UI.
