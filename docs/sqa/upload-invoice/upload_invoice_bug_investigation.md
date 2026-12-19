Execution update: states below were set on 23 October 2026 after the in-process harness. See `upload_invoice_sqa_execution.md`. Original text under each item is the pre-execution hypothesis.

# Upload Invoice — Defect Investigation and Remediation Register
**As-of:** 23 October 2026 · **Evidence source:** uploaded functional/technical specification only; no source checkout, database connection, executable server, or test logs.

## Critical accuracy note
The **State** on each item is the 23 October 2026 execution result. The paragraphs under each item are the original hypothesis and were not rewritten. `FIXED` is QA-CAND-03 only: a failed draft write restored the previous import type, covered by `UI-DATA-010`. Evidence is in `upload_invoice_sqa_execution.md`.

| State | Meaning |
|---|---|
| `INVESTIGATE` | Hypothesis or architectural gap; execution not performed |
| `SPEC GAP` | Directly described missing/inconsistent product behavior; verify intended acceptance |
| `CONFIRMED` | Runtime repro + root cause evidence supplied |
| `FIXED` | Patch landed and regression/retest passed |
| `NOT A BUG` | Repro disproven or behavior approved by owner |

## Candidate register

### QA-CAND-01 — Duplicate collision from filename + size only
**Priority:** P0 · **State:** `NOT A BUG` · **Confidence:** Design-supported risk; requires reproduction
**Basis:** The specified duplicate comparator uses type/name/size, not bytes/hash. Two different files of equal size can collide.
**Reproduction / inspection:** Upload two distinct equal-size PDFs with same filename and type; link second to first.
**Expected:** An unrelated source must never auto-link as the same document.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Add server-derived SHA-256 fingerprint (and verify tenant/type), retaining explicit override rules; migrate/handle old imports safely.
**Linked tests:** UI-DUP-005, UI-DUP-006, UI-SEC-008
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-02 — Untrusted linkToDocumentId might bind arbitrary document
**Priority:** P0 · **State:** `NOT A BUG` · **Confidence:** Missing assurance; unverified
**Basis:** `linkToDocumentId` is sent in reviewedData; link-path constraints beyond duplicate lookup are not specified.
**Reproduction / inspection:** Forge a same-tenant non-duplicate or cross-tenant Document ID, then confirm.
**Expected:** Only server-validated, tenant-scoped, matching-type eligible duplicate can be linked.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Requery target under tenant, type, eligible status, and duplicate identity; ignore client claims; enforce in transaction.
**Linked tests:** UI-DUP-009, UI-DUP-010, UI-AUTH-017
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-03 — Import type can be changed before failed draft write
**Priority:** P0 · **State:** `FIXED` · **Confidence:** Sequence disclosed; failure outcome unknown
**Basis:** Spec states documentType is updated before saveDocument, with no stated atomic rollback.
**Reproduction / inspection:** Switch side, inject saveDocument error, inspect import row vs reviewed side.
**Expected:** No misleading partial type transition or stranded state after failure.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Use DB transaction or compensating rollback; retain immutable extraction/original side metadata.
**Linked tests:** UI-DATA-010, UI-DATA-009
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-04 — Crash window after document creation but before import linked
**Priority:** P0 · **State:** `NOT A BUG` · **Confidence:** Sequence disclosed; failure outcome unknown
**Basis:** Two writes are described: saveDocument then import documentId/status update; no atomicity guarantee stated.
**Reproduction / inspection:** Kill worker after Document insert and before import update; retry confirm.
**Expected:** Exactly one linked draft, no orphan and consistent status.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Atomic transaction when possible; otherwise deterministic upsert + recovery reconciliation and unique sourceImport constraint.
**Linked tests:** UI-DUP-016, UI-DATA-011
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-05 — Concurrent review writes may silently overwrite
**Priority:** P0 · **State:** `DECISION_REQUIRED` · **Confidence:** Missing assurance; unverified
**Basis:** Saved reviewedData snapshot and updatedAt comparison to extraction are described, but no optimistic edit version check is stated.
**Reproduction / inspection:** Open two tabs; edit/save different fields concurrently; confirm from one.
**Expected:** No unannounced lost update or mixed-version draft.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Use version token/CAS on review and confirm, report 409 conflict, reload before confirm.
**Linked tests:** UI-DATA-012, UI-DATA-013
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-06 — Two new same-file imports can race past duplicate check
**Priority:** P0 · **State:** `DECISION_REQUIRED` · **Confidence:** Design-supported race; unverified
**Basis:** Duplicate search is only among linked imports; both can confirm before either is linked.
**Reproduction / inspection:** Create two unlinked identical imports; confirm at same instant.
**Expected:** Duplicate policy enforced atomically or intentional separate creates explicitly surfaced.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Content hash + unique link policy/locking and serializable check; deterministic IDs only prevent same-import duplicates.
**Linked tests:** UI-DUP-017, UI-DUP-014
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-07 — Default quantity 1 and tax 18 may fabricate financial figures
**Priority:** P0 · **State:** `DECISION_REQUIRED` · **Confidence:** Behavior documented; financial correctness risk
**Basis:** Missing extracted quantity/tax are turned into 1 and 18 when review is built.
**Reproduction / inspection:** Extract missing quantity/tax; accept defaults; compare source evidence and draft totals.
**Expected:** Unknown values clearly identified and user explicitly confirms before creating financial draft.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Use nullable + field-level "unverified" markers, mandatory human confirmation for inferred monetary fields, configurable tax.
**Linked tests:** UI-EXT-016, UI-VAL-017
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-08 — Confident company-name match may select wrong invoice side
**Priority:** P0 · **State:** `NOT A BUG` · **Confidence:** Behavior documented; correctness risk
**Basis:** A unique exact normalized name match is considered confident even when NTN fails.
**Reproduction / inspection:** Craft common same-name parties with no NTN; inspect side auto-selection.
**Expected:** Ambiguity indicated; no silently wrong customer/vendor draft.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Confidence metadata, cross-check roles against source tax IDs, ask user when strong IDs unavailable or conflict.
**Linked tests:** UI-SIDE-017, UI-SIDE-007
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-09 — Wrong-type switch may use stale copied vendor counterparty
**Priority:** P0 · **State:** `NOT A BUG` · **Confidence:** Plausible mapping bug; unverified
**Basis:** Seller/buyer counterparties are projected onto legacy vendor fields based on original detection, but later side choice overrides document type.
**Reproduction / inspection:** Detect sale, switch to purchase; compare party suggestion/from-file card to extracted seller.
**Expected:** Counterparty always derived from final chosen side; prior party cleared.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Recompute counterparty from original seller/buyer data upon side change rather than persisted legacy vendor fields.
**Linked tests:** UI-SIDE-024, UI-SIDE-025
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-10 — File preview might expose invoice bytes without correct tenant authorization
**Priority:** P0 · **State:** `NOT A BUG` · **Confidence:** Security check required; unverified
**Basis:** GET file route uses cookies; its inner tenant and RBAC checks are not shown.
**Reproduction / inspection:** Request own and other-tenant IDs, with signed out, revoked roles, and cached URLs.
**Expected:** Never serve bytes to unauthorized request or shared-cache consumers.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Verify session+tenant+view for every GET; private no-store headers and safe MIME disposition.
**Linked tests:** UI-AUTH-018, UI-SEC-002, UI-SEC-004
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-11 — Processing row can remain stuck after worker timeout/restart
**Priority:** P0 · **State:** `DECISION_REQUIRED` · **Confidence:** Recovery mechanism unknown
**Basis:** Upload writes processing then performs a 45-second extraction; recovery/watchdog is not documented.
**Reproduction / inspection:** Interrupt worker during extraction or force infrastructure timeout.
**Expected:** Failed/retryable state after bounded time, not a permanent extracting row.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Persist job lease/heartbeat and recovery sweep with retry-safe state transitions.
**Linked tests:** UI-EXT-010, UI-PERF-011
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-12 — New extraction can conflict with saved review and manual side
**Priority:** P1 · **State:** `NOT A BUG` · **Confidence:** Unverified
**Basis:** Retry may reclassify type; reset recreates review, preserving stored side; manual override and stale data semantics need verification.
**Reproduction / inspection:** Save override, re-extract with different detection, reset after unsaved edits, then confirm.
**Expected:** Latest extraction and manual selection correctly reconciled, no loss of edits without consent.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Immutable extracted version + explicit user decision to apply newer extraction, field provenance and optimistic lock.
**Linked tests:** UI-EXT-024, UI-REV-028, UI-DATA-014
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-13 — Source-content HTML and prompt injection surface
**Priority:** P0 · **State:** `DECISION_REQUIRED` · **Confidence:** Threat hypothesis; unverified
**Basis:** Invoice content is externally supplied and AI-model-consumed, then rendered, printed and emailed.
**Reproduction / inspection:** Submit scripted text or "ignore instructions" in a synthetic document.
**Expected:** No browser code execution; model cannot use injected instructions as authority.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Escape everywhere, restrict model tools and output schema, validate on server; sanitize previews.
**Linked tests:** UI-SEC-009, UI-SEC-016
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-14 — 6 MiB upload can trigger decompression/resource exhaustion
**Priority:** P0 · **State:** `DECISION_REQUIRED` · **Confidence:** Threat hypothesis; unverified
**Basis:** The cap is on compressed bytes; page/image dimensions and decode work are not bounded in specification.
**Reproduction / inspection:** Upload valid small but pathological compressed image/PDF under size limit.
**Expected:** CPU/memory/pages bounded; graceful failure, no tenant-wide slowdown.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Content sniff, decode and page/dimension limits, sandbox and resource quotas.
**Linked tests:** UI-PERF-006, UI-UPL-011
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-15 — Purchases metrics may count sale/undetermined imports in an unfiltered consumer
**Priority:** P1 · **State:** `NOT A BUG` · **Confidence:** Unverified coverage
**Basis:** Specified filterPurchaseSideImports is used by 3 paths, but other readers may query table without filter.
**Reproduction / inspection:** Search code for table scans; run charts and tools with mixed types.
**Expected:** Purchase chart includes only purchase-side imports, no sale/undetermined leakage.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Centralize purchase-side query scope and add regression coverage for every consumer.
**Linked tests:** UI-REG-006, UI-REG-007, UI-REG-008
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-16 — Unsynchronized date displays may confuse users
**Priority:** P1 · **State:** `SPEC GAP` · **Confidence:** Confirmed specification inconsistency (UX); not code execution
**Basis:** List Imported uses Asia/Karachi while saved-review display uses Asia/Riyadh.
**Reproduction / inspection:** Use UTC timestamps around midnight; compare list/review text.
**Expected:** Each display meets specified timezone, and differing dates are clear/intentional.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Adopt tenant-configured timezone or show zone consistently; document intentional choice.
**Linked tests:** UI-UX-024, UI-VAL-005
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-17 — Localization coverage incomplete
**Priority:** P2 · **State:** `SPEC GAP` · **Confidence:** Known described gap; severity depends on acceptance
**Basis:** Specification explicitly notes list headings, review action labels, errors remain in English.
**Reproduction / inspection:** Change locale to Roman Urdu and Urdu script; inspect those screens.
**Expected:** Strings translated according to product localization acceptance policy.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Move remaining copy to `t()` translations; add locale regression/a11y snapshots.
**Linked tests:** UI-UX-022
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-18 — Default-enabled permission grants may widen role access
**Priority:** P1 · **State:** `NOT A BUG` · **Confidence:** Unverified authorization regression
**Basis:** Permission keys set defaultEnabled true and moved group/preset; migration impacts are not demonstrated.
**Reproduction / inspection:** Compare role grants before/after migration; explicit-deny test.
**Expected:** No unintentional ability to upload/create drafts from preset defaults.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Reconcile stored grants, explicit denies and presets; regression-test all role combinations.
**Linked tests:** UI-AUTH-022, UI-AUTH-023
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-19 — No visible source-page completeness enforcement
**Priority:** P1 · **State:** `DECISION_REQUIRED` · **Confidence:** Design-supported risk
**Basis:** Vision parses at most 15 pages and pagesSkipped is shown, but reviewer might create draft without reconciling skipped pages.
**Reproduction / inspection:** 16-page invoice with critical totals on skipped page; attempt draft.
**Expected:** Reviewer is explicitly made aware, and approval criteria address incomplete source.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Prominent blocking/warning acknowledgement for skipped pages and unreliable totals; optional full-page workflow.
**Linked tests:** UI-EXT-007, UI-VAL-023
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-20 — Reclassification could persist invalid party, item, or duplicate link
**Priority:** P0 · **State:** `NOT A BUG` · **Confidence:** Potential invalid-state bypass; unverified
**Basis:** Side changes clear party per UI, but server enforcement for stale reviewedData fields and duplicate choice is unspecified.
**Reproduction / inspection:** Forge side/party mismatch or switch type with previously chosen duplicate target; confirm.
**Expected:** Server rejects wrong kind and stale links regardless of UI.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Server-side side-aware schema and duplicate target revalidation at confirm.
**Linked tests:** UI-VAL-002, UI-DUP-008, UI-DUP-009
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-21 — No documented uploaded-file content fingerprint, malware/privacy lifecycle
**Priority:** P1 · **State:** `DECISION_REQUIRED` · **Confidence:** Specification gap; unverified
**Basis:** Base64 bytes stored on import, and retention/crypto policies are not provided.
**Reproduction / inspection:** Review storage encryption, audit, access grants, cleanup and byte-level duplicate tracking.
**Expected:** Appropriate retention, encrypted/safely scoped storage, reasonable data handling.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Add retention/deletion policy, secure storage configuration and content digest; test leaks.
**Linked tests:** UI-DATA-020, UI-UPL-026
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-22 — Deterministic draft ID may not guarantee unique document number or safe update
**Priority:** P0 · **State:** `NOT A BUG` · **Confidence:** Unverified integrity assurance
**Basis:** Document ID is deterministic but number allocation/unique constraints not specified.
**Reproduction / inspection:** Concurrent confirm/import and manual doc create; replay confirm.
**Expected:** No number collision or accidental overwrite; replay returns same doc.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Unique tenant/type/number indexes, transaction/atomic counter, non-mutating idempotent read.
**Linked tests:** UI-DUP-013, UI-REG-013, UI-DATA-015
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-23 — Blank description dropped at extraction and at confirm may mask incomplete invoices
**Priority:** P1 · **State:** `DECISION_REQUIRED` · **Confidence:** Behavior documented; data completeness risk
**Basis:** Blank-line filtering happens early and again at confirm while review uses blocking line checks.
**Reproduction / inspection:** Inject malformed lines in extraction and crafted reviewedData; inspect counts and result.
**Expected:** No unexpected loss of meaningful invoice amounts; minimum one valid line enforced.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Track dropped-line warning and validate again after normalization; include source coverage metrics.
**Linked tests:** UI-EXT-013, UI-VAL-006, UI-REV-017
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

### QA-CAND-24 — Disabled Extract after failed extraction requires new file selection despite saved retry option
**Priority:** P1 · **State:** `NOT A BUG` · **Confidence:** UX ambiguity; unverified
**Basis:** Upload card disables Extract until a new selection after failure; retry is on stored review/list.
**Reproduction / inspection:** Fail extraction, inspect card affordance and navigate recovery.
**Expected:** Obvious accessible retry of saved upload; not forced duplicate upload.
**Actual:** NOT OBSERVED — no runtime/DB/code access provided.
**Verified root cause:** NOT ESTABLISHED; assess the stated design/code area during execution.
**Proposed mitigation / fix (not applied):** Ensure failure notice provides direct open/retry path and clear button language.
**Linked tests:** UI-EXT-018, UI-REV-029
**To close:** attach failing test evidence, relevant code lines, root-cause analysis, patch commit, and passing regression evidence.

## Confirmed bug ledger

| Bug ID | Confirmed repro? | Verified root cause? | Code fix? | Retest? |
|---|---|---|---|---|
| None | No tests executed | No repository inspected | No modifications made | Not run |

## Triage order

**First:** tenant/RBAC + file bytes, linkToDocumentId validation, side→party mapping, financial defaults, post/FBR isolation, atomic confirm/idempotency. **Second:** timeout/crash recovery, concurrency/lost updates, duplicate fingerprint, large-file resources. **Then:** multilingual UI, timezone consistency and secondary flows.

**Safe change policy:** fix only on a staging branch after reproduction. For each fix create a failing regression test, patch minimal behavior, run matched P0 tests, inspect tenant and financial side effects, then mark `FIXED` only after repeatable pass.
