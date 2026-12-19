# Upload Invoice — SQA Execution Summary and Risk Register
**Prepared:** 23 October 2026 · **Scope:** Upload Invoice standalone PDF/image extraction and draft creation, including legacy import, tenant access, and downstream document regression.

## Execution status

The figures below are the original package, before this repository was tested. The run on 23 October 2026 is in [upload_invoice_sqa_execution.md](upload_invoice_sqa_execution.md): 143 pass, 0 fail, 12 decision required, 124 blocked. One defect was fixed (failed confirm no longer leaves the import type changed).

| Metric | Result |
|---|---|
| Cataloged tests | **279** |
| P0 / Critical tests | 139 |
| P1 / High tests | 116 |
| P2 / Medium tests | 24 |
| Executed / Passed / Failed | **0 / 0 / 0** (superseded by the execution report) |
| Not run | **279** (superseded) |
| Confirmed runtime defects | **0** in this original note |
| Open investigation candidates | **24** (states updated in the investigation register) |
| Code fixes made | **0** in this original note |
| Release readiness | **NOT A SIGN-OFF** — see the execution report |

## What the attached specification establishes

- Input: one supported PDF/image, 1 byte through 6 MiB; new invoice uploads start `undetermined`, then process and classify as sale, purchase or undetermined.
- Company identity matching precedence: NTN, normalized legal name, then STRN; seller match → sale; buyer match → purchase; ambiguous → manual choice.
- A review can be saved independently, or confirmed after server authorization, blocking checks and duplicate choice. The output is an ordinary ERP **draft**, never a post or FBR call.
- Existing PO/GRN records and purchase/sale CSV import routes survive. Purchase insight filters intentionally exclude sale and undetermined rows.
- The attached document names project paths and behavior but **does not provide implementation source, DB evidence, runtime screenshots, security configs, tests or actual responses**. Therefore the implementation was not audited or tested here.

## Unresolved risks before release

| Risk | Severity | Investigation IDs |
|---|---|---|
| Tenant authorization on file bytes, CRUD and linked documents | P0 | QA-CAND-02, 10, 18, 20 |
| Incorrect invoice side, counterparty and inferred tax/qty | P0 | QA-CAND-07, 08, 09, 20 |
| Duplicate false-positives and cross-import race conditions | P0 | QA-CAND-01, 06, 22 |
| Non-atomic creation/linking and retries under failure | P0 | QA-CAND-03, 04, 05, 11 |
| Untrusted documents, huge payloads and external provider failures | P0/P1 | QA-CAND-13, 14, 19, 21 |
| Existing purchase analytics / PO/GRN / FBR regression | P0/P1 | QA-CAND-15, 23 |
| Localization and timezone consistency | P1/P2 | QA-CAND-16, 17 |

## Proposed execution waves

1. **Wave 0 — access/code evidence**: mount repository and staging credentials; inspect actions/DB indexes/permissions/HTTP handler/AI extraction/settings; adjust tests if code differs from functional document.
2. **Wave 1 — P0 foundation**: auth/tenant isolation, validation, actual side detection, draft-only invariants, duplicate linking, transactions, race conditions, FBR/stock side effects.
3. **Wave 2 — broad functionality**: all remaining P1, AI provider retry/failure, large documents, responsive interaction, normal sale/purchase/undetermined paths and legacy PO/GRN.
4. **Wave 3 — regression and nonfunctional**: P2, languages/a11y, performance/load/abuse, purchase insights and normal ERP post/FBR from the document page.
5. **Wave 4 — fix and retest**: real observed failures → verified root cause → safe patch + regression test → full P0 smoke rerun and release signoff.

## Release decision rubric

- **Block release** on any open confirmed P0, incomplete cross-tenant or financial integrity checks, missing draft-only FBR/stock assertions, or uncertain recovery from partial confirm.
- **Conditional release** can be considered only after all P0 tests execute and pass and P1/P2 exceptions are documented by owners with mitigation.
- **Current outcome:** no PASS/FAIL claims or bug fixes are possible without a running project and verified source. The test suite and investigation register are prepared for an AI QA agent with those privileges.

## Files

- `upload_invoice_sqa_test_plan.md` — cases, setup, test steps/expected results, execution protocol.
- `upload_invoice_test_cases.csv` — machine-readable test catalog with unique IDs and status.
- `upload_invoice_bug_investigation.md` — prioritized candidate defect investigations, not fabricated runtime findings.
- `upload_invoice_sqa_summary.md` — current execution totals and release risks.
