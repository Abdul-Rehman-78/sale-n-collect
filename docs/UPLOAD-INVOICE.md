# Upload Invoice — use cases, user flow, UI, and data flow

> The standalone `/upload-invoice` module described below was not kept. `ui/ux` is the product: **Sales → Import document** (`/sales/import`) and **Purchases → Import document** (`/purchases/import`). Sales import accepts PDF, image, CSV, and Excel and can create quotation, sale order, delivery challan, or sale invoice drafts. Purchases import accepts PDF or image and can create purchase order, goods receipt, or purchase invoice drafts. Confirming a PDF draft is draft-only, uses the sales or purchases import permission for that side, and reuses one document id if confirm is retried. Purchase insights count only purchase-side imports. The sections below are the earlier standalone design and do not match the current screens.

Route: `/upload-invoice`  
Review: `/upload-invoice/[id]`  
Sidebar: **Upload Invoice → Upload invoice** (`FileUp`), placed immediately above Purchases  
Pages: `src/app/(erp)/upload-invoice/page.tsx`, `src/app/(erp)/upload-invoice/[id]/page.tsx`  
Server actions: `src/actions/purchase-imports.ts`  
Detection: `src/lib/purchase-import/invoice-side.ts`

This module takes a sale invoice or purchase invoice PDF or image, reads the seller and the buyer, decides which side this company is on, and creates a **draft** Sale Invoice or Purchase Invoice. Posting and FBR fiscalization stay on that invoice. They are not done from the upload page.

Excel and CSV are not part of this module. CSV import on the sale and purchase document lists is unchanged. Older Purchase Order and Goods Receipt uploads still open. New uploads no longer offer those types.

Internal names stay as they were: `purchase-import`, `PurchaseDocumentImport`, and `/api/purchase-imports`. The product name is **Upload Invoice**.

Old bookmarks redirect:

| From | To |
| --- | --- |
| `/purchases/import` | `/upload-invoice` |
| `/purchases/import/:id` | `/upload-invoice/:id` |

Redirects are temporary (`permanent: false` in `next.config.ts`).

---

## 1. What the user is trying to do

A company user has a tax invoice as a PDF or a photo. They want it in Amekit Sales and Collect without typing every line.

1. Drop the file in.
2. Let the app decide whether this company sold the goods or bought them.
3. Check the other party, the lines, and the tax.
4. Create a draft.
5. Open that draft and use the existing Review, Post, and Fiscalize actions there.

The upload page never posts the document and never calls FBR.

---

## 2. Who can use it

The page loads only for a signed-in company session. `requireViewPermissionForPath("/upload-invoice")` gates both the list and the review page.

Permission key strings were not renamed, so existing company and staff grants still match. Their group is now `upload_invoice`, and each key is `defaultEnabled: true`.

| What the user can do | Key | Extra check |
| --- | --- | --- |
| Open the module and the import list | `purchases.import.view` | — |
| Upload a file and retry extraction | `purchases.import.upload` | — |
| Save a review and confirm a draft | `purchases.import.create` | Plus the target document’s `draft-create` |
| Create a sale draft | `purchases.import.create` | `sales` sale-invoice `draft-create` |
| Create a purchase draft | `purchases.import.create` | `purchases` purchase-invoice `draft-create` |

`upload_invoice` is in the default staff preset, so staff who could upload before still can. The Purchases preset no longer includes this screen, because the keys left the Purchases group.

A superadmin acting inside a company bypasses permission keys and stays scoped to that tenant.

The client hides or disables controls from the flags returned by the server. Every action checks the key again.

### What each access level sees

**View only** (`purchases.import.view`, without upload or create)

- The upload card is disabled.
- Copy under the progress pill: “You have view access. Ask your company admin for permission to upload files.”
- Recent imports are visible. Retry is hidden.
- On review, the form is read-only: “You can view this import. Ask your company admin for permission to save reviews and create drafts.”

**Upload, without create**

- The user can extract a file and retry a failed extraction.
- Save progress and Create draft stay unavailable.

**Create, without the matching invoice draft permission**

- A detected sale invoice can be saved and confirmed only when the user can create a sale-invoice draft.
- A detected purchase invoice needs the purchase-invoice draft permission.
- While the type is still undetermined, the user can save a choice if they can draft either side. Create draft stays disabled until a side is chosen and that side’s draft permission is held.

---

## 3. Use cases

### 3.1 This company issued the invoice

The file’s seller NTN matches the logged-in company. Detection stores `sale_invoice`. Review says **Detected as Sale Invoice**. The party field is **Customer**, filled from the buyer on the file. Confirm creates a draft and opens `/docs/sale_invoice/...`.

### 3.2 This company was billed

The file’s buyer NTN matches the company. Detection stores `purchase_invoice`. Review says **Detected as Purchase Invoice**. The party field is **Vendor**, filled from the seller. Confirm opens `/docs/purchase_invoice/...`.

### 3.3 NTN is missing, but the name or STRN is enough

If NTN does not pick exactly one side, the same exclusive match runs on company name, then on STRN. A unique name or STRN match is treated as confident. The review screen does not ask the user to choose.

### 3.4 The file does not identify this company

Both sides match, neither side matches, or the company record cannot be loaded. The row stays `undetermined`. Review shows two choices, **Sale Invoice** and **Purchase Invoice**. Customer, vendor, date, location, and references stay hidden until one is picked. Create draft stays disabled.

### 3.5 Detection picked the wrong side

A confident result shows a text button: **This is a purchase invoice instead**, or **This is a sale invoice instead**. It is optional. Choosing it switches the party list and clears a party that belonged to the other kind. The user can then pick the correct customer or vendor and create the draft.

### 3.6 The other party is not in the catalog yet

Under the party field, a suggestion appears when the extracted NTN/CNIC or exact name matches a customer (sale) or vendor (purchase). **Use {name}** selects that party. The user can also add a customer or vendor inline from the party dropdown. A new customer is kept on the sale list; a new vendor is kept on the purchase list.

### 3.7 The same file was already turned into a draft

If another linked import has the same document type, file name, and file size, review shows **A draft already exists for this file**. The user links to that draft or chooses **Create a separate draft**. Create draft stays blocked until one of those is chosen.

### 3.8 Extraction fails

The file is still saved. The upload card shows “We couldn’t extract this file. Your upload is saved; open it to retry.” The list row is **Extraction failed** and offers **Retry extraction** when the user can upload. The review page shows the same failure, the stored error, and **Retry extraction**.

### 3.9 An older Purchase Order or Goods Receipt

Rows saved before this module still open. Their type does not change. Review keeps the vendor heading and does not show Sale / Purchase detection. Confirm still creates that purchase-order or goods-receipt draft. A new file that is actually a PO or GRN is read as an invoice. It usually comes back undetermined, and the user picks Sale or Purchase or leaves without a draft.

### 3.10 Come back later

**Save progress** stores the review without creating a document. The list shows **Needs review** and **Continue review**. Leaving the review with unsaved edits asks “You have unsaved import changes. Discard them and leave?”

### 3.11 After the draft exists

The import status becomes **Draft created**. The list and the review page link to the ERP document. Further edits happen on the Sale Invoice or Purchase Invoice. The upload review is read-only. Fiscalize, print, and email are the invoice’s own actions.

---

## 4. End-to-end user flow

```mermaid
flowchart TD
  open[Open Upload Invoice]
  file[Choose one PDF or image]
  extract[Extract]
  read[Read seller and buyer]
  detect[Compare with this company]
  review[Review party and lines]
  pick[Choose Sale or Purchase]
  correct[Switch side if the match is wrong]
  save[Save progress]
  draft[Create draft]
  invoice[Open Sale Invoice or Purchase Invoice]
  open --> file --> extract --> read --> detect
  detect -->|seller matches| review
  detect -->|buyer matches| review
  detect -->|unclear| pick --> review
  review --> correct
  review --> save
  review --> draft --> invoice
```

Progress on the page is three steps: **Upload**, **Review**, **Draft**.

- The list page is step 1. On desktop the pill sits in the app header. On a phone it sits in the page.
- A review that is not yet linked is step 2.
- A linked import is step 3. The header then says **Draft {number} created** and **Open draft**.

Breadcrumbs are **Upload Invoice** on the list and **Upload Invoice / Review** on a file.

---

## 5. UI interactions

Copy that was added for this module goes through `t()` in English, Roman Urdu, and Arabic-script Urdu. English layout is unchanged aside from removing the old type cards. List headings, review action labels, and several error strings are still English.

### 5.1 List page (`/upload-invoice`)

Top to bottom:

1. Progress pill, step **Upload**.
2. Setup warning, only when the `PurchaseDocumentImport` table is missing: “The PurchaseDocumentImport table has not been created yet.” Upload is disabled until the table exists.
3. View-only sentence, when the user cannot upload.
4. Upload card.
5. **Recent imports**, latest 100.

**Upload card**

- Intro: “Upload a sale or purchase invoice as a PDF or image. We detect which it is, then extract the other party, lines, and tax for your review before creating a draft.”
- There is no Sale / Purchase / PO / GRN picker.
- Drop zone label: **File upload (PDF or image, max 6 MB)**.
- Empty state: cloud icon, “Drop a PDF or image here, or choose a file”, **Browse files**.
- One file only. Dropping several files sets “Choose one file at a time.”
- Accepted types: PDF, JPEG, PNG, WebP, GIF. Anything else: “Choose a PDF or image (JPEG, PNG, WebP, or GIF) to continue.”
- Empty or over 6 MB: “Choose a file between 1 byte and 6 MB.”
- After a file is chosen, the card shows the name, size, PDF or image kind, **Replace**, and a remove control.
- Footer status: “Choose a file to begin”, then “Ready to detect the invoice and extract line items”.
- **Extract** is enabled only when a valid file is selected and the card is not disabled. It is disabled again after a failed extract until the user picks another file.
- While the server works, the footer is replaced by the extraction status row (reading the document, extracting seller and buyer, parsing lines, finishing).
- Drag highlight uses the violet field treatment. The card is faded when disabled.

**Recent imports**

- Search matches file name, party name, ERP number, and type label. Placeholder: “Search file, vendor or ERP no.”
- Document filter: All, Purchase Order, Goods Receipt (GRN), Purchase Invoice, Sale Invoice, Needs a type.
- Status filter: All, Needs review, Extracting, Extraction failed, Draft created.
- Rows per page: 15 / 25 / 50 / 100. Default is the platform default.
- Desktop (`md` and up) is a table: File / vendor, Document type, Imported, Status, ERP no., action.
- Below `md` each row is a card with the same facts. The table is hidden.
- Imported date is Asia/Karachi, `en-GB`.
- Party column falls back to “Party not selected” when no name is stored.
- Undetermined type label is **Invoice** in the table (`DOCUMENT_META` has no title for it). The filter calls that state **Needs a type**.
- Row actions:
  - Linked, with a document number: **Open draft** goes to the sale or purchase document.
  - Failed, and the user can upload: **Retry extraction**.
  - Needs review: **Continue review**.
  - Anything else still in flight: **View import**.
- The file name itself always links to `/upload-invoice/{id}`.
- Empty module: “No imports yet”.
- Filters with no hits: “No imports match these filters” and **Clear filters**.
- Rows still extracting are polled every 5 seconds. The poll reads only id and status. The page refreshes when a status changes. Polling pauses while the browser tab is hidden.

### 5.2 Review page (`/upload-invoice/[id]`)

The page is a 404 when the import id is not in this tenant.

**Header**

- File name, then the current type title (Sale Invoice, Purchase Invoice, Purchase Order, Goods Receipt, or Invoice).
- Save chip while the form is open and not yet linked: Unsaved changes, Progress saved, or Not saved yet.
- Progress pill on step Review, or Draft once linked.

**Source file**

- Beside the form. PDF or image loads from `/api/purchase-imports/{id}/pdf` with the session cookie.
- The panel is labeled **Source PDF** or **Source image**. It can be opened in a new tab. A failed load can be retried.

**Detected type**

Shown only for invoice rows, not for an old PO or GRN.

| State | What the user sees | What is hidden |
| --- | --- | --- |
| Confident sale or purchase | “Detected as” plus Sale Invoice or Purchase Invoice, and the wrong-type text button | Nothing in this block |
| Undetermined | “Choose whether this file is a sale or a purchase”, two full-width buttons | Customer/vendor, date, the on-file party card, location, and references |

Choosing a side, or using the wrong-type button, writes `invoiceSide` on the review. If the side actually changes, the selected party is cleared so a customer is not kept on a purchase, or the reverse.

**Party and document**

- Sale: **Customer**, customer catalog, suggestions from the buyer.
- Purchase, and legacy PO/GRN: **Vendor**, vendor catalog, suggestions from the seller (or the old vendor fields).
- Suggestion reasons: **Matching NTN/CNIC**, then **Exact name**.
- **Document date** uses the ERP date picker. It starts from the date on the file, or today.
- **Customer on file** or **Vendor on file** shows the extracted name, NTN, STRN, and address. “Name not extracted” when the name is blank.
- **Location** appears when the company has locations. The default location is preselected.
- **References and notes** is collapsed: PO no., Delivery challan, Notes.

**Lines and totals**

- Lines stay on the page even while the type is still undetermined.
- Each line can be matched to a catalog item by item code, then by exact name. Selecting an item fills the line. A typed item can be created into the catalog from the line.
- Add and remove lines.
- A line with no description, a quantity that is not positive, a negative rate, or a tax rate outside 0–100 is a blocking issue.
- A non-blocking note appears when quantity × rate differs from the PDF line amount by more than Rs 1, or when subtotal, sales tax, discount, or grand total differs from the PDF by more than Rs 1.
- Discount is edited in the totals block.

**Issues**

Blocking issues scroll to the matching field. Create draft stays disabled while any blocking issue remains. Typical blockers:

- Choose Sale Invoice or Purchase Invoice
- Select a customer, or Select a vendor
- Choose a valid document date
- Add at least one line item
- Line details invalid
- Enter a valid discount
- Choose how to resolve the existing draft

**Sticky actions**

Shown only when the user can edit and extraction succeeded.

- Status: Unsaved changes, Progress saved, Saving progress…, Creating draft…, or Linking draft…
- Detail: “N details need review”, “Save to continue later”, or the save time in Asia/Riyadh.
- **Save progress** is disabled when there is nothing new to save.
- **Create draft** (or **Link draft** when linking to an existing document) is disabled while busy, while the user cannot confirm that side, or while blockers remain.

Confirm always saves the review first, then creates or links the draft, then opens the document. The unsaved-changes guard is bypassed for that navigation.

**Other review states**

- Already linked: green banner with the ERP number and **Open draft**. The form is visible and read-only. Actions are hidden.
- Still extracting, if the user opens the row directly: “Reading your PDF” and **Check status**.
- Failed: “We couldn’t extract this PDF”, **Retry extraction**, and a collapsed error detail.
- A newer extraction than the saved review: “A new extraction is available” and **Reset to extraction**. Reset asks for confirmation when there are unsaved edits. It rebuilds the review from the extracted snapshot and keeps the stored document type as the side when that type is already sale or purchase.

### 5.3 What the user does not see

- No Excel tab.
- No document-type cards on upload.
- No Post or Fiscalize button.
- No FBR sandbox row. That appears later, on the sale invoice, under the existing sale-invoice rules.
- No new reconciliation screen.

---

## 6. How the type is decided

New uploads call the extractor with kind `"invoice"`. The model is told to read the seller (who issued the invoice) and the buyer (who is billed). It is not asked to decide which one is this company, and it is not told that the file is a purchase invoice, PO, or GRN.

After a usable extraction, the server loads the company with `resolveCompanyForTenant` and runs `detectInvoiceSide`.

Order:

1. **NTN**, through `normalizeFbrRegNo`.
2. If NTN does not pick exactly one side, **company name** (trimmed, lowercased, collapsed spaces).
3. If name does not pick exactly one side, **STRN**, again through `normalizeFbrRegNo`.
4. Anything else is `undetermined`.

`normalizeFbrRegNo` strips spaces and dashes. A 13-digit value stays a CNIC. A 7- or 8-digit value is the first 7 digits, so `1234567-8` matches `1234567`.

A side matches only when that side equals the company and the other side does not.

| Seller | Buyer | Result |
| --- | --- | --- |
| Company NTN only | Different or empty | `sale_invoice` |
| Different or empty | Company NTN only | `purchase_invoice` |
| Both equal the company | Both equal the company | Try name, then STRN; otherwise `undetermined` |
| Neither equals the company | Neither equals the company | Try name, then STRN; otherwise `undetermined` |
| Company record missing | — | `undetermined` |

The counterparty is copied onto the existing vendor fields so older review code keeps working:

- Sale: buyer name, NTN, STRN, and address become `vendorName` and the related fields. The customer on screen is still that buyer.
- Purchase: seller fields are copied. If the seller block is empty, the old vendor fields remain.
- Undetermined: seller and buyer stay as extracted. Vendor fields are not overwritten.

A review choice overrides a stored sale or purchase detection. `resolveUploadDocumentType` uses the chosen `invoiceSide` when it is `sale_invoice` or `purchase_invoice`. Purchase Order and Goods Receipt ignore that choice and stay fixed.

---

## 7. Data flow

### 7.1 Upload

`uploadPurchaseImport` requires `purchases.import.upload`.

1. Reject anything that is not one PDF or image, empty, or larger than 6 MB.
2. Resolve `tenantId`.
3. Insert `PurchaseDocumentImport`:
   - `documentType`: `undetermined`
   - `extractionStatus`: `processing`
   - `storagePath`: `{tenantId}/invoice/{id}.{ext}`
   - `fileData`: base64 of the bytes
   - `fileName`: sanitized
   - `extractedData` and `reviewedData`: null
4. Run `extractPurchaseDocument` with kind `"invoice"`.
5. On success, classify against the company, write `documentType`, `extractedData`, and `extractionStatus: "needs_review"`.
6. On failure, keep the row, set `extractionStatus: "failed"` and `extractionError`, and return the review URL.
7. The browser goes to `/upload-invoice/{id}` on success.

There is no new table and no migration. `documentType` is already a string. New values are `sale_invoice`, `purchase_invoice`, and `undetermined`.

### 7.2 Extraction

Wall clock is 45 seconds. Past that, the user sees the generic extract failure and the file remains saved.

- An image always uses the vision chain (`purchase_import_vision`).
- A PDF is classified first. A text layer uses `purchase_import_text`. If that returns fewer than two usable lines, the vision chain runs.
- Vision reads at most 15 pages. Extra pages are counted as `pagesSkipped` and mentioned on review.
- Provider order comes from the company AI provider settings, with failover across credentials. No configured provider fails the extract with “No AI providers are configured for purchase import.”
- The result must contain a usable extraction. Lines without a description are dropped.
- Numeric gaps become 0. A missing line amount becomes quantity × rate. A missing quantity on the review form later defaults to 1, and a missing tax rate to 18, when the review snapshot is built.

The invoice JSON asks for seller and buyer name, NTN, STRN, and address, plus document number, dates, PO number, delivery challan, notes, subtotal, tax, discount, grand total, and lines (description, item code, HS code, UOM, qty, rate, tax rate, amount).

### 7.3 Review snapshot

`reviewedData` on the import row is the user’s copy. It is not the ERP document.

| Field | Role |
| --- | --- |
| `invoiceSide` | `sale_invoice`, `purchase_invoice`, or empty. Wins over a detected type at confirm time. |
| `partyId` | Customer or vendor id. |
| `locationId` | Optional company location. |
| `date`, `poNo`, `deliveryChallanNo`, `notes`, `discount` | Document header. |
| `lines` | Description, item, HS, UOM, qty, rate, tax, and the source line index used for the PDF comparison. |
| `linkToDocumentId`, `duplicateChoice` | Link to an existing draft, or create another one. |
| `updatedAt` | Compared with the import row to detect a newer extraction. |

`savePurchaseImportReview` checks create permission and the draft permission for the resolved side, validates the payload, and stores it. It does not create a `Document`.

`resetPurchaseImportReview` replaces that payload with a fresh snapshot from `extractedData`.

List and review reads never select `fileData`. Only the file route and retry read the bytes.

### 7.4 Confirm

`confirmImportDraft` requires `purchases.import.create`.

1. If this import is already linked, return that document. Do not create a second one.
2. Require status `needs_review` and a saved review.
3. Resolve the type. `undetermined` throws “Choose Sale Invoice or Purchase Invoice”.
4. Require that type’s `draft-create` permission.
5. If the stored `documentType` differs from the resolved type, update the import row **before** `saveDocument`. `saveDocument` rejects the draft unless the import row’s type already equals the document type.
6. Run the same blocking review checks on the server.
7. Duplicate file: if a linked import matches type, name, and size, the user must link to it or set `duplicateChoice` to `create_new`.
8. Link path: set `documentId` and `extractionStatus: "linked"`, and return the existing document. No new document is written.
9. Create path:
   - Sale loads a party with `kind: "customer"`. Purchase, PO, and GRN load `kind: "vendor"`.
   - Location and catalog item ids must belong to this company.
   - `saveDocument` is called with `action: "draft"`, `sourceImportId`, and the resolved type.
   - Notes fall back to `Imported from {fileName}` when the user left notes empty.
   - Lines with a blank description are dropped.
10. On success, set `documentId` and `extractionStatus: "linked"`.
11. Return `/docs/sale_invoice/{number}` or `/docs/purchase_invoice/{number}` (or the PO/GRN route for an old row).

`saveDocument` itself also requires `purchases.import.create`, allows only `action: "draft"`, and allows only `sale_invoice`, `purchase_invoice`, `purchase_order`, and `goods_receipt`. The draft id is deterministic from the tenant and the import id, so a repeated confirm does not insert a second document.

### 7.5 Retry

`retryPurchaseImport` requires upload permission. It refuses a linked import and an import already processing.

- Purchase Order and Goods Receipt keep their old typed prompt and their stored type.
- A purchase invoice whose extraction has no seller or buyer name or NTN keeps the old vendor prompt and stays a purchase invoice.
- A sale invoice, an undetermined row, or a purchase invoice that already has seller/buyer fields uses the neutral `"invoice"` prompt and is classified again.

Failure leaves the file in place and sets `failed`.

### 7.6 After the draft

The Sale Invoice or Purchase Invoice is a normal draft. Customer, lines, tax, HS code, print, email, post, and FBR follow that document’s existing rules. Upload Invoice does not decrement stock, fiscalize, or change FBR environment.

### 7.7 Insights

The purchases insights import funnel counts only `purchase_order`, `goods_receipt`, and `purchase_invoice`. `sale_invoice` and `undetermined` rows stay in `PurchaseDocumentImport` and on this page, and they do not add to that purchases chart. The filter is `filterPurchaseSideImports`, used by purchase metrics, insight facts, and the assistant `get_pdf_import_funnel` tool.

---

## 8. Status lifecycle

| `extractionStatus` | List label | How the user gets here | Next step |
| --- | --- | --- | --- |
| `processing` | Extracting | Upload or retry has started | Wait, or open the row and check status |
| `needs_review` | Needs review | Extraction returned seller, buyer, and lines | Review, save, create draft |
| `failed` | Extraction failed | Provider, timeout, or unusable extraction | Retry, or upload another file |
| `linked` | Draft created | Confirm created or linked a document | Open the draft |

`pending` is treated as Extracting in the list and on the review empty state. New uploads write `processing` directly.

---

## 9. Worked examples

**Sale, NTN match.** Company NTN `1234567`. The file seller is `1234567-8`, buyer is another NTN. Stored type becomes `sale_invoice`. Review shows Sale Invoice and the buyer as the customer. Confirm writes a sale-invoice draft.

**Purchase, NTN match.** The buyer digits are `12 345 67` and the seller is someone else. Stored type becomes `purchase_invoice`. The seller is the vendor.

**Name only.** Both NTNs are empty. Seller name is the company name. Result is `sale_invoice` without asking.

**STRN only.** NTN and name do not match. Seller STRN matches the company STRN. Result is `sale_invoice`.

**Both NTNs are the company, and name and STRN also do not pick one side.** Result is `undetermined`. Create draft throws until the user picks a side on review. Picking Sale Invoice, choosing a customer, and confirming updates the row to `sale_invoice` and opens the sale draft.

**Wrong match.** Detection says sale. The user clicks **This is a purchase invoice instead**. The customer selection clears. They pick a vendor and create a purchase draft.

---

## 10. Out of scope

- Excel or CSV inside Upload Invoice
- Removing CSV import from sale and purchase document lists
- Creating a Purchase Order or Goods Receipt from a new upload
- A new FBR reconciliation screen
- Posting or fiscalizing from the upload page
- Renaming `PurchaseDocumentImport`, the purchase-import folders, or `/api/purchase-imports`
