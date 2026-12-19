# Upload Invoice — SQA execution report

**Date:** 23 October 2026  
**Harness:** Vitest, in-process. No dev or production database writes. No live AI provider. No signed-in browser pass.  
**Oracle:** [docs/UPLOAD-INVOICE.md](../../UPLOAD-INVOICE.md). Where the SQA expected result asks for a stricter rule than that document, the case is `DECISION_REQUIRED` and the product rule was left as it is.  
**Results:** [upload_invoice_sqa_results.csv](upload_invoice_sqa_results.csv)  
**Raw Vitest:** [.vitest-results.json](.vitest-results.json)

## Totals

| Status | Count | P0 | P1 | P2 |
| --- | ---: | ---: | ---: | ---: |
| PASS | 143 | 96 | 44 | 3 |
| FAIL | 0 | 0 | 0 | 0 |
| DECISION_REQUIRED | 12 | 11 | 1 | 0 |
| BLOCKED | 124 | 32 | 71 | 21 |
| Catalog | 279 | 139 | 116 | 24 |

A case is PASS only when a Vitest name contains its ID and that test passed. BLOCKED means the harness did not execute it (browser, load, live PDF vision, or a second real database). DECISION_REQUIRED means the approved module behavior and the SQA expected result do not say the same thing.

## Defect fixed

**QA-CAND-03 / UI-DATA-010.** `confirmImportDraft` wrote the chosen `documentType` before `saveDocument`. If the draft write threw, the import row kept the new type and still had no document.

The type is still written immediately before `saveDocument`, because `saveDocument` rejects a draft whose import type does not match. If that call throws, or returns a failure, the previous type is restored. A later confirm uses the same deterministic draft id and links once. Covered by `UI-DATA-010` and `UI-DATA-011` in [src/actions/upload-invoice-sqa.test.ts](../../src/actions/upload-invoice-sqa.test.ts).

Side switching uses `applyInvoiceSideChoice` and `counterpartyForInvoiceSide`, so a purchase correction reads the seller, and a sale correction reads the buyer. The party from the other side is cleared.

## What passed

- Signed-out `/upload-invoice`, review URLs, and the file API redirect to login. The file route returns 401, 403, or 404 and does not return bytes. `Cache-Control` is `private`.
- View, upload, and create grants are enforced on the server actions. Sale confirm needs sale draft-create. Purchase confirm needs purchase draft-create. An explicit deny of `purchases.import.create` beats `defaultEnabled`. The purchases staff preset does not include this module. The default preset does.
- Another tenant's import, party, item, location, or document id is rejected. `PurchaseDocumentImport`, `Document`, `Party`, and `Item` are auto-scoped tables.
- Seller NTN, buyer NTN, name, then STRN. Both sides or neither stays undetermined. A review choice overrides detection. Purchase orders and goods receipts stay fixed.
- Upload accepts one PDF or JPEG/PNG/WebP/GIF from 1 byte through 6 MiB, stores it, and does not create a document until confirm. Provider failure leaves the file in `failed`. Confirm calls `saveDocument` with `action: "draft"` only. The action file does not call FBR or stock.
- Duplicate confirm is blocked until the user links the matching draft or chooses a new draft. A forged `linkToDocumentId` is rejected. Repeating confirm returns the same document.
- Purchase insights filtering drops `sale_invoice` and `undetermined`.
- Old `/purchases/import` URLs redirect to `/upload-invoice`. The sidebar group sits directly above Purchases.

## Decisions left open

These were not changed.

| Case | Why it is open |
| --- | --- |
| UI-EXT-016 | A missing quantity becomes 1 and a missing tax rate becomes 18 when the review snapshot is built. That is the approved snapshot rule. The SQA asked for an explicit "unverified" mark. |
| UI-SIDE-017 is PASS | A unique company-name match is a confident sale or purchase. The wrong-type control can switch it before the draft exists. |
| UI-DUP-005 is PASS | Same name and size still warn. Linking is not automatic. A content hash was not added. |
| UI-DUP-011 | A linked import can point at a document that is no longer a draft. The link path checks type and duplicate identity, not `status === "draft"`. |
| UI-DUP-017 | Duplicate detection looks only at already linked imports. Two unlinked copies can both create drafts if they confirm before either is linked. |
| UI-DATA-012, UI-DATA-013 | Two saves of the same review use last write wins. There is no version token. |
| UI-PERF-011 | A crash inside the request becomes `failed`. A killed process after the row is inserted and before the catch can leave `processing`. There is no sweeper. |
| UI-SEC-007, UI-SEC-009, UI-SEC-012, UI-SEC-016 | CSRF is the framework's server-action origin check, not an app test. Prompt injection, rate limits, and rendered HTML escaping were not executed. |
| UI-VAL-005, UI-VAL-017 | The document date is stored as the `YYYY-MM-DD` string the user saved. Line tax uses the existing document totals helper. The SQA asked for extra timezone and per-line tax proofs that this harness did not add. |

## Still blocked

32 P0 cases were not run. They need a signed-in browser, a real PDF/image corpus, a live or recorded provider, a load run, or the normal sale-invoice post and FBR screens. Examples: polyglot PDF, scanned-page vision, inline customer create, non-numeric overflow, storage-path guessing, concurrent uploads, and posting the draft after it exists.

124 cases in total are blocked, mostly review-screen interaction, responsive layout, accessibility, and performance.

## Release

Do not treat this run as a release sign-off. The harness has no open failure, and the one confirmed P0 defect is fixed and retested. Thirty-two P0 cases were not executed, and eleven P0 cases are waiting on a product decision. Cross-tenant checks used the tenant-scoped data access rules and an in-memory tenant filter, not two live companies.
