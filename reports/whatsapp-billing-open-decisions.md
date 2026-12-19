# WhatsApp Billing open decisions

## SQA plan section 6 (no behavior change in this run)

/ high-value design reviews (do not assume bugs)

These must be raised as **DECISION_REQUIRED** when the implementation cannot be reconciled with the supplied specification:

1. **Per-invoice vs per-party opt-out:** UI says “Do not message this party,” but writes `Receivable.doNotMessage`. Should one party's opt-out propagate to other receivables? Existing specification only establishes per-receivable storage. This may be a consent/compliance concern, not merely a UX issue.
2. **Exactly-once external delivery is not guaranteed by a DB unique index:** if Meta accepts a POST but the app crashes before persisting provider ID, retry can duplicate an external message. Inspect provider idempotency support and design a queued/unknown/reconciliation pathway; do not invent guarantee.
3. **Stuck queued rows:** unique cycle stops duplicate requests but can block recovery after process death. Specify a safe stale-claim lease/reaper procedure without blindly resending ambiguous requests.
4. **Automation crossing period boundary:** when 85 invoices require hourly continuation and midnight changes the cycle, determine whether unfinished prior cycle audience carries over, resets or is abandoned. Avoid unintended twice-in-one-day reminders.
5. **Run now batch size:** the hourly cron was removed, so nothing loops every due automation on a timer. One **Run now** still processes up to 40 invoices for that rule. Quantify realistic throughput if automatic runs are added again; a Hobby Vercel plan cannot use an hourly cron.
6. **Global contact fatigue:** manual, weekly and monthly rules can all independently remind the same invoice. This is explicitly allowed by distinct cycle keys, but may need an additional business-level anti-spam interval.
7. **In-flight changes:** a receivable may be paid or opted out after the final server check but before Meta accepts. Establish acceptable consistency/locking point; do not claim a technical guarantee without verifying it.
8. **Concurrent editors:** DB updates to schedules, audience and contacts may be last-write-wins; decide on optimistic version checking where loss would create wrong sends.
9. **Read-after-write webhook races:** service updating status to `sent` after a `delivered` event could regress it; ensure conditional atomic transitions.
10. **Historical provider IDs on retry:** old provider callbacks can arrive after a failed message is re-sent with a new ID; decide how to correlate attempts and prevent misclassification.
11. **Multiple invoice candidates with identical timestamp:** select deterministic tie-breaker across queue, PDF and message rendering.
12. **Successful day metric + later failed send:** specify exact “latest wins” subset for Amount reminded when one receivable has both successful and failed message rows the same day.
13. **Search over 500 collection invoice number hits:** deliberate cap may cause incomplete search/KPI results; decide whether to add pagination/alternate search instead of silent omissions.
14. **Invalid/missing reference number, invalid finance values, corrupt imported dates:** safe fallback / reject policy not fully described; avoid inventing an invoice number or arbitrary amount.
15. **CSV formula escaping:** specification protects initial `=`, `+`, `@`, `-`, but leading whitespace and control bytes may defeat naive prefix logic; test after spreadsheet import.
16. **Meta app test-recipient limits:** an unpublished app can return an ID without delivering to normal users. Mark actual delivery unverified unless verified in sandbox with permitted test numbers.
17. **Webhook app secret optionality:** signature check is conditional on secret configuration. Determine deployment policy requiring app secret in production even if service code allows absence.
18. **Ties and pagination:** sorting without a unique ID tie-breaker can duplicate/drop rows across pages when dataset changes; define stable pagination policy.
19. **Deleted automation and history:** check database deletion strategy retains messages even if rule no longer exists. Retry semantics may need archival metadata rather than dereference of deleted rule.
20. **Create rule idempotency:** duplicate click UI prevention does not guarantee exactly one rule when save succeeded but the response was lost; decide if a client idempotency token is needed.

## Case-level DECISION_REQUIRED flags

- WAB-G021
- WAB-E004
- WAB-J009
- WAB-N013
- WAB-Q006
- WAB-S017
