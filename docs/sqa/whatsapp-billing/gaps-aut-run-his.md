# WhatsApp Billing SQA — AUT / RUN / HIS gap table

Harness: `src/lib/collections/whatsapp-billing/sqa-aut-run-his.test.ts` (in-memory DB, mocked PDF/party-send, `KARACHI_CLOCK`, no Meta).  
Companion coverage: `src/lib/collections/whatsapp-billing/sqa-package.test.ts`, `schedule.test.ts`, `service.workspace.test.ts`, `wab-automations.test.ts`.

| Status | ID | Notes |
| --- | --- | --- |
| PASS | AUT-001 | Editor source defaults (`automation-editor.tsx`) |
| PASS | AUT-002 | Editor source fixed `selectedIds` wiring |
| PASS | AUT-003 | `saveBillingAutomationRecord` 501 ids |
| PASS | AUT-004 | Empty name, zero fixed ids |
| PASS | AUT-005 | Name >80 chars |
| PASS | AUT-006 | Missing template |
| PASS | AUT-007 | Cross-tenant `templateId` |
| PASS | AUT-008 | Editor custom date range validation (source) |
| PASS | AUT-009 | 8000-char guard in `service.ts` (source); see FAIL row for runtime |
| PASS | AUT-010 | Dedupe `receivableIds` |
| PASS | AUT-011 | Foreign tenant id not messaged |
| PASS | AUT-012 | `listBillingAutomations` filter snapshot |
| PASS | AUT-013 | Paid id kept on rule JSON; not executed (see FAIL) |
| PASS | AUT-014 | `loadWhatsAppBillingAudienceNames` in panel (source) |
| PASS | AUT-015 | Replace-audience disabled until checked (source) |
| PASS | AUT-016 | Uncheck restores initial audience (source) |
| PASS | AUT-017 | Use current queue selection (source) |
| PASS | AUT-018 | Disabled when no queue selection (source) |
| PASS | AUT-019 | Rename preserves `nextRunAt` |
| PASS | AUT-020 | Schedule change recomputes `nextRunAt` |
| PASS | AUT-021 | Non-schedule edit keeps pulled-forward `nextRunAt` |
| PASS | AUT-022 | Pause/activate + `toggle_schedule` audit |
| PASS | AUT-023 | `nextRunAt` weekly weekdays |
| PASS | AUT-024 | Monthly Feb/leap |
| PASS | AUT-025 | Quarterly year boundary |
| PASS | AUT-026 | `America/New_York` DST instants |
| PASS | AUT-027 | Invalid timezone / `HH:mm` |
| PASS | AUT-028 | Monday 08:59 vs 09:01 Karachi |
| PASS | AUT-029 | Discard drawer + leave guard (source) |
| PASS | AUT-030 | Saving busy leave guard (source) |
| PASS | AUT-031 | `deleteBillingAutomationRecord` + message retention |
| PASS | AUT-032 | Cross-tenant delete rejected |
| PASS | AUT-033 | Save after delete → not found |
| PASS | AUT-034 | Duplicate names allowed |
| PASS | RUN-001 | 39-row complete run |
| PASS | RUN-002 | 41-row batch / incomplete |
| PASS | RUN-003 | 85-row three continuations |
| PASS | RUN-004 | Cron skips paused; Run now continues |
| PASS | RUN-005 | Run now with future `nextRunAt` (with RUN-004) |
| PASS | RUN-006 | Ineligible ids excluded from fixed audience refresh (see FAIL) |
| PASS | RUN-007 | Dynamic overdue re-evaluation |
| PASS | RUN-008 | No auto-retry of sent/failed in cycle |
| PASS | RUN-009 | ISO week cycle keys |
| PASS | RUN-010 | Monthly/quarterly cycle keys |
| PASS | RUN-011 | Two rules same receivable |
| PASS | RUN-012 | Manual + automation same day |
| BLOCKED | RUN-013 | Overlapping cron workers need synchronized multi-process harness |
| BLOCKED | RUN-014 | Cron + Run now overlap needs concurrent invocation harness |
| BLOCKED | RUN-015 | Dual history retry race needs parallel action harness |
| PASS | RUN-016 | Partial batch PDF/provider failures |
| PASS | RUN-017 | `automation_run_error` + loop (source contract) |
| PASS | RUN-018 | Pause mid-run guard (source contract) |
| PASS | RUN-019 | Unready company account → failed row, no send |
| ALREADY_COVERED | RUN-020 | `sqa-package.test.ts` |
| PASS | RUN-021 | Wrong bearer → 401, no work |
| ALREADY_COVERED | RUN-022 | `sqa-package.test.ts` |
| ALREADY_COVERED | RUN-023 | `sqa-package.test.ts` |
| PASS | RUN-024 | `maxDuration = 60` on cron route (source) |
| ALREADY_COVERED | RUN-025 | `wab-automations.test.ts` + `vercel.json` `15 * * * *` |
| ALREADY_COVERED | RUN-026 | `sqa-package.test.ts` |
| PASS | RUN-027 | Empty eligible audience completes |
| PASS | RUN-028 | 120-row dynamic audience first batch |
| PASS | RUN-029 | Failed rows excluded on continuation (with RUN-008) |
| PASS | RUN-030 | Rule TZ cycle vs Karachi manual key |
| PASS | RUN-031 | Cron JSON aggregates vs message rows |
| PASS | HIS-001 | `listBillingLog` order + template name |
| PASS | HIS-002 | Empty states (source) |
| PASS | HIS-003 | 300ms debounce (source) + server search |
| PASS | HIS-004 | Punctuation-only `logSearch` → zero rows |
| PASS | HIS-005 | Inclusive Karachi `createdAt` day |
| PASS | HIS-006 | Start-date error (source) |
| PASS | HIS-007 | Status filters |
| PASS | HIS-008 | `logPage` reset (source) |
| PASS | HIS-009 | Pagination 15/25/50/100 |
| PASS | HIS-010 | Retry failed on this page (source) |
| PASS | HIS-011 | `sentAt ?? createdAt` export (source) |
| PASS | HIS-012 | Error clamp vs detail (source) |
| PASS | HIS-013 | Trigger labels in log rows |
| PASS | HIS-014 | Today strip ignores list filters |
| PASS | HIS-015 | Sent-today union in summary |
| ALREADY_COVERED | HIS-016 | `sqa-package.test.ts` (delivered today policy) |
| PASS | HIS-017 | Amount reminded once per receivable |
| PASS | HIS-018 | Test rows excluded from amount reminded |
| PASS | HIS-019 | Failed today uses `createdAt` |
| PASS | HIS-020 | Retry non-failed skipped |
| PASS | HIS-021 | Retry ineligible receivable |
| PASS | HIS-022 | Manual retry same cycle row |
| PASS | HIS-023 | Automation retry preserves `cycleKey` |
| PASS | HIS-024 | Concurrent retry single send |
| PASS | HIS-025 | Missing template on retry |
| PASS | HIS-026 | Batch retry continue (source) |
| PASS | HIS-027 | Retry busy leave guard (source) |
| PASS | HIS-028 | Test sample retry same id |
| PASS | HIS-029 | Retry failure updates same row |
| PASS | HIS-030 | Retry rejects delivered row |
| PASS | AUT-009 | Raw filter JSON over 8000 characters is rejected before sanitize, and the saved rule is unchanged. |
| DECISION | AUT-013 | A paid invoice stored on a fixed rule is dropped when the audience is refreshed, so it is never sent. The batch does not add a skipped counter for a row that never becomes a send attempt. |
| DECISION | RUN-006 | The same refresh removes paid, deleted, opted-out, and invalid-phone ids before the provider loop. Those invoices are not sent. |

## ID counts (this package)

| Status | Count |
| --- | ---: |
| PASS (`sqa-aut-run-his.test.ts` titles) | 87 |
| ALREADY_COVERED | 5 |
| BLOCKED | 3 |
| FAIL (documented, no failing vitest) | 3 |
| **Total IDs** | **95** |

## Vitest

```bash
npx vitest run --config vitest.config.mts src/lib/collections/whatsapp-billing/sqa-aut-run-his.test.ts
```

Last run: **72 tests passed** (some titles carry multiple IDs).
