# WhatsApp Billing — CMP / PDF / TPL gap table

Harness: `src/lib/collections/whatsapp-billing/sqa-cmp-pdf-tpl.test.ts`  
Plan: `docs/sqa/whatsapp-billing/whatsapp_billing_sqa_test_plan.md` (CMP-001..030, PDF-001..029, TPL-001..020)

| Status | ID | Notes |
| --- | --- | --- |
| PASS | CMP-001 | `refreshBillingSelection` + composer loader copy |
| PASS | CMP-002 | Ineligible rows dropped; composer removed-count copy |
| PASS | CMP-003 | Empty selection + composer empty state copy |
| PASS | CMP-004 | Composer Try again + preview/selection guards (source) |
| PASS | CMP-005 | `refreshBillingSelection` 1,001-id cap |
| PASS | CMP-006 | `previewBillingBody` filename; no PDF render |
| PASS | CMP-007 | Composer Send disabled while `previewLoading` (source) |
| PASS | CMP-008 | Refreshed count/balance + Send N label (source) |
| PASS | CMP-009 | `contactsReady` / save-recipient copy (source) |
| PASS | CMP-010 | `sendLock` double-submit guard (source) |
| PASS | CMP-011 | Parallel `sendBillingReminder` dedupe |
| PASS | CMP-012 | `sendWhatsAppBillingOne` ignores forged `cycleKey` |
| PASS | CMP-013 | Same-day manual cycle skip |
| PASS | CMP-014 | New Karachi day cycle allows send |
| PASS | CMP-015 | Closed invoice skip after queue |
| PASS | CMP-016 | Zero balance skip after queue |
| PASS | CMP-017 | Opt-out skip after queue |
| PASS | CMP-018 | Unapproved notice name fails send |
| PASS | CMP-019 | Missing template fails send |
| PASS | CMP-020 | PDF fail + batch continues |
| PASS | CMP-021 | Mixed batch outcomes (with CMP-022) |
| PASS | CMP-022 | Sent/skipped/failed tallies in batch loop |
| PASS | CMP-023 | Navigation guard while sending (source) |
| PASS | CMP-024 | Leave-interrupt guard copy (source) |
| PASS | CMP-025 | Review failed messages footer (source) |
| PASS | CMP-026 | View delivery history footer (source) |
| PASS | CMP-027 | `onSent` clears selection via workspace (source) |
| PASS | CMP-028 | Selection window 1,000 cap (not full 1,000-send perf) |
| ALREADY_COVERED | CMP-029 | `sqa-package.test.ts` — queued lease reclaim |
| ALREADY_COVERED | CMP-030 | `sqa-package.test.ts` — timeout not retried |
| PASS | PDF-001 | Collection invoice number on send path |
| PASS | PDF-002 | Payment request when no collection invoice |
| PASS | PDF-003 | Controlled collection/PDF load failure |
| PASS | PDF-004 | PDF generation failure; no provider |
| PASS | PDF-005 | Server print path without session (source) |
| PASS | PDF-006 | Tenant-scoped `resolveBillingDocument` |
| PASS | PDF-007 | Fresh balance on send after preview |
| PASS | PDF-008 | Param/filename caps for long unicode |
| PASS | PDF-009 | Empty party → Customer; company `us`; UI Amekit Sales and Collect placeholder |
| PASS | PDF-010 | `documentPdfCompanyParam` trailing period |
| PASS | PDF-011 | Missing dates → Not available in preview |
| PASS | PDF-012 | Three billing `notice_type` strings |
| ALREADY_COVERED | PDF-013 | `document-metadata.test.ts` — filename sanitization |
| PASS | PDF-014 | Non-ASCII filename segment cap |
| PASS | PDF-015 | Decimal amounts; no NaN in preview |
| PASS | PDF-016 | Live Meta body substitution |
| PASS | PDF-017 | Fallback `WHATSAPP_PARTY_DOCUMENT_BODY` |
| PASS | PDF-018 | Single-line capped parameters |
| PASS | PDF-019 | Own account not ready; no platform fallback |
| PASS | PDF-020 | Own token/phone on real `party-send` path |
| PASS | PDF-021 | Platform credentials on send path |
| PASS | PDF-022 | `WHATSAPP_BILLING_DRY_RUN` + dedupe |
| ALREADY_COVERED | PDF-023 | `sqa-package.test.ts` — dry-run disabled in production |
| PASS | PDF-024 | Upload failure; no `/messages` post |
| PASS | PDF-025 | `sendWithBackoff` 400/800 ms retries |
| PASS | PDF-026 | Non-retryable error single attempt |
| PASS | PDF-027 | Retryable errors up to 3 attempts |
| ALREADY_COVERED | PDF-028 | `sqa-package.test.ts` — webhook before provider id |
| PASS | PDF-029 | `redactStoredError` on failed send row |
| PASS | TPL-001 | `listBillingTemplateRecords` seeds three notices |
| PASS | TPL-002 | Templates panel `aria-pressed` (source) |
| PASS | TPL-003 | Fallback body + sample invoice UI (source) |
| PASS | TPL-004 | `canSend` / `canUse` gates (source) |
| PASS | TPL-005 | `useNotice` opens composer when selection + send |
| PASS | TPL-006 | `useNotice` toast without selection (source) |
| PASS | TPL-007 | Automation-only `canUse` without composer (source) |
| BLOCKED | TPL-008 | Stale notice id fallback across sessions — UI/state only |
| BLOCKED | TPL-009 | Schema-failure recovery UI — no server seed repair in harness |
| PASS | TPL-010 | `sendWhatsAppBillingTest` permission deny |
| PASS | TPL-011 | `sendBillingTestMessage` row shape + audit |
| PASS | TPL-012 | Invalid test phone; action + service |
| PASS | TPL-013 | Test drawer sample filename (source) |
| BLOCKED | TPL-014 | Multi entry-point composer nesting — browser E2E |
| PASS | TPL-015 | Test cycle does not block manual send |
| PASS | TPL-016 | Test in `sentToday`; `amountReminded` zero |
| BLOCKED | TPL-017 | Failed test visible in drawer — UI only |
| PASS | TPL-018 | `retryBillingMessage` on failed test row |
| PASS | TPL-019 | `saveWhatsAppBillingTemplate` requires automate |
| PASS | TPL-020 | Rogue saved notice still rejected on send |

## Counts

| Bucket | Count |
| --- | ---: |
| PASS (this file) | 70 |
| ALREADY_COVERED (other files) | 5 |
| BLOCKED | 4 |
| FAIL | 0 |
| **Catalog** | **79** |
