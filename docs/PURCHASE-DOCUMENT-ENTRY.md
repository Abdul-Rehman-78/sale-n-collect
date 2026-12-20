# Purchase document entry

Use cases, user flow, screen interactions, and data flow for the purchase documents in Amekit Sales and Collect.

This is the **New** screen under **Purchases** for every purchase type:

| Screen | Route | Number prefix |
| --- | --- | --- |
| New Purchase Order | `/docs/purchase_order/new` | `PO-0001` |
| New Goods Receipt | `/docs/goods_receipt/new` | `GRN-0001` |
| New Purchase Invoice | `/docs/purchase_invoice/new` | `PI-0001` |
| New Non-Tax Purchase Invoice | `/docs/purchase_invoice_nontax/new` | `NTP-0001` |
| New Import Purchase Invoice | `/docs/import_purchase/new` | `IMP-0001` |
| New Purchase Return | `/docs/purchase_return/new` | `PR-0001` |
| New Non-Tax Purchase Return | `/docs/purchase_return_nontax/new` | `NPR-0001` |

All seven screens are the same editor. The document type changes the title, the default tax, whether a vendor reference row is shown, and what posting does to stock and the ledger. None of these screens fiscalize to FBR.

A saved document opens at `/docs/{type}/{number}` (for example `/docs/purchase_invoice/PI-0024`).

---

## Who uses it

Company **admin** and **staff** with the matching purchase permission for that type (`view`, `create`, `post`, `update`, `delete`, `export`). A platform **superadmin** acting inside a company can do the same work and is not limited by those keys.

Purchases is always on for company users. Staff only see a type when that key is assigned.

---

## What each document is for

The sidebar order is the buying cycle. Each type can also be entered on its own.

### Purchase Order

Use when stock is ordered before it arrives and before the vendor’s bill exists.

- Header title: **Document details** (vendor, date, location).
- No PO number or delivery challan fields. This document *is* the order.
- Default tax **18%**. The user can type **0**.
- **Save draft** does not receive stock.
- **Post** records the order. It does **not** move stock and does **not** create a vendor payable.

### Goods Receipt (GRN)

Use when goods arrive against an order, before the tax invoice is entered.

- Header title: **Document details**.
- Default tax **18%**.
- **Post** receives stock **in** at the chosen location.
- No vendor payable. The payable is the purchase invoice.

### Purchase Invoice

Use for a vendor tax bill: a market or shop purchase whose bill shows sales tax. Enter it directly, or after a PO and a GRN.

- Header title: **Invoice details**.
- Extra row: **PO No** and **Delivery challan** (free text, optional).
- Default tax **18%**.
- **Post** receives stock **in** and posts a vendor payable (inventory + sales tax debit, accounts payable credit).

### Non-Tax Purchase Invoice

Use for a cash or market buy whose receipt has no sales tax.

- Same invoice layout as Purchase Invoice, including PO No and Delivery challan.
- Tax is **0** and the tax field is read-only.
- **Post** receives stock **in** and posts a vendor payable. Sales tax on the journal line is zero.

### Import Purchase Invoice

Use for imported goods, including customs and import-related charges the user types into rate, tax, notes, or discount.

- Same invoice layout as Purchase Invoice. There is no separate customs grid.
- Default tax **18%**. The user sets the rate and tax that belong on the bill.
- **Post** receives stock **in** and posts a vendor payable, same accounts as a local purchase invoice.

### Purchase Return

Use to send goods back against a posted purchase invoice.

- Header title: **Document details**. No PO / challan row.
- Default tax **18%**.
- **Post** moves stock **out**. It does **not** post a ledger reversal. The payable stays as it was on the original invoice.

### Non-Tax Purchase Return

Use to return goods that were recorded on a non-tax purchase invoice.

- Same layout as Purchase Return.
- Tax is **0** and read-only.
- **Post** moves stock **out**. No ledger entry.

### How the cycle fits together

```text
Purchase Order          optional, no stock, no payable
        │
        ▼
Goods Receipt (GRN)     stock in
        │
        ▼
Purchase Invoice        stock in + vendor payable
        │
        ▼
Purchase Return         stock out

Non-tax invoice  ──►  Non-tax return
Import invoice          stock in + vendor payable, no return type of its own
```

Each **New** screen starts a blank document. The editor does not copy lines from a previous PO or GRN. Stock is protected from double counting only when two posted documents are linked by a convert (`sourceId`) and both would move stock the same way. A GRN and a purchase invoice typed as two separate documents each receive stock on post.

---

## Opening a new document

1. The user expands **Purchases** in the sidebar and chooses the type (soft lavender marks the active item).
2. On the list, **New** opens `/docs/{type}/new`.
3. The shell paints immediately: breadcrumb `Amekit Sales and Collect / Purchases / New {document}`, **Save draft**, and **Review …** in the top bar.
4. The page scrolls to the top.
5. Vendor, location, and the item field show **Loading…** while catalog items, vendors, and locations are fetched. The item menu stays closed so an empty catalog is not mistaken for “no items”.
6. When the fetch finishes:
   - Vendor becomes **Select**.
   - Location becomes the first location (often **Main Warehouse**).
   - The item field becomes **Type or select item**.
7. If the fetch fails, the lists stay empty and the fields stop showing Loading. The user can still type a new item description. They cannot pick an existing vendor until vendors load.

The first line is already on the page: quantity **1**, rate **0**, unit **pcs**, HS placeholder `0000.0000`, tax **18** or **0**.

---

## Screen layout

Desktop is a warm-grey page with white cards (24px radius). The sidebar stays fixed. Actions sit in the app header, not inside the form.

```text
┌ Sidebar ─┬──────────────────────────────────────────────────────┐
│ Purchases│  ←  Amekit Sales and Collect / Purchases / New Purchase Invoice       │
│  · PO    │                          [ Save draft ] [ Review … ] │
│  · GRN   │                                                      │
│  · PI    │  ┌ Document / Invoice details ──────┐ ┌ Invoice total ┐
│  · …     │  │ Vendor    Date        Location   │ │ Excl. ST  Rs 0│
│          │  │ [PO No]   [Delivery challan]     │ │ Sales tax     │
│          │  │ (invoice types only)             │ │ Further tax   │
│          │  └──────────────────────────────────┘ │ Grand total   │
│          │                                       └───────────────┘
│          │  ┌ Line items ────────────────────────── 1 item ─────┐
│          │  │ Item | HS | UOM | Qty | Rate | Tax % | Value ex ST│
│          │  │ [ + Add line ]                                     │
│          │  └────────────────────────────────────────────────────┘
│          │  ┌ Notes & discount ────────────────────────────── ▼ ┐
└──────────┴──────────────────────────────────────────────────────┘
```

On a phone the same fields stack. The grand-total card moves above the details. **Save draft** and **Review** stay with the form. Numeric fields open the numeric keypad. The page scrollbar is hidden. Desktop layout is unchanged from 768px up.

### Header

| Control | When | What it does |
| --- | --- | --- |
| Back arrow | Always | Returns along ERP back history (list, or the previous page). |
| Breadcrumb | Always | Company, **Purchases**, then **New {title}** or the document number. |
| **Save draft** | New or draft, user can create/update | Writes a draft. Vendor is optional. |
| **Review {document}** | User can post | Checks the form, then opens the read-only review. Invoice types say **Review invoice**. |
| **Back to editing** | Review | Returns to the form. Nothing is posted. |
| **Post** | Review | Writes the document, then posts stock and (for invoices) the payable. |
| **Discard edits** | Editing a posted document | Drops unsaved edits after a confirm if anything changed. |
| **Update {document}** | Editing a posted document | Saves and reposts. It does not post a second time. |

While review or save is running, the buttons disable. Post and update cover the page with the full-screen Amekit Sales and Collect loader.

Leaving the page with unsaved edits asks the user to stay.

### Document details

Three fields in one row.

**Vendor.** A dropdown of vendors for this company. Identical rows (same name, NTN, CNIC, and registration type) are collapsed into one. Sandbox fixture buyers are hidden. Choosing a vendor shows a short summary under the row (name and tax identifiers that exist).

**Add vendor** opens a dialog on the same page:

| Field | Rule |
| --- | --- |
| Name | Required |
| NTN | Optional here (required on sale invoices) |
| CNIC | Optional, 13 digits when filled |
| STRN | Optional |
| Province | Optional |
| Address | Optional |
| Phone, email | As on the party dialog |

The new vendor is selected as soon as it is saved. Draft save still works with no vendor. Review and post do not.

**Date.** Custom calendar. Today is the default (shown as `DD/MM/YYYY`). The picker offers the last five years; older dates scroll. The stored value is `YYYY-MM-DD`.

**Location.** Warehouses for this company. The first location is selected when the list arrives. Posting stock uses this location. If it is cleared, post falls back to the company’s default location, and stock is skipped when the company has no location at all.

### Invoice reference row

Shown only on **Purchase Invoice**, **Non-Tax Purchase Invoice**, and **Import Purchase Invoice**.

- **PO No** — placeholder “Purchase order number”. Optional. Stored on the document. It does not look up a Purchase Order.
- **Delivery challan** — placeholder “Challan number”. Optional. It does not look up a GRN.

Purchase Order, GRN, and both returns omit this row. Their card title stays **Document details**.

### Invoice total

Live totals. They update as lines, tax, and the document discount change. Amounts use thousands separators and the **Rs** prefix.

| Row | Meaning |
| --- | --- |
| Total excl. ST | Sum of each line’s value excluding sales tax (quantity × rate, minus that line’s discount once). |
| Sales tax | Sum of line sales tax. Zero when the document is non-tax, or when a line’s sale type is exempt / zero-rated. |
| Further tax | Sum of per-line further tax. The purchase editor does not show an FBR expander, so this stays **Rs 0** unless a value was already stored on the line. |
| Discount | Appears only when Notes & discount has a document discount greater than zero. Shown as a minus. |
| Grand total | Total excl. ST + sales tax + further tax + extra tax + FED − document discount. Lime card. |

For a company admin or staff session, the grand total card also wraps the amount in words in compact PKR (for example `17 lakh 70 thousand 616`). A superadmin session does not show that line. The card does not say “All amounts in PKR”.

A blank new document shows **Rs 0** and the words for zero.

### Line items

Column headers: **Item / description**, **HS code**, **UOM**, **Qty**, **Rate**, **Tax %**, **Value ex ST**. The right side shows the count (`1 item`, then `2 items`, …).

One row:

| Column | Interaction |
| --- | --- |
| Item / description | Combobox. Opens **below** the field. While items are loading it stays closed and the field reads **Loading…**. After load, placeholder is **Type or select item**. |
| HS code | Text. Placeholder `0000.0000` until a code exists. Auto-filled after the description is at least 3 characters. A hand-typed code is kept. |
| UOM | Dropdown, default **pcs**. Menu width matches the trigger. Short labels (pcs, kg, …). |
| Qty | Stepper. Minus and plus around the number. Minus stops at 0. Thousands separators. Phone keypad is numeric. |
| Rate | Amount, left aligned, thousands separators. Default **0**. A typed **0** stays 0. It is the purchase rate, not a sale rate. |
| Tax % | Default **18** on tax documents. A typed **0** stays 0. On non-tax documents, and on exempt sale types, the field is read-only **0**. |
| Value ex ST | Read-only. Quantity × rate for that line (before tax). Not tax-inclusive. |
| Trash | Removes the line. The last line cannot be removed. |

**Picking a catalog item** fills SKU, description, HS (if the item has one), **purchase rate**, and the catalog tax rate. It does not copy the sale rate. A second line for the same item does not change the first line’s price.

**Typing a new description** keeps the line as a custom item until the field blurs. On blur the line is saved to the catalog immediately (purchase documents do not wait in the sale-invoice pause queue). The typed rate is stored as the item’s **purchase rate**. Sale rate on that new item is 0. SKU is generated. If the user changes the description again before blur finishes, the line is not overwritten with a stale item.

**Quick add** from the line menu creates a catalog item (`createCatalogItemQuick`) and selects it on that line.

**HS auto-fill** calls the FBR HS reference after the name has at least 3 characters. The line shows a loading state during lookup. Rules:

- A code the user typed is marked manual and is not replaced.
- Auto-fill replaces HS only when the name changed and the line is stale.
- If the catalog item already has an HS code, that code is used and lookup is skipped.
- **Review** and **Save draft** wait for in-flight lookups, then reconcile every line before sending.

**+ Add line** appends a line with the same defaults (qty 1, rate 0, tax 18 or 0, pcs).

Purchase lines do not show the sale-invoice FBR expander, sale type, or “left in stock / over stock”. Catalog stock is not changed by typing a quantity. Stock moves only on post, and only for types that receive or return goods.

On a phone each line stacks under its own labels. Touch targets stay at least 44px.

### Notes & discount

Collapsed by default. The chevron opens one row:

- **Notes** — free text on the document. Placeholder uses the document name (“Add a note to this purchase invoice”).
- **Document discount (PKR)** — a single header discount. It is subtracted once from the grand total. It cannot be negative, and it cannot be larger than the total excluding sales tax. Line discounts, when present on a stored line, are already inside each line’s value excluding ST and are not subtracted again.

If a saved document already has notes or a discount, the section opens on load.

---

## User flows

### A. Record a vendor tax invoice (direct)

Actor: admin or staff with purchase-invoice create and post.

1. **Purchases → Purchase Invoice → New**.
2. Wait until Vendor, Location, and Item leave **Loading…**.
3. Select the vendor, or add one inline. Confirm the date and location.
4. Optional: type the vendor’s PO number and challan number.
5. On the line, select an item or type a new description. Set quantity, purchase rate, and tax. Add lines as needed.
6. Optional: open **Notes & discount**.
7. Watch **Invoice total**. Total excl. ST is quantity × rate. Grand total adds sales tax.
8. **Save draft** to keep it without a vendor, or **Review invoice**.
9. Review shows the same document read-only and a short line that posting records the document.
10. **Post**. The loader runs. The page becomes the posted invoice (`PI-00xx`) with a Posted badge.

Draft save does not receive stock and does not create a payable. Post does both.

### B. Order, then receive, then bill

1. **New Purchase Order.** Vendor, date, location, lines, rates. **Review Purchase Order → Post.** Number `PO-00xx`. No stock change.
2. When goods arrive, **New Goods Receipt**. Enter the received lines. **Post.** Number `GRN-00xx`. Stock increases at the location.
3. When the tax bill arrives, **New Purchase Invoice**. Type the PO number and challan number if they should print on the bill. Enter the billed quantities and rates. **Post.** Number `PI-00xx`. Stock increases again, and accounts payable increases by the grand total.

Because these three are separate documents, the GRN and the invoice each move stock. Use one of them as the stock document if the quantity should be counted once. The PO never moves stock, so it is safe beside either.

### C. Cash buy with no sales tax

1. **New Non-Tax Purchase Invoice**.
2. Same steps as a tax invoice. Tax % is locked at **0**. Sales tax and further tax stay **Rs 0**.
3. **Post** receives stock and credits accounts payable for the grand total (equal to the ex-tax total minus discount).

A return of those goods is **New Non-Tax Purchase Return**, tax locked at 0, stock out on post, no ledger line.

### D. Import bill

1. **New Import Purchase Invoice**.
2. Vendor is the supplier or the party the payable is booked against.
3. Put the landed amounts the business wants on the bill into **Rate** (and tax, if the bill has any). Use notes for customs references.
4. **Post** receives stock and books the payable the same way as a local purchase invoice.

### E. Return goods to a vendor

1. **New Purchase Return** (or the non-tax return).
2. Select the vendor and the location the goods leave.
3. Lines are the quantities going back, at the rate and tax of the return.
4. **Post** decreases stock. The original invoice’s payable is unchanged.

### F. Save a draft and finish later

1. **Save draft** from the header. Vendor may be empty. A line with no description is stored as “Item 1” (and so on) against the miscellaneous item. A line with a typed description is matched to the catalog first; blur and save create the catalog item when it is new.
2. Toast: **Draft saved**. The URL becomes `/docs/{type}/{number}`.
3. The read-only view shows status **Draft**, the vendor (or a dash), location, lines, and totals.
4. **Continue draft** returns to the editor. **Review** from the view jumps straight into review after the same checks.
5. **Post** from review.

A failed save keeps the lines on screen. If the header was stored but the rest was interrupted, the editor stays open, keeps the edits, and asks the user to save again. It does not wipe the form.

### G. Change a posted document

1. Open the posted document. **Edit {document}**.
2. Change vendor, date, location, lines, notes, or discount.
3. **Update {document}**. The server checks the same rules as post, replaces the lines, reverses the previous stock and ledger, and posts them again. Status stays **posted**.
4. **Discard edits** returns to the last saved view.

A posted document cannot be posted a second time. Cancelled documents cannot be updated.

### H. Validation stops the user on the field

**Review**, **Post**, and **Update** all run the same checks before a write (post and update run them again on the server).

| Problem | What the user sees |
| --- | --- |
| No vendor | “Select a vendor before posting.” Focus moves to Vendor. |
| Vendor is not a vendor in this company | “Select an existing vendor before posting.” |
| Date missing or not `YYYY-MM-DD` | “Choose a document date.” |
| No lines | “Add at least one item.” |
| Blank description | “Line N: enter an item description.” |
| Quantity missing, not a number, or 0 | “Line N: enter a valid quantity greater than zero.” |
| Rate or tax not a number, or negative | “Line N: enter a valid rate / tax percentage.” Rate **0** and tax **0** are valid. |
| Discount negative, or larger than the ex-tax total | Discount field error. |

The alert lists every issue. Choosing one scrolls that field into view and focuses it. **Save draft** skips this review.

### I. Add a vendor without leaving the page

1. Open **Vendor**.
2. Choose the add action in the menu.
3. Enter at least the name. Tax and address fields are optional on purchase documents.
4. Save. The menu closes and that vendor is selected. A summary appears under the three header fields.

### J. Add an item from the line

1. Type a description that is not in the catalog, set rate and tax, then leave the field.
2. The item is created with that purchase rate. The line switches from “custom” to the new catalog id and SKU.
3. Or use quick add in the item menu, which creates the catalog row first and then fills the line.

Later sale invoices can select the same item. Their rate comes from the sale rate, which is still 0 until someone sets it on a sale document or on Items.

---

## What happens after post

```text
Browser form
    │  payload: type, date, vendor, location, po, challan,
    │           notes, discount, taxOn, lines, action
    ▼
Review (no database write)
    │  vendor, date, lines, money checks
    ▼
saveDocument
    │  permission check
    │  match each line to a catalog item (blank draft lines become “Item N”)
    │  totals
    │  insert or replace Document + DocumentLine
    │  status = draft, number allocated
    ▼
if action is post and status is still draft
    │  applyStock (unless this type has no stock,
    │              or a linked posted relative already moved stock)
    │  postLedger (purchase invoices only, and only if grand total ≠ 0)
    │  status = posted
    │  optional email queue on post
    ▼
audit row
browser navigates to /docs/{type}/{number}
```

### Numbers

The next number is the highest existing sequence for that prefix, plus one, checked for collisions (`PO-0007`, `GRN-0003`, `PI-0024`, `NTP-0001`, `IMP-0002`, `PR-0005`, `NPR-0001`). The number is assigned on first save, including draft. Later edits keep it.

### What is stored

Header on `Document`: type, number, date, vendor id, location id, PO number, delivery challan, notes, header discount, tax flag, subtotal, tax amount, grand total, financial year, status (`draft` then `posted`).

Each `DocumentLine`: item id, SKU, description, Urdu description when present, UOM, quantity, rate, tax %, HS code, line amount, and the extra tax amounts (further tax, extra tax, FED, withheld tax, line discount). Purchase entry usually leaves the extra tax amounts at 0.

Rates are tax-exclusive. Value excluding ST is quantity × rate minus the line discount once. Sales tax is that value × tax % / 100. Grand total adds sales tax, further tax, extra tax, and FED, then subtracts the header discount once.

### Stock

| Type | On post |
| --- | --- |
| Purchase Order | No stock move |
| Goods Receipt | Quantity **in** at the document location |
| Purchase Invoice | Quantity **in** |
| Non-Tax Purchase Invoice | Quantity **in** |
| Import Purchase Invoice | Quantity **in** |
| Purchase Return | Quantity **out** |
| Non-Tax Purchase Return | Quantity **out** |

Each move is a `StockMove` row: item, location, signed quantity, document, reason = document type, date. Update deletes the old moves and writes new ones. A linked convert chain does not move stock twice in the same direction.

Typing quantity on the form does not change catalog stock. The “left in stock” hint from sale invoices is not shown here.

### Ledger (vendor payable)

Only when grand total is not zero, and only for:

- Purchase Invoice
- Non-Tax Purchase Invoice
- Import Purchase Invoice

Journal `JV-{document number}`:

| Account | Debit | Credit |
| --- | --- | --- |
| Inventory (1200) | Ex-tax total − header discount | |
| Sales tax (2100) | Sales tax + further tax + extra tax + FED | |
| Accounts payable (2000) | | Grand total |

Purchase Order, GRN, and both returns do not post this journal. If those five accounts are missing, the journal is skipped and the document still posts.

### Email

If the company turned on “email when a document is posted” for that type, post enqueues a vendor email. The enqueue does not block posting. WhatsApp, when configured, follows the same document-send rules and never blocks the save.

### Review and print after save

The posted or draft view is read-only: vendor, date, location, references, lines, totals, notes. From that view the user can continue a draft, review, edit a posted document, print, download PDF, translate the description to Urdu, export lines to CSV, import lines from CSV onto a **new** document of the same type, or email the vendor when that type allows it.

Purchase documents are not sent to FBR. There is no sandbox row, no fiscalize button, and no FBR status workflow on these screens.

---

## Permissions on the screen

| Capability | Effect |
| --- | --- |
| View only | Opens the list and the read-only document. No **New**, no save. |
| Create | **New**, **Save draft**, and CSV line import on a saved document. |
| Post | **Review** and **Post**. |
| Update | **Edit** and **Update** on a posted document. |
| Delete | Delete from the list when the row is allowed (draft, or posted and not fiscalized — purchase rows are not fiscalized). Posted delete reverses stock and ledger. |
| Export | **Export line CSV** on the saved document. |

The server checks the same key again on save. A hidden button is not the only guard.

---

## Related ways lines get onto these documents

These New screens are manual entry. Two other purchases features can create or fill the same document types.

### Import document (PDF or photo)

**Purchases → Import document** (`/purchases/import`).

1. Choose **Purchase Invoice**, **Purchase Order**, or **Goods Receipt**. Non-tax, import, and return types are not in this picker.
2. Drop one PDF or image (JPEG, PNG, WebP, GIF), up to 6 MB.
3. **Extract**. A background job reads the file. Digital PDFs go through the text provider chain. Scans and photos go through the vision chain. Providers are the company AI setup under the platform **AI Providers** page.
4. The user lands on **Review**, checks vendor and lines, matches catalog items, then confirms.
5. Confirm creates a **draft** of that type only. The user opens the draft in this same editor and posts it with the flow above.

The import list is separate from the document list. A failed extract stays on the import row so the user can retry. Purchase insights count only these purchase-side imports.

### CSV line import

On a **saved** document’s view header, **Import** opens the line CSV wizard for that type. It creates another document of the same type from the file. It is not on the blank New screen. **Export line CSV** downloads a reporting file (value excluding tax and grand total per line). That export is not a round-trip template.

---

## Edge cases

- **Loading…** on Vendor, Location, and Item is the lookup fetch. It clears when vendors, locations, and items arrive. The item menu does not open during that wait.
- **Rate 0** and **tax 0** are stored as 0. The form does not put back 18% or the sale rate.
- **Non-tax** documents force every line’s tax to 0 on save, even if an older line had a rate.
- **Same item on two lines** keeps each line’s own rate.
- **Last line** has no working delete. **Add line** is how the user gets a second row.
- **Discount** above the ex-tax total blocks review and post. Draft can still be saved.
- **No location** on the company: the document can still be posted; stock moves are skipped.
- **Grand total 0**: stock still posts for stock types; the payable journal is skipped.
- **Update** of a posted invoice reverses the old stock and journal, then writes the new ones. It does not allocate a new number.
- **Two users** saving the same new import draft: the second save returns the draft that already exists instead of creating a duplicate.
- **Locale.** English, Roman Urdu, and اردو use the same fields. Roman Urdu stays left-to-right. اردو moves the sidebar to the right; the document canvas stays left-to-right, and text fields accept mixed direction. Amounts stay Western digits. English layout does not change.
- **Dark mode** uses the same cards and tokens. The grand total stays the lime highlight.
