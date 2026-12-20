# WhatsApp Billing — defect and investigation report

**Prepared:** 2026-10-24  
**Basis:** uploaded module specification (not a source-code or running-system inspection).  
**Execution:** NONE. **Confirmed implementation defects:** **0**. **Confirmed specification discrepancies:** **2**. **Unverified implementation/configuration risks for focused reproduction:** **22**. All root-cause statements below are **hypotheses** until code, DB, request traces and test results verify them.

## Triage rules

- **Confirmed specification inconsistency:** contradictory or visibly mismatched behaviors within supplied documentation. The documentation finding is proven; whether software behaves incorrectly is still unknown.
- **Unverified implementation/configuration risk:** a failure mode suggested by described design, constraints or missing safeguard. Not a filed production defect until reproduction succeeds.
- **Next status after execution:** `CONFIRMED-FAIL`, `NOT-REPRODUCED`, `BLOCKED`, or `SPEC-DECISION`. Record test ID, environment, exact source commit, SQL evidence, mock Meta calls, and remediation PR. Never use "fixed" or "resolved" without retest proof.

## Investigation queue

| Investigation ID | Severity | Class | Focus | Linked tests | Status |
| --- | --- | --- | --- | --- | --- |
| **WB-SPEC-001** | P1 | Confirmed specification inconsistency | Today summary claims delivery-today rows are included despite indexing only createdAt/sentAt | `HIS-016` | SPEC-DECISION |
| **WB-SPEC-002** | P2 | Confirmed specification UX mismatch | Blank company name displays Amekit Sales and Collect in preview but sends “us” | `PDF-009` | SPEC-DECISION |
| **WB-RISK-001** | P0 | Unverified implementation / configuration risk | Webhook accepts unsigned POST if WHATSAPP_APP_SECRET is unset | `WH-005`, `RUN-022` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-002** | P0 | Unverified scalability/data completeness risk | 20,000-open-receivable scan can silently omit real invoices | `SET-015`, `RUN-028`, `SEC-008` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-003** | P0 | Unverified state recovery risk | A stuck queued message may never be retried | `CMP-029`, `SEC-023` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-004** | P0 | Unverified external idempotency risk | Meta timeout after actual acceptance can create duplicate customer message | `CMP-030`, `PDF-027` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-005** | P0 | Unverified race risk | Receipt arrives before providerMessageId has been persisted | `PDF-028`, `WH-014` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-006** | P0 | Unverified tenant/account isolation risk | Webhook matching by providerMessageId can update records from unrelated tenants | `WH-015`, `WH-016`, `SEC-005` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-007** | P0 | Unverified scheduler exhaustion risk | Hourly cron has a 60-second runtime and inline PDF/Meta sends | `RUN-024`, `SEC-011` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-008** | P1 | Unverified deployment schedule mismatch | Vercel plan can prevent promised hourly execution | `RUN-025` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-009** | P0 | Unverified privacy/race risk | Opt-out can race send after eligibility validation | `SEC-004`, `CON-008` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-010** | P1 | Unverified search completeness risk | Collection invoice search stops at 500 hits | `URL-007` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-011** | P1 | Unverified template initialization risk | Partially seeded tenant cannot self-heal to three notices | `SET-007`, `TPL-009` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-012** | P1 | Unverified UX/data discrepancy | Success status can retain stale failure error on webhook transition | `WH-020`, `WH-013` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-013** | P0 | Unverified configuration risk | DRY_RUN marks messages sent without contacting Meta | `PDF-023` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-014** | P1 | Unverified audit consistency risk | DB audit failure after provider success may misrepresent send outcome | `SEC-024` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-015** | P1 | Unverified schedule concurrency risk | Editing schedule while a run completes may overwrite nextRunAt | `RUN-027`, `AUT-020` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-016** | P1 | Unverified metadata fidelity risk | Previewed and actually attached invoice differ when data changes mid-send | `QUE-010`, `PDF-007`, `CMP-014` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-017** | P1 | Unverified CSV injection bypass risk | CSV formulas may bypass leading-character protection with whitespace/control prefixes | `CSV-009`, `CSV-008` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-018** | P1 | Unverified rule lifecycle edge case | Retrying an automation message after its rule was deleted may lose provenance | `AUT-032`, `HIS-023` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-019** | P1 | Unverified history metric semantics | Failed today and delivered today activity can be invisible when timestamps are old | `HIS-014`, `HIS-016` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-020** | P1 | Unverified privacy/correctness policy | Separate manual and automation cycles permit same-day repeated reminders | `RUN-011`, `RUN-012` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-021** | P1 | Unverified selection window stale snapshot risk | Off-page selected invoice data can be outdated until composer re-read | `SEL-006`, `SEL-007` | NOT REPRODUCED / NOT TESTED |
| **WB-RISK-022** | P0 | Unverified XSS/PDF safety risk | Raw invoice metadata may be interpolated into server-rendered HTML/PDF | `PDF-013`, `SEC-002` | NOT REPRODUCED / NOT TESTED |

## Reproduction, suspected cause and remediation details

### WB-SPEC-001 — Today summary claims delivery-today rows are included despite indexing only createdAt/sentAt

- **Priority/class:** P1 / Confirmed specification inconsistency
- **Source evidence:** §10.1 says the loader unions created today with sent today **and** asserts that a row created yesterday but delivered today is included. If both createdAt and sentAt are yesterday, a delivery today does not meet either union arm.
- **Controlled reproduction:** Seed createdAt=2026-10-22, sentAt=2026-10-22, deliveredAt=2026-10-24, status=delivered; freeze Karachi time 2026-10-24; inspect Today summary and underlying query.
- **Root cause / mechanism to verify:** The specified filter is inconsistent with the claimed delivered-today result. Implementation has NOT been inspected; this is a confirmed contradiction in the written specification, not a confirmed runtime defect.
- **Recommended fix after verification:** Decide product meaning: (a) activity today (union createdAt/sentAt/deliveredAt/readAt, dedupe row), or (b) messages initiated today (createdAt/sentAt only). Implement one policy, update copy and test each boundary.
- **Test cases:** `HIS-016`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-SPEC-002 — Blank company name displays Amekit Sales and Collect in preview but sends “us”

- **Priority/class:** P2 / Confirmed specification UX mismatch
- **Source evidence:** §6.2 and §7 specify preview fallback Amekit Sales and Collect; §6.5 specifies actual company_name parameter fallback “us”.
- **Controlled reproduction:** Configure company name blank; preview a reminder; send with mocked Meta and compare actual template parameter to chat bubble.
- **Root cause / mechanism to verify:** Presentation and send fallback rules differ by specification. Whether that discrepancy is intentional must be confirmed with product owner.
- **Recommended fix after verification:** Use the same fallback in actual filled preview and send, or clearly label the sample as illustrative; add exact equality assertion.
- **Test cases:** `PDF-009`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-001 — Webhook accepts unsigned POST if WHATSAPP_APP_SECRET is unset

- **Priority/class:** P0 / Unverified implementation / configuration risk
- **Source evidence:** §11 explicitly documents bypassing signature validation when secret is unset.
- **Controlled reproduction:** Unset the secret in isolated environment and POST an unsigned fake delivery/read status for a known providerMessageId.
- **Root cause / mechanism to verify:** Optional HMAC configuration makes authenticated provider events dependent on deployment configuration; any caller may spoof statuses if exposed.
- **Recommended fix after verification:** Fail closed in deployed environments; require a nonempty secret, enforce HMAC always (except explicit tightly isolated test mode), monitor missing-secret deployments.
- **Test cases:** `WH-005`, `RUN-022`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-002 — 20,000-open-receivable scan can silently omit real invoices

- **Priority/class:** P0 / Unverified scalability/data completeness risk
- **Source evidence:** §4 says listBillingWorkspace loads open Receivable rows paged up to 20,000, then filters/sorts. The document does not guarantee a truncated-results warning.
- **Controlled reproduction:** Seed 20,001+ open rows, including uniquely filterable record beyond first 20,000; compare queue totals, search, selection, automation to full DB truth.
- **Root cause / mechanism to verify:** Fixed pre-filter page cap means later records may never enter the candidate pool; downstream matching KPIs and audiences can be incorrect.
- **Recommended fix after verification:** Push filters and stable cursor pagination into DB, compute counts/aggregate with SQL, explicitly surface any query limit and cover >20k fixture.
- **Test cases:** `SET-015`, `RUN-028`, `SEC-008`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-003 — A stuck queued message may never be retried

- **Priority/class:** P0 / Unverified state recovery risk
- **Source evidence:** §6.4 dedupe skips queued and retry accepts only failed (§10.5); no queued lease/reaper is documented.
- **Controlled reproduction:** Kill process after insert queued, before PDF/upload; retry manually and next-day same-cycle send.
- **Root cause / mechanism to verify:** Unbounded queued status can block dedupe and excluded from failed-only retry; batch interrupted or deployment killed.
- **Recommended fix after verification:** Add lease/heartbeat/attempt marker and abandoned-claim reconciler; distinguish safe-to-retry pre-submit from ambiguous post-submit; idempotency key where available.
- **Test cases:** `CMP-029`, `SEC-023`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-004 — Meta timeout after actual acceptance can create duplicate customer message

- **Priority/class:** P0 / Unverified external idempotency risk
- **Source evidence:** §6.4 retries network throws/missing id up to 3; local unique cycle index guards DB rows but not an external re-POST after uncertain acceptance.
- **Controlled reproduction:** Mock Meta to accept a send and time out before returning id, then permit retry/backoff and inspect outgoing messages.
- **Root cause / mechanism to verify:** At-least-once API call on ambiguous acceptance may produce multiple provider messages for a single local row.
- **Recommended fix after verification:** Use provider-supported idempotency if available; otherwise separate UNKNOWN outcome, reconcile against provider callbacks, and delay human-reviewed retry. Never equate timeout with definitely failed.
- **Test cases:** `CMP-030`, `PDF-027`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-005 — Receipt arrives before providerMessageId has been persisted

- **Priority/class:** P0 / Unverified race risk
- **Source evidence:** §6.4 shows Meta acceptance then DB finalize; §11 resolves webhook by providerMessageId.
- **Controlled reproduction:** After Meta returns message id, synchronously deliver signed status webhook before DB success update; inspect final status and receipt timestamps.
- **Root cause / mechanism to verify:** Provider ID absent during webhook lookup means receipt may be discarded with no replay mechanism documented.
- **Recommended fix after verification:** Persist ID as soon as obtained, use retry queue for unmatched receipts, and ensure finalize/webhook concurrent updates are monotonic.
- **Test cases:** `PDF-028`, `WH-014`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-006 — Webhook matching by providerMessageId can update records from unrelated tenants

- **Priority/class:** P0 / Unverified tenant/account isolation risk
- **Source evidence:** §11 says up to five matching rows updated by providerMessageId; no WABA/account source binding is described.
- **Controlled reproduction:** Seed messages in two tenants with same providerMessageId under different own WABA contexts; send one signed status event.
- **Root cause / mechanism to verify:** Provider ID search without tenant/account binding may update cross-tenant status; five-row limit is not proof of uniqueness.
- **Recommended fix after verification:** Associate originating phone_number_id/WABA and tenant with provider message identity; enforce uniqueness where provider guarantees and reject ambiguous matches.
- **Test cases:** `WH-015`, `WH-016`, `SEC-005`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-007 — Hourly cron has a 60-second runtime and inline PDF/Meta sends

- **Priority/class:** P0 / Unverified scheduler exhaustion risk
- **Source evidence:** §9.6 maxDuration=60s, §9.5 up to 40 invoices per rule, each with 250ms gap and potentially 3 Meta retries plus PDF generation.
- **Controlled reproduction:** Run due rule with 40 slow PDF/Meta fixtures and 3 simultaneous rules; interrupt at runtime deadline and inspect continuation.
- **Root cause / mechanism to verify:** Synchronous cron can time out with partial batch and inconsistent nextRunAt; multiple due rules amplify duration.
- **Recommended fix after verification:** Move work to durable bounded queue or shorten per invocation/claim budget; commit cursor/lease after each row; add timeout alarms and worker continuation.
- **Test cases:** `RUN-024`, `SEC-011`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-008 — Vercel plan can prevent promised hourly execution

- **Priority/class:** P1 / Unverified deployment schedule mismatch
- **Source evidence:** §9.6 expressly notes Vercel Hobby may invoke cron only daily while UI says rules checked hourly.
- **Controlled reproduction:** Inspect actual deployment plan, vercel.json validation, cron invocation logs over >=24h; compare trigger frequency.
- **Root cause / mechanism to verify:** Configured cron expression does not guarantee platform execution cadence.
- **Recommended fix after verification:** Require hourly-supported deployment or external scheduler; make UI expectation match operational reality; alert on missed ticks.
- **Test cases:** `RUN-025`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-009 — Opt-out can race send after eligibility validation

- **Priority/class:** P0 / Unverified privacy/race risk
- **Source evidence:** §6.4 validates before document build/provider request, while contacts can change independently (§5.7).
- **Controlled reproduction:** Pause send between eligibility check and Meta POST; commit doNotMessage=true in second session; continue send and inspect provider request.
- **Root cause / mechanism to verify:** Check-then-act interval may permit contact after a user revoked messaging consent.
- **Recommended fix after verification:** Recheck opt-out/recipient immediately pre-submit with safe transactional or guarded-outbox policy; define cancellation semantics for in-flight requests.
- **Test cases:** `SEC-004`, `CON-008`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-010 — Collection invoice search stops at 500 hits

- **Priority/class:** P1 / Unverified search completeness risk
- **Source evidence:** §4 caps non-void collection-invoice hits at 500; filter/sort uses displayed invoice.
- **Controlled reproduction:** Seed >500 eligible invoices sharing search substring, ensure desired invoice is outside returned query cap.
- **Root cause / mechanism to verify:** A candidate never returned from capped pre-search may be silently absent despite matching query.
- **Recommended fix after verification:** Search directly with indexed join/exists or paginate matches; show explicit partial-results notice if unavoidable.
- **Test cases:** `URL-007`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-011 — Partially seeded tenant cannot self-heal to three notices

- **Priority/class:** P1 / Unverified template initialization risk
- **Source evidence:** §7 seeds default notices only when tenant has zero templates.
- **Controlled reproduction:** Seed one valid notice and remove two others; load Templates/Automation editor/Composer.
- **Root cause / mechanism to verify:** Zero-only init bypasses incomplete tenant state, leaving missing choices indefinitely after partial failure/migration.
- **Recommended fix after verification:** Idempotent upsert/repair by notice type (while preserving custom/default flags) and validate correct three-notice invariant.
- **Test cases:** `SET-007`, `TPL-009`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-012 — Success status can retain stale failure error on webhook transition

- **Priority/class:** P1 / Unverified UX/data discrepancy
- **Source evidence:** §11 states non-failure webhook update leaves existing error text in place, even when status moves forward.
- **Controlled reproduction:** Seed failed message with error then POST valid delivered event; inspect history pills, details and error text.
- **Root cause / mechanism to verify:** Status transition may show Delivered with a failure error; finalized sends clear errors but not every path may finalize.
- **Recommended fix after verification:** Clear prior transient error when status becomes sent/delivered/read or separate lastFailure from currentStatusError, retaining forensic history elsewhere.
- **Test cases:** `WH-020`, `WH-013`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-013 — DRY_RUN marks messages sent without contacting Meta

- **Priority/class:** P0 / Unverified configuration risk
- **Source evidence:** §6.5 documents WHATSAPP_BILLING_DRY_RUN=true creates dryrun_ id and writes sent/audit.
- **Controlled reproduction:** Enable dry run in staging to verify then inspect production deployment flags/alarms.
- **Root cause / mechanism to verify:** An accidental production flag produces misleading sent reports and dedupes legitimate sends.
- **Recommended fix after verification:** Disallow dry run in production with startup validation and prominent environment banner; never mark provider-delivered/successful in production.
- **Test cases:** `PDF-023`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-014 — DB audit failure after provider success may misrepresent send outcome

- **Priority/class:** P1 / Unverified audit consistency risk
- **Source evidence:** §6.4 sends via Meta, updates message, then writes audit row; exception-handling behavior is unspecified.
- **Controlled reproduction:** Inject AuditEvent write failure after mock Meta accepted and message update committed.
- **Root cause / mechanism to verify:** An exception outside message status transaction can make caller report failure while external message already succeeded.
- **Recommended fix after verification:** Protect successful send result from downstream audit failure; use durable transaction/outbox or separate retryable audit event recording.
- **Test cases:** `SEC-024`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-015 — Editing schedule while a run completes may overwrite nextRunAt

- **Priority/class:** P1 / Unverified schedule concurrency risk
- **Source evidence:** §9.2 preserves nextRunAt for non-schedule edits and §9.5 updates it at run completion.
- **Controlled reproduction:** Start slow batch; concurrently change weekly to monthly and save; let old run finalize.
- **Root cause / mechanism to verify:** Unconditional finalizer may overwrite a freshly recomputed nextRunAt from edit.
- **Recommended fix after verification:** Use versioned compare-and-swap/version counter on rule schedule and on completion; only update unchanged versions.
- **Test cases:** `RUN-027`, `AUT-020`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-016 — Previewed and actually attached invoice differ when data changes mid-send

- **Priority/class:** P1 / Unverified metadata fidelity risk
- **Source evidence:** §6.2 preview and §6.4 send use separate reads; by design server trusts fresh state.
- **Controlled reproduction:** Open preview; modify invoice amount, void latest invoice, change receivable reference; send and compare customer PDF to preview.
- **Root cause / mechanism to verify:** A fresh guard is necessary but preview can mislead the operator, especially for Final notice and document selection.
- **Recommended fix after verification:** On send, disclose that preview is first recipient snapshot; show final per-send document hash/metadata or require reconfirmation for material changes.
- **Test cases:** `QUE-010`, `PDF-007`, `CMP-014`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-017 — CSV formulas may bypass leading-character protection with whitespace/control prefixes

- **Priority/class:** P1 / Unverified CSV injection bypass risk
- **Source evidence:** §10.6 escapes cells starting =,+,@,-; does not say it normalizes leading whitespace or Unicode control characters.
- **Controlled reproduction:** Inject party/error values with tab/space followed by =HYPERLINK(...) or @SUM(1,1); export and open in spreadsheet.
- **Root cause / mechanism to verify:** Guarding first byte only may fail if an importer trims leading whitespace before formula evaluation.
- **Recommended fix after verification:** Normalize dangerous control/whitespace prefixes and prefix spreadsheet-safe apostrophe for any formula-like cell; test with multiple spreadsheet parsers.
- **Test cases:** `CSV-009`, `CSV-008`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-018 — Retrying an automation message after its rule was deleted may lose provenance

- **Priority/class:** P1 / Unverified rule lifecycle edge case
- **Source evidence:** §9.4 preserves history after rule deletion; §10.5 retries with original trigger and cycle; §10.4 labels retried auto as Automation · Rule.
- **Controlled reproduction:** Create rule, fail send, delete rule, retry the historical failed message.
- **Root cause / mechanism to verify:** If retry resolver requires live automation row/template relation, preserved history cannot be retried or loses original actor/context.
- **Recommended fix after verification:** Keep immutable send metadata in message row and permit authorized retry independent of deleted rule, if product policy allows; otherwise show explicit reason.
- **Test cases:** `AUT-032`, `HIS-023`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-019 — Failed today and delivered today activity can be invisible when timestamps are old

- **Priority/class:** P1 / Unverified history metric semantics
- **Source evidence:** §10.1 uses sentAt or createdAt for Today, while §11 adds deliveredAt/readAt and failure webhook changes status.
- **Controlled reproduction:** Send yesterday, receive read/failure today, inspect Today Sent/Read/Failed counts.
- **Root cause / mechanism to verify:** Current metric may represent only today-created/sent messages rather than delivery events today; users could infer a wrong operational picture.
- **Recommended fix after verification:** Choose and label Today metric semantics; if event activity intended, filter per-status timestamps and dedupe across union queries.
- **Test cases:** `HIS-014`, `HIS-016`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-020 — Separate manual and automation cycles permit same-day repeated reminders

- **Priority/class:** P1 / Unverified privacy/correctness policy
- **Source evidence:** §9.5 explicitly says manual and automation cycle keys are independent; two rules also have independent rule ids.
- **Controlled reproduction:** Send manual reminder and trigger two auto rules for same receivable on same Karachi day.
- **Root cause / mechanism to verify:** Behavior is documented, not automatically a defect; user could receive multiple reminders/day if no higher-level frequency cap/consent throttling.
- **Recommended fix after verification:** Product owner decides whether intended; if not, add tenant/recipient send-rate policy layered on top of cycle-specific idempotency.
- **Test cases:** `RUN-011`, `RUN-012`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-021 — Off-page selected invoice data can be outdated until composer re-read

- **Priority/class:** P1 / Unverified selection window stale snapshot risk
- **Source evidence:** §5.3 says off-page selection retains snapshots until compose re-reads.
- **Controlled reproduction:** Select rows on three pages; update paid/phone of page 1 from another session; check selection strip then compose.
- **Root cause / mechanism to verify:** High-level selection aggregate may display stale balance temporarily; actual send guard is current.
- **Recommended fix after verification:** Refresh selection summary from DB after background changes or label estimates until revalidation; always recompute before committing.
- **Test cases:** `SEL-006`, `SEL-007`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

### WB-RISK-022 — Raw invoice metadata may be interpolated into server-rendered HTML/PDF

- **Priority/class:** P0 / Unverified XSS/PDF safety risk
- **Source evidence:** §6.6 generates Payment request HTML via Chromium; party and invoice names may be controlled outside WhatsApp page.
- **Controlled reproduction:** Insert party text containing HTML tags, external-resource URLs and script-like content; generate PDF in isolated Chromium and monitor network.
- **Root cause / mechanism to verify:** HTML interpolation without escaping or disabled browser network may execute active markup or leak internal services.
- **Recommended fix after verification:** HTML-escape all interpolated values, render in isolated Chromium with network restrictions, sanitize resource URLs.
- **Test cases:** `PDF-013`, `SEC-002`
- **Execution result:** NOT RUN. **Code locus:** determine by tracing `src/lib/collections/whatsapp-billing/service.ts`, related source-map file in §15, and API actions as appropriate.
- **Status / owner / fix commit / retest evidence:** Unassigned / — / — / —.

## Template for new confirmed bugs

```
Bug ID: WB-BUG-###
Title:
Severity / reproducibility:
Environment / git commit / date:
Tenant and test actor (non-identifying test ids):
Related test IDs:
Preconditions / fixture rows:
Steps to reproduce:
Expected:
Actual:
DB before/after evidence:
Provider call count + redacted request/response:
Audit / cron / webhook trace:
Exact root cause (verified file, function, lines):
Patch / fix commit:
New regression test and result:
Final status:
```

**Do not report hypothetical issues as discovered production bugs.** Inspect, reproduce, implement and retest before escalating to actual release defects.
