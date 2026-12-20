# Add Inventory — use cases, flows, and data

This document describes the two pages under the **Add Inventory** sidebar group:

| Page | Route | Sidebar label |
| --- | --- | --- |
| Quick entry | `/add-inventory` | Quick entry |
| CSV import | `/add-inventory/csv-import` | CSV import |

Both pages create catalog items for the signed-in company. They do not post stock movements, purchase invoices, or sale invoices. A saved item is available immediately in sale and purchase line-item dropdowns.

The screenshots these notes follow are the desktop Quick entry grid (`Amekit Sales and Collect / Add Inventory / Quick entry`) and the CSV import upload step (`Amekit Sales and Collect / Add Inventory / CSV import`).

## What the user is trying to do

Typical jobs:

1. Type or paste a short list of products (name, sale price, optional stock, optional HS code) and save them in one action.
2. Bring in a larger product list from Excel or another system as a CSV, review what will be created, then commit.
3. Leave barcode, tax, unit, location, reorder level, and Urdu name at company defaults, and fix those later on **Maintain → Items**.

These pages are create paths. They do not open an existing item for editing.

- **Quick entry** skips a row whose name already exists in the catalog.
- **CSV import** on this route is create-only. A row that matches an existing SKU or name is skipped. It does not update that item’s rate or name.

Updating an existing item by SKU is a different screen: **Maintain → Items/Products → Import**. That wizard can create and update. This Add Inventory CSV page cannot.

## Who can open and save

The **Add Inventory** module is its own company-modules group (`inventory`), separate from Sales and Purchases. It is on by default for a company. A company admin receives the keys when the module is on. A staff user receives them only when they are assigned.

| Key | What it allows |
| --- | --- |
| `inventory.add.view` | Open Quick entry |
| `inventory.add.create` | **Save to catalog** on Quick entry, and preview plus commit on CSV import |
| `inventory.csv_import.view` | Open CSV import |

Without the view key, the route redirects away. With view but without create:

- Quick entry still loads. The user can type and paste. A notice says saving needs Quick entry save access, and **Save to catalog** stays disabled.
- CSV import still loads, but **Next** into the server review fails with “You do not have access to this action.” Preview and commit both require `inventory.add.create` as well as `inventory.csv_import.view`.

A platform superadmin acting inside a company bypasses these keys and can use both pages. The same two links also appear in the platform sidebar while acting in a company.

## Language and layout

Both routes are English-only, including the breadcrumb and the sidebar labels **Quick entry** and **CSV import**. Roman Urdu and Arabic-script Urdu do not translate this copy, and the page stays left-to-right inside `erp-english-only-pane`.

Chrome around the page is the normal ERP shell: company name, then **Add Inventory / Quick entry** or **Add Inventory / CSV import**. The active child in the **Add Inventory** accordion is the soft-lavender pill (`PackagePlus` for Quick entry, `FileSpreadsheet` for CSV import). Quick entry uses an exact path match so it is not also highlighted on the CSV page.

---

## Shared catalog record

Every successful save writes one `Item` for the current tenant through `persistCatalogItem`.

| Field | Quick entry | CSV import (this page) |
| --- | --- | --- |
| Name | Required. Max 500 characters. | **Item details** column. Required. |
| SKU | Always generated. Never typed. | Optional. Blank generates `ITM-0001` style. A typed SKU is stored as entered. |
| Sale rate (PKR) | Per unit. Blank is stored as 0. | **Rate** column. Blank is 0. Thousands separators are accepted (`2,500`). |
| Purchase rate | Copied from the sale rate on the same row. | Copied from the sale rate on create. |
| Stock tracking | Optional checkbox. | Not in the file. Stored off, quantity 0. |
| Stock quantity | Required when the checkbox is on, and must be greater than 0. | Not imported. |
| Pack / qty rate (`qtyPricingRate`) | Always 0. The sale rate is the per-unit price, not a pack price. | Always 0. |
| HS code | Suggested while typing. A code the user types is kept. Otherwise the server looks it up again at save. | Not a column. If the new item has no HS code, the server looks one up at commit. |
| Unit | Company’s **Pieces** / `pcs` unit, otherwise the first unit on the company. | Same. |
| Tax % | 18. | 18. Existing items are not updated, so their tax is left alone. |
| Barcode, Urdu name, reorder level, location | Empty / none. | Empty / none. Older export files may contain these columns; this import does not write them. |

Generated SKUs come from `nextCatalogSku`. The next code is `ITM-` plus a 4-digit sequence, at least one higher than both the company counter (`catalog_next_sku`) and the highest existing `ITM-####` SKU. A failed save can leave a gap in the sequence. The reserved SKU `MISC` cannot be imported.

If the company has no unit of measure, the row fails. Quick entry shows “Check item details (unit of measure may be missing for this company).” CSV marks the row skipped at preview with “Unit of measure is required,” or failed at commit if validation fails later.

Writes are serialized with the catalog write lock so two saves do not assign the same generated SKU.

After at least one item is written, the server revalidates **Maintain → Items** and **Add Inventory**, so dropdowns on the next sale or purchase document load the new rows.

### Where a saved item shows up

- Sale and purchase line comboboxes list it by name. Choosing it fills **Rate** with this catalog sale rate (the per-unit price, not a value derived from stock).
- On a sale invoice in edit/compose, a line whose item has **Stock** turned on shows **left in stock** or **over stock** under **Qty**. That figure is the catalog stock quantity minus the quantities of that item already on the open invoice. It is a preview. Saving or posting the invoice does not reduce `qtyPricingQty`.
- **Maintain → Items** is where barcode, tax, unit, purchase rate (if it should differ from the sale rate), location, reorder level, and HS code are edited after create.

---

## Quick entry (`/add-inventory`)

### Use cases

- Add a handful of products while setting up a company, without a spreadsheet.
- Paste a block from Excel (name, rate, and optionally stock quantity) into the grid.
- Set an FBR HS code per product, either by accepting the suggestion or by typing one.
- Record an opening stock quantity on specific rows only.

### Screen

The page is one card titled **Add inventory**.

- Header count: `{n} items ready · paste from Excel`. `n` counts rows that have an item name, not rows that only have a rate or an HS code.
- Grid of 5 empty rows on first load. Columns, left to right: row number, **Item name**, **Sale rate (PKR)**, **Stock**, **Stock qty**, **HS code**, remove.
- **Add row** under the grid.
- **Save to catalog** in the app header on desktop (`md` and up). On a phone the same button sits under the grid, full width. It shows a spinner and **Saving…** while the request is in flight.
- Footer line: “Saved items appear in sale and purchase line item dropdowns immediately.”

The grid scrolls horizontally below about 600px of table width. The header row stays stuck to the top of that scroll area. Sale rate and stock quantity use a numeric keypad on phones (`inputMode="decimal"`). Zero is shown as an empty field, not `0`. After blur, numbers use thousands separators (`500,000`).

### Row lifecycle

Each row is local browser state until save. Nothing is written if the user leaves the page.

| Visual state | When | What the user sees |
| --- | --- | --- |
| Idle | Empty, or the name is shorter than 3 characters, or HS lookup found nothing | Name placeholder **Item description**. HS placeholder **Auto**. Stock quantity shows an em dash while Stock is off. |
| HS loading | Name is at least 3 characters and the user has not typed an HS code | Spinner inside the HS field. |
| Ready | An HS code is present (suggested or typed) | Green check inside the HS field. |
| Saved | Server created the item | Green row tint. Message under the name: `Saved as ITM-0007` (the real SKU). Fields, Stock, and the trash control lock. |
| Skipped | Name already exists, or a SKU conflict | Amber row tint and the reason under the name. The row stays editable. |
| Failed | Validation or save error | Red tint and the reason under the name. The row stays editable. |

Editing a skipped or failed row clears that status so the user can correct it and save again. A saved row is not included in the next save.

The trash control is enabled only when the row has something in it and has not been saved. Removing the last remaining row replaces it with one fresh empty row, so the grid never disappears. **Add row** stops at 200 rows.

### Typing and HS code

1. The user types an item name.
2. If they have not typed in the HS field on that row, each name change clears the HS code and schedules a lookup.
3. Lookup waits 450ms after the last keystroke, then calls `lookupHsCodeForItemName`.
4. Names shorter than 3 characters do not look up. Any in-flight lookup for that row is cancelled.
5. The lookup reads the FBR HS reference (tariff text from `hscodes_fbr.pdf`) and picks the best description match. A weak single-word match is dropped. Tied single-token matches prefer the “Other” line of that heading when one exists.
6. A match fills the HS field and shows the check. No match leaves the field empty.
7. If the user types or pastes into the HS field, that row is marked manual. Later name edits do not clear or replace that code. The placeholder is no longer treated as “Auto” for save purposes: the typed value is what gets stored, including a value the user later deletes (stored as blank).

The suggestion on screen is not the final word for non-manual rows. On save, the server runs the same lookup again and stores that result. A code the user typed is stored as typed (`hsManual`). HS codes longer than 20 characters fail item validation.

### Stock checkbox

Stock is off by default. The quantity cell is an em dash.

Turning Stock on reveals **Stock qty**. The quantity already typed is kept if it is greater than 0; otherwise the field is blank. Saving with Stock on and a blank or zero quantity fails that row with “Enter a stock quantity.” Turning Stock off stores tracking as off and quantity 0, even if a number was typed before.

This quantity is the catalog opening quantity (`qtyPricingQty`). It is not a warehouse transaction.

### Desktop keyboard (`768px` and wider)

Phones keep ordinary field editing. These shortcuts do not run below the `md` breakpoint. They also do not run while an IME composition is in progress.

| Key | Focus | Result |
| --- | --- | --- |
| Enter | Item name, sale rate, stock quantity, or HS code | Inserts a new row directly under the current row and focuses its item name. Ignored with Shift, while the key is repeating, while a save is in progress, or at 200 rows. |
| Enter | Stock checkbox | Toggles Stock on that row. Does not insert a row. |
| Arrow up / down | Any column | Moves to the same column on the previous or next row and selects the text. Stock quantity is skipped when Stock is off; focus lands on the checkbox instead. Saved rows are skipped because their fields are disabled. |
| Arrow left / right | Text field | Moves to the previous or next enabled column only when the caret is at the start (left) or end (right), or when the whole value is selected. A caret in the middle of the text moves inside the text. |
| Arrow left / right | Stock checkbox | Moves to the neighboring enabled column. |

### Paste from Excel

A paste that contains a tab or a newline is taken over by the grid. A single-cell paste stays a normal paste into that field.

Starting in **Item name**, each line is one row:

| Pasted column | Maps to |
| --- | --- |
| 1 | Item name |
| 2 | Sale rate, if that cell exists. Commas are stripped. Anything that is not a plain number becomes 0. |
| 3 | Stock quantity, if that cell exists. A quantity above 0 turns Stock on and fills **Stock qty**. A present cell that is blank or 0 turns Stock off. If the paste has only one or two columns, Stock is left as it was. |

That paste also clears a manual HS flag on the touched rows and schedules HS lookup for every pasted name of at least 3 characters.

Starting in **Sale rate**:

| Pasted column | Maps to |
| --- | --- |
| 1 | Sale rate |
| 2 | Stock quantity, with the same on/off rule |

Names on those rows are not changed.

Starting in **HS code**: the first cell of each line is stored as a manual HS code (green check, no auto-replace). Extra tab-separated cells on that line are ignored.

Paste grows the grid as needed, up to 200 rows. Lines past that limit are dropped. Blank lines are ignored.

### What counts as a row to save

**Save to catalog** is enabled when at least one row has content and has not already been saved, and the user has create access.

A row has content when any of these is true:

- the name is not blank
- the sale rate is greater than 0
- the HS code is not blank
- Stock is on and the stock quantity is greater than 0

The header “items ready” count is stricter: it only counts non-blank names. A row with a rate and no name still enables save, and the server then fails that row with “Enter an item name.”

If the user clicks save with nothing filled, the toast is “Enter at least one item name.” The button is usually already disabled in that case.

Empty rows are omitted. Already-saved rows are omitted. At most 200 rows are sent.

### Save data flow

```text
Browser grid
  → bulkAddInventoryItems (server action)
      permission: inventory.add.view + inventory.add.create
      payload: 1–200 rows
      load company units + existing items
      for each row, in order:
        drop completely empty rows
        fail if there is content but no name
        match existing catalog by name (SKU is always blank from this page)
          existing name → skipped
        if the user did not type an HS code, look up HS from the item name
        if Stock is on, require stock quantity > 0
        build a new item:
          sale rate (or 0), purchase rate = sale rate
          unit = Pieces/pcs or first unit, tax = 18%
          stock fields from the checkbox
          SKU left blank so the writer generates ITM-####
        persistCatalogItem
        add the new item to the in-memory catalog list
          so a later row in the same save with the same name is skipped
      if any row was created, revalidate /maintain/items and /add-inventory
  → browser paints each row saved / skipped / failed
  → toast
```

Outcomes:

- One or more created: “`N` item(s) added to catalog.”
- None created: “No new items were added.” with “Existing names were skipped or rows need correction.”
- The whole request rejected (not a per-row problem): “Add at least one item (max 200 per save).”

Matching is case-insensitive on the trimmed name. The reserved `MISC` catalog row is not treated as a name match. Two identical names in one save: the first is created, the second is skipped, because the first is already in the list the matcher uses.

A skipped or failed row stays on screen so the user can change it. Created rows stay visible and locked, with the generated SKU under the name. The grid is not cleared.

### Quick entry edge cases

- Leaving the page before save discards the grid. There is no draft.
- A second click while **Saving…** is ignored; inputs are disabled.
- Duplicate names already in the catalog are skipped, not updated. Change the price on **Maintain → Items**.
- Sale rate and purchase rate are the same number at create time. They can diverge later on Maintain.
- Stock on this page does not move inventory when a delivery challan or sale invoice is posted.
- HS lookup needs a signed-in session. A lookup failure leaves the row idle; the user can type a code or save and let the server try again.

---

## CSV import (`/add-inventory/csv-import`)

### Use cases

- Load a prepared product list (tens or thousands of rows) instead of typing the grid.
- Start from the downloadable template, replace the sample rows, and import.
- Re-import a file safely: rows that already match the catalog are skipped, new rows are created.
- Accept an older **Maintain → Items** full export (10 columns) without reformatting it. Only name, SKU, and sale rate from that file are used.

This page does not set stock, HS code, tax, or unit in the file. HS is filled on the server only when the new item’s HS code is still empty. Stock stays off.

### How the page opens

The route renders the shared masters import workspace with items only. There is no Customers / Items choice. The items wizard opens immediately as a full-width card, not a modal. The card title is **Items**.

Step labels: **1. Upload → 2. Preview → 3. Review → 4. Confirm → 5. Results**. The current step is emphasized. On step 1 the footer is a single full-width **Next**. **Back** appears from step 2 onward and moves one step back without discarding the file. There is no cancel on step 1, because this page has no other import type to return to.

Copy on this wizard is forced to English even when the rest of the ERP is in Urdu.

### Step 1 — Upload

**Drop your CSV file here**, or click the zone to browse. The caption under the zone is **CSV only · up to 1.9 MB** (the limit is 2,000,000 bytes, which the size label rounds to 1.9 MB).

Accepted files:

- Name ends in `.csv`, or the browser type is `text/csv` or `application/vnd.ms-excel`.
- A file with an empty MIME type is accepted only when the name ends in `.csv`.
- Anything else shows “Please choose a .csv file.”
- Over the byte limit: “This file is over 2 MB.”

The file is read in the browser as text. It is not uploaded to storage. After a successful read, the zone shows the file name and size, and **Choose a different file**. **Next** stays disabled until a file is loaded and there is no file error.

**Import template** sits under the drop zone.

- **Download template** saves `items-import-template.csv`.
- The hint: “Three columns only: SKU (optional on new rows), Item details (name), and Rate (sale rate in PKR). Older full export files with extra columns still import. Edit other fields in Maintain → Items.”
- A sample grid is shown on the page:

| SKU | Item details | Rate |
| --- | --- | --- |
| SKU-001 | Example product A | 1000 |
| SKU-002 | Example product B | 2,500 |
| *(blank)* | Example product C (auto SKU) | 500 |

The sample rows are examples. They are not imported unless the user uploads that file.

### File contract

The parser accepts either of these header rows (spacing and capitalization ignored):

1. Slim template, exactly three columns, in any order, using these names:
   - SKU: `SKU`
   - Name: `Item details`, `Item name`, `Name`, or `Description`
   - Rate: `Rate` or `Sale rate`
2. The legacy Maintain export, columns in this fixed order: Name, SKU, Barcode, HS code, Unit, Tax %, Sale rate, Purchase rate, Reorder level, Location.

Any other header fails preview with: “CSV header row does not match the item template (SKU, Item details, Rate). Download the template for the required layout.”

From a legacy file, only Name, SKU, and Sale rate are read. Barcode, HS code, Unit, Tax %, Purchase rate, Reorder level, and Location in that file are ignored. New items still get Pieces, 18% tax, purchase rate equal to the sale rate, and an HS lookup at commit.

Other file limits (shared CSV parser):

| Limit | Value |
| --- | --- |
| Size | 2,000,000 bytes |
| Data rows | 5,000 (not counting the header) |
| Columns | 40 |
| Characters in one cell | 2,000 |

A UTF-8 BOM is stripped. A cell that was saved with a leading apostrophe to neutralize a spreadsheet formula (`=`, `+`, `-`, `@`) has that apostrophe removed before matching. Excel zip files and other non-CSV binaries are rejected.

Rates use Western digits. `2,500` and `1 234.50` parse as numbers. A non-numeric rate skips that row as “Invalid sale rate.” A blank rate on a new row is 0. Negative rates are not accepted by item validation at commit.

Duplicate keys inside one file reject the whole file before any row is reviewed:

- The same SKU twice: “Duplicate SKU in this file.”
- Two rows with a blank SKU and the same item name: “Duplicate item name in this file.”

`MISC` as a SKU is skipped per row (“Misc SKU is not allowed”). The reserved Misc catalog item cannot be updated through CSV.

### Step 2 — Preview

**Next** parses the text in the browser and shows the header plus the first 50 data rows in a grid. The note under the grid is “Showing the first 50 rows from your file.” Rows after 50 are still imported; they are only hidden in this preview. A file that cannot be read shows “Could not read this CSV.”

**Next** on this step calls the server. The button shows a spinner until preview returns. A server error stays on this step in red. **Back** returns to the file step with the same file still loaded.

### Step 3 — Review

`previewItemCsv` runs with `source: "inventory"`.

The server loads this company’s items, units, and locations, then classifies every data row. The response is a signed preview token plus counts. The token binds the tenant, the user, a batch id, and a hash of the exact writes. It expires in 15 minutes.

Chips above the table:

- Green: `{n} to create`
- Amber: `{n} to skip` (only if some rows skip)

This page does not show an “to update” chip. Updates are turned off (`createOnly`). A matching catalog row is a skip, not an update.

The table columns are **Row**, **Name**, **SKU**, **Action**, **Reason**. The table scrolls. Actions are **Create** or **Skip**.

Match rules, in order:

1. If the row has a SKU other than `MISC`, match an existing item with that SKU (case-insensitive). The name does not have to match.
2. If the SKU is blank, match an existing item with the same name (case-insensitive). The Misc item is ignored for name matching.
3. A match is **Skip / Already in catalog**. The existing item is not changed.
4. No match is **Create**. A blank SKU stays blank in the preview; the `ITM-####` code is assigned only at commit.

Other skip reasons:

| Reason shown | Cause |
| --- | --- |
| Name is required | Item details is blank |
| Misc SKU is not allowed | SKU is `MISC` |
| Misc catalog item cannot be updated via CSV | The match is the reserved Misc item |
| Invalid sale rate | Rate is not a number |
| Unit of measure is required | Company has no Pieces unit and no other unit |
| You do not have permission to write this row | Create permission missing for that row |
| Already in catalog | SKU or name matches an item |

If every row skips, the page says “Nothing to import.” **Next** still advances to confirm, but **Import** there stays disabled.

### Step 4 — Confirm

The body is:

> `{createCount}` will be written. `{skipCount}` will be skipped. Importing this file again creates more records.

`createCount` here is the number of creates (there are no updates on this page). The last sentence is shared wizard copy. On this page, importing the same file again does **not** duplicate rows that already match by SKU or by name. Those rows skip. Only rows that still do not match are created. A second import therefore adds records only for lines that were not saved the first time (or whose SKU and name were changed).

**Import** commits the signed token. It is disabled when there is nothing to write, the token is missing, or a commit is already running. **Back** returns to the review table without re-parsing.

### Step 5 — Commit and results

```text
Confirm → Import
  → full-screen Amekit Sales and Collect loader
      “Importing {n} records. Keep this page open until it finishes.”
  → commitItemCsv
      verify HMAC signature, payload hash, tenant, user, and 15-minute expiry
      if this batch id was already committed, return the stored result
        (a double submit does not create the items twice)
      for each create:
        if HS code is empty, look up an HS code from the item name
        persistCatalogItem (generate SKU when blank)
      store the batch result on the company settings row for that batch id
      if anything was written, revalidate Maintain → Items and Add Inventory
```

When every planned row is written and nothing was skipped or failed:

- Toast: “`{n}` written.”
- The wizard closes and immediately reopens on a fresh **Upload** step, because this page always starts on the items wizard.

When some rows were skipped or failed, the wizard stays on **Results**:

- Summary: `{created} written · {skipped} skipped` (failed rows are included in the skipped count).
- A list of lines, `Row {n}: {reason}`, for skips from the review and failures from the commit.
- **Done** closes that result and returns to a fresh Upload step.

There is no **View in Maintain** link on this page. The user opens **Maintain → Items** from the sidebar to edit the new catalog rows.

Commit failures that abort the batch (bad or expired token) return to Review with the error, including “This preview expired. Import the file again.” and “Invalid preview. Import the file again.”

### CSV data flow (end to end)

```text
User drops items.csv
  → browser reads text, checks type and size
  → local parse for the 50-row preview
  → previewItemCsv({ source: "inventory" })
      parse headers (slim or legacy)
      reject in-file duplicate SKU or duplicate blank-SKU names
      classify each row create vs skip
      sign the create list into a 15-minute token
  → user reads Review, then Confirm
  → commitItemCsv(token)
      create Item rows, HS lookup when HS is blank, SKU generated when blank
      purchase rate = sale rate
      stock tracking off
  → catalog dropdowns and Maintain → Items see the new items
```

The CSV text and the preview token stay in the browser until commit or until the wizard resets. The server does not keep the original file. It keeps the commit result keyed by batch id so a repeated commit of the same token is idempotent.

---

## Side-by-side

| | Quick entry | CSV import |
| --- | --- | --- |
| Best for | A short list, paste from a sheet, HS and stock on the same row | A prepared file, up to 5,000 rows |
| SKU | Always `ITM-####` | Optional column; blank becomes `ITM-####` |
| Duplicate name | That row is skipped | That row is skipped |
| Duplicate SKU | Not entered here | In-file duplicate rejects the file. A SKU already in the catalog skips that row. |
| Update existing rate or name | No | No |
| Stock quantity | Optional per row | Not in the file |
| HS code | Per row, auto or typed | Auto at commit only, and only when still empty |
| Review before write | The grid itself, then one save | Preview, review, confirm |
| Partial failure | Per-row color and message; other rows still save | Results list; successful rows stay saved |
| After success | Rows stay on the grid, locked, with the SKU | Clean success returns to Upload. Mixed results stay on Results until Done. |

## What these pages do not do

- They do not edit an item that is already in the catalog.
- They do not decrement stock when a sale invoice, delivery challan, goods receipt, or purchase invoice is posted.
- They do not create a purchase or a sale document.
- They do not import customers. Customer CSV is **Settings → CSV Import**.
- They do not import document lines. That control is **CSV line import** on a sale or purchase document.
- They do not set a different purchase rate from the sale rate, a non-default tax rate, a barcode, a location, or an Urdu name. Those are **Maintain → Items** after the item exists.
