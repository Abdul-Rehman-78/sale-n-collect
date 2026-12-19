# FBR production: wrong buyer on invoice (analysis)

**Context:** Production FBR URL and token are configured; invoices validate, post, and fiscalize successfully. The customer/buyer on the printed invoice (and in the UI) does not match the customer selected in the dropdown—often showing **FBR Sandbox Registered Buyer**.

**Example:** Sale invoice **SI-0154** (posted + fiscalized), FBR IRN present, audit trail HTTP 200.

---

## Symptoms

| Area | Observation |image.png
|------|-------------|
| Invoice UI | Customer field shows **FBR Sandbox Registered Buyer** |
| Print / PDF | Buyer block: same name, NTN `2046004`, Karachi, Sindh, Registered |
| FBR audit trail | Request JSON uses the **same** buyer fields—not a print-only bug |

FBR integration is working; the wrong party is what was **stored on the document** and **sent in the fiscal payload**.

---

## Root cause

Sandbox **scenario testing** logic still runs on **fiscalize** in production:

1. **Client sends `scenarioId` on fiscalize even in production**  
   The editor keeps a default sandbox scenario (e.g. SN001) in state. The sandbox scenario dropdown is hidden when not in sandbox, but fiscalize still posts `scenarioId` because there is no `isSandbox` guard.

   - File: `src/components/document-editor-form.tsx`  
   - Pattern: `scenarioId: meta?.fiscalize ? scenarioId : undefined`

2. **Server replaces the selected customer when `scenarioId` is set**  
   On fiscalize, `saveDocument` calls `ensureFbrScenarioBuyer` and can **overwrite `partyId`** with the canonical sandbox buyer party—**without** checking production vs sandbox.

   - File: `src/actions/documents.ts` (fiscalize branch)  
   - Sandbox buyer definition: `src/lib/fbr-sandbox-buyers.ts` → party name **FBR Sandbox Registered Buyer**

3. **Typical user flow**

   1. User selects a real customer in the dropdown.  
   2. User clicks **Fiscalize**.  
   3. Client sends `partyId` (real customer) + `scenarioId` (default e.g. SN001).  
   4. Server sees `scenarioId` → sets `partyId` to sandbox buyer.  
   5. `buildFbrPayload` and print both use that party.

   In sandbox, the UI may auto-switch the customer when the scenario changes (`useEffect` gated by `fbrData?.isSandbox`). In production the dropdown can still show the real customer until fiscalize; then the **server** swaps the party.

---

## Production vs sandbox buyer naming

| Environment | Buyer name in FBR JSON |
|-------------|-------------------------|
| **Sandbox** + scenario | Can use PRAL placeholder `FERTILIZER MANUFAC IRS NEW` via `resolveSandboxBuyerFields` in `src/lib/fbr.ts` |
| **Production** | Uses **party row** (`party?.name`) → after swap, **FBR Sandbox Registered Buyer** |

Seeing **FBR Sandbox Registered Buyer** in the audit request (not the fertilizer placeholder) indicates production payload path with the sandbox **Party** record attached to the document.

---

## FBR settings checklist

Production API behavior depends on **Active environment**, not only pasting a production token:

| Setting | Expected for live FBR |
|---------|------------------------|
| **Active environment** | `production` |
| **Production token** | Set in FBR settings (or `FBR_PRODUCTION_TOKEN`) |
| Endpoints | Chosen in code from `config.environment` (`src/lib/fbr-api.ts` → `isSandboxEnvironment`) |

---

## Verification steps

1. Open fiscalized invoice → confirm customer and FBR audit **request** buyer fields match.  
2. **Maintain → FBR settings** → confirm **Active environment = Production**.  
3. (Optional) Inspect document row: `scenarioId` may be set (e.g. `SN001`) and `partyId` may point at the sandbox buyer party.

---

## Already fiscalized invoices (e.g. SI-0154)

- Document is **locked** after fiscalize; buyer on FBR submission is fixed for that IRN.  
- Code fixes prevent the issue on **new** fiscalizations.  
- Correcting SI-0154 is a **business/FBR compliance** step (e.g. debit note / correction per your process), not a simple edit in the ERP.

---

## Recommended code fix (not yet implemented)

| Location | Change |
|----------|--------|
| `src/components/document-editor-form.tsx` | Send `scenarioId` on fiscalize **only** when `fbrData?.isSandbox` |
| `src/actions/documents.ts` | Run `ensureFbrScenarioBuyer` and scenario line alignment **only** when `isSandboxEnvironment(config)` |
| `saveDocument` data | In production, do not persist `scenarioId` on fiscalize (or clear it) |

---

## Key files

| File | Role |
|------|------|
| `src/components/document-editor-form.tsx` | Scenario state, fiscalize payload, sandbox-only UI/effects |
| `src/actions/documents.ts` | Fiscalize: scenario buyer swap, validation |
| `src/lib/fbr.ts` | `buildFbrPayload`, `resolveSandboxBuyerFields`, `fiscalizeInvoice` |
| `src/lib/fbr-sandbox-buyers.ts` | Sandbox buyer profiles and party names |
| `src/lib/fbr-config.ts` | `isSandboxEnvironment`, `getActiveFbrToken` |
| `src/lib/document-print.ts` / `src/components/document-print-view.tsx` | Print uses document party (correct given stored data) |

---

## Summary

| Question | Answer |
|----------|--------|
| Is FBR broken? | No—validate/post succeed. |
| Is print wrong vs FBR? | No—they match the document party. |
| Why wrong buyer? | Fiscalize still applies sandbox `scenarioId` and replaces `partyId` with the sandbox test customer. |
| Fix for new invoices? | Gate scenario ID and scenario buyer sync to sandbox only. |

*Document generated from engineering analysis, October 2026.*
