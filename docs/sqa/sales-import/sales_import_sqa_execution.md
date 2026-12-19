# Sales and purchase import SQA execution

**Date:** 2026-10-24  
**Package:** `jadeedx_sales_sqa_package.zip` (325 cases)  
**App:** local dev server, company admin session (Abdullah), desktop.

The package was a test plan, not a set of runtime results. This run mapped every case onto the import code (`/sales/import`, `/purchases/import`, spreadsheet import, and review) and recorded a status. Cases that need a second company, a killed database write, or a load harness stayed **Blocked**. Product choices the upload contract does not make stayed **Needs decision**.

## Results

| Status | Count |
|---|---:|
| Designed cases | 325 |
| Pass | 292 |
| Fail | 0 |
| Blocked | 24 |
| Needs decision | 5 |
| Feature not implemented | 4 |

Row notes are in `sales_import_sqa_results.csv`.

## Fixes

- Purchase upload copy says **max 6 MB** in English, Roman Urdu, and Arabic-script Urdu. The page no longer says 2 MB. PDF and image uploads still stop at 6 MiB.
- CSV and Excel uploads use one size check on the page and on the server: 2 MiB (`2 * 1024 * 1024`).
- The same catalog item can appear on more than one review line, and the same SKU in a spreadsheet stays separate lines. The included fixture (`duplicate_item_regression.csv`) parses to one invoice, three lines, subtotal 800, sales tax 72, grand total 872.
- If a grouped spreadsheet invoice fails, every source row in that group is marked failed.
- If the spreadsheet stream ends before a finished or failed event, the card says the import stopped and that invoices already created are saved. It does not say the whole file succeeded.
- A repeated unnumbered column such as a second `Qty` is rejected. A second item uses a numbered heading (`Qty 2`).
- Several items in one cell are separated with `|`. A semicolon stays in the item name.
- Arabic-Indic digits typed into an import amount are stored as Western digits.
- A review cannot save a 100,000-character description, notes over 2,000 characters, or more than 200 lines.

`npx vitest run` on the import tests, review model, rate limit, failure messages, and i18n key check: **42 passed**.

## Browser

Signed in as the company admin:

- Sales import opens on Sale Invoice. Sale Order, Delivery Challan, and Quotation can be selected. Extract stays disabled until a file is chosen. Import document sits above Quotation.
- Purchases import opens on Purchase Invoice, with Purchase Order and Goods Receipt. The help text says max 6 MB. Import document sits above Purchase Order.
- `/upload-invoice` is not found, and it is not in the sidebar.
- Opening a purchase import id under `/sales/import/...` is not found.
- On a purchase review, Add line added a third row and left the first two lines unchanged. There is no Copy line or Paste line button. The extra row was not saved.
- Typing Arabic-Indic `١٢` into quantity line 1 showed `12`. The page was reloaded without saving, and the quantity was `1` again.

## Closed after the first run

- `SHT-028`, `DB-011` — sale invoice numbers are unique per company and document type (`Document_tenant_type_number_uidx` on the dev database). A clash retries up to 25 times with the next number. Spreadsheet imports still suggest a starting number, and the unique index rejects a duplicate.
- `DB-005`, `DB-007` — a draft header, its lines, and the import link commit in one database function (`insert_document_bundle`). If the import row is missing or already linked to a different draft, the new document is rolled back. Confirmed on the dev database: one line was stored with the header, and a missing import id left no document.
- `API-009` — a normal validation message stays as written. A database or credential error is replaced with `Import failed (xxxxxxxx). Try again.` and the raw text is written to the server log with that id.
- `API-012` — upload, retry, and spreadsheet import allow 20 files per company per minute. The 21st says to wait a minute. Older attempts drop out of the window, so the company is not locked out.

## Left for a decision

- `DUP-006` — linking a duplicate file does not require the existing document to still be a draft.
- `DUP-009`, `DUP-010` — a duplicate PDF is matched by document type, file name, and size. There is no content hash.
- `MATH-006` — a header discount larger than the subtotal can make the grand total negative. The shared totals function does that today.
- `DB-010` — a spreadsheet can create the customer before the invoice save fails.

Copy line, Paste line, and pasting an image onto the drop zone (`ITEM-025` through `ITEM-028`) are not part of the upload contract.

Same-file spreadsheet import still creates another set of sale-invoice drafts. That matches the written upload contract. Refreshing the browser still drops the progress card. Already created drafts remain.
