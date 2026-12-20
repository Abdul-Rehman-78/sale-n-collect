# Add Inventory — Module-Specific SQA Test Plan

**Product:** Amekit Sales and Collect  
**Module:** Add Inventory (Quick entry and CSV import)  
**Specification source:** `Pasted text(5).txt`, *Add Inventory — use cases, flows, and data* (94 lines).  
**Prepared:** 2026-10-24  
**Test count:** **295** unique cases (**P0 106 · P1 179 · P2 10**)  
**Execution status:** **NOT EXECUTED** — no repository, runtime, API credentials, or database connection was included in the supplied materials.

> **Evidence discipline:** `SPEC` means the expected business behavior is supported by the attached module document. `EXPLORE` means a valuable test whose exact boundary or error policy is unspecified; inspect the implementation and secure the product contract before marking it failed. No test in this plan has been executed, and no implementation defect is asserted solely from these notes.

## 1. Scope and critical invariants

- Two create-only entry points: `/add-inventory`, `/add-inventory/csv-import`. **Do not confuse** them with the distinct create/update wizard on Maintain → Items/Products (Import).
- Per-company access: `inventory.add.view`, `inventory.add.create`, and `inventory.csv_import.view`. The CSV preview and commit additionally require `inventory.add.create`; a platform superadmin acting in a company can bypass company keys.
- Writes produce an `Item` via `persistCatalogItem`; generated SKUs use `nextCatalogSku`, the per-company `catalog_next_sku` counter and a catalog write lock. Reserved CSV SKU `MISC` is invalid; gaps after failed attempts are permissible.
- Quick entry starts with five rows, max 200; saved rows lock, skipped/failed rows can be corrected; Excel paste, stock toggle and HS suggestion share row-local state.
- Prices are **PKR per unit**: new Item purchase rate copies sale rate; `qtyPricingRate=0`; CSV stock tracking off and `qtyPricingQty=0`; tax 18; company `pcs` unit preferred.
- Quick entry stock is **opening quantity metadata** only. A sale document's stock availability is an on-screen preview; invoice save/post does **not** decrement `qtyPricingQty`.
- HS suggestions are debounced 450 ms after eligible names (3+ characters). Manually edited HS codes take precedence, **including a manually cleared blank code**. Unedited auto-suggestions are independently recalculated at save.
- CSV Add Inventory is **create-only**: preexisting SKU or name must be skipped, with no field update. The specification gives a Next/server review and a commit step, but omits many parser and upload UI details; those are discovery tests, not assumed requirements.

## 2. Priority, result, and evidence conventions

| Code | Meaning |
| --- | --- |
| **P0** | Tenant isolation, authorization, no data loss/corruption, uniqueness, core create-only or price/stock invariants. Release blocker if failed. |
| **P1** | Main functional flow, validation, errors, concurrency, and major regression. |
| **P2** | Presentation, usability, accessibility, and lower-impact resilience. |
| **NT** | Not tested; the default for every case in this delivered plan. |
| **PASS** | Executed with reproducible evidence and expected result met. |
| **FAIL** | Executed with evidence and a linked confirmed defect ID. |
| **BLOCKED** | Cannot execute because of a missing dependency, fixture or environment. |
| **NEEDS-SPEC** | Behavior observed but the product contract is undefined/ambiguous. |

**Execution notes:** Each row below explicitly includes a precondition, action, and expected result. Treat a phrase such as “default setup” as an isolated fixture company with at least one valid unit of measure and an authenticated user holding the necessary create/view keys. Test in staging or a disposable database, never production. For `EXPLORE` tests, record observed behavior, cite the code path and seek a product decision before opening a functional defect unless a security/data-integrity violation is already clear.

## 3. Environment and implementation discovery (required before running tests)

1. Locate actual Next/React route components for both URLs; record source paths and UI/server-action boundaries. Use search terms: `inventory.add.view`, `inventory.add.create`, `inventory.csv_import.view`, `erp-english-only-pane`, `Save to catalog`, `Next`, `persistCatalogItem`.
2. Trace `persistCatalogItem` to Item schema/model, persistence adapter, unique indexes, tenant scoping, unit selection, data defaults and mutation logging. Record actual DB collection/table and whether name and SKU uniqueness use normalized values.
3. Trace `nextCatalogSku`, `catalog_next_sku` and catalog write lock. Determine transaction scope, counter semantics (last issued vs next-to-issue), high-water scan patterns, lock key/timeout, and uniqueness enforcement.
4. Trace `lookupHsCodeForItemName` into the FBR tariff reference `hscodes_fbr.pdf`; record whether the PDF is available to deployed server builds, match tie-break logic and cache behavior.
5. Trace CSV upload UI, accepted mime/extension/encoding/size/row limits, exact header mapping, parser, preview data model, review/commit authorization, transaction strategy, and reconciliation of changed catalog state between preview and commit.
6. Trace dropdown queries in sale and purchase modules and stock preview calculation. Verify which event causes revalidation and whether already-open documents refresh or only newly loaded documents do.
7. Record accessible API action identifiers, request/response shape and status codes **from code**, not guessed endpoints. Create dedicated test accounts/companies and authorized test fixtures.
8. Store commit SHA, build ID, migrations, test database snapshot and UI screenshots in the execution evidence. Automate isolation and cleanup.

## 4. Test data / fixture matrix

| Fixture | Setup |
| --- | --- |
| `A0` | Company A: inventory on, admin with 3 keys, Pieces/`pcs` UOM, clean catalog, known `catalog_next_sku` counter. |
| `A1` | Company A with existing Items (`Existing A`, SKU `CUSTOM-1`, `Valve X`), known sale rates, `MISC` reserved. |
| `A2` | Company A with **no UOM**; separate fixture with no `pcs` but 2 custom UOMs. |
| `B0` | Company B: independent unit/counter/catalog, overlapping Item name and SKU tests. |
| `R0` | Role permutations: admin, staff view-only, staff create-only, staff CSV-view+create, no access, superadmin acting in company. |
| `L0` | HS fixture/mock: confident match, no match, weak one-token, tied 'Other', slow A/B replies, 500/error. |
| `C0` | CSV: `Item details`, `Rate`, optional SKU mapping **after confirming exact header in code**; novel/duplicate/reserved/quoted/large variants. |
| `I0` | Sale/purchase editable documents with a product at sale rate PKR 300, stock-enabled qty 10, plus untracked equivalent. |

### Agent execution protocol

For each `AI-...` test: **(a)** reset or clone fixture, **(b)** verify permission and DB preconditions, **(c)** capture pre-action Item IDs/values and counter, **(d)** execute exact UI and, where needed, server action, **(e)** capture response plus post-action Item rows/counter and consumer behavior, **(f)** update status and evidence in the test-plan row or machine-readable tracker. A test is PASS only after both UI *and persisted state* are verified where mutation is possible. On FAIL, link a `BUG-...` issue with reproduction, expected/actual, root cause from code, fix commit, and retest evidence. Do not infer pass from successful HTTP response alone.

## 5. Traceable test cases

### NAV — Routes, module activation, and presentation (16 cases)
| Test ID | Priority | Basis | Preconditions | Execution steps | Expected results | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AI-NAV-001 | P1 | SPEC | Company A has inventory module enabled; admin logged in | Open /add-inventory from sidebar and direct URL | Quick entry appears with Add Inventory breadcrumb, Quick entry child selected, and no simultaneous CSV highlight | NT |
| AI-NAV-002 | P1 | SPEC | Same admin session | Open /add-inventory/csv-import from sidebar and direct URL | CSV import appears with CSV import child selected, Quick entry not highlighted | NT |
| AI-NAV-003 | P1 | SPEC | Company with Sales and Purchases disabled but inventory enabled | Sign in as inventory-authorized staff; navigate to both inventory routes | Both pages remain accessible; inventory is not accidentally coupled to Sales/Purchases module switches | NT |
| AI-NAV-004 | P0 | SPEC | Inventory module switched off; existing admin session | Refresh and directly request both routes | Access follows effective module-key policy; sidebar links are not usable for disabled module | NT |
| AI-NAV-005 | P1 | SPEC | Inventory is first activated for new company | Inspect initial module assignment then sign in as company admin | inventory module defaults on and effective company-admin inventory keys are available | NT |
| AI-NAV-006 | P1 | SPEC | Fresh page/empty catalog | Open Quick entry at desktop viewport | One Add inventory card; five empty rows; exact columns: number, Item name, Sale rate (PKR), Stock, Stock qty, HS code, remove | NT |
| AI-NAV-007 | P1 | SPEC | Quick entry loaded | Inspect initial readiness count and footer | Count is zero and footer states new items are available in sales/purchases dropdowns | NT |
| AI-NAV-008 | P1 | SPEC | Desktop viewport >= md | Inspect Save to catalog placement, then shrink below md | Desktop action in app header, mobile action beneath grid full width, without duplicated live action controls | NT |
| AI-NAV-009 | P2 | SPEC | Viewport width ~375 px | Scroll grid horizontally while keeping page usable | Grid columns remain reachable; sticky column header remains pinned in scroll area | NT |
| AI-NAV-010 | P2 | SPEC | Mobile emulation with editable rate and quantity | Focus Sale rate and Stock qty inputs | Both inputs expose inputMode decimal and use appropriate mobile numeric keyboard | NT |
| AI-NAV-011 | P2 | SPEC | English locale | Open pages and inspect shell, active icons, breadcrumb | Labels remain English; Quick entry PackagePlus and CSV FileSpreadsheet accordions use soft-lavender active child | NT |
| AI-NAV-012 | P1 | SPEC | Roman Urdu locale enabled | Navigate both routes and enter sample text | Page text stays English and content remains left-to-right within erp-english-only-pane | NT |
| AI-NAV-013 | P1 | SPEC | Arabic-script Urdu locale enabled | Navigate both routes | Page text stays English and pane stays LTR without breaking the surrounding ERP shell | NT |
| AI-NAV-014 | P2 | EXPLORE | Nondefault font scaling at 200% | Navigate, horizontally scroll, type values, reach buttons | No blocking overlap or clipped indispensable actions; readable keyboard focus | NT |
| AI-NAV-015 | P2 | EXPLORE | Keyboard-only user | Tab through quick-entry inputs, stock toggles, add/remove row and Save | Focus order follows visual order; every actionable control is reachable and named | NT |
| AI-NAV-016 | P1 | SPEC | Unsaved quick-entry data | Navigate to CSV import, then browser Back | No Item written merely by navigation; whether draft restores is observed and documented, not assumed | NT |

### ACL — Authorization, tenant context, and privileged actions (21 cases)
| Test ID | Priority | Basis | Preconditions | Execution steps | Expected results | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AI-ACL-001 | P0 | SPEC | Staff lacks inventory.add.view; has inventory.add.create | Navigate to /add-inventory directly | Route redirects away; possession of create alone does not grant Quick entry view | NT |
| AI-ACL-002 | P0 | SPEC | Staff lacks inventory.csv_import.view but has inventory.add.create | Navigate to /add-inventory/csv-import directly | Route redirects away; create alone does not grant CSV page view | NT |
| AI-ACL-003 | P0 | SPEC | Staff has inventory.add.view, lacks inventory.add.create | Open Quick entry, type a valid product, inspect Save and call corresponding server action directly | Page editable, access notice visible, Save disabled, direct write forbidden and catalog unchanged | NT |
| AI-ACL-004 | P0 | SPEC | Staff has inventory.csv_import.view, lacks inventory.add.create | Upload valid CSV and press Next; attempt direct preview and commit requests | Server says 'You do not have access to this action.' and never writes Item | NT |
| AI-ACL-005 | P0 | SPEC | Staff has inventory.add.create and inventory.csv_import.view, lacks inventory.add.view | Open CSV page and submit valid file | Authorized CSV preview and commit work independently of Quick entry view key | NT |
| AI-ACL-006 | P0 | SPEC | Staff has inventory.add.view and inventory.add.create but lacks inventory.csv_import.view | Save Quick entry then invoke CSV route/action directly | Quick entry works; CSV route and both CSV actions blocked | NT |
| AI-ACL-007 | P0 | SPEC | Staff has all three keys | Execute one Quick entry and one CSV creation | Both actions succeed and every Item is scoped to active company | NT |
| AI-ACL-008 | P0 | SPEC | Staff has only view keys | Submit manipulated HTTP/server-action requests bypassing disabled button | No create, preview, or commit through server-side route handlers | NT |
| AI-ACL-009 | P0 | EXPLORE | Company A admin logged in | Change active-company ID in forged request to Company B | Server derives authorized tenant; Company B catalog remains unchanged | NT |
| AI-ACL-010 | P0 | SPEC | Separate tenants A and B, similarly named product | Create same product in both companies | Tenant A's name does not trigger duplicate skip in B and both records remain isolated | NT |
| AI-ACL-011 | P0 | EXPLORE | Two company sessions in separate tabs | Switch active company in one tab and submit previously prepared quick-entry payload | Write targets currently authorized server tenant and cannot leak into other company | NT |
| AI-ACL-012 | P0 | EXPLORE | Staff's create permission revoked after page load | Try Save without refreshing | Server denies stale-permission write; no catalog mutation | NT |
| AI-ACL-013 | P0 | EXPLORE | Staff's CSV permission revoked after successful preview | Attempt commit using old preview token/state | Server rechecks permission and denies commit; no mutation | NT |
| AI-ACL-014 | P0 | EXPLORE | Company inventory module disabled after page load | Try direct Quick entry Save and CSV commit | Server rejects effective unauthorized operations despite stale UI | NT |
| AI-ACL-015 | P0 | EXPLORE | Unauthenticated browser | Open both routes and invoke associated server actions | Redirect/login or 401/403; no data disclosure and no write | NT |
| AI-ACL-016 | P0 | SPEC | Platform superadmin acting within Company A | Open both pages and create one item by each path without company inventory staff keys | Both views/actions permitted under documented bypass; created rows belong only to Company A | NT |
| AI-ACL-017 | P0 | EXPLORE | Platform superadmin not acting in any company | Try opening Add Inventory and submitting create action | No ambiguous/global-tenant write; explicit tenant context is required | NT |
| AI-ACL-018 | P0 | EXPLORE | Signed-in Company A staff | Replay another user's authorized preview/commit payload or server-action token | Ownership and tenant binding prevent cross-user/tenant write when authorization differs | NT |
| AI-ACL-019 | P0 | EXPLORE | Access to frontend network inspector | Tamper client-provided roles, keys and module flags | Server ignores client claims; permissions originate from trusted server state | NT |
| AI-ACL-020 | P1 | SPEC | User without any inventory view permission | Inspect application and platform sidebars | Unavailable links are absent or cannot navigate; direct route remains protected | NT |
| AI-ACL-021 | P1 | SPEC | Company admin with inventory keys | Disable Sales or Purchase company modules and retry Quick entry | Inventory add/create remains independent of unrelated module flags | NT |

### QUI — Quick entry grid interactions and row state (28 cases)
| Test ID | Priority | Basis | Preconditions | Execution steps | Expected results | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AI-QUI-001 | P1 | SPEC | Fresh Quick entry | Enter name in one row | Ready count becomes 1; only named rows count | NT |
| AI-QUI-002 | P1 | SPEC | Fresh Quick entry | Enter price 100 into a nameless row | Ready count remains 0; no phantom named item | NT |
| AI-QUI-003 | P1 | SPEC | Fresh Quick entry | Enter only HS code in a nameless row | Ready count remains 0 | NT |
| AI-QUI-004 | P1 | SPEC | Five empty rows | Fill names in rows 1, 3 and 5 | Ready count is exactly 3; empty intervening rows allowed | NT |
| AI-QUI-005 | P1 | SPEC | Five empty rows | Click Add row once | Sixth row appears; prior values and focus state are preserved | NT |
| AI-QUI-006 | P1 | SPEC | Quick entry with 199 rows | Click Add row to 200 and again | Exactly 200 rows maximum; cannot add row 201 | NT |
| AI-QUI-007 | P1 | SPEC | Initial five empty rows | Inspect trash icons and attempt removal | Removal disabled for truly empty rows | NT |
| AI-QUI-008 | P1 | SPEC | One partly populated unsaved row | Click its trash control | Row removed without Item insert; remaining rows retain data correctly | NT |
| AI-QUI-009 | P1 | SPEC | Only one populated row remains in grid | Remove that last remaining row | Grid immediately shows one fresh empty row; never becomes zero-row | NT |
| AI-QUI-010 | P1 | SPEC | A row has just a rate, and another has just HS value | Click trash on each | Both controls are enabled for nonempty rows; each removes its own row | NT |
| AI-QUI-011 | P1 | EXPLORE | Two named unsaved rows | Remove first row and edit second | No cross-row migration of stock/HS/manual status due to unstable index keys | NT |
| AI-QUI-012 | P1 | SPEC | One row created successfully | Inspect saved row and attempt all edits, Stock toggle, and trash | Green tint and actual 'Saved as ITM-####' shown; all saved-row controls locked | NT |
| AI-QUI-013 | P1 | SPEC | Saved row plus new unsaved row | Click Save to catalog again | Saved row is excluded; only new row processed; no duplicate | NT |
| AI-QUI-014 | P1 | SPEC | Quick entry with duplicate existing name | Save, then change skipped-row name | Amber reason clears on edit; row becomes eligible for next save | NT |
| AI-QUI-015 | P1 | SPEC | Quick entry with invalid stock quantity | Save, then correct failed-row quantity | Red failure clears on edit and corrected row can be retried | NT |
| AI-QUI-016 | P1 | SPEC | Multiple rows with valid and invalid entries | Save and inspect all row states | Created rows green/locked; skipped amber/editable; failed red/editable; status maps to original row | NT |
| AI-QUI-017 | P1 | SPEC | Slow network artificially delayed | Click Save repeatedly during request | Single in-flight submission; spinner and 'Saving…' visible; no accidental duplicate writes | NT |
| AI-QUI-018 | P1 | SPEC | Browser local state with unsaved valid product | Refresh or close page without saving | No new catalog Item is written; any draft persistence is not assumed | NT |
| AI-QUI-019 | P1 | SPEC | Quick entry shows readiness count | Change a named row to empty name | Count decrements; other rows unaffected | NT |
| AI-QUI-020 | P1 | SPEC | Input containing many words and spaces | Paste into Item name | Text displayed accurately and counter counts named row; max-length behavior tested separately | NT |
| AI-QUI-021 | P2 | EXPLORE | Quick entry on narrow width | Scroll horizontally then click stock checkbox on far-right row | Input and displayed state belong to correct row; no click-through mistakes | NT |
| AI-QUI-022 | P2 | EXPLORE | One populated row followed by empty rows | Use keyboard tab and shift-tab, Add row, remove | Input focus does not unexpectedly jump to another item's field | NT |
| AI-QUI-023 | P1 | SPEC | Paste from Excel; 3 product rows with name and rate | Paste tab/newline matrix into grid starting first name cell | Rows/columns are populated in intended order without cross-column contamination | NT |
| AI-QUI-024 | P1 | EXPLORE | Paste 3 columns (name, rate, optional stock qty) | Paste from Excel and inspect stock flag behavior | Name and rate align; stock values are neither silently discarded nor persisted as off without visible notice; behavior matched to verified implementation | NT |
| AI-QUI-025 | P1 | EXPLORE | Paste from Excel with blank cells | Paste rows containing empty middle rate column | Empty cells keep column alignment; data cannot slide into wrong field | NT |
| AI-QUI-026 | P1 | SPEC | Grid already contains 198 rows | Paste 5-row matrix at end | 200-row ceiling respected; overflow is not silently misattributed to existing rows | NT |
| AI-QUI-027 | P1 | SPEC | Saved, skipped and failed rows mixed | Attempt paste across rows including saved | Saved rows remain immutable; edits never mutate locked rows | NT |
| AI-QUI-028 | P2 | EXPLORE | Quick entry 200 rows, each named | Scroll/move focus and change final entry | No row virtualization data loss; ready count reflects all 200 rows | NT |

### VAL — Catalog item name, money, and validation (32 cases)
| Test ID | Priority | Basis | Preconditions | Execution steps | Expected results | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AI-VAL-001 | P0 | SPEC | Company has Pieces unit, create permission | Save name 'Pump A' with blank rate and Stock off | Exactly one Item created; saleRate=0, purchaseRate=0, qtyPricingRate=0, tracking off, qtyPricingQty=0 | NT |
| AI-VAL-002 | P0 | SPEC | Company configured for catalog create | Save 'Pump B' with price 1500 | One Item; stored sale and purchase rates each 1500 (per unit); qtyPricingRate=0 | NT |
| AI-VAL-003 | P0 | SPEC | Existing Item named 'Pump C' in active tenant | Save Quick entry row with exactly same name | Row skipped in amber; existing Item unchanged; no new Item | NT |
| AI-VAL-004 | P1 | SPEC | Two new Quick entry rows with identical name | Save both together | At most one Item created for that name; other row skipped/rejected and reports accurate reason | NT |
| AI-VAL-005 | P1 | SPEC | Fresh Quick entry | Attempt to save unnamed row with rate and HS | No nameless Item inserted; named rows in batch still process appropriately | NT |
| AI-VAL-006 | P1 | SPEC | Create permission | Save a 500-character Item name | Maximum-length boundary accepted if all other rules satisfied | NT |
| AI-VAL-007 | P1 | SPEC | Create permission | Save a 501-character Item name by paste or forged action | Item validation rejects row; no invalid DB record | NT |
| AI-VAL-008 | P1 | SPEC | Create permission | Save Item with one-character name | Name is required, not documented as minimum 3; it may save but HS auto lookup must not run | NT |
| AI-VAL-009 | P1 | SPEC | Create permission | Save Item with two-character name | Valid nonempty name is not rejected solely by HS lookup threshold | NT |
| AI-VAL-010 | P1 | SPEC | Create permission | Enter 0 visibly/clear field and save | Blank/zero rate persists as 0 and is displayed blank when returning to editable unsaved input | NT |
| AI-VAL-011 | P1 | SPEC | Rate input populated | Type 500000 then blur | Visible formatted rate 500,000; committed numeric value remains 500000, not 500 or text | NT |
| AI-VAL-012 | P1 | EXPLORE | Company with default setup | Enter 1234.56, blur then save | Store same decimal value and copy to purchase rate without locale separator corruption | NT |
| AI-VAL-013 | P1 | EXPLORE | Company with default setup | Paste comma thousands text '2,500' into Quick entry rate | Number parsing must not silently reinterpret value as 2.5 or 250; verify accepted/rejected contract | NT |
| AI-VAL-014 | P1 | EXPLORE | Company with default setup | Enter negative rate -100 by UI and crafted request | Observed validation follows product policy; no silent negative/positive reinterpretation or partial incorrect value | NT |
| AI-VAL-015 | P1 | EXPLORE | Company with default setup | Enter nonnumeric 'abc' into price via paste/direct action | No NaN, Infinity, string or unintended zero price persisted without an explicit business rule | NT |
| AI-VAL-016 | P1 | EXPLORE | Company with default setup | Submit price '1e309', JS Infinity and NaN through tampered request | Backend safely rejects non-finite money; no invalid DB writes | NT |
| AI-VAL-017 | P1 | EXPLORE | Company with default setup | Submit rate with >2 decimal places | Precision/rounding policy is consistent at UI, server and stored decimal; no drift | NT |
| AI-VAL-018 | P1 | EXPLORE | Company with default setup | Submit very large monetary rate near DB numeric limit | Overflow rejected safely or full supported precision preserved | NT |
| AI-VAL-019 | P1 | EXPLORE | Company with default setup | Type '  Pump D  ' and save | Stored and duplicate-check normalization conforms to inspected canonical name policy; no invisible duplicates | NT |
| AI-VAL-020 | P1 | EXPLORE | Company has 'Pump E' | Submit 'pump e', 'PUMP E' and padded variants | Case/space canonicalization is consistent between UI, duplicate detector and DB uniqueness; document intended policy | NT |
| AI-VAL-021 | P1 | EXPLORE | Company with existing product | Submit product name containing Unicode combining marks and full-width forms | No unexpected duplicate bypass or corrupted strings; contract established and tested | NT |
| AI-VAL-022 | P1 | EXPLORE | Company with default setup | Submit product containing Urdu and Arabic Unicode glyphs | Text round-trips without encoding loss; page itself stays English/LTR | NT |
| AI-VAL-023 | P1 | EXPLORE | Company with default setup | Save name with <script> tag or HTML payload | Rendered text remains escaped in grid, Maintain Items, and invoice combobox; no script executes | NT |
| AI-VAL-024 | P1 | EXPLORE | Company with default setup | Save a name containing apostrophe, ampersand, tab or newline | Validation gives deterministic outcome and does not damage neighboring fields or query | NT |
| AI-VAL-025 | P1 | SPEC | One valid and one 501-character invalid row | Save once | Valid Item created exactly once; invalid row failed and editable; summary/status reflect partial success | NT |
| AI-VAL-026 | P1 | SPEC | Invalid Item that fails after generated SKU reserved | Retry corrected Item | Failure may leave sequence gap but never duplicate/reuse a reserved SKU unsafely | NT |
| AI-VAL-027 | P0 | SPEC | Company has no unit of measure | Attempt Quick entry Save | Row fails; message 'Check item details (unit of measure may be missing for this company).' and no Item inserted | NT |
| AI-VAL-028 | P1 | SPEC | Company has Pieces/pcs plus another unit | Save one Quick entry item | Item unit equals company's Pieces/pcs unit | NT |
| AI-VAL-029 | P1 | SPEC | Company has no Pieces/pcs but several units | Save one Quick entry item | Item defaults to first company unit according to persisted/default ordering implementation | NT |
| AI-VAL-030 | P0 | SPEC | Company A and Company B have different units | Create Item in Company A | Chosen unit belongs to Company A; no foreign-tenant UOM ID | NT |
| AI-VAL-031 | P0 | SPEC | Company default tax configured to a value other than 18 | Save Quick entry item | New Item tax stored as 18 per Add Inventory create contract; rule independently confirmed with product owner if controversial | NT |
| AI-VAL-032 | P0 | SPEC | Company with catalog Items | Save new Item and examine optional fields | Barcode, Urdu name, reorder level and location empty/none; no inherited stale values | NT |

### HS — HS suggestion, debounce, manual override, FBR lookup (29 cases)
| Test ID | Priority | Basis | Preconditions | Execution steps | Expected results | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AI-HS-001 | P1 | SPEC | HS lookup mocked and no manual HS | Type a two-character Item name | No lookup call; HS shows Auto/idle | NT |
| AI-HS-002 | P1 | SPEC | HS lookup mocked and no manual HS | Type a three-character Item name | Exactly one debounced lookup scheduled after 450ms of inactivity | NT |
| AI-HS-003 | P1 | SPEC | Fake clock and spy on lookupHsCodeForItemName | Type name, advance 449ms | No lookup request fired yet | NT |
| AI-HS-004 | P1 | SPEC | Fake clock and spy on lookupHsCodeForItemName | Type name, advance to >=450ms | Lookup fires for latest eligible name | NT |
| AI-HS-005 | P1 | SPEC | Fake clock with lookup spy | Type A, edit to AB, then ABC within debounce window | Only latest qualifying name triggers network lookup after final 450ms | NT |
| AI-HS-006 | P1 | SPEC | HS lookup promise delayed | Type qualifying name then shorten to two characters | In-flight lookup cancelled/ignored; old response cannot populate field | NT |
| AI-HS-007 | P1 | SPEC | HS lookup promise delayed | Type qualifying name, then change to different qualifying name | Stale first lookup response does not overwrite newer name's HS result | NT |
| AI-HS-008 | P1 | SPEC | HS lookup mocked to return a confident match | Enter product name and allow debounce | HS populated automatically with returned code, green check displayed | NT |
| AI-HS-009 | P1 | SPEC | HS lookup mocked to return no match | Enter product name and allow debounce | HS remains empty; placeholder Auto/idle rather than false green success | NT |
| AI-HS-010 | P1 | EXPLORE | HS lookup mocked to error/time out | Enter name and wait | No unhandled rejection; manual entry and normal item creation remain possible if service optional | NT |
| AI-HS-011 | P1 | SPEC | HS lookup active | Type manual HS '1234.56.78' before deferred result arrives | Manual value remains; async suggestion never overwrites it | NT |
| AI-HS-012 | P0 | SPEC | Row has manually entered HS code | Edit item name to new value then save | Manual HS unchanged and stored exactly as typed using hsManual path | NT |
| AI-HS-013 | P0 | SPEC | Manual HS typed then fully deleted | Save product whose name otherwise matches a reference | HS stays explicitly blank; server does not auto-fill manual-cleared field | NT |
| AI-HS-014 | P1 | SPEC | Manual HS set | Clear manual HS then edit item name | Manual mode remains intentional; no new automatic lookup unless code explicitly supports reset control | NT |
| AI-HS-015 | P1 | SPEC | Auto-suggested HS visible, no manual input | Edit Item name | Old automatic HS cleared immediately; new lookup scheduled | NT |
| AI-HS-016 | P0 | SPEC | Auto-suggested code A visible | Mock server lookup on save returning code B | Persisted code is B from save-time server lookup, not stale client suggestion A | NT |
| AI-HS-017 | P0 | SPEC | Manually typed code A visible | Mock server lookup returning B | Persist A unchanged; manual value has precedence | NT |
| AI-HS-018 | P1 | SPEC | Valid name and no HS match | Save | Item created with blank HS rather than using stale code from another row | NT |
| AI-HS-019 | P1 | SPEC | Company setup valid | Submit manual HS exactly 20 characters | Validation accepts boundary (subject to any separate code format rule not specified) | NT |
| AI-HS-020 | P1 | SPEC | Company setup valid | Submit manual HS 21 characters | Row fails Item validation, UI red, no Item inserted | NT |
| AI-HS-021 | P1 | SPEC | HS code row state | Manually paste HS into field rather than type | Manual flag activates and later name edits preserve pasted code | NT |
| AI-HS-022 | P1 | EXPLORE | HS field previously manually set | Remove row and create replacement row in same position | New row starts with Auto mode; deleted row's manual flag/code not inherited | NT |
| AI-HS-023 | P1 | SPEC | Two rows with distinct names; HS lookup replies out of order | Type both names and resolve row B before A | Each HS suggestion lands only in its owning row | NT |
| AI-HS-024 | P1 | SPEC | FBR tariff fixture with weak single-token match | Query matching product name | Weak match is dropped rather than incorrectly assigned | NT |
| AI-HS-025 | P1 | SPEC | FBR fixture with tied single-token heading including 'Other' line | Query matching name | When tie criteria documented apply, lookup chooses 'Other' line | NT |
| AI-HS-026 | P1 | SPEC | FBR fixture with clear best-description match | Call lookupHsCodeForItemName for known phrase | Most relevant tariff description matched deterministically; code agrees with fixture | NT |
| AI-HS-027 | P1 | EXPLORE | FBR reference asset hscodes_fbr.pdf missing/unreadable | Trigger lookup and attempt save | Failure is handled; do not silently assign invented HS; actionable diagnostics exist | NT |
| AI-HS-028 | P2 | EXPLORE | HS reference file with large text fixture | Execute 200 rapid qualifying name edits | Debounce/cancellation keeps resource use bounded; UI remains responsive | NT |
| AI-HS-029 | P1 | SPEC | Manual HS contains spaces or punctuation | Save row | Server preserves typed code per documented 'stored as typed' rule until >20 characters; no hidden replacement | NT |

### STK — Stock toggle, quantity and opening balance (22 cases)
| Test ID | Priority | Basis | Preconditions | Execution steps | Expected results | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AI-STK-001 | P0 | SPEC | Fresh Quick entry row | Inspect Stock checkbox and qty cell | Stock initially off; qty shows em dash and persists tracking off/0 on save | NT |
| AI-STK-002 | P1 | SPEC | Row with Stock off | Enable Stock | Stock qty input becomes visible/active and initially blank | NT |
| AI-STK-003 | P1 | SPEC | Stock on, qty blank | Save row with valid name/rate | Row fails 'Enter a stock quantity.'; no Item created | NT |
| AI-STK-004 | P1 | SPEC | Stock on, qty exactly 0 | Save row | Fails 'Enter a stock quantity.' and remains editable | NT |
| AI-STK-005 | P0 | SPEC | Stock on, qty 10 | Save row | Item stock tracking on and qtyPricingQty=10; no warehouse transaction | NT |
| AI-STK-006 | P1 | EXPLORE | Stock on, qty 0.5 | Save row | Positive quantity accepted if fractional stock supported; otherwise explicit rule/validation; no silent rounding | NT |
| AI-STK-007 | P1 | SPEC | Stock on, qty -1 | Save through UI and server-action request | Does not save because quantity must be >0 | NT |
| AI-STK-008 | P1 | EXPLORE | Stock on, qty 'abc' | Submit via paste/tampered action | Non-numeric quantity never becomes persisted NaN or silently positive value | NT |
| AI-STK-009 | P1 | SPEC | Stock on, qty 500000 | Blur qty input | Displays 500,000; saved numeric opening quantity equals 500000 | NT |
| AI-STK-010 | P1 | SPEC | Stock on, qty 8 | Turn Stock off then save | Stored tracking off and qtyPricingQty=0 regardless of old input | NT |
| AI-STK-011 | P1 | SPEC | Stock on, qty 8 | Turn Stock off then on again | Original positive qty 8 restored in field per documented retained-positive rule | NT |
| AI-STK-012 | P1 | SPEC | Stock on, qty 0 or blank | Turn Stock off and on again | Field appears blank; zero not reused as valid initial value | NT |
| AI-STK-013 | P1 | SPEC | Stock toggled on for row A only | Save rows A and B | A is tracking on with its opening qty; B tracking off with 0 | NT |
| AI-STK-014 | P1 | EXPLORE | Stock on with very large quantity | Save near numeric storage maximum | No overflow, silent truncation or corrupt stock; explicit validation when unsupported | NT |
| AI-STK-015 | P1 | EXPLORE | Stock on with numeric-looking exponent/commas | Paste '1e3' and '2,500' in separate attempts | Quantity parsed consistently or rejected explicitly; no unintended persisted quantity | NT |
| AI-STK-016 | P0 | SPEC | Existing Item with stock 10; sale document being composed | Add line Qty 4 and inspect under Qty | Display says 6 left in stock, without mutating catalog quantity | NT |
| AI-STK-017 | P0 | SPEC | Existing Item with stock 10; sale document | Enter Qty 12 and inspect under Qty | Display indicates 2 over stock; no negative catalog write | NT |
| AI-STK-018 | P0 | SPEC | Existing Item with stock 10; invoice has two lines for same item | Enter Qty 3 and 4 on separate lines | Stock preview accounts for both open-invoice quantities (3 left), not just one line | NT |
| AI-STK-019 | P0 | SPEC | Existing tracked Item stock 10 | Save and then post sale invoice Qty 4 | qtyPricingQty remains 10; no inventory stock-movement write attributable to Add Inventory contract | NT |
| AI-STK-020 | P1 | SPEC | Existing Item with Stock off | Choose in sale invoice and inspect Qty helper | Tracked-stock 'left/over' helper is not erroneously shown for untracked Item | NT |
| AI-STK-021 | P1 | SPEC | Existing tracked Item stock 10 | Edit composed invoice Qty 4 -> 6 -> 0 | Preview recalculates against current open-invoice quantity; no persistence side effects | NT |
| AI-STK-022 | P0 | SPEC | Source product saleRate=300, qtyPricingQty=25 | Select it on purchase/sale line then change invoice Qty | Rate stays per-unit 300; not inflated as price for a 25-unit pack | NT |

### CSV — CSV file ingestion, preview, commit, and create-only semantics (58 cases)
| Test ID | Priority | Basis | Preconditions | Execution steps | Expected results | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AI-CSV-001 | P0 | SPEC | Company admin has both inventory.csv_import.view and inventory.add.create | Open CSV import; upload valid file with Item details and Rate | File can advance through Next to server review; preview itself writes nothing | NT |
| AI-CSV-002 | P0 | SPEC | CSV upload has 1 new product, blank Rate | Preview then commit | Exactly one Item created with sale and purchase rates 0 | NT |
| AI-CSV-003 | P0 | SPEC | CSV upload Rate='2,500' | Preview then commit | Numeric sale/purchase rates each 2500, not 2.5 or 2 | NT |
| AI-CSV-004 | P0 | SPEC | CSV upload 2 novel names | Preview and commit | Two new Items with correct names and rates; committed count matches actual DB inserts | NT |
| AI-CSV-005 | P0 | SPEC | Catalog contains Item details 'Existing A' rate=200 | CSV includes same name rate=999 | Row skipped; existing rate remains 200 and other Item fields unchanged | NT |
| AI-CSV-006 | P0 | SPEC | Catalog contains SKU 'CUSTOM-1' name 'Existing SKU' rate=200 | CSV row has SKU CUSTOM-1, different name, rate=999 | Row skipped by SKU; existing record not renamed or repriced | NT |
| AI-CSV-007 | P0 | SPEC | CSV includes SKU=MISC | Preview and commit attempt | Reserved SKU cannot create any Item; explicit skip/validation result | NT |
| AI-CSV-008 | P0 | SPEC | CSV includes blank SKU and novel name | Commit file | Auto-generated SKU ITM-#### allocated using nextCatalogSku | NT |
| AI-CSV-009 | P0 | SPEC | CSV includes user-provided unique SKU 'VENDOR-ABC-12' | Commit file | SKU stored exactly as entered, not forcibly rewritten to ITM sequence | NT |
| AI-CSV-010 | P0 | SPEC | CSV contains two rows with same novel SKU but different names | Preview, commit | At most one Item with that SKU created; conflicting row skipped/failed without corrupt records | NT |
| AI-CSV-011 | P0 | SPEC | CSV contains two rows with exactly same novel name, distinct SKUs | Preview, commit | At most one Item with that name created per duplicate policy; correct row states | NT |
| AI-CSV-012 | P0 | SPEC | CSV includes existing-name row and novel row | Commit | Existing row skipped; novel row created; counts and item fields match states | NT |
| AI-CSV-013 | P0 | SPEC | CSV with novel item | Review data and click Back/cancel instead of commit | No new Item in DB, no SKU side effect beyond any explicitly verified reservation policy | NT |
| AI-CSV-014 | P0 | SPEC | CSV reviewed but never committed | Navigate away/reload | No Item created from preview alone | NT |
| AI-CSV-015 | P0 | SPEC | CSV new row after commit | Inspect full Item fields | purchaseRate=saleRate; qtyPricingRate=0; Stock off; qtyPricingQty=0; tax=18 | NT |
| AI-CSV-016 | P0 | SPEC | CSV created Item from row with optional older export fields | Include Barcode, Urdu name, location, reorder level (alongside required columns) | Those legacy fields do not populate Item on this route even if file contains data | NT |
| AI-CSV-017 | P0 | SPEC | CSV file has HS code-like extra column | Commit product | HS code is derived by server at commit when absent; extra unsupported HS column does not become silent import mapping | NT |
| AI-CSV-018 | P0 | SPEC | CSV new item with a deterministic HS lookup fixture | Commit file | FBR HS match applied at commit if Item has no HS; no client preview-only value substituted | NT |
| AI-CSV-019 | P0 | SPEC | Company with Pieces/pcs unit | Commit CSV new row | Created Item's unit is company Pieces/pcs | NT |
| AI-CSV-020 | P0 | SPEC | Company with no Pieces/pcs but one other unit | Commit new CSV row | Created Item references company fallback unit | NT |
| AI-CSV-021 | P0 | SPEC | Company with no units | Preview valid CSV row | Row marked skipped 'Unit of measure is required'; no Item written | NT |
| AI-CSV-022 | P0 | SPEC | Unit removed after valid preview and before commit | Commit | Row fails cleanly on validation; no Item created, with accurate per-row failure | NT |
| AI-CSV-023 | P1 | SPEC | CSV new row with empty Item details | Preview and commit attempt | Row cannot create nameless Item; explicit row-level validation; other valid rows unaffected | NT |
| AI-CSV-024 | P1 | SPEC | CSV name length 500 | Preview and commit | Same persisted Item max-name boundary as Quick entry | NT |
| AI-CSV-025 | P1 | SPEC | CSV name length 501 | Preview and commit | Validation prevents invalid Item insert; row-level failure/skip is visible | NT |
| AI-CSV-026 | P1 | EXPLORE | CSV Rate contains malformed text 'one thousand' | Preview and attempt commit | Invalid numeric handling is explicit; no NaN, null-as-phantom-amount or wrong Item rate | NT |
| AI-CSV-027 | P1 | EXPLORE | CSV Rate negative -10 | Preview and attempt commit | Result consistent with validated numeric business rule; no unauthorized surprising negative price | NT |
| AI-CSV-028 | P1 | SPEC | CSV Rate zero '0' | Preview and commit | Item sale/purchase rate precisely 0 | NT |
| AI-CSV-029 | P1 | EXPLORE | CSV row with SKU in lowercase 'misc' | Preview and commit | Reserved SKU normalization/validation is explicitly resolved, cannot bypass reserved restriction through ambiguous comparison | NT |
| AI-CSV-030 | P1 | EXPLORE | CSV row with leading/trailing SKU spaces | Preview and commit | Name/SKU canonicalization matches actual duplicate and uniqueness policy; no invisible duplicates | NT |
| AI-CSV-031 | P1 | EXPLORE | CSV with duplicate existing name differing in case/whitespace | Preview and commit | Duplicate behavior is consistent with database canonicalization and documented to user | NT |
| AI-CSV-032 | P1 | EXPLORE | CSV file containing UTF-8 Urdu product names | Preview then commit | Names preserved on disk and visible downstream without mojibake | NT |
| AI-CSV-033 | P1 | EXPLORE | CSV file with UTF-8 BOM | Upload and preview | Header Item details correctly recognized or clear unsupported-format error; no silent wrong mapping | NT |
| AI-CSV-034 | P1 | EXPLORE | CSV file with quoted product name containing comma | Upload, preview, commit | Quoted comma stays in Item name; Rate column remains aligned | NT |
| AI-CSV-035 | P1 | EXPLORE | CSV file with quoted name containing newline | Upload, preview, commit | One CSV logical record handled correctly or intentionally rejected with clear error, never split into phantom Items | NT |
| AI-CSV-036 | P1 | EXPLORE | CSV with CRLF newlines | Upload/preview | Parsing identifies intended rows and does not add a spurious trailing row | NT |
| AI-CSV-037 | P1 | EXPLORE | CSV with LF newlines | Upload/preview | Parsing identifies intended rows and does not add spurious trailing row | NT |
| AI-CSV-038 | P1 | EXPLORE | CSV containing blank rows and trailing blank line | Preview then commit | Blank rows do not become Items; counts accurately exclude them | NT |
| AI-CSV-039 | P1 | EXPLORE | CSV with repeated header row inside body | Preview and commit | Second header is not silently created as an Item; malformed row shown/ignored according to importer policy | NT |
| AI-CSV-040 | P1 | EXPLORE | CSV with missing Item details column | Upload then Next | Actionable schema validation; no write | NT |
| AI-CSV-041 | P1 | EXPLORE | CSV with missing Rate column | Upload then Next | Either documented blank-rate default or clear schema error; no unintended column mapping | NT |
| AI-CSV-042 | P1 | EXPLORE | CSV with reordered Item details and Rate columns | Upload then preview | Header mapping follows verified parser rules; name/rate are never swapped | NT |
| AI-CSV-043 | P1 | EXPLORE | CSV with unknown additional column | Upload then commit | Unknown fields ignored/rejected according to explicit contract; they cannot override tenant/tax/stock | NT |
| AI-CSV-044 | P1 | EXPLORE | CSV has semicolon separator but .csv extension | Upload then Next | Detect unsupported separator with clear error or handle it safely; no incorrectly mapped Item | NT |
| AI-CSV-045 | P1 | EXPLORE | CSV file has malformed unclosed quote | Upload then Next | Parser returns understandable error, no partial/corrupt inserts | NT |
| AI-CSV-046 | P1 | EXPLORE | Upload empty file | Click Next | No server crash, no database write, clear empty-file feedback | NT |
| AI-CSV-047 | P1 | EXPLORE | Upload extension .csv but invalid binary bytes | Click Next | Safe parse error; file treated as untrusted input | NT |
| AI-CSV-048 | P1 | EXPLORE | Upload very large CSV beyond verified service limit | Click Next | Bounded handling / explicit limits and errors; no timeout-related partial surprise write | NT |
| AI-CSV-049 | P0 | SPEC | Preview reports duplicates and valid new rows | Capture preview classifications; commit unchanged file | Row-level outcomes reflect state at commit, no duplicate updates, counts match DB | NT |
| AI-CSV-050 | P0 | SPEC | Preview new row; another user creates same name before commit | Now commit original preview | Uniqueness rechecked at commit and race row skipped; existing row unchanged | NT |
| AI-CSV-051 | P0 | SPEC | Preview new user SKU; another user creates that SKU before commit | Commit original preview | SKU collision rechecked; no clobber/update | NT |
| AI-CSV-052 | P0 | SPEC | CSV file committed once | Replay commit request or browser resubmit | No second Item with same name/SKU; idempotent/duplicate skip | NT |
| AI-CSV-053 | P0 | SPEC | CSV batch with 1 validation failure and 2 valid rows | Commit | Successful rows inserted, failing row reported; counters and error details reflect true DB state | NT |
| AI-CSV-054 | P1 | EXPLORE | CSV file with formula-like product name '=HYPERLINK(...)' | Preview, commit, re-export if available | Value safely treated as text on screen and safely escaped on spreadsheet export; no formula execution | NT |
| AI-CSV-055 | P0 | SPEC | Staff view-only CSV page | Use Next to try server review and crafted commit | Both operations denied for missing inventory.add.create; no Item rows | NT |
| AI-CSV-056 | P0 | EXPLORE | Company A previews CSV then changes active company | Try committing old preview for Company B | Commit bound to authorized tenant and validated again; no cross-company insert | NT |
| AI-CSV-057 | P1 | EXPLORE | CSV preview completed, file modified/replaced before commit | Commit after modification attempt | Committed payload matches server-reviewed data or is revalidated; never silently commit unreviewed extra rows | NT |
| AI-CSV-058 | P1 | SPEC | CSV with novel item and old-export tax/barcode fields | Commit and inspect Item | tax remains 18; barcode and other legacy fields blank even when CSV supplies values | NT |

### DB — Catalog persistence, SKU allocation, and transactions (28 cases)
| Test ID | Priority | Basis | Preconditions | Execution steps | Expected results | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AI-DB-001 | P0 | SPEC | Company counter catalog_next_sku=7, highest existing ITM-0009 | Create blank-SKU Item | Assigned SKU at least ITM-0010 and counter advances consistently | NT |
| AI-DB-002 | P0 | SPEC | Company counter catalog_next_sku=25, highest existing ITM-0008 | Create blank-SKU Item | Assigned SKU at least ITM-0026 according to verified counter-next interpretation; never reuses a prior code | NT |
| AI-DB-003 | P0 | SPEC | Empty company with counter initial state known | Create 3 Items sequentially | Generated SKUs follow ITM- four-digit minimum sequence without duplicate | NT |
| AI-DB-004 | P0 | SPEC | Company highest SKU ITM-0999 | Create Item | Next generated SKU ITM-1000 or larger, valid sequence progression | NT |
| AI-DB-005 | P1 | SPEC | Company highest SKU ITM-9999 | Create Item | Next generated SKU safely becomes ITM-10000 (minimum width 4, not max), or code explicitly fails without duplicate | NT |
| AI-DB-006 | P0 | SPEC | Company has custom SKU and MISC | Create auto-SKU Item | Allocator considers highest matching ITM-#### and company counter only, never selects reserved MISC | NT |
| AI-DB-007 | P0 | SPEC | Company A has existing ITM-0009; Company B is fresh | Create Item in B | B's next SKU derives from B's counter/catalog, not A's | NT |
| AI-DB-008 | P0 | SPEC | Concurrent Quick entry requests by two users in same tenant | Release requests together with barrier | Catalog write lock prevents duplicate assigned SKUs; both successful Items remain unique | NT |
| AI-DB-009 | P0 | SPEC | Concurrent Quick entry and CSV auto-SKU commit same tenant | Release together | Both use shared lock/allocator and receive different SKUs | NT |
| AI-DB-010 | P0 | SPEC | Concurrent CSV import jobs both with blank SKU, unique names | Commit together | No duplicate generated SKU; both jobs' outcomes truthful | NT |
| AI-DB-011 | P0 | SPEC | Two concurrent requests using same Item name | Race both creations | At most one Item created; losing request skipped/failed without update | NT |
| AI-DB-012 | P0 | SPEC | Two concurrent CSV imports with same user SKU | Race commits | At most one Item under that tenant/SKU, losing row non-destructively rejected | NT |
| AI-DB-013 | P0 | SPEC | Force failure immediately after SKU reserved but before Item insert | Retry safe create | Gap in SKU sequence permitted; no duplicate/resurrected half-record | NT |
| AI-DB-014 | P0 | SPEC | Force persistCatalogItem DB failure after some batch rows saved | Inspect DB and per-row result | Only reported successes exist, failures do not leave corrupt partial Item; retry avoids duplicate | NT |
| AI-DB-015 | P0 | EXPLORE | Simulate DB transaction rollback/connection drop during row creation | Retry after restoring DB | One valid Item maximum, no torn record or false green success | NT |
| AI-DB-016 | P0 | SPEC | Two distinct users saving under Company A and B simultaneously | Compare Item tenant IDs and counter changes | Each write and counter belongs to own tenant; no cross-tenant locks/counters accidentally shared | NT |
| AI-DB-017 | P0 | SPEC | Create Item via Quick entry | Read Item row and related default UOM | All documented shared fields populated with correct types and valid relation IDs | NT |
| AI-DB-018 | P0 | SPEC | Create Item via CSV | Read Item row and related default UOM | All documented shared fields populated with correct types and valid relation IDs | NT |
| AI-DB-019 | P0 | SPEC | Create Item with duplicate name Quick entry | Read Item table and audit metadata | No extra duplicate, no modification of preexisting Item, and skip status correct | NT |
| AI-DB-020 | P0 | SPEC | CSV duplicate-by-SKU row | Snapshot existing Item before and after commit | No fields, updatedAt/version, tax, or rate change from create-only skip | NT |
| AI-DB-021 | P0 | SPEC | Valid batch first Item succeeds | Inspect server cache revalidation or read next Maintain Items | Maintain → Items and Add Inventory reflect created catalog data | NT |
| AI-DB-022 | P1 | SPEC | All Quick entry rows skipped/failed | Observe revalidation hooks | No false 'created' status; revalidation only triggered when at least one Item written | NT |
| AI-DB-023 | P1 | SPEC | All CSV rows skipped/failed | Observe revalidation hooks | No false successful import; no creation-related cache revalidation required | NT |
| AI-DB-024 | P0 | EXPLORE | Valid import of 200 novel items using available CSV limit | Commit and compare created count to database | Number of inserted Items matches report exactly; no hidden truncation | NT |
| AI-DB-025 | P0 | EXPLORE | Company loses default unit mid-request | Create Item with UOM FK validation enforced | Transaction fails safely; no orphan unit reference or wrong-tenant unit | NT |
| AI-DB-026 | P1 | SPEC | Create Item then read Item with same server model | Check numeric types, tax and qtyPricingRate | Persisted values are finite and correctly typed; qtyPricingRate always 0 | NT |
| AI-DB-027 | P1 | SPEC | Create Item with no HS match | Fetch Item via Maintain Items | HS remains empty without phantom data from another transaction | NT |
| AI-DB-028 | P1 | SPEC | Try direct DB overwrite or deletion through Add Inventory routes/actions | Probe API methods unsupported by create-only module | No update/delete of existing Item available through Add Inventory action surface | NT |

### INT — API/integration failures and downstream consumers (23 cases)
| Test ID | Priority | Basis | Preconditions | Execution steps | Expected results | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AI-INT-001 | P0 | SPEC | New Item saved via Quick entry | Open a fresh sale invoice and search item dropdown | New name immediately available on next load | NT |
| AI-INT-002 | P0 | SPEC | New Item saved via CSV commit | Open a fresh purchase invoice and search dropdown | New name available on next load | NT |
| AI-INT-003 | P0 | SPEC | Item saleRate 1750, purchaseRate copied 1750 | Select in sale line | Rate auto-filled 1750 per unit, independent of stock qty | NT |
| AI-INT-004 | P0 | SPEC | Item saleRate 1750, purchaseRate copied 1750 | Select in purchase line | Rate auto-filled with documented catalog sale rate 1750, not a derived pack rate | NT |
| AI-INT-005 | P1 | SPEC | Previously open sale form before catalog create elsewhere | Create new Item in another tab then open new sale document | New document dropdown includes item; behavior of already-open form observed separately | NT |
| AI-INT-006 | P1 | SPEC | New Item in Maintain Items | Edit barcode, tax, UOM, purchase rate, location, reorder and HS | Those edits happen only via Maintain Items and do not retroactively alter import/create field policy | NT |
| AI-INT-007 | P0 | SPEC | Existing Item with SKU CUSTOM-3, rate=25 | Import CSV same SKU name changed/rate=900 then select in sale form | Sale Rate remains 25; create-only import cannot overwrite item used by invoices | NT |
| AI-INT-008 | P0 | SPEC | Existing Item with name 'Valve X' | Save Quick entry duplicate with changed price then select existing Item | Existing sale rate unchanged; skip did not update catalog | NT |
| AI-INT-009 | P1 | SPEC | Quick entry batch partially succeeds | Immediately open Maintain Items listing | Exactly successful rows appear; skipped and failed names do not appear as fresh Items | NT |
| AI-INT-010 | P1 | SPEC | CSV batch partially succeeds | Immediately open purchase dropdown | Only committed new names appear and already-existing names remain unchanged | NT |
| AI-INT-011 | P1 | SPEC | New item saved | Navigate Maintain Items, return Quick entry and create again | Revalidation prevents stale duplicate determination on next save | NT |
| AI-INT-012 | P1 | EXPLORE | Catalog create operation times out client-side, DB succeeds | Reload and resubmit same name | Duplicate check prevents second row; user can reconcile actual save state | NT |
| AI-INT-013 | P1 | EXPLORE | Backend returns 401 mid-save due to expired session | Submit one row | No unauthorized insert; friendly error and editable unsaved rows | NT |
| AI-INT-014 | P1 | EXPLORE | Backend returns 403 mid-save due to permission revocation | Submit one row | No unauthorized insert; UI reports failure without claiming green saved | NT |
| AI-INT-015 | P1 | EXPLORE | Backend returns 429 throttling response | Submit batch | Visible retry-safe feedback, no duplicate Items after retry | NT |
| AI-INT-016 | P1 | SPEC | Backend returns 500 from persistCatalogItem | Submit batch | Failing row reported red; no false successful SKU state | NT |
| AI-INT-017 | P1 | EXPLORE | Backend network disconnected before request | Click Save | No write, clear failed/retry behavior; rows retain unsaved values | NT |
| AI-INT-018 | P1 | EXPLORE | Backend network lost after request reached server | Restore and retry same name | Never duplicate Item; UI can distinguish unknown commit outcome with DB verification | NT |
| AI-INT-019 | P1 | SPEC | HS lookup service slow while user clicks Save | Save non-manual HS row | Server independently resolves HS; spinner state does not create stale or wrong HS | NT |
| AI-INT-020 | P1 | EXPLORE | Two new Items have names sharing a close search term | Use sale and purchase combobox search | Displayed options map to correct Item IDs, rates and tenants; no name-to-ID mixup | NT |
| AI-INT-021 | P1 | SPEC | Users in different tenants with same Item name and different rates | Search dropdown in each tenant | Only current tenant Item appears and prefilled rate matches its own Item | NT |
| AI-INT-022 | P1 | SPEC | Stored Item has Stock off, qtyPricingQty 0 | Open sale invoice and add line | Rate prefill correct and no false stock-preview warning | NT |
| AI-INT-023 | P1 | SPEC | Stock-tracked Item qtyPricingQty 8 | Add line Qty 12 and save invoice | Over-stock indicator does not block or mutate quantity unless a separate invoicing rule explicitly says so | NT |

### SEC — Security, abuse resistance, and invariant enforcement (18 cases)
| Test ID | Priority | Basis | Preconditions | Execution steps | Expected results | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AI-SEC-001 | P0 | SPEC | Authenticated user with view-only permission | Craft POST/server action payload with valid Item and spoofed create key | Server rejects write; no Item created | NT |
| AI-SEC-002 | P0 | EXPLORE | Company A authorized create user | Craft payload with Item.tenantId set to Company B | Payload tenant field ignored/validated; Item belongs to authorized Company A only | NT |
| AI-SEC-003 | P0 | EXPLORE | Company A CSV importer | Upload file containing columns tenantId, companyId and unitId with B's values | Untrusted columns cannot cross tenant or override resolved company UOM | NT |
| AI-SEC-004 | P0 | EXPLORE | Quick entry server action | Send malformed JSON/null/array/object where string/number expected | Schema validation rejects without unhandled server error or DB write | NT |
| AI-SEC-005 | P0 | SPEC | CSV commit server action | Reuse or tamper serialized preview data to include unexpected Item updates | Create-only action rejects update semantics and owner mismatch | NT |
| AI-SEC-006 | P0 | EXPLORE | CSRF-capable test context / alternate-origin page | Attempt state-changing request without required session/CSRF context | Framework authentication and origin protections prevent unauthorized write | NT |
| AI-SEC-007 | P1 | EXPLORE | Item name contains <img onerror=...> | Save and render in Quick entry, Maintain Items, invoice dropdown | No stored XSS or HTML interpretation | NT |
| AI-SEC-008 | P1 | EXPLORE | CSV Item details contains spreadsheet formula prefixes = + - @ | Preview, commit, export to CSV if supported | Safe text rendering and formula-injection mitigation during export | NT |
| AI-SEC-009 | P0 | EXPLORE | CSV upload of adversarial quoted multiline fields | Preview parse and commit | No CSV parser confusion that writes unintended names, SKUs or prices | NT |
| AI-SEC-010 | P0 | EXPLORE | User attempts SKU containing SQL query or Unicode controls | Commit CSV | Database operations parameterized; input validated and no unauthorized data modification | NT |
| AI-SEC-011 | P0 | EXPLORE | Tenant A staff obtains tenant B Item ID | Attempt use B Item in A sale line and invoke Add Inventory action | No cross-tenant catalog association or data exposure | NT |
| AI-SEC-012 | P1 | EXPLORE | Large HS names and long CSV product names | Generate near-max validated payloads | Server places strict resource limits, avoiding uncontrolled memory/CPU usage | NT |
| AI-SEC-013 | P1 | EXPLORE | Upload file disguised as CSV containing HTML/JS | Preview | Contents never executed by browser/server; controlled parser errors | NT |
| AI-SEC-014 | P1 | EXPLORE | CSV filename includes HTML/script or path traversal chars | Upload invalid file | Filename escaped; no path traversal or script execution | NT |
| AI-SEC-015 | P0 | EXPLORE | Catalog with sensitive Item data split across tenants | Call preview and commit endpoints while alternating credentials | Error messages and counts reveal no other tenant catalog identities | NT |
| AI-SEC-016 | P0 | SPEC | Two users race same SKU during preview/commit | Attempt deliberate replay and conflict | DB unique constraints or serialized validation preserve per-tenant uniqueness | NT |
| AI-SEC-017 | P1 | EXPLORE | Automated attacker sends repeated HS lookups at high rate | Issue bounded stress traffic in test env | Per-request limits, debounce/service safeguards and stable resource behavior | NT |
| AI-SEC-018 | P1 | SPEC | Browser devtools edits disabled attributes | Click Save for view-only user | Backend authorization remains effective regardless of UI control | NT |

### PERF — Performance, reliability, resilience and cross-module regression (20 cases)
| Test ID | Priority | Basis | Preconditions | Execution steps | Expected results | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AI-PERF-001 | P1 | EXPLORE | Performance test company with >50k Items | Load Quick entry | Page initial render/ready count not dependent on rendering entire Item catalog; record baseline P95 | NT |
| AI-PERF-002 | P1 | EXPLORE | Quick entry with 200 populated rows | Type/blur rates, toggle stock and remove rows | Inputs respond without dropped keystrokes; record CPU and P95 interaction latency | NT |
| AI-PERF-003 | P1 | SPEC | Test harness with 10 concurrent users same tenant | Each saves 20 distinct rows concurrently | No duplicate SKUs, no lost commits, reported row states equal DB; capture lock wait times | NT |
| AI-PERF-004 | P1 | SPEC | Test harness with 10 concurrent users different tenants | Each saves 20 distinct rows | No data leakage; cross-tenant writes complete safely; capture lock granularity | NT |
| AI-PERF-005 | P1 | EXPLORE | Stress CSV containing 10k rows, within verified upload limit | Preview and commit | Bounded memory and response time; no counter mismatch or partial unreported loss | NT |
| AI-PERF-006 | P1 | SPEC | CSV with 95% duplicates and 5% new | Preview and commit | Duplicates skipped efficiently without overwriting; new rows created accurately | NT |
| AI-PERF-007 | P1 | EXPLORE | 200-row Quick entry with 100 HS-eligible names | Paste quickly then monitor HS service requests | Debounce and cancellation avoid excessive stale lookups and memory leaks | NT |
| AI-PERF-008 | P1 | SPEC | Persist lock artificially held by one save | Attempt second concurrent save | Second waits or fails safely with explicit retry; never assigns same SKU | NT |
| AI-PERF-009 | P1 | EXPLORE | Database unavailable for 30s | Attempt Quick entry and CSV commit | Both handle error without false success; no broken permanently loading UI state | NT |
| AI-PERF-010 | P1 | EXPLORE | First catalog write succeeds; cache revalidation throws | Complete create request and reload consumer | Item exists, status accurately reflects persistence, cache issue diagnosed separately | NT |
| AI-PERF-011 | P1 | EXPLORE | User submits batch then navigates away before reply | Wait for operation server-side and revisit catalog | No hidden duplicate request; server completion state consistent with Item records | NT |
| AI-PERF-012 | P1 | SPEC | Product rates and UOM created through either path | Regression: sale line add/change quantity/remove line | Rate per unit stable, stock helper correct, no unwanted inventory write | NT |
| AI-PERF-013 | P1 | SPEC | Product created via either path | Regression: purchase line select/change qty/save | Catalog rate per-unit stable, no purchase invoice automatically created by catalog action | NT |
| AI-PERF-014 | P1 | SPEC | Product created with tracking enabled | Regression: post sale, edit invoice, cancel invoice | qtyPricingQty stays opening quantity; no Add Inventory-induced mutation | NT |
| AI-PERF-015 | P1 | SPEC | Product updated through Maintain Items | Regression: Add Inventory CSV contains same SKU with older values | Create-only import skips, does not revert intentional Maintain Items edits | NT |
| AI-PERF-016 | P1 | SPEC | User switches English -> Urdu -> English locale | Regression: both Add Inventory routes | Both remain English-only/LTR with correct child highlighting | NT |
| AI-PERF-017 | P1 | SPEC | Company-admin changes inventory permissions | Regression: browser back/forward, preloaded client bundles | Routes/actions reflect current permission at server despite stale cached client code | NT |
| AI-PERF-018 | P1 | SPEC | New Item created in tab A | Regression: open tab B new sale and purchase documents | Catalog appears after documented revalidation/new load without stale missing Item | NT |
| AI-PERF-019 | P1 | SPEC | CSV import creates typed SKU ending in numeric pattern | Regression: next Quick entry auto SKU | Allocator considers only applicable ITM-n sequence and company counter, no collision | NT |
| AI-PERF-020 | P2 | EXPLORE | Accessibility screen reader enabled | Regression: saved/skipped/failed state transition | Status reason readable without relying solely on green/amber/red colors | NT |

## 6. Cross-layer oracle checklist (apply to every create-path test)

**Before request:** capture Item count in active tenant, other tenant count, existing item snapshot by name/SKU, SKU counter, unit IDs. **After request:** query item count and exact new rows; verify Item's tenant, generated or manual SKU, name, sale and purchase rates, `qtyPricingRate`, `qtyPricingQty`, stock flag, tax=18, unit ID, HS source/manual precedence, and empty extra fields. Cross-check changedAt/update metadata for existing duplicate Items — create-only skipping must not touch them. If any mutation is possible, verify no extra invoice or stock movement was posted.

**Concurrency or retry:** compare successful row count against distinct persisted Item IDs and actual SKU uniqueness; do not require gapless SKU sequencing. Revalidate at commit, not only at preview. Check side-effect/counter consistency after injected failures.

**Downstream:** open a **newly loaded** sales/purchases document after a successful save; compare dropdown options and selected per-unit Rate against persisted catalog; test Stock helper math with multiple invoice lines; verify save/post never decrements opening quantity under this documented design.

## 7. Execution order and exit criteria

**Phase A / Blockers:** ACL, core quick create, core CSV create-only, cross-tenant isolation, UOM failures, SKU uniqueness, incorrect rate/quantity, HS manual priority, race conditions. **Phase B:** all P1 functional boundaries, CSV parsing, API failure/retry, dropdowns and regressions. **Phase C:** P2 responsive/UI/accessibility and non-blocking exploratory checks. Re-run an impacted feature's relevant test IDs, not just the original failing case, after each fix.

**Release exit:** all P0 tests executed and passing; no open confirmed P0 defects; P1 pass criteria approved by the team with no untriaged high-risk failures; required security/tenant and concurrency tests evidenced; after fixes, affected cross-module regressions rerun. Document every `NEEDS-SPEC` decision. Final sign-off is not possible while test status remains NT.

## 8. Known information gaps (not alleged defects)

- No source code, migrations, schema, repository, API environment or DB connection was furnished. Described functions and keys come from the use-case specification, not verified code.
- CSV import documentation lacks exact accepted header for SKU, detailed file size/encoding/type limits, upload/preview UI states, parser precision, error contracts, and whether rows are saved individually or transactionally.
- Duplicate name/SKU case folding, trimming and Unicode normalization rules are not stated; precedence when both a matching SKU and a different matching name exist is unspecified.
- Supported money precision, negative prices, stock fractional precision, extreme numeric bounds and whether stock-exceeding invoices are blocked by some other module are not stated.
- No measured performance targets, browser support matrix or accessibility acceptance thresholds are specified. Record baselines and agree targets before marking performance failures.
- No evidence of test execution has been received. **All expected results in this file are acceptance criteria, not findings.**
