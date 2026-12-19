# Sales/purchase import SQA task fixes

## Files changed

| File | Change |
|------|--------|
| `src/lib/i18n/static-en.ts` | Purchase PDF upload copy: max **6 MB** (QA-001 / UP-021) |
| `src/lib/i18n/static-ur.ts` | Same limit in Roman Urdu (`6 MB`) |
| `src/lib/i18n/static-ur-ar.ts` | Same limit in Arabic-script Urdu (Western `6 MB`) |
| `src/lib/sales-import/limits.ts` | **New** — `SALE_SHEET_MAX_BYTES`, `saleSheetTooLarge` (UP-004) |
| `src/lib/sales-import/limits.test.ts` | **New** — size limit unit tests |
| `src/lib/sales-import/run-spreadsheet-import.ts` | Use shared sheet size helper |
| `src/components/purchase-import-uploader.tsx` | Use shared sheet size helper (client/server aligned) |
| `src/lib/sales-import/spreadsheet.test.ts` | Repeated SKU → three lines + `lineTotals` (QA-002 / QA-009) |
| `src/lib/sales-import/job-state.test.ts` | Grouped invoice failure marks all source rows (QA-011) |
| `src/actions/purchase-imports.test.ts` | Same `itemId` on two lines → two `saveDocument` lines |

## Tests run

```bash
npx vitest run \
  src/lib/sales-import/limits.test.ts \
  src/lib/sales-import/spreadsheet.test.ts \
  src/lib/sales-import/job-state.test.ts \
  src/actions/purchase-imports.test.ts \
  src/lib/i18n/i18n-keys.test.ts
```

**Result:** 5 files, **27 passed**, 0 failed.

## Out of scope (not implemented)

Copy/paste line buttons, spreadsheet reimport blocking, durable import-batch progress, SHA-256 duplicate detection, new DB columns/migrations.
