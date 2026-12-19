# Add Inventory — Bug Report and Defect Investigation Register

**As of 2026-10-24 | Scope:** Quick entry and Add Inventory CSV only.  
**Confirmed bugs:** **0**. **Potential defect/risk hypotheses:** **22**.  
**Status:** **NOT VERIFIED** (no source repository, DB, API runtime or test execution provided).

## 1. Confirmed defect register

No implementation defects have been confirmed. The supplied attachment is a behavior specification, not an execution log or source-code audit. It would be misleading to list guessed issues as found bugs.

| Bug ID | Severity | Linked test ID(s) | Repro steps | Expected vs actual | Root cause (file:line) | Fix/commit | Retest | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — | — | **None confirmed** |

## 2. Prioritized defect hypotheses / investigation queue

The entries below are **risk leads**, not bug reports. Promote a lead to `BUG-001` etc. only when a failing test has a reproducible observed result and code-level root-cause evidence. A suggested fix is not a claim that the implementation lacks that fix.

| Risk ID | Priority | Investigation target | Linked areas | How to falsify/confirm | Recommended correction **if defect confirmed** | Current disposition |
| --- | --- | --- | --- | --- | --- | --- |
| RISK-01 | P0 | Tenant isolation on Quick entry/CSV writes | ACL, SEC, DB | Verify server derives tenant from authenticated company context; bypass client-provided companyId; test staff A -> B and preview-token replay. | If exploitable, scope every query, item creation and preview to server-authenticated company; add security tests. | Unverified — requires source/runtime |
| RISK-02 | P0 | Authorization only enforced in UI | ACL, CSV | Trace create server actions and invoke them with view-only or recently revoked staff session. | Authorize at server entry and again for commit; return no write on failure. | Unverified — requires source/runtime |
| RISK-03 | P0 | SKU race / concurrent allocation / counter drift | DB | Inspect nextCatalogSku, catalog write lock and uniqueness indexes; force interleaving Quick and CSV commits. | Serialize with per-tenant locking and transaction-backed counter; enforce a scoped unique SKU constraint; tolerate gaps. | Unverified — requires source/runtime |
| RISK-04 | P0 | CSV preview/commit TOCTOU overwriting existing Item | CSV, DB | Preview novel SKU/name, create conflicting Item from second session, then commit stale review. | Recheck collisions at commit; only insert, never upsert/update in Add Inventory CSV. | Unverified — requires source/runtime |
| RISK-05 | P0 | CSV create-only import inadvertently modifies existing rates/tax/name | CSV, INT | Snapshot Item fields+updatedAt before importing duplicate SKU and different rate/name. | Use explicit insert-only branch and duplicate skip; regression against Settings CSV Import wizard. | Unverified — requires source/runtime |
| RISK-06 | P0 | Price treated as pack rate / purchase-rate mismatch | VAL, CSV, INT | Save a per-unit rate and stock quantity, select in sale/purchase line and examine stored qtyPricingRate. | Store per-unit sale and matching purchase rate on create, qtyPricingRate=0; dropdowns read correct catalog field. | Unverified — requires source/runtime |
| RISK-07 | P0 | Opening stock decremented by invoice posting | STK, INT, PERF | Create tracked Item qty=10, post invoice Qty=4 and inspect qtyPricingQty and stock-movement records. | Keep opening catalog qty unchanged per documented current design; helper is a preview only. | Unverified — requires source/runtime |
| RISK-08 | P1 | Debounced HS lookup stale response overrides manual code | HS | Mock HS responses out-of-order, set a manual code and delete it; save and compare DB. | Use row-local request generation/cancellation and hsManual flag; manual-cleared blank must remain blank. | Unverified — requires source/runtime |
| RISK-09 | P1 | Missing FBR PDF or cross-version HS lookup inconsistency | HS, CSV | Trace file packaging for hscodes_fbr.pdf; compare client suggestion against server lookup at save. | Include reference asset in deployment; fail safely; use same deterministic matching and manual precedence. | Unverified — requires source/runtime |
| RISK-10 | P1 | Untracked Item accidentally retains stock after toggle off | STK, VAL | Enter 8, turn Stock off, save, inspect stock fields. | When stock flag off, persist quantity 0 regardless of local hidden input. | Unverified — requires source/runtime |
| RISK-11 | P1 | Per-row status attaches to wrong product after paste/delete | QUI | Paste matrix then delete an earlier row while async HS lookup or save is pending. | Use stable row IDs and key server result reconciliation by client row ID, not array index. | Unverified — requires source/runtime |
| RISK-12 | P1 | Partial commit reported as total failure or success | QUI, CSV, DB | Inject row-specific persistence failure and transport interruption after partial writes. | Report each persisted Item accurately; retry duplicate-safe; do not show green absent a verified commit. | Unverified — requires source/runtime |
| RISK-13 | P1 | Unit fallback may select wrong company unit | VAL, CSV, DB | Create when no pcs or no UOM, compare unit ID and row errors. | Resolve UOM strictly within tenant, prefer pcs, fail with documented message when none. | Unverified — requires source/runtime |
| RISK-14 | P1 | CSV malformed numeric/csv input is silently reinterpreted | CSV, VAL | Test 2,500, quoted commas, BOM, malformed quotes, missing header, oversized files. | Use strict explicit parser; validate field mapping and finite amounts; return row-level errors. | Unverified — requires source/runtime |
| RISK-15 | P1 | Duplicate semantics undefined for case, spaces, and Unicode | VAL, CSV, DB | Compare existing names with case, padding, Unicode normalization variations. | Product owner defines canonicalization; implement consistent server-level checks and indexes. | Contract gap, not verified defect |
| RISK-16 | P1 | Untrusted CSV/Item name XSS and formula injection | VAL, CSV, SEC | Render script-like HTML and formula-like names in all consumers/export paths. | Escape displayed text, use safe CSV export escaping and strict schema parsing. | Unverified — requires source/runtime |
| RISK-17 | P1 | Revalidation insufficient for downstream dropdowns | DB, INT | Create Item then open new invoice and search catalog; inspect cache invalidation paths. | Invalidate Maintain Items/Add Inventory and relevant selector queries for next-document loads. | Unverified — requires source/runtime |
| RISK-18 | P1 | SKU sequence after 9999 or custom ITM-style SKU | DB, PERF | Seed ITM-9999 and mixed ITM user-defined values; create next auto SKU. | Minimum-width formatting must not truncate; account for high-water matching and per-tenant uniqueness. | Unverified — requires source/runtime |
| RISK-19 | P1 | CSV preview can commit different data than reviewed | CSV, SEC | Preview then replace/tamper submitted file or serialized payload before commit. | Bind commit to server-reviewed file/hash or fully revalidate data on commit. | Unverified — requires source/runtime |
| RISK-20 | P1 | Tax default 18 may conflict with company-specific tax policy | VAL, CSV | Create Items in company configured differently and inspect tax; confirm fixed-18 requirement with stakeholder. | Keep currently documented fixed 18 unless agreed business policy change; add explicit notice if necessary. | Documented behavior / business-policy risk |
| RISK-21 | P2 | English-only/LTR layout may break in Urdu locale | NAV, PERF | Switch Roman/Arabic Urdu and inspect pane direction/labels/child active states. | Scope English-only styles to pane without mutating global shell or active selection. | Unverified — requires runtime |
| RISK-22 | P1 | No defined upload/file size or performance threshold | CSV, PERF | Read importer source/config and run limit tests; measure P95, memory and lock wait. | Publish supported constraints and enforce defensive limits; set baseline SLAs. | Contract gap, not verified defect |

## 3. Defect report template (duplicate for every verified bug)

```markdown
### BUG-___ — <precise symptom>
- Status: OPEN / IN PROGRESS / FIXED / VERIFIED / WONTFIX
- Severity and priority: P0/P1/P2; business/user impact
- Linked tests: AI-... (IDs)
- Build/commit, environment, role, active company, fixture, timestamps:
- Preconditions / starting DB state:
- Reproduction steps (numbered; exact values and request data):
- Expected outcome (specification/test ID):
- Actual outcome (UI/API + saved DB state; **evidence**):
- Reproduction frequency: x/y attempts
- Scope / affected tenants / downstream behavior:
- Root cause: exact source file, function, line(s), data race or invalid assumption
- Fix details and commit/PR:
- Automated regression test / invariant added:
- Retest evidence, affected test IDs and result:
- Remaining risks or follow-up:
```

## 4. Classification rules

- **Confirmed bug:** reproducible discrepancy from a documented contract, or a demonstrated security/integrity breach, with logged evidence.
- **Specification gap:** negative rate, name canonicalization, CSV header/mime policy, performance SLO etc. where desired behavior is not in the provided document; classify `NEEDS-SPEC` until decided.
- **Intended behavior, not a bug:** CSV existing rows skipped (no rate update); allowed SKU sequence gaps on failure; auto HS re-lookup at save; blank rate stored as 0; fixed tax 18; invoice posting does not change opening catalog quantity; unsupported older CSV columns ignored.
- **Root cause required before closing:** do not infer it from a symptom. Inspect diff and run regression suite including security/multi-tenant side effects.

## 5. Immediate acceptance-gate risk priorities

Verify `RISK-01` through `RISK-07` before broad UI polish. They concentrate cross-company data exposure, permission bypass, duplicate/overwritten Items, inaccurate financial rates and opening stock data corruption. Next address HS precedence, mixed-batch status correctness, unit isolation and parser error handling.
