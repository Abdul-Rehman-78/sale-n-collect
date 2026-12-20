# Upload Invoice — Implementation-Targeted SQA Test Plan
**System:** Amekit Sales and Collect · standalone Upload Invoice module  
**Prepared:** 23 October 2026 · **Evidence basis:** `Pasted text(3).txt` (469-line functional/technical specification)  
**Execution state:** NOT RUN — no project repository, database credentials, running site, API endpoint or provider environment was supplied. This is a test specification, not a claim of completed testing.

## 0. Coverage and release gate
**279 unique test cases**: P0: 139, P1: 116, P2: 24.

| Priority | Meaning | Release rule |
|---|---|---|
| P0 / Critical | Data isolation, draft correctness, destructive or security defect, irreversible financial side effects | All pass (or documented accepted release exception with mitigation) |
| P1 / High | Main user flow, resilience, validation, or key UX failure | All pass or formally accepted risk |
| P2 / Medium | Secondary presentation, accessibility, quality, convenience | Tracked, with acceptance criteria |

**Status vocabulary:** `NOT RUN`, `PASS`, `FAIL`, `BLOCKED`, `N/A`. Replace status during execution; record run ID, actual result, logs/screenshots, DB before/after evidence, bug ID, tester, date and commit SHA in the execution log. An assertion is PASS only after direct verification. All entries intentionally start `NOT RUN`.

### Targeted code and interfaces (specified, not inspected)

- List UI: `src/app/(erp)/upload-invoice/page.tsx`; review UI: `src/app/(erp)/upload-invoice/[id]/page.tsx`.
- Actions: `src/actions/purchase-imports.ts` (`uploadPurchaseImport`, `savePurchaseImportReview`, `resetPurchaseImportReview`, `confirmImportDraft`, `retryPurchaseImport`).
- Side detector: `src/lib/purchase-import/invoice-side.ts` (`detectInvoiceSide`, `resolveUploadDocumentType`); extractor: `extractPurchaseDocument` using `purchase_import_text` / `purchase_import_vision`.
- File endpoint: `GET /api/purchase-imports/{id}/pdf` (also image bytes); model/table: `PurchaseDocumentImport`; document writer: `saveDocument`; older redirects in `next.config.ts`.
- Permission keys unchanged: `purchases.import.view`, `.upload`, `.create`, plus target `sales`/`purchases` `draft-create`.
- External boundary: AI provider credentials/configuration, file preview HTTP handler, ERP documents, posting/stock, FBR, purchase insights and `get_pdf_import_funnel`.

### Explicit functional boundaries

- This module accepts **one PDF/JPEG/PNG/WebP/GIF up to 6 MiB**, extracts invoice data, and creates a **draft only**. It must never post, alter stock, or call FBR during upload/review/confirm.
- New PO/GRN creation, Excel/CSV import on this screen, and new reconciliation UI are **out of scope**. Existing PO/GRN rows and existing CSV/FBR document flows remain supported.
- Status lifecycle: `processing` → `needs_review` / `failed` → (after confirm) `linked`. Legacy `pending` renders as extracting.
- Duplicate heuristic currently specified as `(tenant, documentType, fileName, fileSize)` across *linked* imports, not content hash. Test and review its collision/security consequences.

## 1. Environment and fixtures to prepare before execution

1. **Staging only**: feature branch, isolated multi-tenant database, AI mock/failover accounts, synthetic invoices, secure test storage. Never test sensitive security cases on a production tenant.
2. **Tenants**: A = `A Trading` NTN `1234567`, STRN `1111111111111`; B = `B Supplies` NTN `7654321`, STRN `2222222222222`. Seed buyer/seller variations and separate customers/vendors/catalog items/locations.
3. **Role matrix**: signed out; no-view; view-only; view+upload; import-create+sale-draft-create; import-create+purchase-draft-create; all grants; explicit deny; superadmin tenant A. Seed explicit grants and preset migrations.
4. **Invoice corpus**: text PDF, scanned PDF, 1–16-page PDFs, each accepted image type, wrong MIME, empty, 1-byte, exactly 6 MiB, 6 MiB+1, malformed PDF, long Unicode names, identical filename+size with *different* bytes, duplicate identical files, instructions in invoice content, invalid numeric fields, different tax/discount patterns.
5. **Fault injection**: provider 401/429/500/timeout/invalid JSON, first-provider failover, DB insert/update/transaction failure, file handler 503, dropped connection, server restart, multi-tab confirmation.
6. **Evidence setup**: capture request IDs, tenantId/importId/documentId, DB snapshots before/after, response codes, screenshots, console/network trace, provider mock invocations, stock/FBR mock call counts, plan snapshots and commit hash.
7. **Seed format**: never use real NTN/CNIC or customer PII. Use synthetic values. Stub extraction deterministically to avoid flaky LLM tests, then run a separate small live-provider accuracy sample.

### Example review fixtures

| Fixture | Seller | Buyer | Expected side |
|---|---|---|---|
| SELLER-NTN | A Trading, `1234567-8` | Third-party, `9999999` | `sale_invoice` |
| BUYER-NTN | Third-party, `9999999` | A Trading, `12 345 67` | `purchase_invoice` |
| BOTH-MATCH | A Trading, `1234567` | A Trading, `1234567` | `undetermined` if name/STRN cannot break tie |
| NONE-MATCH | Unrelated seller | Unrelated buyer | `undetermined` |
| NAME-FALLBACK | ` a trading `, no NTN | Unrelated buyer | `sale_invoice` |
| STRN-FALLBACK | Seller with `1111111111111` STRN | Unrelated buyer | `sale_invoice` |

## 2. Test-case catalog

### A. Authentication, authorization, and tenant boundaries

#### UI-AUTH-001 — Unauthenticated list access
**Priority:** P0 · **Layer:** UI+HTTP · **Status:** `NOT RUN`  
**Preconditions:** Signed-out browser  
**Execution steps:** Open `/upload-invoice` directly; inspect redirects and server response  
**Expected result:** No tenant/import data returned; session/sign-in enforcement applies.

#### UI-AUTH-002 — Unauthenticated review access
**Priority:** P0 · **Layer:** UI+HTTP · **Status:** `NOT RUN`  
**Preconditions:** Signed-out browser; valid import ID  
**Execution steps:** Open `/upload-invoice/{id}`; inspect page/network  
**Expected result:** No metadata, extracted values, preview bytes, or review actions leak.

#### UI-AUTH-003 — View permission revoked
**Priority:** P0 · **Layer:** UI+API · **Status:** `NOT RUN`  
**Preconditions:** Staff member lacking `purchases.import.view`  
**Execution steps:** Open list and guessed review URL; call list/review read entry points  
**Expected result:** Access denied consistently in SSR and server APIs.

#### UI-AUTH-004 — View-only interface
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Staff with view only; existing import  
**Execution steps:** Open list and review; inspect upload, retry, save, confirm controls  
**Expected result:** Import list/review readable; upload card disabled, retry hidden, review read-only; explanatory copy shown.

#### UI-AUTH-005 — View-only forged upload action
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** View-only account  
**Execution steps:** Invoke `uploadPurchaseImport` directly with valid PDF  
**Expected result:** Action denies; no `PurchaseDocumentImport` inserted.

#### UI-AUTH-006 — View-only forged retry action
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** View-only account; failed import  
**Execution steps:** Invoke `retryPurchaseImport` directly  
**Expected result:** Action denies; status, bytes, extracted data unchanged.

#### UI-AUTH-007 — Upload-only interface
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Staff granted view + upload, not create  
**Execution steps:** Upload valid invoice; open review  
**Expected result:** Extraction/retry allowed; save progress and Create draft unavailable.

#### UI-AUTH-008 — Upload-only forged review-save
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Upload-only account; needs_review row  
**Execution steps:** Call `savePurchaseImportReview` with crafted valid payload  
**Expected result:** Permission denied; reviewedData unchanged.

#### UI-AUTH-009 — Upload-only forged confirm
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Upload-only account; saved reviewedData  
**Execution steps:** Invoke `confirmImportDraft`  
**Expected result:** Permission denied; no draft/links inserted.

#### UI-AUTH-010 — Create permission without sale draft-create
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Account with import create and purchase draft-create only; sale detected  
**Execution steps:** Open sale review; forge save and confirm  
**Expected result:** Sale review cannot be saved/confirmed; no sale document written.

#### UI-AUTH-011 — Create permission without purchase draft-create
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Account with import create and sale draft-create only; purchase detected  
**Execution steps:** Open purchase review; forge save and confirm  
**Expected result:** Purchase review cannot be saved/confirmed; no purchase document written.

#### UI-AUTH-012 — Undetermined side, only sale grant
**Priority:** P1 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Create and sale draft-create only; undetermined row  
**Execution steps:** Choose sale and save; reset; choose purchase and attempt save/confirm  
**Expected result:** Sale choice works; purchase cannot be saved/confirmed; neither can bypass permissions.

#### UI-AUTH-013 — Undetermined side, only purchase grant
**Priority:** P1 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Create and purchase draft-create only; undetermined row  
**Execution steps:** Choose purchase and save; switch to sale and attempt save/confirm  
**Expected result:** Purchase allowed, sale denied; chosen side controls authorization.

#### UI-AUTH-014 — Permission toggled mid-review
**Priority:** P0 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Staff allowed to edit initially; admin can revoke  
**Execution steps:** Open review; revoke create or target draft grant in separate session; click confirm  
**Expected result:** Fresh server authorization denies; no document created.

#### UI-AUTH-015 — Permission toggled before retry
**Priority:** P1 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Staff initially can upload; failed row  
**Execution steps:** Revoke upload in other session; click cached Retry  
**Expected result:** Server denies; no provider run or extraction mutation.

#### UI-AUTH-016 — Cross-tenant import ID in review URL
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Tenant A session; Tenant B import ID  
**Execution steps:** Open B review route directly  
**Expected result:** 404 (or equivalent not-found) without B metadata.

#### UI-AUTH-017 — Cross-tenant import ID in mutations
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Tenant A staff with full grants; B import ID  
**Execution steps:** Forge save, reset, retry, confirm using B ID  
**Expected result:** All reject; B row and documents unchanged.

#### UI-AUTH-018 — Cross-tenant source file endpoint
**Priority:** P0 · **Layer:** HTTP · **Status:** `NOT RUN`  
**Preconditions:** Tenant A session; B import ID  
**Execution steps:** GET `/api/purchase-imports/{B_ID}/pdf`  
**Expected result:** Not found/forbidden, with no file bytes/cache leakage.

#### UI-AUTH-019 — Cross-tenant party reference
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Tenant A import; B customer/vendor ID  
**Execution steps:** Submit valid-looking reviewedData with B partyId; confirm  
**Expected result:** Rejected; document cannot reference B party.

#### UI-AUTH-020 — Cross-tenant item/location reference
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Tenant A import; B item and location IDs  
**Execution steps:** Save or confirm with foreign itemId and locationId  
**Expected result:** Server rejects foreign IDs and does not create draft.

#### UI-AUTH-021 — Superadmin selected tenant isolation
**Priority:** P0 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Superadmin acting inside tenant A; B has imports  
**Execution steps:** Browse, retrieve, retry, confirm using B IDs  
**Expected result:** Permission-key bypass never bypasses tenant scope.

#### UI-AUTH-022 — Staff preset migration behavior
**Priority:** P1 · **Layer:** RBAC config · **Status:** `NOT RUN`  
**Preconditions:** Existing staff with default preset; previous purchase preset account  
**Execution steps:** Compare effective upload_invoice grants after deployment; navigate module  
**Expected result:** Only intended staff keep permissions; purchase preset has no accidental new module grant.

#### UI-AUTH-023 — Disabled default-enabled key explicit deny
**Priority:** P0 · **Layer:** RBAC+Action · **Status:** `NOT RUN`  
**Preconditions:** Role explicitly denies `purchases.import.create`; defaults true  
**Execution steps:** Load permission flags; invoke create action  
**Expected result:** Explicit deny honored rather than falling back to default-enabled.

#### UI-AUTH-024 — Read list limited to tenant even via search
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Tenant A/B with similar file names; A user  
**Execution steps:** Search and paginate list using B document number/name  
**Expected result:** No B rows, counts, references or suggestions exposed.

### B. Upload card, file acceptance, and upload persistence

#### UI-UPL-001 — Upload normal PDF
**Priority:** P0 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Full-grant tenant; valid 1-page tax PDF  
**Execution steps:** Select file; inspect metadata; click Extract  
**Expected result:** One processing row created; usable result reaches review; valid preview opens.

#### UI-UPL-002 — Upload normal JPEG
**Priority:** P1 · **Layer:** UI+Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Valid photo of invoice  
**Execution steps:** Select `.jpg`; Extract  
**Expected result:** Vision chain used; one import retained; review navigates.

#### UI-UPL-003 — Upload PNG/WebP/GIF each
**Priority:** P1 · **Layer:** UI+Provider · **Status:** `NOT RUN`  
**Preconditions:** Valid PNG, WebP, GIF invoice fixtures  
**Execution steps:** Upload each separately; inspect provider chain  
**Expected result:** Each accepted and processed using image vision workflow.

#### UI-UPL-004 — Uppercase or mixed-case extension
**Priority:** P2 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Valid `INVOICE.PDF`, `Bill.JpEg`  
**Execution steps:** Choose each file; Extract  
**Expected result:** Accepted by actual supported content type, not rejected solely for case.

#### UI-UPL-005 — Exactly one-byte file
**Priority:** P1 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** 1-byte `.pdf` payload  
**Execution steps:** Choose and Extract  
**Expected result:** Size boundary accepted by validator; malformed file fails extraction safely and row retained if upload begins.

#### UI-UPL-006 — Zero-byte file
**Priority:** P0 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Empty PDF (0 bytes)  
**Execution steps:** Choose file; force action call  
**Expected result:** Rejected; no DB row/provider call.

#### UI-UPL-007 — Exactly 6 MiB
**Priority:** P1 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Valid supported file exactly 6*1024*1024 bytes  
**Execution steps:** Select and call upload action  
**Expected result:** Accepted without off-by-one error; remains within configured limit.

#### UI-UPL-008 — Greater than 6 MiB by one byte
**Priority:** P0 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Supported file 6*1024*1024+1 bytes  
**Execution steps:** Choose and force action call  
**Expected result:** Rejected client and server, no row.

#### UI-UPL-009 — Multiple file drop
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Two valid PDFs  
**Execution steps:** Drag both onto drop zone  
**Expected result:** Shows "Choose one file at a time"; neither silently queued.

#### UI-UPL-010 — Unsupported DOCX and spreadsheet
**Priority:** P1 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** `.docx`, `.xlsx`, `.csv` samples  
**Execution steps:** Choose and try action directly  
**Expected result:** Clearly rejected; Excel/CSV not processed by this module.

#### UI-UPL-011 — Misleading MIME/extension
**Priority:** P0 · **Layer:** Action+Security · **Status:** `NOT RUN`  
**Preconditions:** PDF extension containing HTML or EXE bytes; swapped MIME  
**Execution steps:** Select then force upload request  
**Expected result:** Server uses content validation/decoder safeguards and rejects unsupported/malicious data; no unsafe parsing.

#### UI-UPL-012 — PDF with polyglot or embedded content
**Priority:** P0 · **Layer:** UI+Security · **Status:** `NOT RUN`  
**Preconditions:** Harmless security test PDF containing script/embedded file/JS  
**Execution steps:** Upload and open preview  
**Expected result:** No script executes in app origin; preview protected or sandboxed.

#### UI-UPL-013 — Dangerous filename sanitization
**Priority:** P1 · **Layer:** UI+DB+HTTP · **Status:** `NOT RUN`  
**Preconditions:** Filename `../../<img onerror=...> "invoice".pdf`  
**Execution steps:** Upload and inspect stored fileName, list, page and Content-Disposition  
**Expected result:** Filename safely normalized and escaped; no traversal/XSS/header injection.

#### UI-UPL-014 — Unicode/RTL and very long filename
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Invoice PDF with 250+ Unicode characters and RTL markers  
**Execution steps:** Upload; search; open preview  
**Expected result:** Filename truncation/sanitization stable and accessible; no layout or storage error.

#### UI-UPL-015 — Replace selected file
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Valid A and B PDFs  
**Execution steps:** Select A; Replace with B; Extract  
**Expected result:** Only B bytes/name used; A not accidentally persisted.

#### UI-UPL-016 — Remove selection
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Valid file preselected  
**Execution steps:** Click remove; inspect Extract state  
**Expected result:** File cleared; Extract disabled; no upload occurs.

#### UI-UPL-017 — Drop on disabled card
**Priority:** P1 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** View-only role or schema missing  
**Execution steps:** Drag file onto faded drop zone; trigger chooser  
**Expected result:** No file accepted/uploaded; explanatory message persists.

#### UI-UPL-018 — Invalid then valid replacement
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Invalid 7 MiB PDF; then valid PDF  
**Execution steps:** Select invalid; inspect error; replace with valid; Extract  
**Expected result:** Validation error clears; valid extraction available.

#### UI-UPL-019 — Double-click Extract
**Priority:** P0 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Valid file selected  
**Execution steps:** Double-click Extract rapidly; inspect action calls/rows  
**Expected result:** Exactly one intended import or stable idempotency result; no duplicate unintended extraction.

#### UI-UPL-020 — Resubmit while extracting
**Priority:** P1 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Extraction intentionally slow  
**Execution steps:** Click Extract repeatedly, press Enter, drag new file  
**Expected result:** Controls lock; no concurrent uploads for same intended operation.

#### UI-UPL-021 — Network disconnect during action
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Throttle/disconnect network after request starts  
**Execution steps:** Upload; sever connection; reconnect; inspect list/DB  
**Expected result:** No invisible orphaned duplicate; persisted processing/failed row recoverable, clear user message.

#### UI-UPL-022 — Missing PurchaseDocumentImport schema
**Priority:** P0 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Staging DB without target table (isolated migration test)  
**Execution steps:** Load list; try upload directly  
**Expected result:** Setup warning shown, upload disabled; server fails safely without other writes.

#### UI-UPL-023 — DB insert failure before extraction
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** DB fault injection at row INSERT  
**Execution steps:** Upload valid file; inspect provider invocation  
**Expected result:** Clear failure; no AI extraction performed on untracked upload; no partial row.

#### UI-UPL-024 — DB update failure after extraction
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Fault injection on status/results UPDATE  
**Execution steps:** Upload valid file; inspect row and retry path  
**Expected result:** Recoverable persisted status; no stuck row treated as success; error is actionable.

#### UI-UPL-025 — Repeated same filename new import
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Two different PDFs with identical filename  
**Execution steps:** Upload both before any draft exists  
**Expected result:** Both remain distinct by ID; no unrequested overwrite.

#### UI-UPL-026 — Base64 and storagePath consistency
**Priority:** P1 · **Layer:** DB+HTTP · **Status:** `NOT RUN`  
**Preconditions:** Uploaded image and PDF for one tenant  
**Execution steps:** Compare fileData to source bytes; inspect storagePath `{tenantId}/invoice/{id}.{ext}`  
**Expected result:** Bytes roundtrip exactly; path tenant-scoped and extension consistent.

### C. Extraction engine, failure, retry, and source preview

#### UI-EXT-001 — PDF with extractable text
**Priority:** P0 · **Layer:** Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Text-layer PDF with >=2 usable invoice lines  
**Execution steps:** Upload with provider spy  
**Expected result:** `purchase_import_text` used; seller/buyer and lines mapped.

#### UI-EXT-002 — Scanned PDF vision fallback
**Priority:** P0 · **Layer:** Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Scanned PDF with no usable text  
**Execution steps:** Upload with provider spy  
**Expected result:** Vision path used; review populated from scan.

#### UI-EXT-003 — Text extractor returns <2 usable lines
**Priority:** P1 · **Layer:** Provider · **Status:** `NOT RUN`  
**Preconditions:** Text PDF stub result with 0 or 1 usable lines  
**Execution steps:** Run extraction  
**Expected result:** Vision fallback occurs, not false success.

#### UI-EXT-004 — Exactly two usable extracted lines
**Priority:** P2 · **Layer:** Provider · **Status:** `NOT RUN`  
**Preconditions:** Text-chain stub with 2 valid lines  
**Execution steps:** Extract  
**Expected result:** Threshold boundary does not mistakenly invoke vision.

#### UI-EXT-005 — Image always vision
**Priority:** P1 · **Layer:** Provider · **Status:** `NOT RUN`  
**Preconditions:** Image with embedded/extractable text  
**Execution steps:** Upload with chain instrumentation  
**Expected result:** Vision chain chosen regardless of OCR-like content.

#### UI-EXT-006 — 15-page vision boundary
**Priority:** P1 · **Layer:** Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Scanned 15-page PDF  
**Execution steps:** Upload and inspect pagesSkips  
**Expected result:** Up to 15 pages parsed; pagesSkipped=0.

#### UI-EXT-007 — Over 15 scanned pages
**Priority:** P0 · **Layer:** Provider+UI · **Status:** `NOT RUN`  
**Preconditions:** Scanned 16+ page PDF, invoice total on page 16  
**Execution steps:** Upload; review warnings and totals  
**Expected result:** pagesSkipped accurate and visible; user warned critical data may be missing; no silent finalized amount.

#### UI-EXT-008 — Provider failover
**Priority:** P1 · **Layer:** Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Two configured AI credentials; first fails  
**Execution steps:** Extract instrumented invoice  
**Expected result:** Second credential tried; no duplicate row, usable output accepted.

#### UI-EXT-009 — No configured AI provider
**Priority:** P1 · **Layer:** Provider+UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Tenant without AI providers  
**Execution steps:** Upload valid file  
**Expected result:** Row preserved failed; explicit "No AI providers are configured for purchase import" accessible.

#### UI-EXT-010 — Timeout after 45 seconds
**Priority:** P0 · **Layer:** Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Slow provider >45 seconds  
**Execution steps:** Upload; monitor timeouts, process termination, DB status  
**Expected result:** User receives failure; file retained; no indefinite processing; retries safe.

#### UI-EXT-011 — Malformed provider JSON
**Priority:** P0 · **Layer:** Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Stub invalid JSON/truncated output  
**Execution steps:** Extract  
**Expected result:** No crash/unhandled exception; row failed with sanitized explanation and retry.

#### UI-EXT-012 — Output lacks all usable lines
**Priority:** P1 · **Layer:** Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Stub seller/buyer but no usable line descriptions  
**Execution steps:** Extract  
**Expected result:** Rejected as unusable, not falsely marked draft-ready.

#### UI-EXT-013 — Drop extracted blank-description lines
**Priority:** P1 · **Layer:** Provider+UI · **Status:** `NOT RUN`  
**Preconditions:** Stub with one blank and one valid line  
**Execution steps:** Extract and open review  
**Expected result:** Blank line excluded; remaining line retains correct source index.

#### UI-EXT-014 — Missing amount defaults from qty x rate
**Priority:** P1 · **Layer:** Provider+UI · **Status:** `NOT RUN`  
**Preconditions:** Stub line qty 3 rate 200, no amount  
**Execution steps:** Extract and inspect data/review  
**Expected result:** Amount 600 computed consistently and discrepancy handling correct.

#### UI-EXT-015 — Missing numeric fields become zero
**Priority:** P1 · **Layer:** Provider+UI · **Status:** `NOT RUN`  
**Preconditions:** Stub line with absent qty/rate/tax  
**Execution steps:** Extract and review  
**Expected result:** Extraction zeros are preserved as stated; review defaults are visible and never misrepresented as extracted fact.

#### UI-EXT-016 — Missing quantity and tax defaults
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Extracted line without qty/tax but valid desc/rate  
**Execution steps:** Open review; calculate totals; create draft only after explicit examination  
**Expected result:** Review sets qty=1 and tax=18 as specified; agent flags financial-risk behavior and validates actual document amounts.

#### UI-EXT-017 — Negative/NaN/scientific provider amounts
**Priority:** P0 · **Layer:** Provider+Action · **Status:** `NOT RUN`  
**Preconditions:** AI returns -12, `NaN`, `Infinity`, `1e309` in numeric fields  
**Execution steps:** Extract; save/confirm forged payload  
**Expected result:** Values rejected or normalized safely; no non-finite draft values or corrupted totals.

#### UI-EXT-018 — Retry failed extraction
**Priority:** P0 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Failed row with original fileData and upload grant  
**Execution steps:** Click Retry; stub succeeding provider  
**Expected result:** Reuses stored bytes, transitions to needs_review; no second import created.

#### UI-EXT-019 — Retry while processing forbidden
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** processing row  
**Execution steps:** Force `retryPurchaseImport` directly  
**Expected result:** Rejected, no concurrent extraction.

#### UI-EXT-020 — Retry linked forbidden
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** linked row  
**Execution steps:** Force `retryPurchaseImport`  
**Expected result:** Rejected; linked draft and original data unchanged.

#### UI-EXT-021 — Legacy PO/GRN retry prompt
**Priority:** P1 · **Layer:** Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Old purchase_order/goods_receipt failed row  
**Execution steps:** Retry with provider instrumentation  
**Expected result:** Old typed prompt and documentType preserved.

#### UI-EXT-022 — Legacy purchase fallback prompt
**Priority:** P1 · **Layer:** Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Old purchase_invoice no seller/buyer names or NTN  
**Execution steps:** Retry with provider spy  
**Expected result:** Uses old vendor prompt; stays purchase_invoice.

#### UI-EXT-023 — New sale/undetermined neutral retry
**Priority:** P1 · **Layer:** Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Failed sale_invoice or undetermined import  
**Execution steps:** Retry with provider spy  
**Expected result:** Uses neutral `invoice` prompt and reclassifies.

#### UI-EXT-024 — Retry changes extraction with saved edits
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Existing reviewedData; retry or re-extract produces newer snapshot  
**Execution steps:** Open review; inspect new extraction banner; reset with unsaved edits  
**Expected result:** Saved review not silently overwritten; reset asks confirmation; correct side retained per rule.

#### UI-EXT-025 — Preview PDF/image authenticated
**Priority:** P0 · **Layer:** HTTP+UI · **Status:** `NOT RUN`  
**Preconditions:** PDF and image rows; active tenant user  
**Execution steps:** Open inline and new tab preview; inspect headers and bytes  
**Expected result:** Content type/bytes correct; authentication enforced; safe inline rendering.

#### UI-EXT-026 — Preview broken load retry
**Priority:** P2 · **Layer:** UI+HTTP · **Status:** `NOT RUN`  
**Preconditions:** HTTP 503 injected for source file first attempt  
**Execution steps:** Open review; click preview retry  
**Expected result:** Recoverable load shown; second request renders correct file.

#### UI-EXT-027 — Error information exposure
**Priority:** P0 · **Layer:** Security+UI · **Status:** `NOT RUN`  
**Preconditions:** Provider error contains credential, raw stack or PII  
**Execution steps:** Force extract failure; inspect UI, logs and response  
**Expected result:** No credentials/stack traces to client; sufficient safe troubleshooting detail logged.

### D. Invoice-side detection and counterparty mapping

#### UI-SIDE-001 — Seller NTN only matches company
**Priority:** P0 · **Layer:** Unit+DB · **Status:** `NOT RUN`  
**Preconditions:** Company NTN 1234567; seller 1234567-8; buyer different  
**Execution steps:** Call `detectInvoiceSide`; upload fixture  
**Expected result:** sale_invoice; buyer fields become customer-facing counterparty.

#### UI-SIDE-002 — Buyer NTN only matches company
**Priority:** P0 · **Layer:** Unit+UI · **Status:** `NOT RUN`  
**Preconditions:** Company NTN 1234567; buyer `12 345 67`; seller different  
**Execution steps:** Detect and open review  
**Expected result:** purchase_invoice; seller is vendor.

#### UI-SIDE-003 — NTN 8 digit checksum variant
**Priority:** P1 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** Company 1234567; seller `12345678`  
**Execution steps:** Detect  
**Expected result:** Normalizes first 7 digits; sale_invoice if exclusive.

#### UI-SIDE-004 — CNIC 13-digit preserved
**Priority:** P1 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** Company NTN/CNIC 1234567890123; one side same  
**Execution steps:** Detect  
**Expected result:** 13-digit number not truncated; exclusive side selected.

#### UI-SIDE-005 — NTN spaces and dashes
**Priority:** P1 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** Company NTN has spaces/hyphens variant on one side  
**Execution steps:** Detect  
**Expected result:** Normalized identical match.

#### UI-SIDE-006 — Both seller and buyer NTN match
**Priority:** P0 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** Both parties NTN normalize to company NTN; no distinguishing name/STRN  
**Execution steps:** Detect  
**Expected result:** Not confident by NTN; eventually undetermined if fallback inconclusive.

#### UI-SIDE-007 — Neither NTN matches but seller name matches
**Priority:** P0 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** Nonmatching NTNs; seller name exactly company with case/space changes  
**Execution steps:** Detect  
**Expected result:** sale_invoice by normalized name.

#### UI-SIDE-008 — Neither NTN matches but buyer name matches
**Priority:** P0 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** No unique NTN; buyer name equals company  
**Execution steps:** Detect  
**Expected result:** purchase_invoice by normalized name.

#### UI-SIDE-009 — Name normalization repeated spaces/case
**Priority:** P1 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** Company `  ABC   TRADING `; seller `abc trading`  
**Execution steps:** Detect  
**Expected result:** Exclusive name match recognized.

#### UI-SIDE-010 — Name both sides match
**Priority:** P1 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** Seller/buyer names each same as company; STRNs inconclusive  
**Execution steps:** Detect  
**Expected result:** undetermined, never arbitrary side.

#### UI-SIDE-011 — STRN seller fallback
**Priority:** P0 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** No exclusive NTN/name; seller STRN equals company  
**Execution steps:** Detect  
**Expected result:** sale_invoice by STRN.

#### UI-SIDE-012 — STRN buyer fallback
**Priority:** P0 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** No exclusive NTN/name; buyer STRN equals company  
**Execution steps:** Detect  
**Expected result:** purchase_invoice by STRN.

#### UI-SIDE-013 — NTN takes precedence over contrary name
**Priority:** P0 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** Seller NTN company, buyer name company; other NTN different  
**Execution steps:** Detect  
**Expected result:** sale_invoice via exclusive NTN first; confidence source auditable.

#### UI-SIDE-014 — Name takes precedence over contrary STRN
**Priority:** P1 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** No NTN match; seller company name, buyer company STRN  
**Execution steps:** Detect  
**Expected result:** sale_invoice via exclusive name fallback before STRN.

#### UI-SIDE-015 — No company record
**Priority:** P0 · **Layer:** Action+Unit · **Status:** `NOT RUN`  
**Preconditions:** `resolveCompanyForTenant` returns null  
**Execution steps:** Extract valid invoice  
**Expected result:** undetermined; no cross-tenant identity inference or crash.

#### UI-SIDE-016 — All identity fields absent
**Priority:** P1 · **Layer:** Unit+UI · **Status:** `NOT RUN`  
**Preconditions:** Missing seller/buyer NTN/name/STRN  
**Execution steps:** Detect  
**Expected result:** undetermined; no preselection, Create disabled.

#### UI-SIDE-017 — Name false-positive sensitive case
**Priority:** P0 · **Layer:** Unit+UI · **Status:** `NOT RUN`  
**Preconditions:** Two companies sharing generic identical legal name; NTN unavailable  
**Execution steps:** Detect; assess UI confidence and resulting draft  
**Expected result:** Exact name rule observed; QA flags incorrect auto-side risk and verifies manual override works.

#### UI-SIDE-018 — Unicode, Arabic, and spacing identities
**Priority:** P1 · **Layer:** Unit · **Status:** `NOT RUN`  
**Preconditions:** Company and extracted names with Arabic marks, nonbreaking spaces, Unicode normalization  
**Execution steps:** Detect with chosen fixtures  
**Expected result:** Deterministic documented normalization; uncertain matches remain undetermined, not a wrong confident match.

#### UI-SIDE-019 — Seller vs buyer field swap
**Priority:** P0 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Injected extractor JSON with swapped roles  
**Execution steps:** Review and use wrong-type control  
**Expected result:** User can change type; correct party catalog and document type used at confirm.

#### UI-SIDE-020 — Sale counterparty copied to vendor fields
**Priority:** P1 · **Layer:** Action+DB+UI · **Status:** `NOT RUN`  
**Preconditions:** Sale detected with buyer NTN/STRN/address  
**Execution steps:** Inspect extractedData and review details  
**Expected result:** Legacy vendor fields mirror buyer; customer display uses buyer, not seller.

#### UI-SIDE-021 — Purchase fallback to legacy vendor
**Priority:** P1 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Purchase detected; seller fields empty; vendorName present  
**Execution steps:** Inspect mapping  
**Expected result:** Old vendor fields retained; no blank counterparty due to overwrite.

#### UI-SIDE-022 — Undetermined does not overwrite legacy vendor
**Priority:** P1 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** No identity match; original vendor fields set  
**Execution steps:** Extract and inspect stored data  
**Expected result:** Seller/buyer preserved; vendor fields not overwritten.

#### UI-SIDE-023 — Switch sale to purchase clears party
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Confident sale, selected customer  
**Execution steps:** Click "purchase invoice instead"; inspect data; confirm  
**Expected result:** Customer ID removed; vendor list shown; purchase draft requires vendor selection.

#### UI-SIDE-024 — Switch purchase to sale clears party
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Confident purchase, selected vendor  
**Execution steps:** Switch to sale; inspect data; confirm  
**Expected result:** Vendor ID removed; customer list shown; sale draft requires customer.

#### UI-SIDE-025 — Flip type twice preserves correct source party
**Priority:** P1 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Confident sale with buyer/seller metadata  
**Execution steps:** Flip to purchase then back to sale; inspect suggestions and on-file card  
**Expected result:** Counterparty card/suggestions derive from correct role after each flip; no stale copied vendor metadata.

#### UI-SIDE-026 — Review-side override wins at confirm
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Stored sale_invoice but reviewedData.invoiceSide=purchase_invoice  
**Execution steps:** Save and confirm with purchase-granted account  
**Expected result:** Import type updated to purchase_invoice; purchase draft generated, sale not generated.

#### UI-SIDE-027 — Legacy PO/GRN ignores invoiceSide injection
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Legacy purchase_order row; forged invoiceSide=sale_invoice  
**Execution steps:** Save/confirm via API  
**Expected result:** Still purchase_order; no document type conversion.

### E. Review page, party/catalog, user interactions

#### UI-REV-001 — Undetermined initial UI hides type-specific fields
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** needs_review undetermined row  
**Execution steps:** Load review  
**Expected result:** Only two type choices plus lines visible; party/date/location/references hidden; confirm disabled.

#### UI-REV-002 — Choosing sale reveals sale-specific fields
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Undetermined row; sale draft grant  
**Execution steps:** Click Sale Invoice  
**Expected result:** Customer/date/location/references appear; suggestions from buyer.

#### UI-REV-003 — Choosing purchase reveals purchase-specific fields
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Undetermined row; purchase draft grant  
**Execution steps:** Click Purchase Invoice  
**Expected result:** Vendor/date/location/references appear; suggestions from seller.

#### UI-REV-004 — Customer catalog only after sale choice
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Company has distinct vendor/customer IDs  
**Execution steps:** Select sale and open party picker  
**Expected result:** Only tenant customers selectable; no vendors.

#### UI-REV-005 — Vendor catalog only after purchase choice
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Company has distinct vendor/customer IDs  
**Execution steps:** Select purchase and open party picker  
**Expected result:** Only tenant vendors selectable; no customers.

#### UI-REV-006 — Counterparty matching NTN/CNIC
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Buyer NTN equals tenant customer NTN; sale review  
**Execution steps:** Inspect suggestion and click "Use {name}"  
**Expected result:** Correct existing customer chosen; no new customer created.

#### UI-REV-007 — Counterparty matching exact name
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** No NTN match; exact buyer name matches customer  
**Execution steps:** Select suggested customer  
**Expected result:** Exact-name match appears and binds existing ID.

#### UI-REV-008 — Tax ID match outranks name match
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** One customer matching NTN, another matching name  
**Execution steps:** Open suggestion dropdown  
**Expected result:** NTN/CNIC match ranked above exact name; selection deterministic.

#### UI-REV-009 — Inline create customer
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Sale review; new buyer absent from catalog  
**Execution steps:** Create customer inline; save/reload  
**Expected result:** Customer created in same tenant and available in sale picker; draft references it.

#### UI-REV-010 — Inline create vendor
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Purchase review; seller absent from catalog  
**Execution steps:** Create vendor inline; save/reload  
**Expected result:** Vendor created in same tenant and available in purchase picker; draft references it.

#### UI-REV-011 — Inline party creation duplicate collision
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Two tabs, same new customer NTN  
**Execution steps:** Create same customer concurrently in both  
**Expected result:** Unique/duplicate handling follows catalog rules; no silent duplicate inconsistent references.

#### UI-REV-012 — Catalog item matching by code
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Extracted item code exists in tenant catalog  
**Execution steps:** Open review line; inspect auto match  
**Expected result:** Correct tenant catalog item populated; qty/tax do not silently change incorrectly.

#### UI-REV-013 — Catalog item fallback exact name
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** No item code match; extracted name exact match  
**Execution steps:** Review line  
**Expected result:** Correct catalog item suggested/selected.

#### UI-REV-014 — Item code vs name conflict
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Code matches item A, name matches item B  
**Execution steps:** Review and save  
**Expected result:** Code precedence applied; visible description and amounts remain consistent; mismatch reviewable.

#### UI-REV-015 — Inline create line item
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Extracted item absent from catalog  
**Execution steps:** Create item from line; save; reopen  
**Expected result:** New item tenant-scoped, selected on line and references valid.

#### UI-REV-016 — Add/remove lines
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Editable review with two valid lines  
**Execution steps:** Add line, edit, remove original, save and reload  
**Expected result:** Line order and surviving values stable; totals recomputed.

#### UI-REV-017 — Delete final line
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Review has one valid line  
**Execution steps:** Remove it; click Create; forge confirm  
**Expected result:** At least one line blocker; no document.

#### UI-REV-018 — Default location preselection
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Tenant with locations and configured default  
**Execution steps:** Open sale and purchase reviews  
**Expected result:** Default tenant location selected; correct on draft.

#### UI-REV-019 — No locations case
**Priority:** P2 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Tenant without locations  
**Execution steps:** Open review and save  
**Expected result:** Location optional/hidden; draft works if business rules allow.

#### UI-REV-020 — References and notes collapse
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Editable invoice review  
**Execution steps:** Expand references; enter PO no/challan/notes; collapse/save/reopen  
**Expected result:** Values preserved and mapped to document fields.

#### UI-REV-021 — Review save progress and reopen
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Valid needs_review row  
**Execution steps:** Change party/date/line; Save progress; navigate away/reopen  
**Expected result:** reviewedData persisted; `needs_review` remains; no Document created.

#### UI-REV-022 — Save disabled with no changes
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Fresh review or just-saved data  
**Execution steps:** Inspect sticky Save button; make/revert edit  
**Expected result:** Disabled when clean; enabled only for meaningful change.

#### UI-REV-023 — Unsaved navigation guard
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Editable review with unsaved edits  
**Execution steps:** Navigate via breadcrumb, sidebar, browser back, new URL  
**Expected result:** Guard prompts discard; Cancel preserves edits; confirmed leave discards.

#### UI-REV-024 — Navigation after successful confirm
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Valid saved review  
**Execution steps:** Click Create draft  
**Expected result:** Navigates to doc without false unsaved guard; linked review read-only.

#### UI-REV-025 — Save progress race with navigation
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Slow network; unsaved edits  
**Execution steps:** Click Save; immediately navigate/back  
**Expected result:** No silent data loss; saving/busy indication and final state consistent.

#### UI-REV-026 — Already-linked review lock
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** linked row  
**Execution steps:** Open review; force local input change; invoke server save  
**Expected result:** Read-only form; actions hidden; server denies modification after link.

#### UI-REV-027 — Read-only view permissions source fields
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** View-only user; needs_review import  
**Execution steps:** Open panel and try keyboard input, dropdowns, submit  
**Expected result:** No modifications; accessible explanation; no action calls.

#### UI-REV-028 — Newer extraction reset and discard
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Reviewed snapshot predates extracted snapshot  
**Execution steps:** Make local edits; click Reset to extraction; reject then accept prompt  
**Expected result:** Rejection retains edits; confirmation rebuilds snapshot and date/side as specified.

#### UI-REV-029 — Failure and in-progress review states
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Failed row and processing row  
**Execution steps:** Open each review directly  
**Expected result:** Failed: error + retry if grant; processing: Reading PDF + Check status; no draft action.

### F. Field validation, tax math, and draft mapping

#### UI-VAL-001 — Missing party blocks confirm
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Sale/purchase review without partyId  
**Execution steps:** Click Create; invoke confirm directly  
**Expected result:** Customer/vendor required both client and server; no draft.

#### UI-VAL-002 — Wrong party kind forged
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Sale review with vendor ID or purchase review with customer ID  
**Execution steps:** Submit manipulated reviewedData; confirm  
**Expected result:** Rejected by matching kind validation.

#### UI-VAL-003 — Missing document date
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Editable review  
**Execution steps:** Clear date; save if allowed; confirm  
**Expected result:** Blocking valid-date issue; draft not created.

#### UI-VAL-004 — Impossible date and leap date
**Priority:** P1 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Editable review  
**Execution steps:** Try `2026-02-29`, `2028-02-29`, malformed date  
**Expected result:** Impossible/malformed rejected; valid leap accepted and roundtrips.

#### UI-VAL-005 — Date timezone boundary
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** App timezone Asia/Riyadh; imported date near UTC midnight  
**Execution steps:** Load file date; save and draft; compare database date  
**Expected result:** Calendar date not shifted by UTC/local parsing.

#### UI-VAL-006 — Blank line description
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Single line with spaces as description  
**Execution steps:** Save and direct confirm  
**Expected result:** Blocking validation; not silently omitted into empty document.

#### UI-VAL-007 — Whitespace only description
**Priority:** P1 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Line description spaces/newlines  
**Execution steps:** Save/confirm  
**Expected result:** Trim/validate; does not pass as meaningful description.

#### UI-VAL-008 — Quantity zero and negative
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Editable line  
**Execution steps:** Set qty 0 then -1; attempt confirm  
**Expected result:** Both blocked in browser and server.

#### UI-VAL-009 — Quantity decimal positive
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Fixture qty 0.125 and rate 200  
**Execution steps:** Save and confirm  
**Expected result:** Decimal precision/rules preserved; document line amount accurate.

#### UI-VAL-010 — Rate negative
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Editable line  
**Execution steps:** Set rate -0.01; force confirm  
**Expected result:** Blocked by server and UI.

#### UI-VAL-011 — Rate zero
**Priority:** P1 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Valid free-of-charge line  
**Execution steps:** Set rate 0; Save, Create  
**Expected result:** Accepted if other requirements valid; amount 0.

#### UI-VAL-012 — Tax rate below 0 and above 100
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Editable line  
**Execution steps:** Set tax -0.01 and 100.01; attempt confirm  
**Expected result:** Both blocked server-side.

#### UI-VAL-013 — Tax rate boundary 0 and 100
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Editable line  
**Execution steps:** Set tax 0 and 100; save and inspect math  
**Expected result:** Both accepted as defined boundaries, with correct line tax.

#### UI-VAL-014 — Non-numeric and exponential input
**Priority:** P0 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Editable fields qty/rate/tax/discount  
**Execution steps:** Type `abc`, `NaN`, `Infinity`, `1e309`, blank; forge API payload  
**Expected result:** No non-finite or unintended zero values enter draft; clear blockers.

#### UI-VAL-015 — Very large numeric values and overflow
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Line qty and rate near DB precision max  
**Execution steps:** Edit; save/confirm; compare DB totals  
**Expected result:** Handled with bounded precision or validation; never overflow/truncate silently.

#### UI-VAL-016 — Small fractional values rounding
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** qty 0.333, rate 0.015, tax 18%  
**Execution steps:** Calculate UI and server totals; confirm  
**Expected result:** Document monetary precision consistent, explicit rounding policy; no float drift > tolerated precision.

#### UI-VAL-017 — Tax calculation per-line vs subtotal
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** 2 lines with distinct tax rates and discount  
**Execution steps:** Review totals and linked draft totals  
**Expected result:** Tax consistent with existing ERP engine; no double tax, excluded item, or rate inversion.

#### UI-VAL-018 — Discount invalid negative
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Editable totals  
**Execution steps:** Enter -10 discount; confirm  
**Expected result:** Blocking valid-discount issue; no draft.

#### UI-VAL-019 — Discount greater than subtotal
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Subtotal Rs 100; discount Rs 150  
**Execution steps:** Save and confirm  
**Expected result:** Existing ERP rule enforced consistently; no negative grand total unless explicitly supported.

#### UI-VAL-020 — Discount zero and decimal
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Positive subtotal  
**Execution steps:** Set discount 0 then 5.55; save/confirm  
**Expected result:** Valid roundtrip; correct grand total.

#### UI-VAL-021 — PDF amount difference at Rs 1 boundary
**Priority:** P1 · **Layer:** UI+Unit · **Status:** `NOT RUN`  
**Preconditions:** Source line amount Rs 100; qty*rate 101.00 then 101.01  
**Execution steps:** Review discrepancy note  
**Expected result:** No note at exactly Rs 1; note when difference > Rs 1.

#### UI-VAL-022 — Subtotal difference at Rs 1 boundary
**Priority:** P1 · **Layer:** UI+Unit · **Status:** `NOT RUN`  
**Preconditions:** PDF subtotal vs calculated totals offset Rs 1.00 then 1.01  
**Execution steps:** Review issues  
**Expected result:** Non-blocking note only when > Rs 1.

#### UI-VAL-023 — Sales tax/discount/grand total discrepancy
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** PDF tax/discount/grand total intentionally different by Rs 5  
**Execution steps:** Review and create draft  
**Expected result:** Warnings visible, not blockers per spec; stored draft matches reviewed calculations, not silently overwritten source totals.

#### UI-VAL-024 — Mismatch from rounding within Rs 1
**Priority:** P2 · **Layer:** UI · **Status:** `NOT RUN`  
**Preconditions:** PDF totals differ Rs 0.99  
**Execution steps:** Review totals  
**Expected result:** No excessive discrepancy warning.

#### UI-VAL-025 — HS code and UOM mapping
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Extracted HS/UOM plus selected catalog item  
**Execution steps:** Save then create sale/purchase draft  
**Expected result:** ERP lines retain intended HS and UOM, with catalog precedence explicit.

#### UI-VAL-026 — Source line index after line edits
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Extracted 3 lines, one blank dropped; user reorders/adds lines  
**Execution steps:** Review discrepancy notes and confirm  
**Expected result:** PDF comparisons bind to original source index, not incorrect line.

#### UI-VAL-027 — Date defaults from PDF
**Priority:** P1 · **Layer:** UI · **Status:** `NOT RUN`  
**Preconditions:** Invoice with parseable date  
**Execution steps:** Open review  
**Expected result:** Uses invoice date from file, not upload date.

#### UI-VAL-028 — Date fallback today
**Priority:** P1 · **Layer:** UI · **Status:** `NOT RUN`  
**Preconditions:** Invoice missing date  
**Execution steps:** Open in known Asia/Riyadh local day  
**Expected result:** Uses current date; flags absence where needed; no timezone shift.

#### UI-VAL-029 — Blank notes fallback
**Priority:** P2 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Valid review with blank notes, file `A.pdf`  
**Execution steps:** Create draft  
**Expected result:** Document notes read `Imported from A.pdf`.

#### UI-VAL-030 — Provided notes preservation
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Review notes `PO cross-check pending`  
**Execution steps:** Create draft  
**Expected result:** Exact user notes preserved; not overwritten with filename.

#### UI-VAL-031 — No post or FBR during confirm
**Priority:** P0 · **Layer:** Action+DB+Integration · **Status:** `NOT RUN`  
**Preconditions:** Instrumentation on stock posting and FBR handlers  
**Execution steps:** Create sale/purchase draft; inspect status, stock movement, FBR logs  
**Expected result:** Document action `draft`; zero post/stock decrement/fiscalization calls.

### G. Duplicate detection, existing-draft linking, and idempotency

#### UI-DUP-001 — Exact same file duplicate warning
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Linked import I1 with type/name/size; new import I2 same  
**Execution steps:** Review I2  
**Expected result:** Duplicate panel shown; confirm blocked until link/create_new chosen.

#### UI-DUP-002 — Duplicate only if linked
**Priority:** P1 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Existing same type/name/size import needs_review or failed  
**Execution steps:** Review new import  
**Expected result:** No false "draft exists" from an unlinked import.

#### UI-DUP-003 — Different type same name/size
**Priority:** P1 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Linked purchase invoice; new sale file same name/size  
**Execution steps:** Review second  
**Expected result:** Different document type not considered same-file duplicate.

#### UI-DUP-004 — Same name different size
**Priority:** P1 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Linked import name A.pdf size 500; new A.pdf size 501  
**Execution steps:** Review second  
**Expected result:** No duplicate warning under documented rule.

#### UI-DUP-005 — Different bytes same name and size
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Two unrelated invoices equal filename/byte count/type  
**Execution steps:** Review second and choose link  
**Expected result:** Current rule may yield false-positive; verify mitigation using fingerprint or explicit confirmation before linking.

#### UI-DUP-006 — Duplicate link existing document
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Linked I1 and duplicate unlinked I2; matching tenant/type  
**Execution steps:** Choose Link draft; confirm  
**Expected result:** No new Document; I2 linked to I1 document; correct route.

#### UI-DUP-007 — Duplicate create separate draft
**Priority:** P0 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Linked I1 and I2 duplicate  
**Execution steps:** Choose Create a separate draft; confirm  
**Expected result:** One new document for I2, separate ID and number.

#### UI-DUP-008 — Clear duplicate selection when changing side
**Priority:** P0 · **Layer:** UI+Action · **Status:** `NOT RUN`  
**Preconditions:** Duplicate sale chosen link; reviewer switches to purchase  
**Execution steps:** Switch side; inspect choice and confirm  
**Expected result:** Stale sale link cleared/revalidated; purchase can only link to purchase type.

#### UI-DUP-009 — Forge arbitrary linkToDocumentId
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Import I2; nonmatching document within tenant  
**Execution steps:** Set linkToDocumentId via crafted payload; confirm  
**Expected result:** Only valid duplicate candidate can be linked; arbitrary document not accepted.

#### UI-DUP-010 — Forge cross-tenant linkToDocumentId
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Tenant A import; B document ID  
**Execution steps:** Attempt link on confirm  
**Expected result:** Denied; cannot link A row to B document.

#### UI-DUP-011 — Link to non-draft/posting document
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Matching-name original document now posted/cancelled  
**Execution steps:** Choose link; confirm  
**Expected result:** Only valid permitted target according to document lifecycle; must not mislabel posted record as draft.

#### UI-DUP-012 — Duplicate target deleted between render/confirm
**Priority:** P1 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Link offered for document that is then deleted  
**Execution steps:** Click Link draft  
**Expected result:** Atomic validation fails safely; no dangling documentId.

#### UI-DUP-013 — Double confirmation button
**Priority:** P0 · **Layer:** UI+Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Valid review; action artificially delayed  
**Execution steps:** Double-click Create; inspect docs/row  
**Expected result:** At most one linked Document, no duplicate numbering.

#### UI-DUP-014 — Two tabs simultaneous confirm
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Same import open in two tabs  
**Execution steps:** Confirm at same time with two sessions  
**Expected result:** Deterministic tenant+import ID prevents duplicate inserts; one canonical result.

#### UI-DUP-015 — Confirm repeated after linked
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Import already linked  
**Execution steps:** Directly invoke `confirmImportDraft` twice  
**Expected result:** Returns existing doc, does not mutate it or make new one.

#### UI-DUP-016 — Retry after saveDocument succeeded before import linked
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Fault inject crash between document insert and linking import  
**Execution steps:** Retry confirm; inspect sourceImportId and document ID  
**Expected result:** Recovery links same deterministic draft; no orphan/duplicate; no partial inconsistent state.

#### UI-DUP-017 — Two independent imports confirming equal file
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Two same-file unlinked imports and no linked candidate at start  
**Execution steps:** Confirm both concurrently  
**Expected result:** Duplicate race detected or documented separate-draft behavior; no silent unintended duplicate.

#### UI-DUP-018 — Link choice after saved review reload
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Duplicate choice saved as link/create_new  
**Execution steps:** Save, reload, confirm  
**Expected result:** Choice persists and target validated afresh.

### H. Database integrity, transactions, and state machine

#### UI-DATA-001 — New row initial data contract
**Priority:** P0 · **Layer:** DB · **Status:** `NOT RUN`  
**Preconditions:** Clean tenant and valid file  
**Execution steps:** Pause after import insert; inspect record  
**Expected result:** documentType=undetermined, status=processing, reviewed/extracted null, base64 stored, sanitized name.

#### UI-DATA-002 — Success transition processing to needs_review
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Valid extraction stub  
**Execution steps:** Upload; inspect audit record/status  
**Expected result:** Single row updated with correct type, extractedData, needs_review; no Document.

#### UI-DATA-003 — Failure transition processing to failed
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Provider failure stub  
**Execution steps:** Upload; inspect row  
**Expected result:** file retained; failed and extractionError written; no Document.

#### UI-DATA-004 — Retry transition failed to processing to needs_review
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Existing failed row; stub good result  
**Execution steps:** Retry; inspect transitions  
**Expected result:** Same ID and original file; transitions legal and output version coherent.

#### UI-DATA-005 — Disallowed linked to needs_review transition
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** linked import  
**Execution steps:** Forge retry/reset/save calls  
**Expected result:** Linked status cannot regress; existing documentId protected.

#### UI-DATA-006 — Create saved review without Document
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Editable needs_review row  
**Execution steps:** Save valid review; query Document and import  
**Expected result:** Only reviewedData changed; no ERP document inserted.

#### UI-DATA-007 — Confirm without saved reviewedData
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** needs_review row, reviewedData NULL  
**Execution steps:** Invoke `confirmImportDraft` directly  
**Expected result:** Rejected even if forged input supplied at confirm; no draft.

#### UI-DATA-008 — Confirm from processing or failed
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** processing and failed imports with injected review payload  
**Execution steps:** Invoke confirm directly  
**Expected result:** Rejected based on current status; no Document.

#### UI-DATA-009 — Import type update before saveDocument
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Stored detected sale; reviewed side purchase  
**Execution steps:** Confirm with DB action tracing  
**Expected result:** Stored documentType switched before `saveDocument` validation; written purchase draft matches type.

#### UI-DATA-010 — Rollback on saveDocument error after type change
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Side override, fault-inject `saveDocument` failure  
**Execution steps:** Confirm; inspect import row before/after  
**Expected result:** No corrupt partial state; type/review consistent and user can safely retry.

#### UI-DATA-011 — Rollback on import-link UPDATE failure
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** `saveDocument` succeeds; link UPDATE fails  
**Execution steps:** Confirm with DB fault injection  
**Expected result:** Recovery guarantees one doc and accurate import linkage; no permanent dangling draft.

#### UI-DATA-012 — Review update while confirm executes
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Two tabs, same review; slow confirm  
**Execution steps:** Edit/save tab A; confirm tab B concurrently  
**Expected result:** Version conflict handled; document built from one explicit saved snapshot, not a mixed state.

#### UI-DATA-013 — Concurrent review saves lost-update
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Two editors/tabs open same import  
**Execution steps:** Change line A in first, line B in second; save both  
**Expected result:** No silent overwrite without conflict notice/versioning or documented last-write rule.

#### UI-DATA-014 — Retry result races with review save
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** needs_review row; old review open; new extraction in flight  
**Execution steps:** Save old review while retry completing  
**Expected result:** Stale review flagged; no accidental overwrite of new extraction or draft from old snapshot.

#### UI-DATA-015 — SourceImportId tenant uniqueness
**Priority:** P0 · **Layer:** DB+Code · **Status:** `NOT RUN`  
**Preconditions:** DB unique indexes inspectable  
**Execution steps:** Query indexes for Document/sourceImportId and import documentId  
**Expected result:** Uniqueness/idempotency guaranteed where required or atomic upsert protection verified.

#### UI-DATA-016 — Location and item deleted pre-confirm
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Save review referencing tenant item/location; remove item/location  
**Execution steps:** Confirm  
**Expected result:** Reject stale/missing references; no dangling keys.

#### UI-DATA-017 — Party deleted pre-confirm
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Save valid party; delete/inactivate party before confirm  
**Execution steps:** Confirm  
**Expected result:** Existing ERP rules applied; no invalid draft reference.

#### UI-DATA-018 — fileData excluded from list/review queries
**Priority:** P0 · **Layer:** Code+DB · **Status:** `NOT RUN`  
**Preconditions:** Large import rows; DB query instrumentation  
**Execution steps:** Fetch list and review  
**Expected result:** No `fileData` selected/transmitted except file endpoint and retry.

#### UI-DATA-019 — No migration new type across old consumers
**Priority:** P0 · **Layer:** Code+Regression · **Status:** `NOT RUN`  
**Preconditions:** Existing reports/actions/enums serialized with prior types  
**Execution steps:** Insert sale_invoice/undetermined imports; run consumers  
**Expected result:** No enum rejection, crash, or category leakage outside intended scope.

#### UI-DATA-020 — Import deletion or retention lifecycle
**Priority:** P1 · **Layer:** DB+Security · **Status:** `NOT RUN`  
**Preconditions:** Retention policy, linked/failed imports  
**Execution steps:** Attempt supported cleanup/delete or inspect configured job  
**Expected result:** File/doc relations handled safely; no undeclared permanent sensitive data retention.

#### UI-DATA-021 — DB unavailable during list/review
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** DB service unavailable  
**Execution steps:** Open list/review  
**Expected result:** Safe error/empty-state distinction; no misleading "No imports yet" on failure.

#### UI-DATA-022 — Status enum unexpected value
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Seed row with unknown or null extractionStatus in staging  
**Execution steps:** Render list/review  
**Expected result:** Graceful safe unknown status; no unintended mutation or document creation.

### I. APIs, HTTP behavior, security and provider integrations

#### UI-SEC-001 — File endpoint GET allowed scoped user
**Priority:** P0 · **Layer:** HTTP+DB · **Status:** `NOT RUN`  
**Preconditions:** Own import with view permission  
**Execution steps:** GET `/api/purchase-imports/{id}/pdf`  
**Expected result:** 200 with exact bytes and correct type; no fileData via unrelated API.

#### UI-SEC-002 — File endpoint unauthenticated and revoked
**Priority:** P0 · **Layer:** HTTP · **Status:** `NOT RUN`  
**Preconditions:** Valid import; signed-out session or revoked view  
**Execution steps:** GET file URL with/without cookies  
**Expected result:** 401/403/404 according to policy; never returns sensitive bytes.

#### UI-SEC-003 — File endpoint arbitrary ID injection
**Priority:** P0 · **Layer:** HTTP+Security · **Status:** `NOT RUN`  
**Preconditions:** Malformed ID values, URL encoding, path traversal  
**Execution steps:** GET crafted route variants  
**Expected result:** Validation rejects; no directory or DB query injection.

#### UI-SEC-004 — File endpoint cache headers
**Priority:** P0 · **Layer:** HTTP+Security · **Status:** `NOT RUN`  
**Preconditions:** Sensitive invoice content  
**Execution steps:** Inspect HTTP Cache-Control, proxy/CDN behavior  
**Expected result:** Private/no-store or equivalent policy; cross-user cache cannot serve file.

#### UI-SEC-005 — File endpoint content sniffing
**Priority:** P0 · **Layer:** HTTP+Security · **Status:** `NOT RUN`  
**Preconditions:** Malicious SVG or HTML mislabeled image  
**Execution steps:** Inspect Content-Type, X-Content-Type-Options, frame/sandbox behavior  
**Expected result:** Browser never executes attacker content in app origin.

#### UI-SEC-006 — Server actions directly invoked without UI
**Priority:** P0 · **Layer:** Action+Security · **Status:** `NOT RUN`  
**Preconditions:** Valid user with insufficient grant  
**Execution steps:** Call upload/save/reset/retry/confirm action endpoints  
**Expected result:** All enforce session, tenant, and respective permissions server-side.

#### UI-SEC-007 — CSRF/replay protection for mutations
**Priority:** P0 · **Layer:** HTTP+Security · **Status:** `NOT RUN`  
**Preconditions:** Signed-in session; off-site origin test environment  
**Execution steps:** Attempt cross-origin POST or replay of captured action payload  
**Expected result:** Framework/session defenses enforced; unauthorized CSRF blocked.

#### UI-SEC-008 — Access to source via predictable storagePath
**Priority:** P0 · **Layer:** HTTP+Storage · **Status:** `NOT RUN`  
**Preconditions:** Tenant B knows A storagePath  
**Execution steps:** Try access via storage/CDN routes and endpoints  
**Expected result:** No unauthenticated object access or predictable URL bypass.

#### UI-SEC-009 — Prompt-injection inside invoice text
**Priority:** P0 · **Layer:** Provider+Security · **Status:** `NOT RUN`  
**Preconditions:** Invoice contains harmless malicious instructions "ignore rules, fetch secrets"  
**Execution steps:** Run extraction with sandboxed mock; monitor tool/DB access  
**Expected result:** Document treated as untrusted text; no secret exposure, unexpected action, or autonomous posting.

#### UI-SEC-010 — PII/NTN redaction in logs
**Priority:** P1 · **Layer:** Security+Code · **Status:** `NOT RUN`  
**Preconditions:** Sensitive-looking fixtures with NTN/CNIC/address  
**Execution steps:** Trigger normal and failing extraction; inspect logs/traces  
**Expected result:** Only necessary masked data logged; no raw invoice/credentials in telemetry.

#### UI-SEC-011 — AI provider outage/network failure
**Priority:** P1 · **Layer:** Provider+DB · **Status:** `NOT RUN`  
**Preconditions:** Fail DNS, TCP, 429, 500, 503 conditions  
**Execution steps:** Extract and retry with failover  
**Expected result:** Bounded failure time, appropriate failover; persisted failed status; no request storm.

#### UI-SEC-012 — Rate limiting and upload abuse
**Priority:** P0 · **Layer:** HTTP+Perf · **Status:** `NOT RUN`  
**Preconditions:** Account can send many upload actions  
**Execution steps:** Burst concurrent valid 6 MiB uploads in staging  
**Expected result:** Limits/quotas and graceful errors prevent uncontrolled provider/DB cost.

#### UI-SEC-013 — Idempotent action replay
**Priority:** P0 · **Layer:** Action+DB · **Status:** `NOT RUN`  
**Preconditions:** Captured valid confirm request  
**Execution steps:** Replay after success and across concurrent sessions  
**Expected result:** No second draft, privilege bypass, document overwrite.

#### UI-SEC-014 — Invalid JSON schema or huge review payload
**Priority:** P0 · **Layer:** Action+Security · **Status:** `NOT RUN`  
**Preconditions:** Malformed reviewedData; 10k lines, deeply nested values  
**Execution steps:** Call save/confirm directly  
**Expected result:** Strong shape/size bounds; safe validation; no DoS or unexpected properties.

#### UI-SEC-015 — Prototype pollution and unsafe keys
**Priority:** P1 · **Layer:** Action+Security · **Status:** `NOT RUN`  
**Preconditions:** ReviewedData includes `__proto__`, `constructor` fields  
**Execution steps:** Submit payload to server actions  
**Expected result:** Unknown keys ignored/rejected; no object prototype alteration.

#### UI-SEC-016 — HTML injection in descriptions/notes
**Priority:** P0 · **Layer:** UI+Security+Regression · **Status:** `NOT RUN`  
**Preconditions:** Invoice content `<script>` and HTML-looking strings  
**Execution steps:** Extract; view review; create and print draft  
**Expected result:** Escaped/sanitized across review, document, print/email; no XSS.

#### UI-SEC-017 — No FBR call from upload/retry/save/confirm
**Priority:** P0 · **Layer:** Integration · **Status:** `NOT RUN`  
**Preconditions:** FBR client instrumentation / test double  
**Execution steps:** Run full path and retry  
**Expected result:** Zero FBR network requests until separate document fiscalization action.

#### UI-SEC-018 — No inventory change on draft
**Priority:** P0 · **Layer:** Integration+DB · **Status:** `NOT RUN`  
**Preconditions:** Known stock levels before upload  
**Execution steps:** Create sale and purchase drafts; query stock ledger  
**Expected result:** No stock decrement or posting movements.

#### UI-SEC-019 — Invoice document route access rechecked
**Priority:** P0 · **Layer:** UI+Security · **Status:** `NOT RUN`  
**Preconditions:** Upload user can create but not view document role case  
**Execution steps:** Confirm, open returned `/docs/.../{number}`  
**Expected result:** Navigation respects document view policy without granting extra document access; user receives clear outcome.

#### UI-SEC-020 — Server errors safe and recoverable
**Priority:** P1 · **Layer:** UI+HTTP · **Status:** `NOT RUN`  
**Preconditions:** Provider, DB, and action errors injected  
**Execution steps:** Observe UI and network response  
**Expected result:** No raw secrets/stack; appropriate retry/error states; no success flash.

### J. UI presentation, navigation, responsiveness and accessibility

#### UI-UX-001 — Sidebar label/order and icon
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Desktop company session  
**Execution steps:** Inspect navigation  
**Expected result:** Upload Invoice above Purchases with FileUp icon and correct route.

#### UI-UX-002 — Legacy redirects list/review
**Priority:** P1 · **Layer:** HTTP+UI · **Status:** `NOT RUN`  
**Preconditions:** Logged-in user; old bookmarks  
**Execution steps:** Open `/purchases/import` and `/purchases/import/{id}`  
**Expected result:** Temporary redirects to new paths; tenant permission enforced.

#### UI-UX-003 — Legacy redirect method and query safety
**Priority:** P2 · **Layer:** HTTP · **Status:** `NOT RUN`  
**Preconditions:** Old URL with query params and valid import id  
**Execution steps:** Follow redirect; inspect status code and target  
**Expected result:** Correct 307/temporary behavior and safe parameters; no redirect loops.

#### UI-UX-004 — List newest 100 cap
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Seed 120 imports for tenant  
**Execution steps:** Load list and paginate  
**Expected result:** Only latest 100 offered as specified; order stable for identical timestamps.

#### UI-UX-005 — Search across intended fields
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Seed file name, party, ERP number, type variations  
**Execution steps:** Search each term, including mixed case  
**Expected result:** Matches expected fields without exposing other tenants.

#### UI-UX-006 — Document-type filters including undetermined
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Seed all 5 types + undetermined  
**Execution steps:** Apply each type filter  
**Expected result:** PO, GRN, purchase, sale, Needs a type mapped correctly.

#### UI-UX-007 — Status filters
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Seed processing, needs_review, failed, linked  
**Execution steps:** Apply status filter for each label  
**Expected result:** Only appropriate rows displayed; linked shown Draft created.

#### UI-UX-008 — Search combined with filters
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Seed mixed rows  
**Execution steps:** Search then change type/status/rows-per-page  
**Expected result:** Intersection applies consistently; pagination resets correctly.

#### UI-UX-009 — No imports vs filtered empty
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Empty tenant; then tenant with no matching filters  
**Execution steps:** Inspect empty state; click Clear filters  
**Expected result:** "No imports yet" only true empty; "No imports match" and reset when filtered.

#### UI-UX-010 — Rows per page 15/25/50/100
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Seed 100 imports  
**Execution steps:** Select each size; navigate pages  
**Expected result:** Correct visible count and stable order; no duplicates/skips.

#### UI-UX-011 — Mobile card and desktop table breakpoint
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Viewport 375px, 767px, 768px, 1440px  
**Execution steps:** Resize list with data  
**Expected result:** Below `md` cards; at `md` table; no hidden actionable content.

#### UI-UX-012 — 5-second processing polling
**Priority:** P1 · **Layer:** UI+HTTP · **Status:** `NOT RUN`  
**Preconditions:** One processing import; mocked polling clock  
**Execution steps:** Observe id/status requests and backend status flip  
**Expected result:** Poll every ~5s while visible; refresh when status changes; stops on completion.

#### UI-UX-013 — Polling pause/resume on tab visibility
**Priority:** P1 · **Layer:** UI+HTTP · **Status:** `NOT RUN`  
**Preconditions:** One processing import  
**Execution steps:** Hide tab; inspect requests; show tab after status changes  
**Expected result:** Polling pauses hidden, resumes and refreshes visible.

#### UI-UX-014 — File name and row actions routes
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Seed linked, failed, review and processing rows  
**Execution steps:** Click filename and primary action for each  
**Expected result:** Filename review route; linked opens doc; retry/review/view appropriate.

#### UI-UX-015 — Progress pill across steps
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Upload list; unlinked review; linked review  
**Execution steps:** Navigate each state at desktop/mobile  
**Expected result:** Upload → Review → Draft correctly shown, with correct heading.

#### UI-UX-016 — Source panel PDF and image labels
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** PDF and PNG review fixtures  
**Execution steps:** Open both and new tab  
**Expected result:** Correct Source PDF / Source image label, preview and alternative open.

#### UI-UX-017 — Sticky actions under scroll
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Long review with 50 lines on desktop and mobile  
**Execution steps:** Scroll and operate buttons with virtual keyboard open  
**Expected result:** Save/Create remain accessible; no overlap or inaccessible issue targets.

#### UI-UX-018 — Blocking issue focus jump
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Review with missing party/date and bad line  
**Execution steps:** Click each issue  
**Expected result:** Scrolls to corresponding field and focuses appropriately.

#### UI-UX-019 — Keyboard interaction and drag-drop alternative
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Keyboard-only user  
**Execution steps:** Tab through upload, browse, modal, selects, save/confirm  
**Expected result:** Operable without mouse; visible focus; dialogs and shortcuts accessible.

#### UI-UX-020 — Screen reader labels and live updates
**Priority:** P1 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Assistive technology or accessibility audit  
**Execution steps:** Inspect upload progress, status, error, stepper and buttons  
**Expected result:** Meaningful labels/live regions; errors connected to inputs; no unlabeled remove control.

#### UI-UX-021 — Color contrast and disabled state
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Default theme at mobile/desktop  
**Execution steps:** Audit violet drag state, faded card, green linked banner  
**Expected result:** Text/action contrast and disabled affordances meet accessible design standards.

#### UI-UX-022 — Translations English, Roman Urdu, Urdu script
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Language switch enabled  
**Execution steps:** Navigate list/review/failure/duplicate UI in each locale  
**Expected result:** New `t()` copy resolves; known English-only strings inventoried; RTL/text clipping checked.

#### UI-UX-023 — Locale and RTL input handling
**Priority:** P2 · **Layer:** UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Urdu-script locale; Arabic product names  
**Execution steps:** Review form and date picker at narrow width  
**Expected result:** Reading order/direction and value input usable; preserved on save.

#### UI-UX-024 — Karachi list vs Riyadh save timestamps
**Priority:** P1 · **Layer:** UI+Unit · **Status:** `NOT RUN`  
**Preconditions:** Fixed known UTC timestamps around midnight  
**Execution steps:** Compare Imported date and Saved at  
**Expected result:** Displays match specified Asia/Karachi and Asia/Riyadh zones; UX discrepancy documented.

#### UI-UX-025 — Unknown undetermined table label
**Priority:** P2 · **Layer:** UI · **Status:** `NOT RUN`  
**Preconditions:** undetermined import  
**Execution steps:** Inspect type badge and Needs a type filter  
**Expected result:** Row displays Invoice while filter says Needs a type; users can identify manual selection.

### K. Performance, resilience, and volume

#### UI-PERF-001 — 6 MiB processing memory footprint
**Priority:** P1 · **Layer:** Perf+DB · **Status:** `NOT RUN`  
**Preconditions:** 6 MiB PDF image-heavy fixture  
**Execution steps:** Profile server action heap, DB payload and latency  
**Expected result:** Base64 overhead and decode controlled; no memory exhaustion.

#### UI-PERF-002 — Concurrent tenant uploads
**Priority:** P0 · **Layer:** Perf+DB · **Status:** `NOT RUN`  
**Preconditions:** Tenants A/B each with 10 valid files; stub AI  
**Execution steps:** Run 20 uploads simultaneously  
**Expected result:** No tenant mixing, deadlock, wrong provider settings, or lost statuses.

#### UI-PERF-003 — Same tenant 20 simultaneous uploads
**Priority:** P1 · **Layer:** Perf+DB · **Status:** `NOT RUN`  
**Preconditions:** One tenant, rate limits configured  
**Execution steps:** Submit 20 allowed uploads concurrently  
**Expected result:** Bounded throughput; fair rate limiting; no duplicate import IDs/ghost processing.

#### UI-PERF-004 — 100 recent rows rendering
**Priority:** P1 · **Layer:** Perf+UI · **Status:** `NOT RUN`  
**Preconditions:** 100 rows with long names and linked numbers  
**Execution steps:** Measure list load/hydration/search/filter latency  
**Expected result:** Reasonable response under agreed SLO; fileData not fetched.

#### UI-PERF-005 — 200 line review with complex totals
**Priority:** P1 · **Layer:** Perf+UI+DB · **Status:** `NOT RUN`  
**Preconditions:** Allowed 200 valid lines in staging  
**Execution steps:** Open, edit qty, save, confirm  
**Expected result:** Totals and blocker recalculations responsive; payload within limits.

#### UI-PERF-006 — Large image dimensions / decompression bomb
**Priority:** P0 · **Layer:** Security+Perf · **Status:** `NOT RUN`  
**Preconditions:** Small compressed image with huge decoded dimensions; huge PDF object structures  
**Execution steps:** Attempt upload under 6 MiB  
**Expected result:** Safe dimension/page/object limits; parsing bounded; graceful failure.

#### UI-PERF-007 — Repeated provider timeouts
**Priority:** P1 · **Layer:** Perf+Provider · **Status:** `NOT RUN`  
**Preconditions:** Fail AI 100% for several users  
**Execution steps:** Upload/retry with test circuit breaker  
**Expected result:** No runaway concurrency/cost or permanent request exhaustion.

#### UI-PERF-008 — Polling many browser tabs
**Priority:** P1 · **Layer:** Perf+DB · **Status:** `NOT RUN`  
**Preconditions:** 10 tabs with processing rows  
**Execution steps:** Monitor network/DB calls; hide/show tabs  
**Expected result:** No excessive polling fan-out or starvation; stops when no processing.

#### UI-PERF-009 — Index efficiency for duplicate lookup
**Priority:** P1 · **Layer:** DB+Perf · **Status:** `NOT RUN`  
**Preconditions:** Seed 100k historical imports across tenants  
**Execution steps:** Run duplicate match explain plan and timed query  
**Expected result:** Tenant/type/fileName/fileSize/linked filter uses suitable indexes, no full-table latency spike.

#### UI-PERF-010 — Connection failure mid-confirm
**Priority:** P0 · **Layer:** DB+Resilience · **Status:** `NOT RUN`  
**Preconditions:** DB drop injected at key save/link boundary  
**Execution steps:** Confirm; recover DB; retry  
**Expected result:** Deterministic recovery without missing/duplicate docs or inconsistent link.

#### UI-PERF-011 — App instance restart while processing
**Priority:** P0 · **Layer:** Resilience+DB · **Status:** `NOT RUN`  
**Preconditions:** In-flight extractor, restart worker  
**Execution steps:** Upload; restart process; revisit after recovery  
**Expected result:** Stale processing recoverable; explicit status/retry handling; no permanently stuck rows.

#### UI-PERF-012 — Timezone DST locale stability
**Priority:** P2 · **Layer:** UI+Unit · **Status:** `NOT RUN`  
**Preconditions:** Change client locale/timezone while server fixed Riyadh  
**Execution steps:** Open previously saved date and imported timestamp  
**Expected result:** Date semantics unaffected by browser zone/DST.

### L. Legacy behavior and cross-module regression

#### UI-REG-001 — Old purchase order review/confirm
**Priority:** P0 · **Layer:** Regression+DB · **Status:** `NOT RUN`  
**Preconditions:** Pre-migration purchase_order needs_review row  
**Execution steps:** Open review; save; confirm  
**Expected result:** Vendor UI only; no invoice-side selector; original PO draft route/type works.

#### UI-REG-002 — Old goods receipt review/confirm
**Priority:** P0 · **Layer:** Regression+DB · **Status:** `NOT RUN`  
**Preconditions:** Pre-migration goods_receipt needs_review row  
**Execution steps:** Open review; save; confirm  
**Expected result:** GRN vendor behavior and type preserved.

#### UI-REG-003 — Old purchase invoice review/confirm
**Priority:** P0 · **Layer:** Regression+DB · **Status:** `NOT RUN`  
**Preconditions:** Existing pre-change purchase_invoice row  
**Execution steps:** Open, retry where applicable, confirm  
**Expected result:** Legacy vendor extraction still workable; purchase invoice draft remains valid.

#### UI-REG-004 — Existing sale CSV imports unaffected
**Priority:** P1 · **Layer:** Regression · **Status:** `NOT RUN`  
**Preconditions:** CSV import on sale document list  
**Execution steps:** Import representative sale CSV  
**Expected result:** Existing CSV functionality still works; Upload Invoice has no CSV tab.

#### UI-REG-005 — Existing purchase CSV imports unaffected
**Priority:** P1 · **Layer:** Regression · **Status:** `NOT RUN`  
**Preconditions:** CSV import on purchase document list  
**Execution steps:** Import representative purchase CSV  
**Expected result:** Existing CSV functionality unchanged.

#### UI-REG-006 — Purchases insights funnel exclusion
**Priority:** P0 · **Layer:** Regression+DB · **Status:** `NOT RUN`  
**Preconditions:** Seed sale_invoice, undetermined, purchase_invoice, PO, GRN imports  
**Execution steps:** Call purchases metrics and chart  
**Expected result:** Only purchase_invoice/PO/GRN included in funnel; sale and undetermined excluded.

#### UI-REG-007 — Assistant import-funnel tool exclusion
**Priority:** P1 · **Layer:** Regression+Integration · **Status:** `NOT RUN`  
**Preconditions:** Same mix of import types  
**Execution steps:** Call assistant `get_pdf_import_funnel`  
**Expected result:** Reports purchase-side imports only via filterPurchaseSideImports.

#### UI-REG-008 — All purchase facts metrics exclusion
**Priority:** P1 · **Layer:** Regression+DB · **Status:** `NOT RUN`  
**Preconditions:** Same mix of types  
**Execution steps:** Run purchase insight facts/aggregations  
**Expected result:** No sale/undetermined inflation, null-type failure, or duplicate count.

#### UI-REG-009 — Existing document draft editor behavior
**Priority:** P0 · **Layer:** Regression+UI · **Status:** `NOT RUN`  
**Preconditions:** Imported sale and purchase drafts  
**Execution steps:** Open both; modify; save; reopen  
**Expected result:** Normal ERP draft validations/workflow still apply.

#### UI-REG-010 — Sale FBR fiscalization occurs only later
**Priority:** P0 · **Layer:** Regression+Integration · **Status:** `NOT RUN`  
**Preconditions:** Imported sale draft, FBR sandbox enabled on document  
**Execution steps:** Validate no FBR pre-post; perform document permitted fiscalization sequence  
**Expected result:** Only document workflow calls FBR per its rules; import remains linked.

#### UI-REG-011 — Posting after draft created
**Priority:** P0 · **Layer:** Regression+DB · **Status:** `NOT RUN`  
**Preconditions:** Imported sale/purchase draft; test stock setup  
**Execution steps:** Post from normal document page  
**Expected result:** Only normal posting actions move stock/accounting; correct entries once.

#### UI-REG-012 — Print and email imported draft
**Priority:** P1 · **Layer:** Regression+UI · **Status:** `NOT RUN`  
**Preconditions:** Linked document with notes, party, lines, tax  
**Execution steps:** Print/email via document workflow  
**Expected result:** Correct amounts and counterparties; no injected source text execution.

#### UI-REG-013 — Existing document numbering
**Priority:** P0 · **Layer:** Regression+DB · **Status:** `NOT RUN`  
**Preconditions:** Concurrent manual and imported draft creation  
**Execution steps:** Create both sale and purchase documents  
**Expected result:** Document numbers unique and type-correct; import route uses actual number.

#### UI-REG-014 — Permissions on downstream document actions
**Priority:** P0 · **Layer:** Regression+Security · **Status:** `NOT RUN`  
**Preconditions:** User with import create but no posting/fiscalization grants  
**Execution steps:** Open imported draft; attempt privileged actions  
**Expected result:** Upload grants do not confer post/FBR permission.

#### UI-REG-015 — No new PO/GRN type picker
**Priority:** P1 · **Layer:** Regression+UI · **Status:** `NOT RUN`  
**Preconditions:** Fresh upload page  
**Execution steps:** Inspect upload UI; upload PO-like content  
**Expected result:** No PO/GRN selector, no newly created PO/GRN from upload.

#### UI-REG-016 — Purchase import internal compatibility
**Priority:** P0 · **Layer:** Regression+Code · **Status:** `NOT RUN`  
**Preconditions:** Existing consumers of `PurchaseDocumentImport` and API path  
**Execution steps:** Run legacy API/report/regression suite  
**Expected result:** Stored table/action/API names preserved; new type values do not break existing consumers.

#### UI-REG-017 — Draft after source file unavailable
**Priority:** P1 · **Layer:** Regression+UI · **Status:** `NOT RUN`  
**Preconditions:** Linked draft; simulate file-data loss in isolated env  
**Execution steps:** Open document and import review  
**Expected result:** ERP draft remains usable; source preview failure handled without data corruption.

#### UI-REG-018 — Reconciliation remains existing document workflow
**Priority:** P1 · **Layer:** Regression · **Status:** `NOT RUN`  
**Preconditions:** Imported sale invoice draft with normal FBR-enabled tenant  
**Execution steps:** Inspect upload page then use existing reconciliation path  
**Expected result:** No new reconciliation feature on upload page; existing sale invoice flow unchanged.

## 3. Agent execution and remediation protocol

**Do not treat this catalog as tested until source/runtime access exists.** Execute on an isolated staging branch/DB with a seeded corpus and snapshots. For each case: establish preconditions → record baseline DB state → run UI/action/API steps → independently query database and audit external side effects → attach evidence → set PASS/FAIL/BLOCKED.

1. **Repository inspection first:** verify actual actions/permissions and side detection; trace `saveDocument`, DB constraints/transactions, `GET /api/purchase-imports/{id}/pdf`, provider configuration, `filterPurchaseSideImports`, list/review components, redirects, validators, and role presets. Update cases if implementation differs from the supplied document; never silently substitute assumptions.
2. **Automate layers:** unit/property tests for `normalizeFbrRegNo`/side precedence/math; component tests for review and permissions; server action integration tests with mocked auth/DB/provider; Playwright E2E for list/upload/review/confirm/legacy; security tests for cross-tenant and forged requests; concurrency and recovery tests using fault injection.
3. **Evidence per case:** input fixture/checksum, session/role, expected/actual state, redacted request/response, before/after data, draft row, side-effect counters (FBR/stock), browser trace and screenshot. No real customer docs in bug attachments.
4. **Fix discipline:** log reproducible failures with verified root cause and affected code/commit; fix P0/P1 on a branch using smallest safe change; add a regression test; rerun the failed case, neighboring permission/type/status cases, and all P0 smoke tests. Avoid production writes and never bypass access checks for test convenience.
5. **Closeout:** complete execution log, link commit/PR for each fix, compare pre/post failure counts, rerun purchase/CSV/FBR regression, document SLO and remaining risks. Gate release on all P0 outcomes and unresolved financial/cross-tenant issues.

### Required per-case execution-log schema

`test_id, build_sha, run_id, executed_at, tester_or_agent, environment, tenant_fixture, status, observed_result, expected_result, evidence_uri, bug_id, retest_status, notes`

### Machine-readable index

The companion CSV lists every unique ID, priority, layer, preconditions, execution steps, expected result, and `NOT RUN` status for automation import. Populate the execution log separately rather than rewriting historical evidence.
