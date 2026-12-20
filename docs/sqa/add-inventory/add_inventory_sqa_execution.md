# Add Inventory — SQA execution report

**Date:** 24 October 2026  
**Oracle:** [docs/ADD-INVENTORY.md](../../ADD-INVENTORY.md)  
**Harness:** Vitest, in-process. The totals below are that harness only. A later signed-in pass on the local app wrote two probe items to the dev database. Production was not used.  
**Results:** [add_inventory_sqa_results.csv](add_inventory_sqa_results.csv)  
**Raw Vitest:** [.vitest-results.json](.vitest-results.json)

A case is PASS only when a Vitest name contains its ID and that test passed. BLOCKED means the harness did not execute it (signed-in browser, a second live company, load, or a killed database connection). DECISION_REQUIRED means the approved module rule and the SQA expected result do not say the same thing. Those cases were left as the module document describes them.

## Totals

| Status | Count | P0 | P1 | P2 |
| --- | ---: | ---: | ---: | ---: |
| PASS | 192 | 90 | 101 | 1 |
| FAIL | 0 | 0 | 0 | 0 |
| DECISION_REQUIRED | 1 | 1 | 0 | 0 |
| BLOCKED | 102 | 15 | 78 | 9 |
| Catalog | 295 | 106 | 179 | 10 |

## Defects fixed

**Name-only paste cleared the sale rate.** Pasting a single name column into Quick entry set the rate to 0. A missing rate cell now leaves the rate already on that row. Covered by `AI-QUI-023` in [src/lib/add-inventory-grid.test.ts](../../src/lib/add-inventory-grid.test.ts).

**Quick entry ignored a company that had units but no Pieces.** `defaultItemInput` left the unit blank unless a `pcs` / Pieces unit existed, so the row failed even when another unit was available. It now uses Pieces, then the first unit. Covered by `AI-VAL-029`.

**A blank-SKU create could land twice.** Quick entry and Add Inventory CSV classified duplicates before the catalog write lock. A second save, or a commit after another session had created the same name, could insert another item. Blank-SKU creates now reject that name inside `persistCatalogItem`. A typed SKU still matches on SKU. The Settings CSV wizard can still update by SKU. Covered by `AI-CSV-050`, `AI-DB-011`, and `AI-PERF-015`.

**One thrown save aborted the batch.** A database error from `persistCatalogItem` failed the whole Quick entry request, and a CSV commit could stop before recording the rows already written. The failed row is now reported on its own and later rows still save. Covered by `AI-INT-016` and `AI-DB-014`.

**A one- or two-character name still called HS lookup.** The server now skips that call. The lookup itself already returns blank under three characters. Covered by `AI-VAL-008`.

## What passed

- Quick entry requires `inventory.add.view` to open and `inventory.add.create` to save. CSV import requires `inventory.csv_import.view` to open and `inventory.add.create` to preview and commit. A missing create key returns “You do not have access to this action.” A platform superadmin bypass can open both routes.
- The server uses the signed-in company. A `tenantId` on the Quick entry payload is ignored. A CSV token for another company or another user is rejected. Replay of the same token does not insert twice.
- New items store the sale rate per unit, copy it to the purchase rate, set `qtyPricingRate` to 0, and set tax to 18. Blank rate is 0. Stock off stores quantity 0. Stock on requires a quantity greater than 0. Pieces is preferred. Names match case-insensitively after trim. The reserved SKU `MISC` cannot be created.
- Manual HS codes are stored as typed, including a cleared blank. Other rows take the save-time lookup. Codes longer than 20 characters fail. Names of 501 characters fail. A 500-character name is stored.
- Add Inventory CSV is create-only. An existing SKU or blank-SKU name is skipped and the existing item is not updated. Legacy export columns for barcode, HS, tax, purchase rate, reorder level, and location are not written. HS is looked up at commit when the new item has none. Quoted commas, a UTF-8 BOM, and CR/LF rows parse. In-file duplicate SKUs and duplicate blank-SKU names reject the file before a write.
- Generated SKUs are `ITM-` plus at least four digits, above both `catalog_next_sku` and the highest `ITM-` code in that company. `ITM-9999` continues to `ITM-10000`. Custom SKUs and `MISC` are not part of that sequence.
- Sale and purchase line patches use the per-unit catalog rate. Stock left / over is the opening quantity minus the quantities of that item on the open invoice. Posting a sale invoice does not update the catalog item row.
- Quick entry and CSV import stay English on the English, Roman Urdu, and Arabic-script Urdu catalogs, and the Quick entry nav child does not stay active on the CSV route.

## Decision left open

| Case | Why it is open |
| --- | --- |
| AI-CSV-011 | Two CSV rows with the same new name and different typed SKUs are both creates. The module matches a typed SKU first and only treats a blank SKU as a name match. The SQA asked for at most one item with that name. Two blank SKUs with the same name still reject the file. |

## Signed-in browser pass

Logged in on `http://localhost:3000` as the company admin **Abdullah Admin** (tenant `mia-arabia-df404b6e`, dev database). One company session. These observations are not counted in the table above, because a case is PASS there only when a Vitest name contains its ID.

**Quick entry**

- Breadcrumb `Amekit Sales and Collect / Add Inventory / Quick entry`. Heading `Add inventory`. Quick entry is the current nav item. CSV import is not.
- The grid opens with 5 rows. Empty rows show `0 items ready · paste from Excel`. A named row becomes `1 item ready`. Remove is disabled on an empty row and enabled once the row has a name. Save to catalog is disabled while no row is ready.
- On a desktop width the header Save control is shown (`hidden md:flex`, display flex) and the control under the grid is hidden (`mt-4 md:hidden`, display none). At 390px the header control is hidden and the control under the grid is shown, 324px wide.
- Sale rate uses the decimal keypad. With stock off, the stock quantity field is not in the form. Turning stock on with a blank quantity and saving shows `Enter a stock quantity.` on a red row, and the row stays editable. Filling quantity `10` clears that message. The next save locks the row in green with `Saved as ITM-0024`.
- Dev row `SQA Probe 241024`: SKU `ITM-0024`, sale rate 1500, purchase rate 1500, tax 18, `qtyPricingRate` 0, stock on, quantity 10, HS blank. A second row named `sqa probe 241024` at rate 999 shows `An item with this name already exists in the catalog.` The stored rate stays 1500. There is still one row with that name.

**CSV import**

- The page pane is `dir=ltr` `lang=en`. Next stays disabled until a file is chosen. The template columns are `SKU`, `Item details`, `Rate`.
- A two-row file (the existing name at 999, plus `SQA Probe CSV 241024` at 250) previews both rows and does not insert. Server review shows `1 to create` and `1 to skip`: row 1 `Skip / Already in catalog` against `ITM-0024`, row 2 `Create`. Back returns to the file preview. The new name is still absent from the catalog at that point (`AI-CSV-013`).
- Import then reports `1 written · 1 skipped` and `Row 1: Already in catalog`. Dev row `ITM-0025`: sale rate 250, purchase rate 250, tax 18, stock off, quantity 0, `qtyPricingRate` 0.

**Sale invoice**

- On a new sale invoice, both probe items appear in the line combobox. Selecting `ITM-0025` sets rate `250` and tax `18` (grand total Rs 295). Selecting `ITM-0024` sets rate `1,500` and shows `9 left in stock` (catalog 10 minus the line quantity 1). Grand total Rs 1,770, words `1 thousand 770`. The draft was not saved.

**Locale**

- With the profile set to Arabic-script Urdu, the dashboard is RTL (`html dir=rtl`) and the rest of the nav is Urdu. On `/add-inventory` the document stays LTR, the heading, grid, and Save control stay English, and the Add Inventory children stay `Quick entry` and `CSV import`. The profile was saved back to English after that check.

## Still blocked

The harness still marks 102 cases BLOCKED, including these 15 P0 IDs:

`AI-ACL-011`, `AI-ACL-017`, `AI-ACL-019`, `AI-CSV-013`, `AI-CSV-022`, `AI-CSV-049`, `AI-DB-012`, `AI-DB-015`, `AI-DB-016`, `AI-DB-024`, `AI-SEC-006`, `AI-SEC-009`, `AI-SEC-011`, `AI-SEC-015`, `AI-SEC-016`.

`AI-CSV-013` was then run in the browser and the catalog was unchanged until Import. The CSV row in the results file is still BLOCKED because no Vitest name carries that ID. The other 14 P0 IDs still need a second live company, a permission or unit removed mid-request, a 5,000-row commit counted in the database, or a connection drop. Keyboard, accessibility, and load cases were not run.

## Release

Do not treat this run as a release sign-off. The harness has no open failure. One P0 case is waiting on a product decision (`AI-CSV-011`). Cross-tenant checks used the tenant-scoped data access rules and an in-memory tenant filter, not two live companies.
