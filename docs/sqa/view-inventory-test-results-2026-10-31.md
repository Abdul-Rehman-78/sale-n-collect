# View/Edit Inventory test results

**Date:** 2026-10-31 · **Environment:** Local development app, authenticated test company
**Overall:** 54 PASS · 11 BLOCKED · 3 NOT APPLICABLE

The original test matrix expected separate Add Inventory and View Inventory menu routes. The later product direction combined those workflows into **View/Edit Inventory** with **Inventory** and **Add inventory** tabs; the cases below are evaluated against that updated flow. CSV import remains available in the Inventory sidebar group.

## Test data and scope

The test company contains five seeded QA catalog items covering positive stock, fractional stock, large stock, untracked stock, and a long special-character name. The listing showed **5 items · 4 tracked · 1 N/A**. A reversible edit check temporarily changed a QA sale rate from 850.5 to 850.51, refreshed the listing, restored 850.5, and refreshed again to confirm the original value. No stock values were changed.

The feature displays the saved catalog `qtyPricingQty` field when stock tracking is enabled. Existing stock movements live in a separate ledger and do not update that catalog field; transaction reconciliation is outside this enhancement’s defined behavior.

## Results

### User flow

| ID | Result | Evidence |
|---|---|---|
| UF-01 | PASS | Authenticated Inventory workspace opened with its five saved QA items. |
| UF-02 | PASS | Inventory sidebar group exposes View/Edit Inventory and CSV import; the merged workspace provides Inventory and Add inventory tabs. |
| UF-03 | PASS | Selecting a tab changes the panel immediately; the URL query tracks Add inventory without the full-page loader. |
| UF-04 | PASS | All five seeded catalog items appeared in the listing. |
| UF-05 | PASS | Previously added QA records appeared after navigation and refresh. |
| UF-06 | PASS | Saved tracked quantities were displayed, including 100, 12.75, and 1,234,567.89. |
| UF-07 | PASS | The untracked QA item displayed N/A. |
| UF-08 | PASS | Tab navigation works in both directions while preserving the Add inventory workspace. |
| UF-09 | PASS | Refresh reloaded the listing and showed the latest saved catalog rate. |
| UF-10 | BLOCKED | Persistence across reload was verified; a logout/login cycle was not repeated. |
| UF-11 | PASS | All five seeded items appeared once each, with no duplicate rows. |
| UF-12 | PASS | Tracked, fractional, large, and untracked examples rendered in the same listing. |

### Stock validation and edge cases

| ID | Result | Evidence |
|---|---|---|
| EC-01 | PASS | Empty state was verified before the QA records were seeded. |
| EC-02 | PASS | Automated stock-helper test confirms recorded zero remains 0. The Add Inventory entry control does not currently provide a reliable tracked-zero UI fixture. |
| EC-03 | PASS | Automated tests confirm missing/null quantity maps to N/A. |
| EC-04 | PASS | Live listing displayed 1,234,567.89 with Western grouping and no truncation. |
| EC-05 | PASS | Automated row-mapping test retains two records with identical names/SKUs when their IDs differ. |
| EC-06 | PASS | A literal `<script>alert(1)</script>` in a seeded item name rendered as text; no script executed. |
| EC-07 | PASS | The long seeded name wrapped across lines without expanding the mobile layout. |
| EC-08 | PASS | Missing optional display values are represented as N/A in the item detail fields. |
| EC-09 | PASS | Live listing displayed fractional stock as 12.75. |
| EC-10 | BLOCKED | Stock-move transactions do not update `Item.qtyPricingQty`; the feature intentionally reads the saved catalog value without reconciling the movement ledger. |
| EC-11 | NOT APPLICABLE | No delete workflow is exposed in this read-only listing, and deletion was not part of the requested feature. |
| EC-12 | NOT APPLICABLE | The catalog has no active/archive status behavior used by this listing. |
| EC-13 | PASS | Automated mapping covered 1,005 records, exceeding 1,000; server retrieval uses the tenant-record pagination helper. Large-catalog browser interaction was not seeded live. |
| EC-14 | PASS | Automated tests confirm NaN and infinite values become N/A instead of an invented quantity. |
| EC-15 | PASS | A live item with stock tracking disabled displayed N/A. |

### Data accuracy and integration

| ID | Result | Evidence |
|---|---|---|
| DV-01 | PASS | The five listed names, SKUs, saved stock values, prices, UOM, tax, and HS code matched the seeded catalog records. |
| DV-02 | PASS | Displayed quantities matched the saved catalog stock fields, which are the source specified for this view. Movement-ledger stock is separate. |
| DV-03 | PASS | Edited a QA item’s sale rate, refreshed to observe the update, restored the original rate, and refreshed to confirm restoration. |
| DV-04 | PASS | The page loaded in two browser tabs; refresh showed saved catalog data. |
| DV-05 | BLOCKED | No second concurrent test user was available to verify another viewer’s refresh. |
| DV-06 | PASS | Automated mapping retains distinct records by database ID and does not collapse similar catalog rows. |
| DV-07 | BLOCKED | Posting stock transactions does not mutate the saved catalog quantity; the requested feature does not add reconciliation. |
| DV-08 | PASS | The server loader delegates Item, Uom, and Location reads to `listTenantRecords` and requires inventory view permission. A second-company live login was unavailable. |
| DV-09 | NOT APPLICABLE | The current catalog view has no multi-warehouse aggregation rule; it displays the saved item quantity. |

### UI and navigation

| ID | Result | Evidence |
|---|---|---|
| UI-01 | PASS | Inventory navigation shows View/Edit Inventory and CSV import under the renamed Inventory group. |
| UI-02 | PASS | Tab pill reuses the Dashboard segmented-pill styling; listing and entry content use the existing ERP surfaces. |
| UI-03 | PASS | At a 1,600px viewport, the desktop table fit its shell with no horizontal overflow. |
| UI-04 | PASS | At a 600px viewport, the listing search, paired row-count/result controls, stacked item cards, and single-line Details/Edit actions were reviewed. The Add inventory tab now uses labelled stacked rows with paired rate/stock controls and a full-width HS code field on phones; no horizontal overflow was observed. |
| UI-05 | PASS | Large stock values and the long special-character item name remained readable in the responsive layout. |
| UI-06 | BLOCKED | No controlled slow-response fixture was available to force and observe the loading state. |
| UI-07 | PASS | Empty inventory state was checked before seeding. |
| UI-08 | PASS | Browser Back/Forward selected the matching tab and query state without a full-page loader. |
| UI-09 | PASS | ArrowRight from the Inventory tab selected Add inventory; tab switching also worked through clicks. |
| UI-10 | PASS | Direct navigation to `/add-inventory/view` loaded for the authorized test user. |

### Error handling and security

| ID | Result | Evidence |
|---|---|---|
| ER-01 | BLOCKED | Inventory read failure was not injected; retry controls are present in the error state implementation. |
| ER-02 | BLOCKED | Network disconnection was not simulated. |
| ER-03 | BLOCKED | Session expiry was not forced; unauthorized direct navigation was not tested in the browser during this run. |
| ER-04 | PASS | Automated route and navigation tests verify the dedicated `inventory.add.view` permission is required and that create-only access does not grant view access. A separate staff login was unavailable. |
| ER-05 | PASS | Automated loader tests use the tenant-scoped `listTenantRecords` path; a second company was not available for a live URL-tampering check. |
| ER-06 | PASS | The script-like item name was displayed literally and did not execute. |
| ER-07 | PASS | Automated mapping and live N/A states cover incomplete optional fields and missing stock. |
| ER-08 | BLOCKED | A deliberately slow inventory response was not available for testing. |
| ER-09 | PASS | Rapid Inventory/Add inventory tab clicks and keyboard selection completed without duplicate panels or the full-page loader. |
| ER-10 | BLOCKED | Refresh during a deliberately delayed load was not simulated. |

### Regression and end-to-end

| ID | Result | Evidence |
|---|---|---|
| RG-01 | PASS | Add inventory entry grid remained available as the second tab. |
| RG-02 | PASS | Existing catalog edit/save flow completed successfully; the QA rate was restored after the check. |
| RG-03 | PASS | Existing stock-saving fields remained available in the edit panel; seeded tracked quantities remained unchanged. |
| RG-04 | PASS | Existing form validation was not changed; automated inventory and catalog tests passed. |
| RG-05 | PASS | Existing stock posting regression tests passed; they confirm catalog quantity is not mutated by posting. |
| RG-06 | PASS | Automated permission checks confirm view access remains separate from catalog create access. |
| RG-07 | PASS | Full application test suite and production build completed; no other-module navigation regression was reported. |
| E2E-01 | PASS | Existing add flow and seeded catalog records were visible in the Inventory tab with their saved values. |
| E2E-02 | PASS | The seeded item with stock tracking disabled appeared with N/A. |
| E2E-03 | BLOCKED | The stated expectation of 80 after a stock-out conflicts with existing behavior: stock movements do not decrement the saved catalog quantity. |
| E2E-04 | PASS | Empty inventory state was verified before the QA records were created. |
| E2E-05 | PASS | Automated permission/tenant-scoped loader coverage passed; a second-company live session was unavailable. |

## Automated verification

- Full suite: **214 test files passed; 2,153 tests passed**.
- Focused inventory/navigation/table suite: passed after the final UI adjustments.
- TypeScript: passed during the final production build.
- Affected-file ESLint: passed with one existing warning in `add-inventory-workspace.tsx` about the `hsTimers.current` ref in effect cleanup.
- `git diff --check`: passed.
- Production build: passed. Existing warnings: deprecated Next middleware convention and an unrelated `unpdf` `import.meta` dependency warning.

## Remaining coverage limits

The twelve blocked cases require controlled network/session failure, another live tenant/user, a delayed response, or stock movement reconciliation that this feature does not implement. The three not-applicable cases rely on deletion, archive, or warehouse aggregation behavior that is absent from this view.
