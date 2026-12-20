# Sales and purchase document upload

Use cases, user flow, screen interactions, and data flow for the document upload in Amekit Sales and Collect.

This is **Import document** in the sidebar:

| Side | Route | What the user can upload | Drafts it can create |
| --- | --- | --- | --- |
| Sales | `/sales/import` | PDF, image, CSV, or Excel | Quotation, Sale Order, Delivery Challan, Sale Invoice |
| Purchases | `/purchases/import` | PDF or image | Purchase Order, Goods Receipt (GRN), Purchase Invoice |

A finished PDF or image upload opens the same **New** editor the user would use by hand. Those editors are the screens for Quotation, Sale Order, Delivery Challan, and Sale Invoice. CSV and Excel skip the review step and create **sale invoice drafts only**.

Non-Tax Sale Invoice (`/docs/sale_invoice_nontax/new`) and Sale Return (`/docs/sale_return/new`) are typed on their own New screens. This upload does not create them.

`docs/UPLOAD-INVOICE.md` describes an earlier standalone `/upload-invoice` module. That module is not the product. This file is.

---

## What the user is trying to do

A company user has a customer or vendor document already written down: a PDF, a photo of a bill, or a spreadsheet of sale invoices. They want those lines in Amekit Sales and Collect without retyping every row.

There are two jobs.

**Read one file, then check it.** The user picks the document type, drops a PDF or image, waits while the file is read, corrects the party and the lines, and creates one draft. Posting, stock, and FBR stay on that draft. The upload page never posts and never calls FBR.

**Turn a spreadsheet into many sale invoices.** The user downloads the sale-invoice template, fills rows, and imports. Rows that share a buyer and a date become one draft sale invoice. Each successful row is already a draft. There is no review screen for the spreadsheet.

Both jobs can keep running after the user leaves the import page. A small card in the corner shows progress.

---

## Who can use it

The page loads only for a signed-in company session.

| What the user can do | Sales key | Purchases key |
| --- | --- | --- |
| Open the page and the recent-import list | `sales.import.view` | `purchases.import.view` |
| Upload a file and retry a failed read | `sales.import.upload` | `purchases.import.upload` |
| Save a review and create or link a draft | `sales.import.create` | `purchases.import.create` |

Creating a draft also needs that document type’s `draft-create` key. A spreadsheet import needs both `sales.import.upload` and sale-invoice `draft-create`.

Company **admin** receives the keys that are on for the company. **Staff** receive them only when assigned. A platform **superadmin** acting inside a company bypasses the keys and stays on that company’s data.

The upload card is disabled until the `PurchaseDocumentImport` table exists. If it does not, a setup message replaces the working upload.

**View only.** The type cards, drop zone, and Extract / Import button are disabled. Copy under the page says the user can view and should ask an admin for upload permission. Recent imports stay visible. Retry is hidden. On a review, the form is read-only.

**Upload, without create.** The user can extract a file and retry a failed extraction. Save progress and Create draft stay unavailable.

The browser hides controls from the flags the server returns. Every action checks the key again.

---

## Where it sits in the product

Sales sidebar, under **Sales**, the child **Import document** sits above Quotation. Purchases sidebar has the same child under **Purchases**.

The header on desktop, and an inline bar on phones, shows three steps:

1. **Upload** — the import page.
2. **Review** — the saved file, after a PDF or image has been read.
3. **Draft** — the import is linked to an ERP document.

A spreadsheet never moves the pill to Review or Draft. Its result stays on the Upload step, and each created invoice opens from the result table.

Copy on the upload card is translated (English, Roman Urdu, and Arabic-script Urdu). The review form itself is English.

---

## Use cases

### 1. One customer PDF becomes a sales draft

The file is a quotation, a customer order, a delivery note, or a tax invoice.

1. Open **Sales → Import document**.
2. Select **Sale Invoice**, **Sale Order**, **Delivery Challan**, or **Quotation**.
3. Drop one PDF or image.
4. Choose **Extract**.
5. On the review, match the customer, check the date, location, lines, tax, PO number, and delivery challan.
6. **Create draft**.
7. The matching New editor opens with those values. **Save draft** and **Review** on that editor are the normal document actions. Quotation, sale order, and delivery challan have no FBR row. A sale invoice can later be posted and fiscalized from that editor.

### 2. One vendor PDF becomes a purchase draft

Same steps on **Purchases → Import document**, with **Purchase Invoice**, **Purchase Order**, or **Goods Receipt (GRN)**. The review says **Vendor** instead of **Customer**. Confirm opens the purchase editor for that type. Nothing on this path fiscalizes to FBR.

### 3. A spreadsheet becomes many sale invoices

1. On **Sales → Import document**, choose **Download template**.
2. Replace the sample row. Keep the header names.
3. Drop the `.csv` or `.xlsx`. The button label changes from **Extract** to **Import**.
4. Stay on the page, or leave. A corner card counts invoices as they are created.
5. The result table lists each source row in green (created) or red (skipped), with a link to the sale invoice number.

The type cards stay on screen, but a spreadsheet always creates **sale invoices**. Selecting Quotation, Sale Order, or Delivery Challan does not change that.

### 4. The same file was uploaded before

If another import of the same document type, file name, and file size is already linked to a draft, the review shows a warning.

- **Link to {number}** attaches this import to that existing draft. Confirm does not create a second document.
- **Create a separate draft** makes a new draft. The user must choose one of the two before Create draft is enabled.

Uploading the file again before any of them is linked does not block the new upload. The duplicate check looks only at imports whose status is **Draft created**.

### 5. The read fails

The file is still saved. The upload card shows “We couldn’t extract this file. Your upload is saved; open it to retry.” The review page offers **Retry extraction**. The recent-import row offers the same action when the user has upload permission. A retry reads the stored file again. It does not ask for a new file.

### 6. The user leaves while a job is running

One upload can run at a time. Starting another shows “An import is already running.”

Leaving `/sales/import` or `/purchases/import` does not cancel the job. The corner card follows the user across ERP pages. It hides itself when the user is already on the import page that started the job.

---

## Screen: the upload page

Route: `/sales/import` or `/purchases/import`.

The page is one card, then **Recent imports**.

### Document type

Sales, four cards in a row from the `xl` breakpoint, two columns on a small tablet, one column on a phone:

| Card | Hint | Draft type |
| --- | --- | --- |
| Sale Invoice | A tax invoice | `sale_invoice` |
| Sale Order | A customer order | `sale_order` |
| Delivery Challan | Goods delivered | `delivery_challan` |
| Quotation | A price offer | `sale_quotation` |

Purchases, three cards:

| Card | Hint | Draft type |
| --- | --- | --- |
| Purchase Invoice | A vendor bill | `purchase_invoice` |
| Purchase Order | An order placed | `purchase_order` |
| Goods Receipt (GRN) | Goods received | `goods_receipt` |

The selected card uses the soft lavender fill and a check. Changing the card clears the error and hides the previous spreadsheet result. The cards are disabled while a read is in progress, and when the user cannot upload.

Sale Invoice is selected when the sales page opens. Purchase Invoice is selected when the purchases page opens.

### File

Sales label: **File upload (PDF, image, CSV, or Excel)**.

Purchases label: **File upload (PDF or image, max 6 MB)**. The sentence above the cards still says “max 2 MB”. The check that actually rejects the file is **6 MB** for a PDF or image, and **2 MB** for a CSV or Excel file.

Accepted PDF and image types: PDF, JPEG, PNG, WebP, GIF. The browser file picker and a drag-and-drop both accept one file. Dropping more than one file shows “Choose one file at a time.”

Empty drop zone: a cloud icon, “Drop a … file here, or choose a file”, and **Browse files**.

After a file is chosen, the zone shows the file icon, the full file name, the size in KB or MB, and the kind (PDF, Image, CSV, or Excel). **Replace** opens the picker again. The remove control clears the file.

The footer status line:

| State | Sales | Purchases |
| --- | --- | --- |
| Nothing chosen | Select a document type and file to begin | Same |
| PDF or image chosen | Ready to extract customer details and line items | Ready to extract vendor details and line items |
| Spreadsheet chosen | Same NTN and date share one invoice. Add another item on this row or the next row. | Spreadsheets are rejected |

**Download template** sits in the sales footer only. It saves `sale-invoice-import-template.csv`. Purchases have no template, because they have no spreadsheet path.

The primary button is forest green. It reads **Extract** for a PDF or image and **Import** for a spreadsheet. It stays disabled until a file is chosen, and also while a failed PDF extract is still showing its “open saved import” link.

### While a PDF or image is being read

The type cards and the drop zone lock. The footer becomes a forest-tinted pill with a dot animation. The sentence changes about every 2.6 seconds:

1. Reading your document…
2. Extracting customer details… (sales) or Extracting vendor details… (purchases)
3. Parsing line items and tax…
4. Almost there…
5. Finishing up…

The animation is a timer. It does not report real extraction progress.

If the user is still on this import page when the read finishes, the app opens the review page. If they have navigated away, the corner card says **Document ready** and offers **Open**.

### While a spreadsheet is importing

The same lock applies. The pill says **Extracting…** while the file is parsed, then **Making invoice {n}** with a progress bar of n out of the invoice count. On the import page the result table replaces that pill when the stream ends. Away from the page, the corner card says **Importing invoices**, then **{n} invoices ready**, with **View** back to `/sales/import`.

### Corner card

Fixed at the end edge of the screen, above the safe area. On a phone it sits above the assistant orb. If a collections import is also running, this card moves up so the two do not cover each other. A superadmin acting-company bar pushes it up as well.

| Phase | Title | Detail | Controls |
| --- | --- | --- | --- |
| Reading a PDF or image | Importing document | Reading the file… | Progress bar, no buttons |
| Creating spreadsheet invoices | Importing invoices | Invoice {n} of {total} | Determinate progress |
| PDF ready, user left the page | Document ready | File name | **Open** (review page), **Close** |
| Spreadsheet finished, user left the page | {n} invoices ready | {n} rows need a look, when any row failed | **View** (import page), **Close** |
| Failed | Import stopped | The error | **Open** when a saved import exists, **Close** |

**Close** only hides the card. It does not delete the import or the drafts. The card does not appear on the import page that owns the job, because that page already shows the progress or the result.

### Spreadsheet result table

Shown on the sales upload card after a CSV or Excel run, until the user picks a new file or changes the document type.

Summary line: “{n} invoices from {n} rows.” or the same plus “{n} rows have issues.”

Columns: Invoice, Row, Customer, NTN, Date, Item, Qty, Rate, Result.

A created row is green and its Result is **Created**. The invoice number links to `/docs/sale_invoice/{number}`. A skipped row is red and Result is the reason. The table scrolls inside a max height of 28rem. The horizontal scrollbar is hidden.

### Recent imports

Latest 100 PDF and image imports for that side. Spreadsheet invoices do not appear here, because they never create an import row. They appear in the sale invoice list.

Toolbar: search (file name, party, or ERP number), document type, status, and rows per page (15 / 25 / 50 / 100, default 25). On a phone the rows control joins the filter row. Empty list: “No imports yet.” No matches: “No imports match these filters.” with **Clear filters**.

Desktop table columns: File / customer (or vendor), Document type, Imported, Status, ERP no., action. Phones use a stacked card with the same facts. Imported dates use the Karachi calendar.

| Status | Label | Row action |
| --- | --- | --- |
| `processing` or `pending` | Extracting | View import |
| `needs_review` | Needs review | Continue review |
| `failed` | Extraction failed | Retry extraction, when the user can upload |
| `linked` | Draft created | Open draft |

The list polls status while any visible row is still extracting, so a row can move to Needs review without a manual reload.

---

## Screen: the review

Route: `/sales/import/{id}` or `/purchases/import/{id}`. Opening an import from the wrong side 404s.

Header: file name, document type title, and a small state chip (Unsaved changes, Progress saved, or Not saved yet). The step pill is on step 2 until the draft exists, then step 3.

### Source file

The stored PDF or image loads from `/api/purchase-imports/{id}/pdf` with the session cookie. The panel title is **Source PDF** or **Source image**. **Open file** opens it in a new tab. A failed load keeps the review and offers **Try again**. On a narrow screen the source sits in a sheet; on a wide screen it sits beside the form.

### Customer or vendor, and document details

- Party dropdown. Sales lists customers. Purchases list vendors. The user can add a party inline (name, NTN, STRN, address) the same way as on a document.
- If nothing is selected and the extraction looks like a known party, suggestion buttons appear: **Use {name}** plus the match reason.
- **Document date**, the ERP date picker.
- A read-only strip of what the file said: name, NTN, STRN, address, and the PDF’s own document number when one was read.
- **Location**, when the company has locations. The default location is pre-selected.
- **References and notes**, collapsed: PO no., Delivery challan, Notes.

The party is not auto-selected. The user has to pick a customer or vendor, or use a suggestion, before a new draft can be created.

### Line items

Each line: item / description combobox, Qty, Rate, Tax %, and Value ex ST (quantity × rate). **Add line** appends a line at quantity 1, rate 0, tax 18%, unit pcs.

The combobox can select a catalog item or type a description. A catalog match fills the description, SKU, and HS code when the line has none. Quick-add can create a catalog item from the line.

Under the line, when the description is not yet tied to a catalog item, match chips offer catalog hits from the extracted text.

**HS code, UOM and source details** expands HS code, unit, and the original PDF line (description, quantity, rate, amount) so the user can see what changed.

Removing a line is a trash control on that line. There is no undo except **Reset to extraction**.

### Totals and issues

Discount is editable. Subtotal, sales tax, and grand total are calculated from the lines and the document type’s tax default. Sale quotation, sale order, delivery challan, sale invoice, purchase order, goods receipt, and purchase invoice all calculate tax. A line the user sets to 0% stays 0%.

Issues sit above the form:

Blocking, and they disable **Create draft**:

- Select a customer, or select a vendor.
- Choose a valid document date (`YYYY-MM-DD`).
- Add at least one line.
- Each line needs a description, a quantity above 0, a rate of 0 or more, and a tax percent from 0 to 100.
- Discount must be a number of 0 or more.
- When a duplicate draft exists, choose link or create new.

Warnings, and they do not block:

- A line’s quantity × rate differs from the PDF line amount by more than Rs 1.
- Subtotal, sales tax, discount, or grand total differs from the PDF by more than Rs 1.
- The PDF had more than 15 pages, so later pages were not sent to the vision reader. The warning names how many pages were skipped.

Clicking an issue scrolls to that field.

### Sticky actions

A bar sticks to the bottom of the review.

| State | Primary meaning |
| --- | --- |
| Not saved yet | Nothing has been written since the extraction |
| Unsaved changes | The form differs from the last save |
| Progress saved | Saved, with the time in Asia/Riyadh |
| Saving progress… / Creating draft… / Linking draft… | The matching button is in flight |

**Save progress** writes the review and stays on the page. It is disabled when there is nothing new to save.

**Create draft** first saves, then creates the document, then opens it. When the user chose to link a duplicate, the button reads **Link draft** and opens the existing document instead.

Both buttons are unavailable when the form is read-only, when blocking issues remain, or when a draft is already linked.

### Other review states

**Draft already created.** A green strip: “Draft {number} created” and **Open draft**. The form is read-only. Saving or confirming again returns the same document. It does not create a second one.

**Still extracting.** If the user opens the review before the read finishes: “Reading your PDF”, the file is saved, and **Check status**.

**Extraction failed.** “We couldn’t extract this PDF”, **Retry extraction**, and a collapsed error detail. The stored file is kept.

**A newer extraction arrived after a save.** Amber strip: saved edits are kept, and **Reset to extraction** is available. Reset asks “Reset this review?” when the form is dirty. Confirming replaces the edits with the latest extraction.

**Leaving with unsaved edits.** The navigation guard asks “Leave this review?”. **Keep reviewing** stays. **Discard changes** leaves. A previously saved review remains.

---

## Screen: the draft that opens

**Create draft** routes to `/docs/{type}/{number}`. That is the same editor as **New**, with the imported values filled in.

Shared by Quotation, Sale Order, and Delivery Challan:

- Header: back, `{Company} / New {type}`, **Save draft**, **Review {type}**.
- **Document details**: Customer, Date, Location.
- **Invoice total**: total excluding sales tax, sales tax, further tax, and a lime grand total. For a company admin or staff the grand total also shows a compact amount in words.
- **Line items**: item / description, HS code, UOM, Qty with a stepper, Rate, Tax %, Value ex ST, and a remove control. **Add line** is below the row.
- **Notes & discount**, collapsed, under the lines.

Sale Invoice adds a second details row: **PO No**, **Delivery challan**, and **Print template**. The import fills PO number and delivery challan when they were on the review. The print template stays the company default. The import does not pick a template. Company admin and staff sale invoices are production-only. The sandbox scenario row is not part of the import screen, and it is not filled by the import.

A spreadsheet draft is the same sale invoice editor. Notes fall back to `Imported from {file name}` when the sheet’s Notes cell is empty. The same fallback is used for a PDF draft when the review notes are empty.

The draft is status **draft**. Stock is not moved. A sale invoice is not posted and not sent to FBR until the user does that on the invoice.

---

## Spreadsheet rules

Template columns, in order:

Customer name, Customer NTN, Invoice date, Item name, SKU, HS code, Unit, Qty, Rate, Tax %, then the same item columns again with a `2` suffix (Item name 2 … Tax % 2), then PO number, Delivery challan, Notes, Discount.

Required on the first item slot: Customer name, Invoice date, Item name, Qty, Rate. Header names are matched loosely (`customer`, `ntn`, `qty`, `uom`, `price`, `tax %`, `po no`, `challan`). Extra numbered slots (`Item name 3`, and so on) are further lines on that row.

The downloaded template has two sample rows. A row whose customer is “example customer”, or whose item name starts with “example item”, is skipped with “Sample row was left in the file.”

Limits:

- `.csv` or `.xlsx` only. The first worksheet is used.
- 1 byte to 2 MB.
- At most 200 data rows. The header does not count.
- One file at a time, and only one import job in the browser at a time.

How rows become invoices:

- A row with the same buyer and the same date as an earlier invoice adds its lines to that invoice.
- Buyer match: when both sides have an NTN, the NTN must match. When neither has an NTN, the customer name must match, ignoring case. A name with an NTN does not merge into a name without one.
- A following row with customer and NTN both blank continues the previous invoice. Its date, if blank, is the previous date.
- A row with a blank name but an NTN already seen copies the customer name from that earlier NTN.
- The first row for a buyer must have a customer name. The invoice date is required and must be `YYYY-MM-DD` or `D/M/YYYY` or `D-M-YYYY`.
- Item name, Qty, and Rate on the first slot may list several items separated by `|` or `;`. The three lists must be the same length. Numbered columns are a second way to put more than one line on a row.
- Quantity must be greater than 0. Rate must be 0 or more. Tax defaults to 18 and must be from 0 to 100. Unit must be `pcs`, `kg`, `ltr`, `mts`, or `ctn`, and defaults to `pcs`.
- Discount must be 0 or more. PO number, delivery challan, notes, and discount are kept from the first row of that invoice that has them.
- More than 200 data rows rejects the whole file. A file with no invoice rows and no skipped rows is rejected. A file whose every row is skipped still finishes, with nothing created.

Customer and item matching, per invoice:

- Customer: NTN first (7-digit NTN, 7 digits plus check digit, or 13-digit CNIC), then customer name. An NTN that fails that shape skips the invoice.
- If the name already exists with a different NTN, the invoice is skipped.
- A missing customer is created as a customer. Registration type is Registered when an NTN is present, otherwise Unregistered. STRN, phone, and address are left blank.
- Item: SKU first, then item name, against the company catalog. A miss stays as a typed description. The spreadsheet does not create catalog items.
- Location is the company’s default location, or the first location.
- Invoice numbers are reserved up front as `SI-` plus the next sequences, then each invoice is saved as a draft. One failed invoice does not roll back the invoices already created.

---

## Data flow

### PDF or image

```text
Browser
  type + file
    → startDocumentImport (kind: file)
    → uploadPurchaseImport
        permission: sales.import.upload or purchases.import.upload
        insert PurchaseDocumentImport
          status processing
          file bytes stored on the row
          storage path {tenant}/{documentType}/{id}.{ext}
        extractPurchaseDocument
          image → vision chain
          PDF → classify text layer
            digital text → text chain
            fewer than 2 usable lines → vision chain
          wall clock 45 seconds
          vision reads at most 15 pages
        status needs_review + extractedData
           or status failed + extractionError
    → if the user is still on the import page, open /{sales|purchases}/import/{id}

Review page
  getPurchaseImportReviewContext
    parties of that side, catalog items, locations
    reviewedData, or a first review built from the extraction
    duplicate draft, when file name + size + type already linked
  user edits
    → savePurchaseImportReview writes reviewedData
    → confirmImportDraft
        already linked → return that document
        link to existing → set documentId, status linked
        otherwise saveDocument action draft
          sourceImportId = this import
          party, date, location, PO, challan, notes, discount, lines
        set documentId, status linked
    → browser opens /docs/{type}/{number}
```

The text chain uses the platform capability `purchase_import_text`. The vision chain uses `purchase_import_vision`. Both are the provider lists configured on superadmin **AI Providers** for that company. A missing chain fails the extraction. The stored message the user sees is “Could not extract this file. Try again or upload a clearer scan or photo.” The provider error is not shown raw, except the failed review can expand `extractionError`.

What is kept from the file:

| Extracted field | Review field | Draft field |
| --- | --- | --- |
| Customer or vendor name, NTN, STRN, address | Shown as “on PDF”. Not written until the user picks or creates a party | `partyId` |
| Document date | Document date, or today when the file had none | Document date |
| Lines: description, item code, HS, unit, qty, rate, tax | One review line each, still unmatched to the catalog | Document lines. Blank descriptions are dropped |
| PO number, delivery challan, notes, discount | References and notes, discount | Same fields on the document |
| PDF document number, subtotal, tax, grand total | Compared as warnings. The PDF number is not the ERP number | ERP number is allocated on save (`SQ-`, `SO-`, `DC-`, `SI-`, `PO-`, `GRN-`, `PI-`) |

Sale-side extraction may return customer name fields. Those are stored in the same vendor-name columns the purchase path uses. The review label is what changes.

Retry reads `fileData` from the same row, sets status back to `processing`, and replaces `extractedData` on success. A linked import cannot be retried.

### Spreadsheet

```text
Browser
  file (.csv or .xlsx)
    → startDocumentImport (kind: sheet)
    → POST /api/sales-import/spreadsheet
        NDJSON stream
        runSaleInvoiceSpreadsheetImport
          sales.import.upload
          sale_invoice draft-create
          parse → group invoices
          for each invoice:
            match or create customer
            match catalog items
            saveDocument type sale_invoice, action draft
          events: extracted, making, saved, failed, complete, error
    → result table on the import page
    → each saved number links to /docs/sale_invoice/{number}
```

No `PurchaseDocumentImport` row is written. Re-importing the same spreadsheet creates more drafts. It does not detect a duplicate file.

Leaving the page does not abort the request. The stream keeps updating the in-memory job, and the corner card reads that job. Refreshing the browser drops the in-memory job. Drafts already saved stay saved. The result table does not survive a refresh.

### What confirm does not do

- It does not post the document.
- It does not move stock.
- It does not call FBR validate or post.
- It does not send email or WhatsApp.
- It does not set the print template.
- It does not create a non-tax invoice, a sale return, a purchase return, or an import-purchase invoice.

Purchase insights count purchase-side import rows only. A quotation, sale order, delivery challan, or sale invoice import stays on the sales side.

---

## UI interactions, in order

### Happy path, one PDF

1. User opens **Import document**. Step pill is Upload.
2. User selects a type card. The check moves.
3. User drops one file, or uses **Browse files**. Name and size appear. **Replace** and remove are available.
4. User presses **Extract**. The file chip clears. The footer pill starts its reading sentences. Type cards and the drop zone ignore input.
5. On success, the review opens. Step pill is Review. The source file is on one side, the form on the other.
6. User clicks a party suggestion, or opens the party dropdown and selects or adds one.
7. User checks the date, accepts or changes the location, and opens **References and notes** if the PDF had a PO or challan.
8. User accepts a catalog match chip, or picks an item in the combobox, or leaves the extracted description.
9. User fixes any red blocking issue. Amber total mismatches can stay.
10. User presses **Create draft**. The bar says Creating draft…. The sale or purchase editor opens at the new number, scrolled as that editor’s New screen scrolls, with Save draft and Review in the header.

### Happy path, spreadsheet

1. User presses **Download template** and edits it outside Amekit Sales and Collect.
2. User drops the file. The footer explains that one NTN and date share an invoice. The button reads **Import**.
3. User presses **Import** and can open another ERP page. The corner card counts “Invoice 2 of 10”.
4. User returns to **Import document**, or presses **View** on the card. The table is green for created invoices and red for skipped rows.
5. User opens an invoice number and continues in the sale invoice editor.

### Interrupted paths

| User action | What the screen does |
| --- | --- |
| Remove the file before Extract | Drop zone returns. The button disables. |
| Change type while a result table is showing | The table hides. The file selection is unchanged until a new file is chosen. |
| Start a second import | “An import is already running.” The first job continues. |
| Close the corner card | The card hides. The job and any drafts remain. |
| Save progress and leave | Review reopens with Progress saved. |
| Edit after save, then follow a link | “Leave this review?” Discard drops the unsaved edits. |
| Confirm, then confirm again | The same draft opens. Status stays Draft created. |
| Retry a failed row from the list | The review reloads into Reading, then into the form or the failure state. |
| Open a linked row | **Open draft** goes to the document. The review itself also offers Open draft. |

---

## Status and records

`PurchaseDocumentImport` is one row per PDF or image upload.

| `extractionStatus` | Meaning |
| --- | --- |
| `processing` | The file is stored and a read is in flight. The list also treats a legacy `pending` value as Extracting. |
| `needs_review` | `extractedData` is saved. The user can edit `reviewedData`. |
| `failed` | `extractionError` is set. The file remains. Retry is allowed. |
| `linked` | `documentId` points at the draft. The review is read-only. |

`reviewedData` holds the party id, location id, date, lines, notes, PO number, delivery challan, discount, duplicate choice, and `updatedAt`.

`extractedData` is the model output plus which reader was used (`text` or `vision`), which provider returned it, and how many pages were skipped.

The draft is a normal `Document` and `DocumentLine` of the chosen type. `sourceImportId` on the save ties that document back to the import row. The import row’s `documentId` is the other direction of the same link.

---

## Related uploads this file does not cover

These are separate features with their own screens:

- **Client, vendor, and item CSV import** (Maintain → Clients, Vendors, Items/Products) loads parties or catalog items, not documents.
- **Add Inventory** and its CSV import load catalog rows.
- The line **CSV import** on a document that is already open adds lines to that one document.
- **Collections → Bulk Import** loads receivables.
- Purchase PDF import of a non-tax invoice, a purchase return, or an import-purchase invoice is not offered. Those types are entered on their New screens, the same way Non-Tax Sale Invoice and Sale Return are.
