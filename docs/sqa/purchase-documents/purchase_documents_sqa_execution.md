# Purchase documents SQA execution

**Date:** 2026-10-24  
**Package:** `JadeedX_Purchase_Documents_SQA_Package.zip`  
**App:** local dev server, company admin session, desktop 1440×900 and phone 390×844.

The package was designed without a repository. This run mapped it onto the purchase workspace (`purchase_order`, `goods_receipt`, `purchase_invoice`, `purchase_invoice_nontax`, `import_purchase`, `purchase_return`, `purchase_return_nontax`) and executed the cases that can be proven from code, unit tests, or the signed-in editor. Cases that need a seeded ledger, a second tenant, fault injection, or a full post were left **Not run**.

## User-reported duplicate item (USR-001)

On these seven editors, selecting the same catalog item on two rows does not throw and does not merge the rows. Lines are keyed by `clientId`. `DocumentLine` has no unique `(documentId, itemId)` constraint. Save writes one row per editor line.

The only same-item collapse is the legacy editor in `src/components/document-editor-form.tsx`, used by purchase requisition and other non-workspace types. That editor folds the new row’s quantity into the first row. It is outside this package’s seven types and was not changed.

## Duplicate line (ENH-001)

Purchase lines now have a **Duplicate line** control beside remove. It copies the row directly underneath with a new client id and does not create another catalog item. Sale invoice does not show the control.

Checked in the browser on all seven new routes. On Purchase Invoice, activating Duplicate line 1 produced a second row and Duplicate line 2. On a 390px Goods Receipt the control measured 50×44. A separate Paste line action was not added (`DUP-039` not applicable).

## Fixes applied

- Non-tax purchase invoices and returns keep tax at 0 on the server, including further tax, extra tax, and FED, even if the client sends tax on.
- Purchase review uses the same strict checks as post, including “this company’s vendor”.
- A purchase save rejects a party, location, or catalog item that is not in the signed-in company. Draft save still allows a blank vendor.
- A CNIC, when filled in, must be 13 digits for both registered and unregistered parties.
- If a post already wrote stock moves, or already wrote `JV-{number}` for that document, a retry does not insert another copy. Update still clears and reposts.

## Concurrency fixes

| Case | What changed |
|---|---|
| `API-007`, `DRF-013` | Unique index `Document_tenant_type_number_uidx` on `(tenantId, type, number)`. A colliding insert is rejected and `saveDocument` allocates another number, up to 25 times. Journal numbers use `JournalEntry_tenant_number_uidx`. |
| `LIF-019`, `LIF-020` | `commit_document_post` and `replace_document_post` lock the document and write stock, the journal, and the status in one function. On dev, a journal line with a null account rolled the stock insert back and left the document draft. |
| `LIF-021` | The locked row must still be draft. A second commit raises `document_not_draft` and does not add another stock row. |

Signed in on the local app and posted purchase order `PO-0002` (vendor abc company, line “SQA atomic bolt”). Status was posted, with no stock or journal, which is correct for a purchase order. Calling `commit_document_post` again raised `document_not_draft`. That test order and its line were then deleted from the dev database.

Migration `supabase/migrations/20261024140000_document_post_atomicity.sql` is applied on dev project `irxodftrflkopugaqeof` only.

## Left as specified (blocked)

These match `docs/PURCHASE-DOCUMENT-ENTRY.md`. They were not changed.

- An unlinked goods receipt and an unlinked purchase invoice each increase stock.
- Purchase returns reduce stock and do not reverse the original payable.
- A zero grand total still moves stock and skips the journal.
- No warehouse, or a missing GL account (`1100`, `2000`, `4000`, `2100`, `1200`), still allows the document to post without that effect.
- There is no return quantity cap and no inventory valuation method on these moves.
- Two tabs editing one document are last write wins. There is no row version.

## Checks that passed here

Unit tests in `src/lib/purchase-document-workspace.test.ts` cover the money oracle (`MNY-001`, `MNY-003`, `MNY-004`, `MNY-006`, `DUP-003`), non-tax lock (`MNY-007`, `NAV-010`), duplicate-line copy (`DUP-033` identity, with the browser confirming the control), vendor CNIC and name (`CAT-020`, `CAT-021`), second-post and cancelled-update rejection (`LIF-002`, `LIF-018`), and linked-receipt stock suppression (`STK-011`).

Browser, signed in as a company admin:

- Purchase Invoice new: Invoice details, PO No, Delivery challan, duplicate control.
- Purchase Order new: Document details, no PO No or challan.
- Non-tax purchase invoice: tax cell value `0` and readonly.
- Goods Receipt, Import Purchase Invoice, Purchase Return, and Non-Tax Purchase Return new screens each show Duplicate line.
- Sale Invoice new does not show Duplicate line.

`npx vitest run src/lib/purchase-document-workspace.test.ts src/lib/i18n/i18n-keys.test.ts` passed (15 tests).
