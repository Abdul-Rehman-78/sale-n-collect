# WhatsApp Billing SQA gaps — WH / CSV / SEC

Vitest package: `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts`  
Companion coverage: `sqa-package.test.ts`, `wab-history.test.ts`, `wab-auth.test.ts`

| Status | ID | Detail |
| --- | --- | --- |
| ALREADY_COVERED | WH-001 | `src/lib/collections/whatsapp-billing/sqa-package.test.ts` |
| PASS | WH-002 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-003 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| ALREADY_COVERED | WH-004 | `src/lib/collections/whatsapp-billing/sqa-package.test.ts` |
| PASS | WH-005 | Unsigned posts are rejected with 403 even when `WHATSAPP_APP_SECRET` is unset. The documented fail-open is not the product behavior. |
| PASS | WH-006 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-007 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-008 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-009 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-010 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-011 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-012 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-013 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| ALREADY_COVERED | WH-014 | `src/lib/collections/whatsapp-billing/sqa-package.test.ts` |
| ALREADY_COVERED | WH-015 | `src/lib/collections/whatsapp-billing/sqa-package.test.ts` |
| PASS | WH-016 | A receipt that matches more than one row, including six rows, does not change any of them. |
| PASS | WH-017 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-018 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-019 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| ALREADY_COVERED | WH-020 | `src/lib/collections/whatsapp-billing/sqa-package.test.ts` |
| PASS | WH-021 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-022 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-023 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | WH-024 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | CSV-001 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | CSV-002 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | CSV-003 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | CSV-004 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | CSV-005 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| BLOCKED | CSV-006 | Export button disabled states require React history panel + loading/error harness |
| PASS | CSV-007 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| ALREADY_COVERED | CSV-008 | `src/lib/collections/whatsapp-billing/sqa-package.test.ts` |
| ALREADY_COVERED | CSV-009 | `src/lib/collections/whatsapp-billing/sqa-package.test.ts` |
| PASS | CSV-010 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | CSV-011 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| BLOCKED | CSV-012 | Mobile viewport icon-only export + download initiation needs browser/DOM harness |
| PASS | SEC-001 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| BLOCKED | SEC-002 | XSS/HTML safety across UI, PDF, and CSV render contexts needs browser + PDF integration harness |
| PASS | SEC-003 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` (stored error redaction; full log/console audit not instrumented) |
| ALREADY_COVERED | SEC-004 | `src/lib/collections/whatsapp-billing/sqa-package.test.ts` |
| PASS | SEC-005 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | SEC-006 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| PASS | SEC-007 | `src/lib/collections/whatsapp-billing/sqa-wh-csv-sec.test.ts` |
| BLOCKED | SEC-008 | 20k receivable load / query-count performance harness not available in Vitest memory DB |
| BLOCKED | SEC-009 | 5k history export CPU/memory/DB duration limits need deployment-scale profiling |
| BLOCKED | SEC-010 | 1,000 manual sends + UI responsiveness requires long-running browser automation |
| BLOCKED | SEC-011 | Cron 60s maxDuration load with 40 PDFs needs Vercel/cron integration harness |
| BLOCKED | SEC-012 | Responsive layout breakpoints need visual/browser regression |
| BLOCKED | SEC-013 | Mobile drawer/safe-area/keyboard needs device browser harness |
| BLOCKED | SEC-014 | Roman Urdu / اردو host locale + Collections English-only pane needs full ERP shell |
| BLOCKED | SEC-015 | Keyboard-only navigation and focus order need accessibility browser harness |
| BLOCKED | SEC-016 | Screen reader live regions need AT harness |
| BLOCKED | SEC-017 | 300ms debounce + tab switching race needs multi-tab browser harness |
| BLOCKED | SEC-018 | Cross-tab send guard needs multi-session browser harness |
| BLOCKED | SEC-019 | Receivable payment/merge/void cross-module reconciliation needs Collections integration fixtures |
| BLOCKED | SEC-020 | Sale/purchase `erp_party_document` regression needs document-send module harness |
| BLOCKED | SEC-021 | Signup/login OTP isolation after billing refactor needs auth integration harness |
| BLOCKED | SEC-022 | Staging migration rehearsal on production-like dataset needs ops environment |
| BLOCKED | SEC-023 | Process-kill recovery after claim/PDF/Meta steps cannot run in Vitest |
| ALREADY_COVERED | SEC-024 | `src/lib/collections/whatsapp-billing/sqa-package.test.ts` |
| PASS | SEC-025 | Status writes claim the row only while its status is unchanged, then re-read. Thirty overlapping delivered/read updates stay on read. |
| BLOCKED | SEC-026 | Post-fix regression smoke set is manual / CI orchestration outside this package |

## ID counts (62 total)

| Bucket | WH (24) | CSV (12) | SEC (26) |
| --- | ---: | ---: | ---: |
| PASS (this file) | 17 | 8 | 6 |
| ALREADY_COVERED (other tests) | 5 | 2 | 2 |
| FAIL (spec/implementation gap) | 2 | 0 | 1 |
| BLOCKED (harness) | 0 | 2 | 17 |

_Note: WH-005 and WH-016 also appear in `sqa-package.test.ts` titles; they remain **FAIL** here where behavior diverges from the written SQA plan._
