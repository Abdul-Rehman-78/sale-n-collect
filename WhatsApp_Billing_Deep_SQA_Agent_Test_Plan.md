# WhatsApp Billing — Deep SQA, Edge-Case & AI-Agent Regression Plan

> **Module:** Collections → WhatsApp Billing (`/collections/whatsapp`)  
> **Source of truth for expected product behavior:** the supplied *WhatsApp Billing — use cases, user flows, UI, and data flow*, sections 1–15.  
> **Purpose:** executable functional, logic, integration, security, data-integrity, concurrency, UX, resilience, and regression checks for an AI QA agent that can inspect the repository and database.  
> **Document status:** a TEST SPECIFICATION, **not** a claim that code was executed or bugs were found.  
> **Version:** 1.0 — 23 October 2026.

## 0. Mission and operating rules for the AI SQA agent

**Mission:** Inspect actual code and schema; implement an isolated, repeatable test harness; execute the scenarios below against the real logic and UI; identify discrepancies; fix verified bugs; and rerun targeted and full regression tests. Treat each check as independently reportable.

### Mandatory guardrails — before the first test

1. **Do not send WhatsApp messages to real customers.** Use a sandbox / allowlisted Meta test recipient and intercepted HTTP transport. For automated smoke tests, prefer a mock Meta API that records request bodies, attachment content, HTTP status, and retry count. Explicitly test `WHATSAPP_BILLING_DRY_RUN=true` separately because it skips Meta and cannot prove payload correctness.
2. **Do not modify the production database or use production credentials.** Provision a disposable test DB or isolated tenant(s), use synthetic receivables, and snapshot seed state. If only a production DB connection exists, stop all writes, sends, webhooks, deletes, migrations, and schedulers; report `BLOCKED — no safe test environment` instead of proceeding.
3. Never leak real customer phone numbers, invoices, PDF contents, provider tokens, `CRON_SECRET`, webhook verify tokens, session cookies, or app secrets to test reports, screenshots, traces, commit logs, or AI prompt output. Use redacted samples.
4. The agent may inspect code/database with the provided access, but a passing UI check never substitutes for server-action authorization and DB integrity assertions. Mock only external boundaries when needed; exercise real permission checks, domain service and transactional behavior.
5. Create **at least two tenants** and distinct actors for role/tenant isolation, and make all temporary customer names and numbers obviously synthetic. All simulated phone numbers must route only through the mocked transport or verified safe test-recipient configuration.
6. Disable or intercept the actual hourly cron during tests; call the route or service explicitly under a controlled clock. Never let test rules trigger real sends.
7. Record pre-test baselines and post-test diffs for `Receivable`, `CollectionInvoice`, `WhatsAppBillingTemplate`, `WhatsAppBillingAutomation`, `WhatsAppBillingMessage`, and audit logs. Reset fixtures after every case/suite; test reruns must be deterministic.
8. When spec and code disagree, mark **FAIL against specification** and capture evidence; do not silently reinterpret this document or alter business rules. Where the source specification is silent or internally ambiguous, mark **PRODUCT DECISION REQUIRED** and propose a safe expected behavior rather than claiming a defect.
9. Fix only reproducible bugs, with the smallest safe code change, a regression test and re-run evidence. **Do not** alter real Meta templates, production WABA settings, tenant permissions, financial records, or live jobs to make tests pass.
10. Prioritize correctness of payment amounts, opt-out, cross-tenant access, duplicate-message prevention, cron concurrency, and webhook authentication over visual polish. Record every suspected or confirmed external side effect.

### Agent execution sequence

1. **Discovery:** verify project tree and package commands; inspect source paths in §15 of the supplied source, ORM schema/migrations/indexes, permission catalog, Meta provider implementation, server actions, HTTP route handlers, tests, fixtures, and deployment config. Create a source-to-test traceability map; flag renamed/missing files.
2. **Environment:** identify test/development mode; build synthetic tenant fixtures, user sessions, clocks, fake Meta API, fake PDF generator (plus one real PDF smoke path), failure injection hooks, and DB cleanup. Verify external transport isolation before any send test.
3. **Baseline:** run existing lint, typecheck, unit/integration/e2e tests; preserve failures separately from regressions. Capture schema version and environment flags (redacted).
4. **Execution:** run P0 tests first (including adversarial direct server calls and concurrency), then P1 and P2. Each case must have evidence: fixture ID, action, network/API result, UI assertion where relevant, SQL/ORM state diff, and log/audit evidence. Mark `PASS`, `FAIL`, `BLOCKED`, or `DECISION_REQUIRED`.
5. **Fix cycle:** reproduce each failure; determine root cause in code/DB/contract/async race; add a regression test; implement a minimal patch; re-run it and dependent suites. Do not change test expectations merely to match buggy code.
6. **Final gate:** provide a per-case report, severity-ranked defect list, fix list with file/line references, residual risks, schema changes, migration/rollback instructions where relevant, and release recommendation. Any untested production-only behavior must be clearly disclosed.

### Priority and result vocabulary

- **P0 / Critical:** tenant data exposure; unauthorized action; wrong financial amount or document; sending to opted-out/wrong recipient; real duplicate customer messages; untrusted webhook; irreversible record corruption; secret exposure.
- **P1 / High:** broken core flow; wrong cycle/scheduling; stale eligibility; skipped 40-row continuation; retry loss; misleading delivered/read status; partial failure without recovery.
- **P2 / Medium:** filter, count, pagination, CSV, usability, accessibility, and secondary logic errors.
- **P3 / Low:** copy/polish where no functional impact.
- **PASS:** required checks and DB assertions passed; **FAIL:** reproducible mismatch; **BLOCKED:** cannot safely run / dependency missing; **DECISION_REQUIRED:** behavior not settled by source spec.

### Evidence required with each test

`test_id`, priority, code revision, fixture key, actor/tenant, clock+timezone, setup SQL or seed function, UI/API request, mocked outbound requests, expected vs actual, DB before/after diff, relevant redacted logs, screenshot/trace if UI, result, defect link, retest result. Use UTC for stored timestamps and also show relevant `Asia/Karachi` local date/time.

## 1. Specification invariants: enforce in every suite

| Invariant | Authoritative rule / source | Oracle |
|---|---|---|
| Tenant isolation | Every action/query scoped to authenticated `tenantId` (§2, §12) | No cross-tenant read/write, even with forged IDs |
| Permission layering | `collections.receivables.view` + `collections.whatsapp.view`; send/automate on appropriate actions (§2) | Both UI and direct server action enforce rights |
| Single receivable source | Queue is live `Receivable` rows, not duplicated invoice table (§1, §4) | Changes to underlying receivables reflected on reload |
| Open eligibility | Not deleted, not `paid`/`written_off`, balance > 0.005 (§4) | Boundary test at 0.005 |
| Contact eligibility | `billingPhone` parses to mobile E.164, `doNotMessage=false`, balance > 0.005 (§4) | Unselectable stays visible; no send possible |
| PDF resolver | Newest non-void, non-merged `CollectionInvoice`; otherwise Payment request (§1, §4, §6) | Correct type, number, party, dates, amounts, attachment |
| Notice body | Approved Meta `erp_party_document`; notice varies via `notice_type` only (§1, §7) | Never send legacy notice-specific bodies |
| Manual cycle | `manual:YYYY-MM-DD` by Karachi calendar day (§6) | Max one accepted/in-flight reminder per receivable/day; failed retryable |
| Automation cycle | Week/month/quarter in each rule's timezone, independent of manual (§9) | 1 attempt/rule/receivable/cycle; auto failures excluded from subsequent batches |
| Side effect safety | Server revalidates on every send and retry (§6, §10) | Preview/stale UI data cannot authorize a send |
| Uniqueness | Unique `(tenantId, receivableId, cycleKey)` (§6, §12) | Racing sends do not yield duplicate message rows or outbound sends |
| Retry semantics | Retry only `failed`, updating same message record (§10) | Same cycle key, original trigger/template, live recipient and balance |
| Webhook status | Valid signature when secret set; monotonic statuses (§11) | Duplicates/out-of-order do not regress state |
| Scheduled throughput | No Vercel cron. **Run now** sends at most 40 new invoices per rule run (§9) | Another Run now continues the rest; no prior attempt resent |
| Export | Filters preserved, max 5,000; CSV spreadsheet injection mitigated (§10) | Accurate filtered rows, safe, UTF-8 BOM |

## 2. Test fixture design (all synthetic)

Prepare two tenants `T-A` and `T-B`, each with distinct IDs, templates, connected-account health, session actors and receivables. Build tenant A actors `U-VIEW`, `U-SEND`, `U-AUTO`, `U-FULL`, `U-NONE`, `U-SUPERADMIN-IN-A`; include an unauthenticated actor and a cross-tenant actor `U-B`. Toggle module grants and each permission key independently. Include `U-SEND-NO-RECEIVABLE-VIEW` and `U-AUTO-NO-RECEIVABLE-VIEW` to prove composite gates.

| Fixture | Required synthetic state / variations |
|---|---|
| `R-OPEN` | Open receivable, PKR 150,000 total, 50,000 paid, 100,000 due, valid `+92` mobile, due yesterday in Karachi |
| `R-SAUDI` | Open, valid Saudi E.164 `+966` mobile; ensure parser accepts Saudi local format as specified |
| `R-UNPAID` | Open with `amountPaid=0`, due today, no collection invoice |
| `R-PAID` | `paid` but positive residual; excluded regardless of arithmetic |
| `R-WRITEOFF` | `written_off` with positive residual; excluded |
| `R-DELETED` | `deletedAt` populated; excluded |
| `R-ZERO / R-EPS / R-POS` | Balance exactly `0`, exactly `0.005`, and just above `0.005` using DB's actual numeric type |
| `R-NEG` | Paid greater than total; closed from queue; log any upstream data anomaly without assuming page may rewrite finance |
| `R-OPTOUT` | `doNotMessage=true`, otherwise valid |
| `R-NOPHONE / R-BADPHONE` | Empty / invalid number; visible but disabled |
| `R-MISSINGDATE` | Null invoice and due dates; age 0 and literal missing-date fallback |
| `R-LONG / R-UNICODE` | Long and Unicode party/invoice names, punctuation, RTL text, CSV formula-looking values; no real personal data |
| `R-CINV-MULTI` | Multiple CollectionInvoice rows: newest valid, void newest, merged newest, equal timestamps, older valid |
| `R-SHARED-PARTY` | Two receivables with identical party name and phone, differing opt-out flags: verify per-receivable documented behavior, flag any party-wide wording discrepancy |
| `R-MULTIPAGE` | 1,050 eligible rows (plus ineligible) across party types, ages, balances, invoices; deterministic sort ties |
| `M-SENT / M-DEL / M-READ / M-FAIL / M-QUEUED` | Prior cycle rows; provider IDs; timestamps; failure reasons |
| `A-FIXED / A-DYNAMIC` | Weekly, monthly, quarterly active and paused rules, 40/41/85/500 rows; saved filter and id audiences |
| `T-3NOTICES` | Three notices seeded, valid tenant-owned template IDs; legacy Meta names; other-tenant notice |
| `META-MOCK` | Approved/unapproved templates, platform/own connection ready/unready, upload success/failure, throttling, timeouts and webhook callbacks |

**Controlled clock samples:** 2026-10-22 23:59:59 and 2026-10-23 00:00:01 in Karachi; ISO week/year boundaries; month and quarter rollover; scheduled hour `09:00` with scheduler tick `09:15`; 2026-12-31/2027-01-01; at least one IANA timezone with daylight saving. Stub clock for Node and DB queries, not only the browser. Use exact UTC conversions rather than host-machine local time.

**External observations:** capture each attempted PDF generation, Meta media upload, Meta message POST, HTTP request body, recipient, template name/language/component order, number of retries, provider ID, and whether a DB row was inserted/claimed/committed. For the real-PDF smoke path, extract text and inspect that the file is a valid readable PDF with correct contents; do not send it externally.

## 3. Coverage matrix & test execution conventions

Each row below is **one independently runnable case**. Execute with a clean or explicitly stated fixture. The **Action** cell is an instruction, not a description. The **Required result** cell is the test oracle; examine UI, action response, DB side effects, and captured external I/O as applicable. Never mark a case `PASS` based solely on a toast. When a precondition requires privileged DB setup, seed it directly in an isolated test database, not through customer-visible UI. Tests tagged **INVESTIGATE** are hypotheses requiring confirmation against code/product ownership: they are *not* established bugs.

Tests must cover unit (pure functions), integration (real DB/actions), browser E2E (mobile and desktop), contract (Meta mock/webhook), and fault injection (crash/race). Always link each failure to an executable regression test.

## A. Access control, route authorization, and tenant isolation

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-A001 | P0 | Open route while signed out; try direct page request. | Redirect/auth gate; no data, HTML hydration payload, sensitive error, or collection result leaks. |
| WAB-A002 | P0 | Sign in without `collections.whatsapp.view` but with receivables view; open route and call read actions. | Route redirects; server read actions reject; no data exposed. |
| WAB-A003 | P0 | Grant WhatsApp view but remove `collections.receivables.view`; open route and call list actions. | Redirect to `/collections`; every action rejects even with WhatsApp permission. |
| WAB-A004 | P0 | Use `U-VIEW`; inspect pending tab and call `sendWhatsAppBillingOne` directly with valid IDs. | Send button absent; direct send denied; no message, PDF, audit send, or outbound API call. |
| WAB-A005 | P0 | Use `U-VIEW`; call `updateWhatsAppBillingPhone` directly. | Forbidden; `Receivable` phone and opt-out unchanged; no update audit. |
| WAB-A006 | P0 | Use `U-VIEW`; call `retryWhatsAppBillingMessage` on failed message. | Forbidden; status unchanged and no transport action. |
| WAB-A007 | P0 | Use `U-VIEW`; call test-send action directly. | Forbidden; no test message insert/upload. |
| WAB-A008 | P0 | Use `U-SEND`; attempt create/edit/pause/run/delete automation through server actions. | Every write denied; automation records and nextRunAt unchanged. |
| WAB-A009 | P0 | Use `U-AUTO`; call direct send, test-send, retry and contact-save actions. | All denied; no delivery or contact mutations. |
| WAB-A010 | P0 | Use `U-AUTO` to create and execute rule with only automate permission. | Permitted rule operations work as documented without granting manual send permission; audience eligibility still revalidated. |
| WAB-A011 | P0 | Remove both WhatsApp and receivables permissions while a tab is open; invoke a previously enabled action. | Server evaluates current grants, not stale `canSend`/`canAutomate`; rejects without side effect. |
| WAB-A012 | P0 | Toggle Collections module OFF for company, keep old page session, call all read/write actions. | Module-level denial effective immediately; no cached permission bypass. |
| WAB-A013 | P0 | As authorized superadmin acting inside tenant A, inspect/send under tenant A. | Perm-key bypass works only inside explicitly selected tenant; correct tenant is recorded. |
| WAB-A014 | P0 | Give superadmin tenant A session; forge tenant B receivable/message/template/rule ID in server actions. | No tenant B mutation/read; superadmin company mode does not grant cross-tenant access. |
| WAB-A015 | P0 | Tenant A view action: probe ID/path/query parameter belonging to B (details, selection, template, history). | Data is scoped to A; IDs from B not found/denied without revealing B's contents. |
| WAB-A016 | P0 | A tries direct send on B receivable with A template. | Denied/no send; zero changes in both tenants. |
| WAB-A017 | P0 | A tries direct send on A receivable with B template. | Denied; no provider send or claim created. |
| WAB-A018 | P0 | A tries updating contact on B receivable ID. | Denied; B receivable unchanged, no audit. |
| WAB-A019 | P0 | A tries retrying B's failed message ID. | Denied; no status/transport changes. |
| WAB-A020 | P0 | A creates or edits rule with fixed list containing B receivable IDs. | Reject or safely remove foreign ids; no B sends; no cross-tenant linkage persisted. |
| WAB-A021 | P0 | A tries editing/pause/run/delete of B automation ID. | Denied; B rule and runs unaffected. |
| WAB-A022 | P0 | A passes arbitrary/unsupported notice IDs, trigger strings, cycle keys, oversized arrays and crafted fields directly to server actions. | Server validates inputs; never trusts client-provided tenant, actor, arbitrary cycle key, or privileged trigger. |
| WAB-A023 | P1 | Verify role-specific UI permutations `U-VIEW`, `U-SEND`, `U-AUTO`, `U-FULL`. | Exact visibility/disabled matrix in source §2: send, test, contact, retry, automate, templates use, and history export. |
| WAB-A024 | P1 | On authenticated A page, switch to B company context then refresh old browser tab and invoke an action. | Correctly binds active session tenant; stale A selection cannot act under B or vice versa. |
| WAB-A025 | P0 | Inspect rendered page, network calls, server logs, exported data and action exceptions as `U-VIEW`. | No auth tokens, Meta credentials, signed media access URLs, or another tenant's PII. |
| WAB-A026 | P1 | Attempt unauthorized action via browser devtools after hiding disabled controls is bypassed. | Server response is safely handled as error; no optimistic success displayed or persistent mutation. |

## B. Navigation, tab state, URL synchronization, rendering and accessibility basics

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-B001 | P2 | Open `/collections/whatsapp` with no query. | Pending cash is selected; no `tab` query param required. |
| WAB-B002 | P2 | Click Monthly, Templates, History sequentially. | Correct tab mounts and URL becomes `?tab=monthly`, `templates`, `logs`, without rewriting unrelated valid params. |
| WAB-B003 | P2 | Load each supported `tab` query directly and refresh. | Correct tab remains active and loads from its dedicated action. |
| WAB-B004 | P2 | Load unknown/empty/duplicate/mixed-case tab values. | Safe deterministic fallback or explicit validation; never crashes/hides module (INVESTIGATE fallback rule). |
| WAB-B005 | P2 | Load URL with encoded search text, custom filter dates and log filters; refresh. | Shareable state reconstructed; decoded values correct, no accidental URL double-encoding. |
| WAB-B006 | P2 | Change filters several times and use Back / Forward. | Query updates use `replaceState`, so filter changes do not introduce one entry per edit; no stale-UI desync. |
| WAB-B007 | P2 | Open a tab, edit its local draft, switch away/back, then refresh browser. | `keepMounted` preserves draft on tab switch; refresh rehydrates only URL-persisted state, not non-URL drafts. |
| WAB-B008 | P1 | During active manual send attempt tab clicks and browser navigation. | Tabs disabled; leave guard appears; blocking drawer remains until batch complete; no early second batch. |
| WAB-B009 | P1 | During retry attempt navigate away, back and close confirm via Escape/backdrop. | Navigation guarded and busy drawer cannot dismiss; progress/state remains coherent. |
| WAB-B010 | P2 | During automation draft change attempt close, backdrop, Escape and route change. | Dirty-change confirm/leave guard as specified; Keep editing retains changes; Discard reverts. |
| WAB-B011 | P2 | Inspect initial loading, reload with existing data, error and empty state on all tabs. | Skeleton/accessible title, dim/disabled old rows on reload, error alert Try again, context-specific empty copy. |
| WAB-B012 | P2 | Force request timeout/failure then click Try again. | Error clears after success; no duplicate fetch or stale previous-response overwrite. |
| WAB-B013 | P2 | Rapidly change tab/filter/search while responses resolve out of order. | Latest request wins; earlier response never overwrites current filters/rows. |
| WAB-B014 | P2 | Render at 320px, 375px, tablet, desktop, zoom 200%, keyboard-only. | Mobile full-width sheets with safe-area footer; md width/inset/radius; usable touch targets; no hidden required control. |
| WAB-B015 | P2 | Change global ERP language to Roman Urdu or Urdu; navigate and open every drawer. | Whole module remains English, `lang=en`, LTR including names/amounts and dialog controls. |
| WAB-B016 | P2 | Open multiple nested drawers then press Escape, click backdrop and tab out. | Predictable topmost focus trap and return focus; nested test drawer does not close busy parent incorrectly. |
| WAB-B017 | P2 | Check selected tab pill, pressed states, loading buttons, status pills. | Active semantics and visual contrast; tab labels/icons and status mapping match source §3. |
| WAB-B018 | P2 | Focus selection bar and status region under screen reader. | Selection count announced via live region; 44px mobile/40px md touch target minimum; fields/buttons have names. |

## C. Receivable eligibility, invoice source and queue data correctness

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-C001 | P0 | Seed `R-OPEN` and refresh queue. | Appears once with current balance, party, phone, due date and selected invoice source. |
| WAB-C002 | P0 | Seed `R-PAID` with positive arithmetic balance. | Does not appear despite balance; cannot be sent via server action. |
| WAB-C003 | P0 | Seed `R-WRITEOFF` with positive arithmetic balance. | Hidden and un-sendable. |
| WAB-C004 | P0 | Seed `R-DELETED` with positive balance. | Hidden and no details/access via forged ID. |
| WAB-C005 | P0 | Seed outstanding balance 0. | Hidden, cannot be selected or sent. |
| WAB-C006 | P0 | Seed outstanding balance exactly 0.005 (avoid binary float fixture ambiguity). | Hidden at threshold `balance <= 0.005`. |
| WAB-C007 | P0 | Seed balance minimally above 0.005 supported by DB precision. | Appears open if all other conditions hold; financial rounding does not change eligibility incorrectly. |
| WAB-C008 | P0 | Seed negative outstanding balance and unexpected amounts. | Never messaged; queue does not convert negative debt to positive. Log data-integrity anomaly separately. |
| WAB-C009 | P1 | Seed statuses pending, invoice_ready, sent, under_process, disputed with positive outstanding. | Included as open unless paid/written_off/deleted; filter status can isolate each. |
| WAB-C010 | P1 | Seed valid Pakistan number in `03xx` local and `+92` international forms. | `billingPhone` normalizes to valid E.164; eligibility true. |
| WAB-C011 | P1 | Seed valid Saudi local mobile and `+966` E.164. | Both accepted according to shared phone detector; normalized recipient matches mock request. |
| WAB-C012 | P0 | Use blank phone on otherwise open invoice. | Visible as Missing phone; disabled selection; server send skips missing. |
| WAB-C013 | P0 | Use malformed/landline/short/long phone. | Visible as Invalid phone; selection disabled; no send. |
| WAB-C014 | P0 | Set `doNotMessage=true` with valid number. | Visible as Opted out; excluded from ready count and selections; server skip opt-out. |
| WAB-C015 | P1 | Set `doNotMessage=true` and invalid phone. | Consistent blocked-reason priority; remains unselectable; no leakage to bulk selection. |
| WAB-C016 | P1 | Use null due date. | Queue shows No due date; ageDays=0; not overdue, not in overdue-only filter. |
| WAB-C017 | P1 | Set due date today 00:00 Karachi. | Age 0 and Not overdue throughout local day. |
| WAB-C018 | P1 | Set due date yesterday / 7 / 8 / 30 / 31 / 60 / 61 days prior. | Whole-day aging and buckets correct, no UTC off-by-one. |
| WAB-C019 | P1 | Set due date tomorrow / next month. | Not overdue and filtered correctly by due-date period. |
| WAB-C020 | P1 | Reseed latest `CollectionInvoice` as non-void and not merged. | Invoice row number from latest valid collection invoice; `hasCollectionInvoice=true`. |
| WAB-C021 | P1 | Make newest CollectionInvoice void; older valid. | Older valid invoice selected; void record ignored. |
| WAB-C022 | P1 | Make newest CollectionInvoice mergedIntoId set; older valid. | Older valid invoice selected; merged-away ignored. |
| WAB-C023 | P1 | Remove all eligible CollectionInvoices, keep receivable reference. | Invoice number falls back to `referenceNo`, `hasCollectionInvoice=false` and PDF must be Payment request. |
| WAB-C024 | P1 | Change invoice and paid amount through existing Collections system; refresh WhatsApp Billing. | Same receivable updated live; no stale copied invoice record created by this module. |
| WAB-C025 | P1 | Seed two invoice candidates with equal creation timestamp. | Resolver selects one deterministically and uses same one for queue, template payload and PDF (INVESTIGATE tie-breaker). |
| WAB-C026 | P1 | Seed last message for receivable as read, then newer failed or queued. | Queue status/lastSentAt reflects *latest message row*, not highest-ever delivery status; timestamp from that row. |
| WAB-C027 | P1 | Receivable has no WhatsAppBillingMessage rows. | WhatsApp column says Not sent / No reminder sent; no `not_sent` status persisted in DB. |
| WAB-C028 | P0 | Seed same receivable ID collision or reference across tenants. | Queue and invoice resolution scoped by tenant; neither company's invoice chosen for the other. |
| WAB-C029 | P1 | Simulate billing tables not yet migrated (`schemaReady=false`) in isolated schema. | Unavailable empty state, refresh available; selection, compose and test disabled; no attempts to send. |
| WAB-C030 | P1 | Seed missing receivable reference or empty party name. | Safe fallback display and Customer body fallback; never `undefined`, NaN or unhandled runtime error. |

## D. KPI amounts, counts and overdue calculations

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-D001 | P1 | Seed 50 eligible items plus 10 ineligible, page size 15. | All four KPI values computed across full filtered set, not first page. |
| WAB-D002 | P0 | Seed partial payments for multiple receivables. | Outstanding KPI sums `amountTotal - amountPaid`, not total invoiced or WhatsApp message snapshot. |
| WAB-D003 | P1 | Toggle overdue-only filter. | KPIs recompute over resulting filtered set, not unfiltered universe. |
| WAB-D004 | P1 | Seed 3 opted-out, 2 invalid, 1 missing phone and 4 valid open rows. | Ready=4 and Needs attention=6; age/amount metrics include all 10 as appropriate. |
| WAB-D005 | P1 | Seed overdue opted-out invoice. | Overdue KPI includes it; Ready KPI does not. |
| WAB-D006 | P1 | Seed due dates null, today, future, yesterday. | Only yesterday counts overdue. |
| WAB-D007 | P1 | Change contact valid → opted out while KPIs visible. | Refresh updates ready/needs counts without duplicate or missed rows. |
| WAB-D008 | P1 | Add/remove payment crossing 0.005 open threshold. | Outstanding, ready and needs counts update; fully paid invoice leaves queue. |
| WAB-D009 | P1 | Seed decimal amounts and 1,000+ items. | Numerically stable PKR sum; thousand separators; no float accumulation visible discrepancy beyond specified money precision. |
| WAB-D010 | P2 | Force filtered result 0. | KPIs zero, not NaN/undefined; appropriate empty-state text. |
| WAB-D011 | P2 | Select cross-page subset, change page. | KPI remains filter-wide; lavender selection amount is selected-only and changes independently. |
| WAB-D012 | P1 | Change clock around Karachi local midnight. | Age and overdue counts change on correct Karachi date after reload, independent of browser/device timezone. |

## E. Pending filters, search, sorting, pagination and URL hardening

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-E001 | P2 | Type search rapidly with 100–300ms gaps. | Only debounced final `q` applied after about 300ms; no stale intermediate result. |
| WAB-E002 | P1 | Search full/partial party, invoice reference, phone and collection-invoice number. | Each intended field matches; count and KPI reflect search. |
| WAB-E003 | P2 | Search punctuation, whitespace, mixed case and Unicode. | Safe normalization/escaping; valid matches; no server error or SQL wildcard injection. |
| WAB-E004 | P1 | Seed more than 500 invoices whose collection-invoice number matches; search that number pattern. | Confirm documented 500-hit limit behavior; if valid matches are silently omitted or totals wrong, report **DECISION_REQUIRED/P1** with counterexample. |
| WAB-E005 | P1 | Select This week at Sunday/Monday boundary using Karachi clock. | Week is Monday–Sunday in Karachi, without UTC shift. |
| WAB-E006 | P1 | Select This month on last/first day of month. | Inclusive correct Karachi month filter; prior custom from/to removed. |
| WAB-E007 | P1 | Select This quarter on Jan/Mar/Apr/Jun/Sep/Oct boundary. | Correct calendar-quarter bounds; stale date query cleared. |
| WAB-E008 | P2 | Switch period All → Custom. | Filter drawer opens; URL/filter not applied until Apply. |
| WAB-E009 | P1 | Custom dates with missing From or To, or From later than To. | Apply blocked with exact error “Choose a valid start and end date.”; URL unchanged. |
| WAB-E010 | P1 | Custom dates From=To on invoice and due date. | Inclusive single-day results; allowed. |
| WAB-E011 | P2 | Change date field Due → Invoice, leave same custom range. | Query matches new date column only; Invoice date chip shown. |
| WAB-E012 | P2 | Select each party type, party name, employee and status filter alone. | Exact match for each; option lists from open *unfiltered* receivables where specified. |
| WAB-E013 | P1 | Combine all filters (search, date, party type/name, employee, status, overdue). | Logical AND; no OR leakage; query and KPIs consistent. |
| WAB-E014 | P2 | Close filter drawer without Apply after making changes. | Draft discarded; visible chips, URL, results unchanged. |
| WAB-E015 | P2 | Press Reset inside filter drawer, then close without Apply. | Reset affects draft only; prior applied filters remain. |
| WAB-E016 | P2 | Apply Reset / Clear filters. | Defaults restored, page resets to 1; existing page size preserved. |
| WAB-E017 | P2 | Remove each chip individually. | Only that filter removed; other filters and their query values preserved. |
| WAB-E018 | P1 | Exercise dueDate, invoiceDate, amount, balance, age, lastSent, invoiceNo, partyName sorts asc/desc and toolbar presets. | Correct numeric/date/text ordering; same total set; no dropped/duplicated rows. |
| WAB-E019 | P2 | Sort dueDate asc with null due dates, include ties. | Missing due dates last; consistent stable ordering across pages. |
| WAB-E020 | P1 | Seed 60 items, page 25, navigate pages and change page size to 15/50/100. | No overlap or omission; correct last page and total count. |
| WAB-E021 | P2 | Change audience filter while on page >1. | Page resets to 1 and selection cleared; no blank stale page. |
| WAB-E022 | P2 | Change only sort, direction, page or pageSize. | Selection kept; page data refreshed and rendered in new order. |
| WAB-E023 | P1 | Load malicious/unsupported query values (`page=-1`, huge page, invalid `pageSize`, bad `sort`, fake status). | Validated/clamped defaults or safe errors; bounded query, no crash/SQL injection. |
| WAB-E024 | P1 | Load invalid dates, inverted range via URL (bypassing drawer), overlong search and invalid party type. | Server sanitizes/rejects predictably; no heavy unbounded query or unauthorized data. |
| WAB-E025 | P2 | Change queue q/period and history `logQ`/`logStatus` in same session. | Prefixes isolate each tab's state; tab switch doesn't transfer filters. |
| WAB-E026 | P2 | Refresh after sorting/paging/filter changes and click browser share URL in second tab. | Same audience/sort/page result reconstructed, subject to live DB changes. |
| WAB-E027 | P1 | Fire two overlapping queue loads with different filter responses resolving in reverse order. | Last requested filter wins; KPIs and table from same query snapshot. |
| WAB-E028 | P2 | Verify search/filter sticky header while scrolling long list on mobile and desktop. | Controls visible and usable; not overlaid by tab bar/sheet. |
## F. Manual selection, cross-page persistence, caps and bulk selection

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-F001 | P1 | As view-only actor click row checkbox and header checkbox. | Disabled/unselectable; no client state selection. |
| WAB-F002 | P1 | As send actor select one eligible row. | Selection bar shows count=1 and exact outstanding PKR for that row. |
| WAB-F003 | P1 | Toggle same row twice. | First adds; second removes; no duplicated selected ID or balance. |
| WAB-F004 | P0 | Select row with invalid/missing phone or opted out using click, keyboard and forged selection ID. | UI refuses/disabled; server selection hydration drops it; direct send still skips. |
| WAB-F005 | P1 | Select header checkbox on page with both eligible/ineligible rows. | Selects only selectable page rows; header changes checked/indeterminate correctly. |
| WAB-F006 | P1 | Select half page then inspect header checkbox. | Indeterminate/mixed visual and accessible state; no accidental inclusion of blocked rows. |
| WAB-F007 | P1 | Clear header checkbox after selecting additional rows on other pages. | Clears only current-page selectable rows, preserving selected IDs on other pages. |
| WAB-F008 | P1 | Select on page 1, go page 2, select more, return page 1. | Selection preserved across pages and order changes; selected total is cross-page sum. |
| WAB-F009 | P1 | Select then switch tabs, return to pending. | Selection persists in workspace; no duplicate or silent loss. |
| WAB-F010 | P1 | Select then modify q, period, date, party, status or overdue. | Selection clears when audience filter changes. |
| WAB-F011 | P1 | Select then change page, pageSize, sort key or dir. | Selection retained; count and amount unchanged unless subsequent refresh detects ineligibility. |
| WAB-F012 | P1 | Select row, edit its balance in DB, refresh queue. | Fresh snapshot replaces selected current-page row; sum corrected. |
| WAB-F013 | P1 | Select row on page 2; while on page 1, change its balance or opt-out in DB; refresh. | Analyze off-page snapshot behavior; composer/server must re-read and use live values, not stale selected amount (INVESTIGATE selection bar freshness). |
| WAB-F014 | P0 | Select then mark invoice paid, deleted, closed or opted out; refresh. | Unselectable ID removed when refresh revalidates; no send. |
| WAB-F015 | P1 | Select this page with 25 eligible rows. | Adds at most those 25; no server bulk window accidentally selecting other pages. |
| WAB-F016 | P1 | Select all matching with 200 rows, mixed phone/opt-out. | Includes every eligible matching row only; filtered audience honored. |
| WAB-F017 | P1 | Select all matching with >1,000 eligible rows. | Exactly first 1,000 under current sort; toast states first 1,000; cap enforced. |
| WAB-F018 | P1 | Already hold 995 IDs, try bulk adding 20 new. | No total above 1,000; expected overflow behavior verified against source cap, with clear toast. |
| WAB-F019 | P1 | Have 999 selected; single-checkbox add one and then a second. | 1,000 succeeds, 1,001st ignored and toast shown. |
| WAB-F020 | P1 | Select by type Company/Employee/Individual. | Each includes only current filter's eligible rows of that type. |
| WAB-F021 | P1 | Select age buckets <=0, 1–7, 8–30, 31–60, 61+ with boundary fixtures. | Bucket memberships correct and mutually exclusive; no UTC day drift. |
| WAB-F022 | P1 | Select balance buckets using amounts 9,999.99; 10,000; 49,999.99; 50,000; 100,000; 100,000.01. | Exact documented boundaries; 50,000 goes 50–100k, 100,000 included, >100k above. |
| WAB-F023 | P1 | Select by party menu with shared name across multiple receivables. | Selects all eligible rows of matching party name in current audience; unrelated parties unaffected. |
| WAB-F024 | P1 | Try bulk selection when schema missing, loading, in-flight, zero matching rows. | Menu disabled, no pending promise changes selection. |
| WAB-F025 | P1 | Trigger two simultaneous bulk-selection requests with different filters. | Only active audience applied; no late response repopulates cleared selection. |
| WAB-F026 | P1 | Bulk select 1,000, then select one blocked row by keyboard after reload. | Map remains 1,000 valid rows, blocked record cannot replace/include another. |
| WAB-F027 | P1 | With only automate permission, select and use Automate; try Compose. | Selection allowed; automation editor prefilled; manual composer inaccessible. |
| WAB-F028 | P1 | With send-only permission, select and inspect bar. | Compose available; Automate hidden; no automation endpoint write possible. |
| WAB-F029 | P1 | Click Clear from selection bar or bulk menu. | Selection zero, bar disappears, no URL mutation or receivable mutation. |
| WAB-F030 | P1 | Compare selected amount before/after sorting, tab switch and pagination. | No double counting; amounts consistently displayed as outstanding, not invoice totals. |

## G. Invoice details, phone normalization, contact editing and opt-out

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-G001 | P2 | Click party or invoice number on desktop; mobile card action on narrow screen. | Opens details for clicked ID, correct title/party, with no stale different row. |
| WAB-G002 | P1 | Inspect details for partially paid row. | Displays total, paid and outstanding exactly, plus invoice/due/age/status and latest WhatsApp state. |
| WAB-G003 | P2 | Inspect details with no date, no number, opt-out and no latest message. | Safe explicit empty/fallback labels; messaging state reflects eligibility. |
| WAB-G004 | P1 | As view actor inspect details footer/menu. | No Edit contact button or menu item; any direct mutation denied. |
| WAB-G005 | P2 | As send actor click Edit contact from row and details footer. | Correct same receivable and narrow LTR drawer; details closes when navigating to editor. |
| WAB-G006 | P1 | Enter valid Pakistani local phone `0300 1234567`, save. | Stored normalized E.164 in `Receivable.contactPhone`; opt-out false unless explicitly set; audit `update_phone` created. |
| WAB-G007 | P1 | Enter valid explicit `+92` and valid Saudi local/`+966` mobile, save individually. | Canonical E.164 stored, eligible on queue reload; no country code duplication. |
| WAB-G008 | P1 | Enter phone with separators/parentheses/spaces permitted by parser. | Accepted only if normalized valid mobile; persisted canonical representation. |
| WAB-G009 | P1 | Enter invalid non-empty phone, submit via click and Enter. | Client blocks with validation error; server blocks direct invalid payload. |
| WAB-G010 | P1 | Clear phone while opt-out unchecked. | Save blocked; old number unchanged. |
| WAB-G011 | P1 | Clear phone with opt-out checked. | Save permitted; `contactPhone` blank and `doNotMessage=true`, queue blocked. |
| WAB-G012 | P0 | Keep valid phone, check Do not message and save. | `doNotMessage=true`; row becomes unselectable, removed on selection refresh; no sends. |
| WAB-G013 | P0 | Existing opted-out row: uncheck Do not message and save a valid number. | `doNotMessage=false`, phone valid; eligibility restored; audit records transition. |
| WAB-G014 | P0 | Save contact via direct API with `doNotMessage=false` and empty/malformed phone. | Rejected; API not relying solely on client validations. |
| WAB-G015 | P0 | Inspect `update_phone` audit for save, update, opt-out. | Actor and opt-out/has-phone recorded; raw phone number absent from audit payload. |
| WAB-G016 | P1 | Save contact then reload Pending Cash List elsewhere in Collections. | Updated same Receivable phone used everywhere; no parallel WhatsApp-only contact store. |
| WAB-G017 | P1 | Open editor, edit field, close without saving, reopen. | Unsaved contact changes not persisted; form restored to current server value. |
| WAB-G018 | P0 | Open contact editor then change receivable to paid/closed, or switch tenant before saving. | Server enforces tenant and documented update rights; if closed-contact mutation allowed, no subsequent send/selection. Flag desired closed-contact edit policy if unspecified. |
| WAB-G019 | P0 | Simultaneously opt out from one tab while second tab attempts manual send. | No send after the opted-out DB state is committed before server eligibility check; report timing of any in-flight accepted send. |
| WAB-G020 | P1 | Edit same contact concurrently from two users, one setting opt-out. | No lost opt-out without explicit, visible conflict resolution; investigate actual last-write-wins semantics and highlight if unsafe. |
| WAB-G021 | P1 | Seed two invoices for same party, opt out only one. | Verify field is **per Receivable** as source model states; UI text “this party” may imply party-wide consent, log **DECISION_REQUIRED** if discrepancy creates risk. |
| WAB-G022 | P2 | Enter extremely long/malicious control-character / HTML-looking contact input. | Safe validation, bounded length, escaped rendering; no script/log injection. |
| WAB-G023 | P1 | Make contact save DB fail or session expire mid-request. | Error surfaced; editor not falsely marked saved; old DB state remains; retry possible. |
| WAB-G024 | P1 | Edit phone while composer review is open for same invoice. | Composer reloads/reflects server-confirmed phone; cannot send stale recipient number without revalidation. |

## H. Composer refresh, recipient editor and filled preview

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-H001 | P1 | Select eligible rows and press Compose reminders. | Drawer opens immediately in Checking selected invoices then loads fresh IDs before review. |
| WAB-H002 | P0 | Between selection and compose, make one invoice paid, one opted-out, one phone invalid. | Hydration drops them, updates parent selection/count/balance and shows N removed warning. |
| WAB-H003 | P1 | Make every selected ID ineligible before compose. | “No eligible invoices remain”; no send CTA or outgoing requests. |
| WAB-H004 | P1 | Simulate deletion/missing ID during hydration. | Removed without crash; warning count and amount correct. |
| WAB-H005 | P0 | Modify balances between selection and compose. | Summary and later message values reflect **fresh database** amounts, not cached cards. |
| WAB-H006 | P1 | Open composer with 1,000 IDs. | Refresh within bounded resource/time limits; progress/summary accurate; no partial invalid map from failed loads. |
| WAB-H007 | P1 | In recipient list check all unchanged valid numbers. | Each says Saved; `contactsReady=true` when all valid/saved and preview ready. |
| WAB-H008 | P1 | Change one recipient number without saving. | Shows Save number; main send disabled even when other recipients valid. |
| WAB-H009 | P1 | Enter invalid number in recipient row. | Save blocked and main send disabled; no stale valid number used despite form text. |
| WAB-H010 | P1 | Save edited number, then check DB and send availability. | Same contact action writes canonical phone, opt-out forced false, audit present; send becomes enabled if all rows ready. |
| WAB-H011 | P0 | Attempt to use inline Save number to silently turn opted-out invoice back on. | Server still requires send permission and explicit eligibility semantics; flag opt-out consent risk if previously opted-out row can be force-enabled without clear user action (INVESTIGATE). |
| WAB-H012 | P1 | Choose each of the three notices in composer. | Only `notice_type` changes; preview reloads to chosen approved template and PDF filename. |
| WAB-H013 | P1 | Change notice twice rapidly while preview loads slowly. | Preview belongs to last selected notice; old request cannot overwrite it. |
| WAB-H014 | P1 | Preview first row with invoice, then reorder selection. | Preview clearly represents first remaining recipient only, not falsely labeled “all”; sends per-row documents. |
| WAB-H015 | P1 | Load filled preview for valid receivable with no collection invoice. | Payment request document label and fallback reference; PDF filename matches resolver. |
| WAB-H016 | P1 | Load preview with no dates / blank name. | Literal Not available and Customer fallback, complete filled body; no unfilled `{{…}}` tokens. |
| WAB-H017 | P1 | Cause preview action to fail, then click Try again. | Error shown, main send disabled while error present; retry reloads selection and preview. |
| WAB-H018 | P1 | Press Send while hydration/preview loading or phone unsaved. | Button disabled and server still revalidates; no outbound transport. |
| WAB-H019 | P1 | Open nested Send test over composer; send/cancel test, return. | Original selection, notice, preview and composer draft retained; test independent of real cycle. |
| WAB-H020 | P1 | Press Cancel during review, reopen. | Selection remains; composer rechecks current DB and does not trust prior snapshot. |
| WAB-H021 | P1 | Lose send permission while composer is open; click existing CTA. | Server denies; no send; UI handles error safely. |
| WAB-H022 | P2 | Preview long names, right-to-left names, apostrophes and Unicode. | Correctly escaped one-line parameters, readable chat bubble and filename; no XSS or overflow. |
| WAB-H023 | P1 | Change tenant/company name after preview, before send. | Server resolves correct live company identity; no cross-company branding. |
| WAB-H024 | P1 | Preview 50 recipients; verify preview action makes no message rows, PDF uploads or audits for real sends. | Preview read-only, no external WhatsApp side effects. |

## I. Manual send orchestration, idempotency and outcome processing

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-I001 | P0 | Send 1 eligible receivable with approved template and mock Meta. | Exactly one claim, one correct PDF, one accepted message, status sent/provider ID and `send` audit. |
| WAB-I002 | P1 | Send 3 eligible rows and record order/timing. | Sequential one-at-a-time processing in selection order with ~250ms gap; counters/progress advance per item. |
| WAB-I003 | P0 | Double-click Send rapidly and fire keyboard submit simultaneously. | Send lock prevents duplicate batch; DB uniqueness prevents duplicate cycle/outbound send. |
| WAB-I004 | P0 | Send same invoice from two tabs simultaneously using same tenant. | Exactly one active claim/Meta submission for same manual cycle. Other request skipped with dedupe/processing reason. |
| WAB-I005 | P0 | Send same invoice by two different authorized users concurrently. | Same uniqueness result across processes; no reliance on in-memory browser lock. |
| WAB-I006 | P0 | Forge `cycleKey=manual:yesterday`/future for `sendWhatsAppBillingOne`. | Server derives or strictly validates manual cycle from Karachi current date; client cannot bypass daily dedupe (INVESTIGATE action contract). |
| WAB-I007 | P0 | Send at 23:59:59 then after 00:00:01 Karachi. | Separate `manual:YYYY-MM-DD` cycles; exactly one send for each local day, independent of UTC date. |
| WAB-I008 | P0 | Send again same Karachi day after success. | Skipped “Already reminded in this cycle.”; no new row/PDF upload/Meta send. |
| WAB-I009 | P0 | Send again same day while first row `queued`. | Skipped as in-flight; not re-uploaded. |
| WAB-I010 | P0 | Seed same-cycle delivered/read row; send again. | Skipped; status/timestamps preserved. |
| WAB-I011 | P1 | Seed same-cycle failed row; send again in manual compose. | Failed row claimed atomically, reused as retry; no second unique row. |
| WAB-I012 | P1 | Simulate previous failed row already claimed by other request. | Skip “already being processed”; no second call to Meta. |
| WAB-I013 | P0 | After composer review, mark selected receivable paid. | Server returns “This invoice is closed.”/appropriate skip; zero send. |
| WAB-I014 | P0 | After review, mark deleted. | Skip “Invoice was not found.”; no send. |
| WAB-I015 | P0 | After review, adjust amountPaid to threshold. | Skip “Nothing left to collect.”; no send. |
| WAB-I016 | P0 | After review, opt out. | Skip “This party opted out.”; no Meta call. |
| WAB-I017 | P0 | After review, remove/corrupt phone. | Missing/invalid skip with exact documented reason; no send. |
| WAB-I018 | P1 | After review, modify phone to another valid synthetic recipient. | Server uses newly verified Receivable E.164; never old cached recipient. |
| WAB-I019 | P0 | After review, alter invoice total/paid/balance. | PDF and WhatsApp body use same current consistent snapshot; no incorrect charge. |
| WAB-I020 | P1 | Seed one valid, one skipped, one Meta failure, one valid. | Batch continues; Sent/Skipped/Failed counts and per-row outcomes correct; later valid row sent. |
| WAB-I021 | P1 | Inject thrown error from one `sendWhatsAppBillingOne` promise. | Error counted as failed and rest continue; not silently lost. |
| WAB-I022 | P1 | Stop browser or navigate away after first of 3 sends (simulated crash). | Previously sent DB rows remain idempotent; subsequent run does not duplicate; unsent rows recoverable (INVESTIGATE resumption policy). |
| WAB-I023 | P1 | During batch try tab switch, drawer X/backdrop, route change. | Tabs/drawer disabled as specified; navigation confirmation; no reentrant send. |
| WAB-I024 | P1 | Observe batch start, progress, finish and Done button. | Correct titles/descriptions; progress and `Sending done/total`; result list persisted until Done; selection cleared. |
| WAB-I025 | P1 | Batch has failures; click Review failed messages. | History selected, status failed, page 1; correct failure records displayed. |
| WAB-I026 | P1 | Batch has no failures; click View delivery history. | History selected with status filter cleared, page 1. |
| WAB-I027 | P1 | Send successful row and inspect audit. | Action `send`, actual invoice number, template id, status, trigger manual, actor and tenant; no raw secret/phone leaks. |
| WAB-I028 | P0 | Simulate Meta accepted request but DB update to sent fails. | Detect and report ambiguous provider outcome; ensure retry/claim logic cannot knowingly double-send; create P0 defect if uncontrolled duplicate possible. |
| WAB-I029 | P0 | Simulate provider request timeout after Meta may have accepted message. | No blind new-cycle duplicate; ambiguity logged and recovery procedure documented (INVESTIGATE exactly-once external guarantee). |
| WAB-I030 | P1 | Meta responds rate-limit/transient 500, then succeeds on attempt 2 or 3. | At most three controlled retry attempts, one final sent log with provider ID; no extra DB rows. |
| WAB-I031 | P1 | Meta keeps failing with retryable errors. | At most three tries; final failed status, bounded error text (<=300), failure result/audit; later messages continue. |
| WAB-I032 | P1 | Meta returns non-retryable error. | No unnecessary retries; failed status and actionable sanitized reason. |
| WAB-I033 | P0 | Own Meta account exists but connection health not ready. | No fallback to Amekit Sales and Collect platform number; fail with account readiness reason. |
| WAB-I034 | P1 | Platform account selected / own account ready. | Correct respective credential and sender ID from tenant resolver; no cross-account routing. |
| WAB-I035 | P1 | Template not approved or WhatsApp disabled. | No false success; failed log with correct reason and no customer-visible sent status. |
| WAB-I036 | P1 | Set `WHATSAPP_BILLING_DRY_RUN=true`, send test-only synthetic row. | DB says sent with `dryrun_...` ID, no Meta calls; tests never equate dry run with actual message delivery. |
| WAB-I037 | P1 | Run manual send while automated rule sends same invoice concurrently. | Independent cycles by specification; both may send (record as expected, consider product double-contact policy separately). |
| WAB-I038 | P1 | Send rows with shared phone but distinct receivable IDs. | Per-receivable cycle key allows each eligible document once; correct PDF/amount for each, no accidental collapse by phone. |
| WAB-I039 | P0 | Attempt manual send of no template, non-notice template or foreign-tenant template. | Rejected/failed safely; cannot persist a sent message with unsupported notice. |
| WAB-I040 | P1 | Generate large batch where service invocation approaches execution timeout. | No data loss or uncontrolled duplicates; honest incomplete progress/recovery path; record timeout risk. |

## J. Document resolution, PDF integrity, payload fields and filenames

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-J001 | P0 | Send receivable with latest valid collection invoice. | Header PDF is exactly that collection invoice, not a different receivable's invoice. |
| WAB-J002 | P0 | Send with no eligible collection invoice. | One-page Payment request PDF generated from live receivable; no incorrect invoice label. |
| WAB-J003 | P0 | Most recent collection invoice is void. | Skips void, selects newest other valid invoice; correct number/document. |
| WAB-J004 | P0 | Most recent collection invoice was merged away. | Skips merged invoice; may fall back Payment request if none remain. |
| WAB-J005 | P0 | Modify balance immediately before PDF resolution. | Same outstanding value in message `balance_amount`, PDF, and stored message snapshot. |
| WAB-J006 | P0 | Check each named template parameter with known fixture values. | `party_name`, `notice_type`, `document_label`, `document_number`, `document_date`, `company_name`, `total_amount`, `due_date`, `balance_amount` exactly from specified source. |
| WAB-J007 | P1 | Use blank party name. | `party_name=Customer` in message; PDF sane; no empty template variable. |
| WAB-J008 | P1 | Use missing date. | Literal `Not available` for document_date/due_date; document remains parseable. |
| WAB-J009 | P1 | Use missing/fallback reference number. | Safe nonempty number fallback policy confirmed; mark DECISION_REQUIRED if source does not define absent reference behavior. |
| WAB-J010 | P1 | Use partial paid, zero paid and large currency totals. | `total_amount` and `balance_amount` distinct as appropriate, PKR party-document formatting, no scientific notation. |
| WAB-J011 | P1 | Inject whitespace, multiline input, `<script>`, `{{template}}`, HTML entities into party/invoice fields. | Template values collapsed to one line, bounded and escaped; no unintended variable substitution or PDF HTML injection. |
| WAB-J012 | P1 | Use Unicode/Urdu party name and non-Latin invoice number. | Template and PDF render text correctly; filename sanitized without directory traversal. |
| WAB-J013 | P1 | Use invoice number containing slashes, backslashes, `../`, null/control chars and 1,000 chars. | Filename safe for attachment and filesystem, no path traversal; `.pdf` suffix preserved. |
| WAB-J014 | P2 | Use party name with spaces, punctuation and 100+ characters. | Party segment uses allowed letters/digits/underscore/hyphen/spaces, spaces→underscores, max 40 chars. |
| WAB-J015 | P1 | Send same invoice to two recipients with different receivables. | Each PDF and template references correct party/amount; no reused first recipient's PDF or media handle. |
| WAB-J016 | P1 | Inspect Meta outbound JSON. | Template name is exactly `erp_party_document`; correct language, named parameters, document header and document filename per provider contract. |
| WAB-J017 | P1 | Verify all three notices. | Only `notice_type` differs; template body not edited or sent from deprecated per-notice rows. |
| WAB-J018 | P1 | Validate output with a PDF parser plus visual smoke review. | Valid PDF, readable, correct one-page payment request when fallback and accurate party/amount/date. |
| WAB-J019 | P1 | Force PDF renderer/Chromium launch, font or HTML processing to throw. | Message status failed, no Meta upload/send, error bounded and retryable after remediation. |
| WAB-J020 | P1 | Make PDF generation slow or huge (long name/invoice content). | Bounded memory/time/output; no process exhaustion or runaway data leak; failing case isolated. |
| WAB-J021 | P0 | Force PDF generation success but Meta media upload failure. | Row failed; no message POST without valid media; server retries only according to retryable policy. |
| WAB-J022 | P0 | Meta upload succeeds, template POST fails. | Failed row, no false sent; retry uses correct current document/recipient and cannot attach another tenant's media. |
| WAB-J023 | P1 | Compare template sample preview to actual live filled payload for matching fixture. | Same named-param ordering/content rules, while sample and live datasets intentionally differ. |
| WAB-J024 | P1 | Change company Meta source/account between PDF generation and POST. | Single send uses coherent resolved sender/account; never mixes sender credentials across tenant/account. |
| WAB-J025 | P1 | Send exactly at PDF collection-invoice change/merge transaction boundary. | One consistent invoice choice and metadata/attachment, or safe failure; not title from one invoice with bytes from another. |
| WAB-J026 | P1 | Confirm message `balanceAmount`, invoice number, and notice stored at send time. | History snapshot corresponds to actually sent PDF/body and remains historical when receivable changes later. |
## K. Message templates — seeding, permissions, selection, previews

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-K001 | P1 | Open Templates in new tenant without seeded templates. | Exactly three approved notice rows automatically seeded; Friendly default. |
| WAB-K002 | P0 | Concurrently open templates in two sessions for same fresh tenant. | No duplicate notice rows or conflicting defaults after racing `ensureDefaultBillingTemplates`. |
| WAB-K003 | P1 | Open templates after existing legacy Meta names are seeded. | Legacy rows normalized to `erp_party_document`; correct three notice names retained. |
| WAB-K004 | P1 | Seed unrelated fourth notice / non-approved template record. | Not displayed/usable in this UI; action rejects it for send. |
| WAB-K005 | P1 | Seed three notices with shared `erp_party_document` metaTemplateName. | Valid because metaTemplateName index is nonunique; no uniqueness/migration error. |
| WAB-K006 | P2 | Click each row in left panel. | Selection/pill/check/`aria-pressed`; sample preview notice type changes. |
| WAB-K007 | P2 | Compare sample preview fields against source §7. | Al-Noor Traders, COL-0011, 22/29 Oct 2026, 150,000, company or Amekit Sales and Collect fallback, expected filename. |
| WAB-K008 | P1 | With ready Meta account fetch approved template body. | Uses live definition when loaded; correctly substitutes named params. |
| WAB-K009 | P1 | Make Meta body read fail or account unready. | Preview falls back to `WHATSAPP_PARTY_DOCUMENT_BODY` without blocking legitimate local notice list. |
| WAB-K010 | P1 | Click Use notice with no queue selection. | Switches to Pending cash, stores notice, toast instructs selection; no composer. |
| WAB-K011 | P1 | Click Use notice with preexisting selected queue rows as sender. | Switches to Pending cash and composer opens using chosen notice. |
| WAB-K012 | P1 | Click Use notice with preexisting selected rows as automate-only actor. | Stores notice, switches queue, toast only; does not open composer. |
| WAB-K013 | P1 | Delete or invalidate selected notice (by isolated fixture setup) before opening composer. | Workspace falls back to default then first notice; never sends invalid/stale template id. |
| WAB-K014 | P1 | As view-only actor inspect Templates and try Use notice / Send test. | Preview allowed, actions hidden/denied via server if forged. |
| WAB-K015 | P2 | Force template-list loading, failure, empty state; click Try again. | Appropriate loading/error/empty UI and successful retry of list+approved body. |
| WAB-K016 | P0 | Try direct `saveWhatsAppBillingTemplate` / `deleteWhatsAppBillingTemplate` with permissions that can only view/use notices. | Verify server security for actions existing outside UI; no privilege escalation or cross-tenant edit (INVESTIGATE intended admin permission). |
| WAB-K017 | P1 | Select tenant A notice; switch company/tenant context then open template pane. | No A template ID reused in B, correct tenant seeding and sender preview. |
| WAB-K018 | P2 | Test stacked small-screen layout and 320–420px preview card desktop width. | No overlap, truncation of critical amounts, unreadable text, or inaccessible controls. |

## L. Test-message flow and test data isolation

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-L001 | P1 | Open Send test from Pending header, composer, and Templates. | Same narrow test drawer, correct inherited/default notice and sample. |
| WAB-L002 | P1 | As send actor submit valid safe allowlisted mobile and Friendly notice. | One test `WhatsAppBillingMessage` with receivableId=null, party Test, invoice TEST, balance 0, trigger test, unique `test:{uuid}`. |
| WAB-L003 | P1 | Validate sample payload and PDF. | Uses RCV-2026-0001, 22 Oct 2026, 150,000; sample PDF, not a real receivable's document. |
| WAB-L004 | P0 | Inspect mock Meta request on test-send. | Destination is entered test phone only; source is no customer receivable. |
| WAB-L005 | P1 | Submit empty, malformed, non-mobile, excessively long test phone. | Client and server reject; no test message row or provider call. |
| WAB-L006 | P1 | Submit no notice, stale/deleted or foreign tenant template ID. | Rejected; no test message insertion/send. |
| WAB-L007 | P1 | Send same test twice consecutively. | Two distinct `test:{uuid}` keys, each separately logged; no manual-cycle dedupe. |
| WAB-L008 | P0 | Test-send while customer manual cycle row already exists. | Test does not change customer cycle, recipient, balance or eligibility. |
| WAB-L009 | P1 | Simulate test PDF generation failure. | Test row status failed; no external message; audit `test_send` appropriately captured. |
| WAB-L010 | P1 | Simulate test Meta failure and then retry from history. | Same test row claimed and re-sent with sample, not any customer PDF. |
| WAB-L011 | P1 | On successful test inspect UI. | “Test message sent.” toast and drawer closes only on confirmed action response; history row appears. |
| WAB-L012 | P1 | Read History Today after successful test. | Sent metric includes test; Amount reminded excludes test (null receivableId). |
| WAB-L013 | P1 | Compare changing notice in test dialog to sample preview and sent JSON. | Chosen `notice_type` accurately reflected without mutating stored notice bodies. |
| WAB-L014 | P0 | As unauthenticated/view-only/automate-only user call test action via direct invocation. | Authorization denies, no test message or outbound send. |
| WAB-L015 | P1 | Inspect `test_send` audit, failure and retry. | Tenant, actor and outcome accurate; no raw mobile or secret in audit payload. |
| WAB-L016 | P2 | Seed test record and filter/search/export history. | Test row shown with Test/TEST; retried test preserves same record identity. |

## M. Automation editor — create, edit, audience and permissions

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-M001 | P1 | With automate permission click New automation from header with no selected IDs. | Opens editor in Dynamic filters mode using current queue filters. |
| WAB-M002 | P1 | Select eligible invoices then click Automate on selection bar. | New editor opens Fixed invoices with exact selected IDs (up to allowed 500). |
| WAB-M003 | P1 | Create weekly dynamic automation with valid name, notice, time, timezone, filter. | New tenant-scoped rule, Active by default, correct nextRunAt, `schedule` audit. |
| WAB-M004 | P1 | Create fixed rule with 1 ID. | Accepted; persisted audience type/ID exactly and executes one live eligibility check. |
| WAB-M005 | P1 | Create fixed rule with 500 IDs. | Accepted when IDs eligible/tenant-scoped; no truncation or order loss. |
| WAB-M006 | P1 | Create fixed rule with 0 IDs. | Both client and server reject. |
| WAB-M007 | P1 | Create fixed rule with 501 IDs (possible from 1,000 selection). | Clear validation/failure; never silently save 501 or silently truncate without warning. |
| WAB-M008 | P0 | Submit fixed IDs containing duplicates, foreign tenant ID, nonexistent ID and closed ID. | Reject foreign IDs; never send foreign; handle duplicates deterministically; closed/nonexistent skipped at runtime per spec (INVESTIGATE persistence validation). |
| WAB-M009 | P1 | Create dynamic rule while queue overdue-only + party/company filters active. | Saved filters exactly copied and later applied as AND to freshly resolved audience. |
| WAB-M010 | P1 | Dynamic rule custom dates absent or inverted. | Save blocked on client and server. |
| WAB-M011 | P1 | Submit crafted filter JSON over 8,000 chars directly to action. | Server rejects; no rule persisted. |
| WAB-M012 | P1 | Submit malformed filter JSON, unknown filter keys or massive nested arrays. | Strict schema validation/size cap; no arbitrary ORM filter/SQL injection or excessive work. |
| WAB-M013 | P1 | Create with empty/whitespace-only name, 80 chars, 81 chars. | Empty rejected, 80 accepted, 81 rejected client and server. |
| WAB-M014 | P0 | Create/edit with notice absent, unsupported/fourth notice or foreign-tenant notice. | Server rejects with no rule side effect. |
| WAB-M015 | P1 | New rule active default; uncheck Active and save. | Paused rule saved, not run by scheduler; manual Run now still possible. |
| WAB-M016 | P1 | Edit existing rule: change name/notice only. | Other fields/nextRunAt preserved; schedule not silently recomputed. |
| WAB-M017 | P1 | Edit schedule time/frequency/weekday/day/timezone. | Next run recomputed from new schedule using rule timezone. |
| WAB-M018 | P1 | Open editor for rule with saved fixed audience; leave Replace saved audience unchecked. | Audience controls disabled; saving unrelated edits preserves IDs exactly. |
| WAB-M019 | P1 | Check Replace saved audience and select Use current queue selection N. | Copies current selected IDs; updates audience only on save. |
| WAB-M020 | P1 | Check Replace, change audience, then uncheck Replace. | Original saved ids/filters/type restored (not modified draft). |
| WAB-M021 | P1 | Save editing rule after selected queue IDs become paid/opted out. | IDs may be saved if permitted; run revalidates and skips ineligible; no erroneous send. |
| WAB-M022 | P1 | Paused rule: change name, notice or filters without changing schedule. | Does not shift stored nextRunAt; paused remains paused. |
| WAB-M023 | P1 | Rule whose nextRunAt was pulled to now for incomplete batch: edit only name. | Keeps pulled-forward nextRunAt so remaining audience resumes; no lost continuation. |
| WAB-M024 | P1 | Save invalid timezone or invalid HH:mm from UI and forged API input. | Rejected with expected validation message; DB unchanged. |
| WAB-M025 | P1 | Save invalid repeat, weekday outside 0–6, day 0/29/31 and unsupported frequency. | Server rejects invalid domain fields even if client hides them. |
| WAB-M026 | P2 | Show schedule preview for weekly, monthly, quarterly valid inputs. | Next run matches scheduling function and label; UI states hourly processing is after target time. |
| WAB-M027 | P2 | Make editor draft dirty, click close and Keep editing. | Confirmation appears, draft persists. |
| WAB-M028 | P2 | Make editor draft dirty and click Discard changes. | Drawer closes/reverts; no DB/audit change. |
| WAB-M029 | P1 | Simulate server save error/network timeout after clicking Create/Save. | Busy protected, no false success; if DB commit happened before response loss, retry avoids unintended duplicate rules (INVESTIGATE idempotent create). |
| WAB-M030 | P1 | Click Create/Save twice quickly. | Busy lock prevents double submission; no duplicate rules or audits caused by UI. |
| WAB-M031 | P1 | Two admins edit same rule concurrently, one changing schedule and other name. | Surface data loss/last-write-wins risk; no silent corruption of nextRunAt or audience (INVESTIGATE versioning). |
| WAB-M032 | P1 | Grant only automate (no send); create fixed and dynamic rules. | Core automation control works; composer/test absent and direct manual send still denied. |
| WAB-M033 | P0 | Edit a rule using an ID from another tenant or switch tenant mid-save. | No foreign rule mutation; server checks tenant. |
| WAB-M034 | P1 | Rule references notice deleted/replaced in DB. | Card displays Notice unavailable; execution does not silently send wrong notice. |
| WAB-M035 | P1 | Automation list header Refresh during slow save/other admin update. | Lists accurate active/paused counts and current next/last run, no stale overwrite. |
| WAB-M036 | P2 | Inspect fixed and dynamic audience descriptions/filter chip labels. | Fixed N count or Dynamic audience shown correctly; missing filters show All eligible pending invoices. |

## N. Scheduling math, timezone, calendar boundaries and dedupe keys

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-N001 | P0 | Create weekly Monday 09:00 Asia/Karachi rule before Monday 09:00. | nextRunAt = next Monday 09:00 Karachi stored as correct UTC instant. |
| WAB-N002 | P0 | Create same weekly rule exactly at Monday 09:00 and just after 09:00. | Deterministic current-vs-next-week policy from schedule implementation; no immediate unintended duplicate (INVESTIGATE boundary contract). |
| WAB-N003 | P0 | Create week rule for Sunday and Saturday near week rollover. | Both honor actual weekday (Sunday=0, Saturday=6), no locale Sunday/Monday mismatch. |
| WAB-N004 | P0 | At ISO week-year boundary compute weekly cycle key. | ISO week-year used, e.g. a late-December date may belong to next ISO year; no collision/wrong week. |
| WAB-N005 | P1 | Set monthly day 1, 15, 28 across short/long month transitions. | Correct month and local time; no invalid 29–31 path. |
| WAB-N006 | P1 | At Jan 31 with monthly day 28 already passed, compute next run. | Next valid month day 28, correct year rollover. |
| WAB-N007 | P1 | Quarterly day 1 or 28 in Jan/Apr/Jul/Oct, compare last day of prior month. | Runs in **first month** of quarter only; next quarter correct. |
| WAB-N008 | P0 | Compute auto monthly keys at last-second month boundary in rule timezone. | `auto:{ruleId}:YYYY-MM` changes on correct local midnight. |
| WAB-N009 | P0 | Compute quarterly keys on Mar→Apr and Dec→Jan. | `YYYY-Qn` correct and cross-year unique. |
| WAB-N010 | P0 | Same UTC instant, two rules with different timezones. | Cycle keys and eligibility use each rule's local period; not host/tenant timezone silently. |
| WAB-N011 | P1 | Use `Asia/Karachi` timezone with local 09:00 target. | Cron at `:15` picks due rule at 09:15, not promising exact 09:00 dispatch. |
| WAB-N012 | P1 | Set weekly target 09:30 and cron at 09:15 then 10:15. | Not due at 09:15; due at 10:15. |
| WAB-N013 | P1 | Use valid IANA timezone with DST spring-forward nonexistent local time. | Explicit deterministic skip/shift policy; no invalid timestamps or double-run (DECISION_REQUIRED if unspecified). |
| WAB-N014 | P1 | Use DST fall-back ambiguous local time. | One cycle/occurrence per intended period; no duplicate sends despite repeated clock hour. |
| WAB-N015 | P1 | Submit invalid timezone text and aliases. | Invalid rejected; accepted names interpreted consistently by schedule and rendering. |
| WAB-N016 | P1 | Change timezone while leaving HH:mm fixed. | Recompute UTC nextRunAt preserving chosen local clock time in new zone. |
| WAB-N017 | P1 | Pause/resume without changing schedule. | `nextRunAt` unchanged; due paused job not processed until active or Run now. |
| WAB-N018 | P1 | An incomplete batch pulls nextRunAt to now; check next hourly tick. | Continuation occurs without advancing to next period prematurely. |
| WAB-N019 | P1 | Rule completes audience; inspect lastRunAt, nextRunAt. | lastRunAt now, nextRunAt following week/month/quarter; no same-period rescheduling loop. |
| WAB-N020 | P0 | Issue Run now twice in same cycle and compare generated keys. | Same automation-specific cycle key; each attempted receivable processed at most once. |
| WAB-N021 | P0 | Two different automation rules target same receivable and week. | Keys include distinct rule IDs; messages independent as specified, not erroneously deduped together. |
| WAB-N022 | P0 | Manual send on same day as automation. | Manual/auto keys independent; both may send; history differentiates trigger. |
| WAB-N023 | P1 | Change schedule frequency mid-period with prior message rows present. | New cycle key logic doesn't corrupt old logs; document explicit potential repeated-contact behavior (INVESTIGATE policy). |
| WAB-N024 | P1 | Simulate scheduler clock different from DB/app clock by several minutes. | Due check and cycle key use controlled authoritative time consistently; no skipped/double period. |

## O. Automation execution: dynamic/fixed audiences, batching, failures and continuation

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-O001 | P0 | Run fixed rule with 12 eligible rows. | 12 sends, correct auto trigger/cycle/template, no other receivables. |
| WAB-O002 | P0 | Fixed rule includes paid, deleted, written-off, opted-out, invalid-phone and zero-balance IDs. | All ineligible omitted/skipped at run; none sent. |
| WAB-O003 | P0 | Run dynamic overdue rule; add newly overdue invoice before next cycle. | Newly eligible row included by fresh filters; old paid row excluded. |
| WAB-O004 | P1 | Dynamic rule with search/date/type/party/status filters AND overdue-only. | Server resolves exactly filtered eligible audience at run time. |
| WAB-O005 | P1 | Run rule with exactly 40 eligible invoices. | Processes exactly 40; no false incomplete continuation. |
| WAB-O006 | P1 | Run rule with 41 eligible invoices. | First run attempts 40; next run attempts remaining 1, no duplicates. |
| WAB-O007 | P1 | Run rule with 85 eligible invoices. | Batches 40+40+5 across runs; `nextRunAt` pulled forward for first two, then advances period. |
| WAB-O008 | P1 | Run rule with >40 rows and some invalid/closed rows. | Batch limit counts **new eligible unattempted invoices** as specified, not blocked historical rows. |
| WAB-O009 | P1 | Seed 10 already sent earlier in current auto cycle; run with 50 matching total. | Sends only 40 unattempted if available; existing 10 not re-sent; no starvation. |
| WAB-O010 | P1 | Seed 5 failed rows earlier in same auto cycle. | Subsequent auto run skips failed as already attempted, processes next unattempted; failed recover via History retry. |
| WAB-O011 | P1 | Seed queued/sent/delivered/read auto rows earlier in cycle. | All treated already attempted; no second outbound request. |
| WAB-O012 | P0 | Trigger same rule concurrently through Run now and cron. | One attempt per receivable/cycle; no duplicate outbound Meta message, even across runtime instances. |
| WAB-O013 | P0 | Trigger Run now twice concurrently from two admins. | Atomic claim/dedupe of each invoice and coherent rule bookkeeping; no lost/unattempted rows. |
| WAB-O014 | P1 | One invoice's Meta request fails in 40-row batch. | Remaining 39 still attempted; failed row stays failed; proper sent/failed counts and audit. |
| WAB-O015 | P1 | One invoice's service throws unexpectedly. | Run records failure/continues or safely resumes; subsequent rule executions unaffected. |
| WAB-O016 | P0 | All 40 fail, 5 more remain. | Failed first 40 marked attempted, subsequent run reaches last 5; no infinite retry starvation. |
| WAB-O017 | P1 | Run an active rule manually before `nextRunAt` is due. | Runs next batch anyway; cycle dedupe maintained; schedule bookkeeping not corrupted. |
| WAB-O018 | P1 | Pause rule, click Run now. | Processes one batch up to 40; rule stays paused, not picked up by cron. |
| WAB-O019 | P1 | Paused fixed rule has 81 invoices; Run now three times. | Batches 40/40/1; user prompted to run again while incomplete; no auto continuation. |
| WAB-O020 | P1 | Unpause partially processed rule. | Next scheduler run continues remaining same-cycle unattempted audience; no reset to first 40. |
| WAB-O021 | P0 | Delete rule while Run now/in-flight send is active. | No unauthorized additional new sends or dangling tenant relation; persisted message history intact; safe concurrency policy flagged if unspecified. |
| WAB-O022 | P1 | Edit audience mid-batch (new/removed ids). | Already-claimed rows remain consistent; next batch uses documented snapshot or refreshed audience without cross-tenant/duplicate leakage (INVESTIGATE decision). |
| WAB-O023 | P1 | Fixed audience with >500 IDs inserted directly into DB as corrupt fixture. | Execution bounds/validates it; no unsafe large fan-out or OOM; error audited. |
| WAB-O024 | P0 | Dynamic filter resolve is tenant A, but contains party name shared with tenant B. | Only A invoices targeted, no B data exposure or send. |
| WAB-O025 | P1 | Execute automation with notice removed/unapproved after save. | Failure handled and audited; no fallback to a different notice without user consent. |
| WAB-O026 | P1 | Simulate missing/unready WhatsApp account after rule activation. | Per-invoice failures, no silent platform fallback, no false success; future unrelated rules continue. |
| WAB-O027 | P1 | Seed 40 rows while `lastRunAt`/`nextRunAt` previous period; cross into new period. | New cycle key allows fresh reminders only if still eligible, with correct schedule advance. |
| WAB-O028 | P0 | Check each automated message row and audit. | `automationId`, trigger automation, actor label, template, cycle key, tenant; audit `automation_send` and run-level `automation_run`. |
| WAB-O029 | P1 | Compare Run now success/error toasts for sent/failed/skipped and incomplete active/paused. | Exact counts and continuation messaging from source §9; no false completion. |
| WAB-O030 | P1 | Cause rule execution to error before/after some sends. | Partially committed rows retain identities, subsequent run excludes attempted and resumes remaining; `automation_run_error` evidence. |
| WAB-O031 | P0 | Inject DB error updating `nextRunAt` after first 40 of 85. | Next cron must not recreate outbound sends; unique cycles protect already attempted; remaining work discoverable/recoverable (INVESTIGATE liveness). |
| WAB-O032 | P1 | Bulk audience is empty or entirely ineligible. | No Meta sends; appropriate last/next run state and accurate counts; no stuck rule. |
| WAB-O033 | P1 | Export/history after auto 40+40+5 batch. | 85 message rows across same cycle with correct trigger, no duplicated receivable IDs for that rule+cycle. |
| WAB-O034 | P1 | Manually retry one failed automation message before subsequent run. | Retry same row/cycle; subsequent batch skips it and continues unattempted rows. |
| WAB-O035 | P1 | Evaluate performance for 500 fixed IDs and large dynamic audience. | Bounded selection, DB query and batch fan-out; no N+1 extreme regressions or UI timeouts. |
| WAB-O036 | P0 | Time out request in middle of provider acceptance, then run automation again. | No blind resend of an ambiguous successful provider submission; potential exactly-once gap reported as P0. |

## P. Hourly cron route — removed

The Vercel cron and `GET /api/cron/whatsapp-billing` are gone. Cases below that call that route or inspect `vercel.json` no longer apply. Use **Run now** for automation sends. Do not reintroduce an hourly cron on the Hobby plan.

## P (retired). Hourly cron route, credentials, runtime, locking and observability

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-P001 | P0 | GET `/api/cron/whatsapp-billing` without Authorization. | Unauthorized response; no rule scanned/executed. |
| WAB-P002 | P0 | Send malformed bearer, incorrect secret and very long secret. | Denied; no timing-leak-prone string comparison if implementation claims timing-safe; no side effects. |
| WAB-P003 | P0 | Send valid `Authorization: Bearer <CRON_SECRET>` in safe staging. | Executes eligible due active rules; returns `{ok, ran, sent, failed, skipped}` with accurate aggregate counts. |
| WAB-P004 | P1 | Inspect `vercel.json` schedule and deployed route code. | Schedule `15 * * * *`, path correct, route maxDuration 60 seconds, required env secret configured securely. |
| WAB-P005 | P1 | Create active rule nextRunAt in future. | Cron leaves it unchanged, no run/audit send. |
| WAB-P006 | P1 | Create active rule nextRunAt null or in past. | Cron selects due rule and processes within specified batch logic. |
| WAB-P007 | P1 | Create paused due rule. | Ignored by cron; manual Run now still works. |
| WAB-P008 | P1 | Make first due rule throw; second due rule healthy. | First error audited `automation_run_error`, second still executed; returned totals truthful. |
| WAB-P009 | P0 | Invoke cron twice concurrently across process instances. | No duplicate sends; correct index/claim behavior; lock or dedupe prevents double external side effects. |
| WAB-P010 | P1 | Configure 10 due rules each with 40 invoices; simulate realistic PDF+Meta latency. | 60-second runtime constraint tested; incomplete processing does not silently disappear or mis-advance nextRunAt. |
| WAB-P011 | P1 | Kill cron midway and restart after a tick. | Previously attempted cycle rows not sent again; pending rules eventually resume. |
| WAB-P012 | P1 | Verify malformed/unavailable DB, secret absent and provider outage. | Endpoint fails safely, redacted errors, no success with zero work where work was lost; scheduler alert/log actionable. |
| WAB-P013 | P0 | Attempt to invoke internal cron execution with externally supplied tenant/rule IDs if any public route/action accepts them. | No unauthorized rule invocation or tenant injection; only guarded scheduler or authorized actor. |
| WAB-P014 | P2 | Compare cron metrics with real message rows after run. | Aggregates match actual outcomes; skip accounting documented (including dedupe/ineligible). |
| WAB-P015 | P1 | Toggle rule active state during cron due scan. | Recheck current state before initiation or document race; no unexpected new work after a committed pause (INVESTIGATE). |
| WAB-P016 | P1 | Check secrets in thrown cron errors, metrics and build logs. | `CRON_SECRET`, Meta tokens and signature not printed. |

## Q. Delivery history, Today KPIs, message details and status interpretation

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-Q001 | P1 | Seed status sent/delivered/read/failed/queued records for today in Karachi. | Sent=sent+delivered+read; Delivered=delivered+read; Read=read; Failed=failed. |
| WAB-Q002 | P1 | Seed record without sentAt but created today. | Today scope uses createdAt fallback; date label correct. |
| WAB-Q003 | P1 | Seed record created yesterday, sent today. | Today scope includes it due to sentAt precedence. |
| WAB-Q004 | P1 | Seed created today, sent tomorrow (synthetic) or previous day. | Today scope uses sentAt if present; does not count based solely on createdAt. |
| WAB-Q005 | P0 | Same receivable has multiple successful messages today across manual and automation. | Amount reminded sums outstanding **once per receivable**, using latest successful message snapshot per documented definition. |
| WAB-Q006 | P0 | Same receivable has failed later message and earlier successful one today. | Confirm intended latest-message-wins amount rule among sent/delivered/read; if failed latest drops successful amount unexpectedly, escalate DECISION_REQUIRED/financial-reporting inconsistency. |
| WAB-Q007 | P1 | Successful test-send today with receivableId null and balance 0. | Included in Sent metrics but not Amount reminded. |
| WAB-Q008 | P1 | Successful manual send today then change receivable current balance. | Today amount uses stored message balanceAmount snapshot, not live balance. |
| WAB-Q009 | P1 | Seed successful prior day followed by today's failed-only row. | Today Sent/Amount do not count historical success as today's. |
| WAB-Q010 | P1 | View Today metrics with history filters excluding all rows. | Today metrics unchanged; list filtered separately. |
| WAB-Q011 | P1 | Switch local browser timezone away from Karachi. | Today boundaries and timestamp display still use Karachi. |
| WAB-Q012 | P2 | Inspect history list status pills queued, sent, delivered, read, failed. | Correct color, labels and fallback Created timestamp if sentAt null. |
| WAB-Q013 | P2 | Open Message details for each trigger manual/automation/test/scheduler. | Correct triggered-by formatting and actor fields, dates, phone and notice. |
| WAB-Q014 | P1 | Inspect failed message details with long error. | Full error visible in details/mobile; desktop clamps two lines; no unsafe HTML rendering. |
| WAB-Q015 | P0 | Seed provider/status history for tenant B; open A history and metrics. | All history/TODAY aggregates tenant-scoped; zero cross-tenant data. |
| WAB-Q016 | P1 | Seed queued message older than normal provider latency. | Display queued accurately; log/report stuck queued as operational finding, no fabricated sent/delivered status. |
| WAB-Q017 | P1 | After successful retry of failed row, refresh history. | Same row updated with current status/timestamps and no duplicate historical row, correct Today metric date. |
| WAB-Q018 | P2 | Create large log history spanning months. | Stable pagination and bounded query; details of selected item correspond to its ID. |

## R. History filters, page-local bulk retry selection and CSV export

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-R001 | P2 | Search history by party, invoice and phone. | Filter matches each field, scoped to tenant. |
| WAB-R002 | P2 | Debounced history search type/clear quickly. | `logQ` updated after debounce; stale responses never overwrite latest search. |
| WAB-R003 | P1 | Filter each of queued/sent/delivered/read/failed. | Exact status matched; Not sent not an option/log status. |
| WAB-R004 | P1 | Use From/To valid range and inclusive same day. | Filters against **createdAt** Karachi calendar days, not sentAt. |
| WAB-R005 | P1 | Set From later than To using inputs, then malicious URL. | Loader shows “The start date must be before the end date.”; no query/resource abuse. |
| WAB-R006 | P2 | Change history status/search/date while on page 3. | Page resets 1, count correct, URL prefix independent from queue. |
| WAB-R007 | P2 | Remove individual chips. | Only respective log filter removed; others retained. |
| WAB-R008 | P2 | Change logPageSize 15/25/50/100 and paginate. | Correct total and deterministic row order, no duplicates/skips across pages. |
| WAB-R009 | P1 | Seed 10 failed rows on page 1 and 20 failed on page 2. | Bulk Retry failed on this page (N) includes only failed IDs on current page. |
| WAB-R010 | P1 | User cannot send but can view/export; failed records exist. | Bulk retry and row retry absent; Export CSV available. |
| WAB-R011 | P1 | Export filtered history with 50 rows and many page results. | CSV includes entire filtered set up to cap, not merely visible page. |
| WAB-R012 | P1 | Export 5,000 and 5,001 matching records. | Correct exactly 5,000 cap, label Export first 5,000 and cap toast only when truncated. |
| WAB-R013 | P1 | Inspect CSV bytes and columns. | UTF-8 BOM, filename `whatsapp-billing-logs.csv`, columns exactly Date, Party, Invoice, Notice, Status, Error, Triggered by. |
| WAB-R014 | P1 | Seed comma, quote, CRLF and Unicode in party/error fields. | Valid RFC-style quoting and UTF-8 round trip; no row/column breakage or injection. |
| WAB-R015 | P0 | Seed CSV values starting with `=`, `+`, `@`, `-` in every exported text field. | Formula injection neutralized as documented, including after leading whitespace/control-char normalization (INVESTIGATE bypass). |
| WAB-R016 | P1 | Seed output date with sentAt and without sentAt. | Date column uses sentAt else createdAt, formatted Asia/Karachi; matches source. |
| WAB-R017 | P1 | Export when no records, during loading, while already exporting, or in error. | Button disabled; no empty/misleading download. |
| WAB-R018 | P0 | Forge direct export/list query or automation/message ID to refer to tenant B. | No B rows in CSV or search; filters validated server-side. |
| WAB-R019 | P2 | On phone verify export control tooltip/title and icon-only button. | Accessible label equals full Export CSV/cap copy, usable touch target. |
| WAB-R020 | P1 | Export 5,000 large error strings with slow service and network interruption. | Bounded memory/time and cancel/error path; no partial download falsely claimed complete. |

## S. Delivery retry: claimed failed rows, live eligibility and race safety

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-S001 | P0 | Retry `M-FAIL` via row menu after transient provider issue resolved. | Same message row claimed/updated; same cycle/template/original trigger, new send occurs once. |
| WAB-S002 | P0 | Retry sent/delivered/read/queued message by forging action call. | Returns skipped “Only a failed message can be retried.”; no Meta request. |
| WAB-S003 | P0 | Retry failed customer row now paid. | Skipped “This invoice is closed.” or equivalent; no contact. |
| WAB-S004 | P0 | Retry failed customer row now written_off/deleted. | Skipped; no send; no new log. |
| WAB-S005 | P0 | Retry failed customer row with balance now <=0.005. | Skipped; no send. |
| WAB-S006 | P0 | Retry failed customer row now opted-out. | Skipped; no message, including if previous failure happened before opt-out. |
| WAB-S007 | P0 | Retry failed customer row with missing/invalid phone. | Skipped; no message. |
| WAB-S008 | P0 | Retry after valid contact/amount/phone change. | Uses current eligible number/balance/PDF, same cycle and notice; no stale original recipient. |
| WAB-S009 | P0 | Retry same failed ID from two tabs/users concurrently. | Exactly one atomic `failed→queued` claim, one provider submission; other skips “being processed.” |
| WAB-S010 | P0 | Retry after provider accepted but before final DB success; force fault. | Detect ambiguous external state; never knowingly duplicate acceptance (INVESTIGATE idempotency). |
| WAB-S011 | P1 | Retry failed test message. | Sample PDF and chosen notice to original safe test phone; never use customer invoice, same row and trigger test. |
| WAB-S012 | P1 | Retry a failed automation message. | Maintains automationId, original `auto:` cycle, original trigger; doesn't create another auto attempt row. |
| WAB-S013 | P1 | Retry failed manual message on a later Karachi day. | Preserves **original** manual cycle key, not today's key; today's independent manual cycle behavior unchanged. |
| WAB-S014 | P1 | Retry mixed list: 2 fixed, 1 opted out, 1 claimed by other tab, 1 provider fails. | Accurate sent/skipped/failed counts, per-record DB state and error; loop continues. |
| WAB-S015 | P1 | Retry confirm from row menu, details drawer and page-bulk action. | Correct IDs, count and confirmation copy; only failed records selected. |
| WAB-S016 | P1 | While retrying, click backdrop/X/Escape, tabs, route navigation. | Busy confirm stays; navigation guard warns; progress shown. |
| WAB-S017 | P1 | Retry success and inspect post-retry history and queue. | Same row status now sent/providerId updated, details correct; latest queue status refreshes. |
| WAB-S018 | P1 | Retry fails again. | Row ends failed with new bounded/sanitized error, never duplicate log row. |
| WAB-S019 | P0 | As view/auto-only actor retry via UI or direct action. | Rejected; no row claims, PDF or provider actions. |
| WAB-S020 | P0 | Retry another tenant's failed message ID. | Rejected, no information leakage or side effects. |
| WAB-S021 | P1 | Provider returns delivered webhook during retry POST before sent-row DB write. | State does not regress from delivered/read to sent; provider ID linkage stable. |
| WAB-S022 | P1 | Retry 25 records, then fail network/client after 10. | First 10 remain idempotently processed; rest retriable; no hidden in-progress stuck forever. |
| WAB-S023 | P1 | Test audit for retry attempt success/failure. | Proper actor/tenant/trigger, correct audit action per implementation; avoid exposing PII. |
| WAB-S024 | P1 | Delete automation after its failed log, then retry that log. | History retained; retry behavior safe even if automation foreign key/rule unavailable; trigger/template semantics preserved (INVESTIGATE relationship). |

## T. Meta webhook — subscription, signature, status updates and out-of-order races

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-T001 | P0 | GET handshake with correct mode, token and challenge. | Echoes `hub.challenge` exactly; no secret printed. |
| WAB-T002 | P0 | GET handshake with missing/wrong verify token, wrong hub.mode or malformed challenge. | No challenge echoed; unauthorized/validation failure. |
| WAB-T003 | P0 | POST payload with valid HMAC SHA-256 signature and known providerMessageId. | Updates only matching message status and timestamps. |
| WAB-T004 | P0 | POST same payload with missing/malformed/incorrect signature while secret configured. | HTTP 403; no DB mutation. |
| WAB-T005 | P0 | Alter one raw byte (whitespace, Unicode, property order) after signature is computed. | Verification fails against exact raw body; no parsed-body HMAC bypass. |
| WAB-T006 | P0 | Submit forged event to unknown providerMessageId. | No unrelated row changes; safe acknowledgment/handling. |
| WAB-T007 | P0 | Seed two tenants and overlapping/forged providerMessageId values. | Webhook mapping cannot update wrong tenant or multiple unrelated messages; verify provider ID uniqueness strategy (INVESTIGATE index unique vs nonunique). |
| WAB-T008 | P1 | POST nested `entry[].changes[].value.statuses[]` with multiple statuses and changes. | Iterates every valid status, not just first; independent record updates. |
| WAB-T009 | P1 | POST empty entry, changes without `value`, statuses missing or null. | Safe no-op, no crash or unauthorized mutation. |
| WAB-T010 | P1 | POST malformed JSON, huge body, invalid content type or deep nesting. | Bounded safe rejection; no crash/excessive resource consumption. |
| WAB-T011 | P1 | Apply sent→delivered→read in order. | Final read, `sentAt`, `deliveredAt`, `readAt` correctly populated. |
| WAB-T012 | P1 | Apply delivered then older sent. | Remains delivered; no timestamp regression. |
| WAB-T013 | P1 | Apply read then older delivered or sent. | Remains read; readAt preserved. |
| WAB-T014 | P1 | Apply failed after delivered/read. | Failure ignored, no error override of successful delivery. |
| WAB-T015 | P1 | Apply failure while record queued or sent. | Status failed, sanitized error title/message saved. |
| WAB-T016 | P1 | Apply identical event repeatedly (duplicate webhook deliveries). | Idempotent status/timestamps, no duplicate rows or audit noise/spurious effects. |
| WAB-T017 | P1 | POST read without prior delivered status. | Status read; deliveredAt filled per spec and readAt filled. |
| WAB-T018 | P1 | POST delivered with missing sentAt. | `deliveredAt` filled; `sentAt` policy agrees with source and no backward movement. |
| WAB-T019 | P1 | POST status with invalid/missing event timestamp and absurd future timestamp. | Safe parse/fallback/no corruption; mark decision required if date policy unstated. |
| WAB-T020 | P0 | Race simultaneous delivered and failed webhook requests, then read. | Monotonic final state read; no last-write-wins regression due to non-atomic ORM update. |
| WAB-T021 | P0 | Race send service DB write `sent` with incoming delivered/read webhook. | Status stays delivered/read after both complete, not reverted to sent. |
| WAB-T022 | P0 | Race retry row providerMessageId replacement with old provider's late webhook. | Old provider event cannot incorrectly mark new attempt delivered/read; investigate attempt-level correlation/ID history risk. |
| WAB-T023 | P1 | POST unrecognized statuses (`warning`, `accepted`, etc.). | Unknown status ignored safely; no DB enum/logic error. |
| WAB-T024 | P1 | POST error with HTML, CRLF, huge title/message or sensitive metadata. | Stores bounded sanitized error, safely displays and exports it; no XSS/log injection. |
| WAB-T025 | P1 | Set WHATSAPP_APP_SECRET absent in isolated env, POST unsigned. | Documented conditional verification behavior observed; flag deployment without secret as P0 hardening risk, do not call it a code-contract violation automatically. |
| WAB-T026 | P0 | Try guessed/known providerMessageId + valid-looking forged tenant info in webhook. | Updates determined only by verified provider event and trusted DB lookup; never trusts tenant hints in body. |
| WAB-T027 | P1 | Inspect queue/history immediately after webhook without refresh then after refresh. | No false real-time polling; new status visible on next load. |
| WAB-T028 | P1 | Check provider `getStatus` behavior. | Returns unknown by design; UI/status truth comes from stored webhook events, not fabricated Graph polling. |
| WAB-T029 | P1 | POST status to a test message and an automation message. | Both update via providerMessageId without modifying receivable/automation core data. |
| WAB-T030 | P0 | Replay valid signed payload very many times at high concurrency. | Idempotent outcome, bounded DB writes, safe rate/resource behavior. |

## U. Database, schema, indexes, migration, audit, transactions and referential integrity

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-U001 | P0 | Inspect actual ORM schema and deployed DB constraints. | Unique `(tenantId, receivableId, cycleKey)` with documented non-null scope exists and enforced by DB, not only application. |
| WAB-U002 | P0 | Directly insert duplicate customer message rows for same tenant/receivable/cycle in isolated DB. | Second insert blocked by unique constraint; service catches conflict as skip/in-flight, not 500 with duplicated send. |
| WAB-U003 | P1 | Insert multiple test rows with null receivableId and unique test cycle keys. | Valid; no accidental restriction preventing tests or manual row uniqueness weakening. |
| WAB-U004 | P0 | Start two failed→queued `updateMany` claims concurrently. | Exactly one claimant sees success; no two external sends from same failed row. |
| WAB-U005 | P0 | Start two first-time message inserts concurrently. | Unique index resolves race; one row survives, losing request never sends before claim. |
| WAB-U006 | P0 | Force process exit after queued claim but before PDF creation. | Row doesn't permanently block all recovery without monitoring/explicit recovery path; flag stuck queued liveness risk. |
| WAB-U007 | P0 | Force DB transaction failure after committing phone update but before audit insert. | Consistent contact+audit guarantee or explicit recovery evidence; no silent mutation with missing required audit (INVESTIGATE transaction boundaries). |
| WAB-U008 | P0 | Force DB failure after message state update but before audit insert. | No false audit or missing critical audit silently; compare message/event facts. |
| WAB-U009 | P1 | Inspect indexes for history `(tenantId, createdAt)` and automation `(tenantId,isActive,nextRunAt)`. | Present and usable by query plan for realistic dataset sizes. |
| WAB-U010 | P1 | Inspect `WhatsAppBillingTemplate_meta` index. | Nonunique across three notices in same tenant; valid legacy migration. |
| WAB-U011 | P0 | Inspect providerMessageId index and webhook lookup. | Lookup efficient, collision-aware and safe across tenants/accounts; unexpected duplicates do not update arbitrary row. |
| WAB-U012 | P0 | Delete automation while linked messages exist. | Rule deletion succeeds as specified and all message history remains readable; FK `onDelete` policy preserves history. |
| WAB-U013 | P1 | Delete/soft-delete receivable with historical message. | History remains consistent and accessible to authorized tenant; retry correctly skips missing/deleted customer. |
| WAB-U014 | P0 | Attempt cross-tenant FK links via direct ORM/malicious server inputs. | Foreign tenant relation never accepted by action; DB design prevents or detects cross-tenant linkage where possible. |
| WAB-U015 | P1 | Validate status enum and transition semantics against row data. | Only queued/sent/delivered/read/failed stored for billing messages; `not_sent` is computed UI-only. |
| WAB-U016 | P1 | Migrate schema from not-ready to ready in sandbox. | First refresh succeeds; templates seed; no partially migrated writes or fatal render. |
| WAB-U017 | P1 | Seed duplicate legacy templates or partially seeded row set. | Seeding idempotent; expected three notice cards and one default; no unbounded duplication. |
| WAB-U018 | P0 | Review every action's tenant predicate and mutation `where` clause in code. | `find/update/deleteMany` cannot affect another tenant by ID-only filter; test negative cross-tenant paths. |
| WAB-U019 | P1 | Compare sent message snapshot with invoice/receivable state after external payments. | History immutable snapshot of what was actually sent except status/retry fields; no unintended backfilling financial values. |
| WAB-U020 | P1 | Verify audit actions `update_phone`, `send`, `test_send`, `automation_send`, `schedule`, `toggle_schedule`, `delete_schedule`, `automation_run`, `automation_run_error`. | Each relevant successful/failed operation audited once as specified, correct actor/tenant/outcome. |
| WAB-U021 | P0 | Inspect audit payloads, server exception handling and trace logging. | Secret/phone/PDF contents absent where not necessary; errors 300-char capped in message rows, safe human-readable diagnostics. |
| WAB-U022 | P1 | Validate money storage using decimal precision and rounding in real DB. | Balance threshold and PKR arithmetic agree with the underlying Collections business calculations to declared precision; no floating-point drift. |
| WAB-U023 | P0 | Check schema with `amountPaid` null/invalid/corrupt legacy data. | Safe error/skip rather than silently send inflated/negative amount; log upstream anomaly (INVESTIGATE validation rule). |
| WAB-U024 | P1 | Compare queue latest-message query against index and ties. | Deterministic latest record (e.g., createdAt+id tie-breaker), no N+1 explosion or mixing tenants. |
| WAB-U025 | P1 | Test clean-up of failed/queued inserts after PDF failure, Meta error and aborted request. | Audit/status retained in consistent recoverable state, not orphaned foreign keys/media metadata. |
| WAB-U026 | P0 | Test full rollback of rejected auth/validation across all action types. | Zero partial DB writes, external calls or audit events that imply success. |
| WAB-U027 | P1 | Verify all automation save/toggle/delete state transitions audit correct before/after. | No schedule record loss, orphaned template reference or inaccurate nextRunAt from partial commit. |
| WAB-U028 | P1 | Change actual database timezone/session timezone; compare createdAt/due queries. | Business date comparisons still correct in Asia/Karachi/rule timezone, timestamps stored unambiguously. |

## V. Resilience, browser UX, accessibility, load and deployment consistency

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-V001 | P1 | Run all key flows with production-like build and server-side rendering. | No hydration errors, client/server timezone mismatch or missing environment warnings. |
| WAB-V002 | P2 | Test 320/375/768/1024/1440px across every tab, four drawers and details pages. | Responsive content and required actions accessible; no critical horizontal overflow. |
| WAB-V003 | P2 | Keyboard-only navigate tab list, table selection, menus, drawers and confirms. | Focus order sane; Enter/Space/Escape and aria roles work; no keyboard trap except intentional modal trap. |
| WAB-V004 | P2 | Screen-reader check disabled checkboxes, filter errors, progress bar and live counters. | Accessible labels, states and announcements expose action/result without visual-only cues. |
| WAB-V005 | P2 | Test English LTR module embedded within Urdu/RTL ERP at phone/tablet size. | Correct reading order, keyboard/tab order, drawer placement and date/money formatting. |
| WAB-V006 | P2 | Test high zoom 200% and reduced motion. | No clipped primary actions; loading/progress accessible without animation. |
| WAB-V007 | P2 | Simulate 3G/high latency on queue+template load and 1,000-row selection. | Loading states truthful, requests cancellable/guarded, no stale flash/duplicate selection. |
| WAB-V008 | P1 | Rapidly open/close drawers, change tabs and refresh during in-flight reads. | No React state-after-unmount errors, late response corruption or leaked draft to another tab. |
| WAB-V009 | P1 | Disconnect internet during compose hydration or contact save. | Accurate error/retry, no false success; no customer send from optimistic UI. |
| WAB-V010 | P1 | Disconnect internet during Meta message POST. | Ambiguous outcome handled explicitly, not repeated blindly; row state evidence collected. |
| WAB-V011 | P1 | Stress 1,050 open rows, 10,000 history rows and 100 automation rules. | Reasonable bounded pagination/query time; no unbounded page fetch, memory spike or browser freeze. |
| WAB-V012 | P1 | Profile queue filters and select-all server queries with large tenant dataset. | Index/query plans acceptable, 1,000 cap enforced server side, no `findMany` across whole multi-tenant DB. |
| WAB-V013 | P1 | Profile history export of max 5,000 rows with Unicode/large error fields. | Bounded memory/time, valid CSV, no timeouts or cross-tenant leakage. |
| WAB-V014 | P1 | Profile PDF rendering concurrently via two independent authorized send requests. | Resource isolation, no document swap, no leaking browser contexts or temporary files. |
| WAB-V015 | P1 | Run 40-message automation batch under realistic Meta latency and slow DB. | Check 60s cron execution envelope; if exceeded, flag schedule operational defect and preserve resumability. |
| WAB-V016 | P2 | Switch network/offline/online status while reviewing history/automations. | Refresh and error states recover, no ghost updates. |
| WAB-V017 | P1 | Check deployment configuration for environment separation. | Staging sandbox cannot accidentally use production Meta credentials, production DB, active cron or real recipients. |
| WAB-V018 | P1 | Check all queries, logs and PDF generation for untrusted text escaping. | No reflected/stored XSS, SSRF from user-controlled media URLs or unsafe file path resolution. |
| WAB-V019 | P2 | Verify UI status pill colors and contrast for failed/queued/sent/delivered/read. | Labels + colors distinguish without requiring color vision; no contradictory status icon. |
| WAB-V020 | P2 | Verify current page buttons, action labels, page sizes, loading/empty copy and mobile interactions match source §14. | Required screens/copy accounted for or differences flagged as acceptance review. |

## W. End-to-end failure injection and complex adversarial sequences

| ID | Priority | Action / setup | Required result |
|---|---|---|---|
| WAB-W001 | P0 | Seed valid row → select → compose → mark paid → send → inspect all DB/Meta effects. | No outbound request, skip reason accurate, queue refreshed state excludes row. |
| WAB-W002 | P0 | Seed row → send once → deliver webhook → manual resend same day → retry attempts. | Only initial request accepted; later manual duplicates skip; nonfailed retry denied; status remains delivered. |
| WAB-W003 | P0 | Seed row → same-day first send fails → two admins both retry → webhook delivered. | One winning atomic claim; one final row and one eventual delivered status. |
| WAB-W004 | P0 | Seed row → batch send → payment received while PDF being built. | Verify consistency point; no document overstates current collectible balance after payment committed before final check (INVESTIGATE atomic snapshot/locking). |
| WAB-W005 | P0 | Seed row → edit contact from A and send from B concurrently. | Exactly one intended, eligible E.164 recipient; no mixed old phone/new name/PDF. |
| WAB-W006 | P0 | Seed 85 overdue eligible → monthly rule → first 40 send → 5 fail → next scheduler runs twice. | 85 attempts total, failed 5 untouched until manual retry, no starvation/duplicates, correct next schedule. |
| WAB-W007 | P0 | Seed 41 rule audience → pause between first 40 and continuation → cron tick → Run now. | Cron obeys pause; manual Run now sends remaining 1, stays paused. |
| WAB-W008 | P0 | Seed 500 fixed IDs → select 1,000 queue IDs → attempt Replace saved audience with 1,000. | Validation blocks >500 and preserves original audience, no silent truncation. |
| WAB-W009 | P0 | Tenant A and B both have same party name/reference, different invoice PDFs → attempt send A with B id. | No cross-tenant PDF/data exposure even through duplicate reference numbers. |
| WAB-W010 | P0 | Signed webhook request races send completion and another status replay. | Monotonic delivered/read final state; no duplicate rows or data regression. |
| WAB-W011 | P0 | Meta accepted upload/post but app crashes before `providerMessageId` persistence; restart and retry. | Potential duplicate risk reproduced and reported; safe mitigation/uncertain outcome guidance instead of declaring sent exactly once. |
| WAB-W012 | P0 | Successful send → send subsequent automation independent cycle in same hour → inspect history totals. | Both logged per spec; Amount reminded deduped once/receivable; stakeholder decision on notification fatigue noted. |
| WAB-W013 | P1 | Create automation dynamic overdue → new invoices added mid-period → 40-batch continuation. | New matching invoices included without reprocessing completed IDs; no indefinite pagination starvation. |
| WAB-W014 | P1 | Auto run one batch → modify schedule without changing next-run intention → verify new cycle and remaining work. | Follows explicit schedule edit semantics; old attempt rows not wiped; detect accidental duplicate on schedule change. |
| WAB-W015 | P0 | Company sends from own ready WABA → owner connection degrades mid-send → retry. | No fallback to platform account; correct sender once restored; no cross-brand outbound. |
| WAB-W016 | P1 | Test send success → actual send → test send failure/retry → export history. | Test messages never consume customer cycles or Amount reminded; all history triggers and CSV correctly labeled. |
| WAB-W017 | P0 | Stale authorized UI after permissions removed; deep link to retry, direct create, direct contact save. | Every action denied at server with zero DB/outbound effects. |
| WAB-W018 | P1 | 3-stage outage: DB read fails, PDF fails, Meta 429; recover sequentially. | Correct failure surfaced at each stage, retries bounded, no duplicate financial/outbound side effects, no global stuck state. |
| WAB-W019 | P0 | Attack CSV with fields starting whitespace + `=HYPERLINK(...)`, text quote/newline and Unicode. | Spreadsheet-safe CSV remains valid after import; no formula execution. |
| WAB-W020 | P1 | Replace active automation's template in DB with disallowed notice then trigger cron. | No sending invalid template; failure/audit actionable; other rules unaffected. |
| WAB-W021 | P1 | Let schedule queue last 40 rows until Karachi midnight / week boundary. | Correct cycle assigned per execution contract; no previous-cycle rows silently abandoned or duplicated. Flag ambiguity if audience spillover straddles cycle transition. |
| WAB-W022 | P0 | Flood concurrent cron and manual calls during webhooks, with random delays and deterministic fault seed. | No cross-tenant sends, opt-out violations or same-cycle duplicate provider calls; all DB invariants hold. |
| WAB-W023 | P1 | Simulate missing billing schema at app start, later apply migration and refresh without restarting browser. | UI recovers, correct three templates seeded, no stale no-schema state. |
| WAB-W024 | P0 | Fuzz server action inputs with arbitrary IDs, malformed dates, recursion, Unicode, oversized strings and foreign references. | Strict bounds, safe validation, no unexpected DB writes, 500s, secret exposure or query injection. |

## 4. Must-inspect source paths and test seams

Use the supplied source-map §15 as the initial inventory and confirm in the actual repository:

| Layer | Likely files | Required verification |
|---|---|---|
| Page authorization | `src/app/(erp)/collections/whatsapp/page.tsx`; `src/lib/permissions/catalog.ts`; `src/lib/nav.ts` | Route gating, composite permissions, superadmin company mode, sidebar visibility |
| Actions and service | `src/actions/whatsapp-billing.ts`; `src/lib/collections/whatsapp-billing/service.ts` | Tenant scoping, input validation, re-read eligibility, audit, DB claims/side effects |
| Workspace state | `src/components/collections/whatsapp-billing-workspace.tsx`; `src/lib/collections/whatsapp-billing/workspace.ts` | URL state, `keepMounted`, filters, cross-page selection and caps, locks/guards |
| Pending + composer | `pending-queue.tsx`, `billing-filters.tsx`, `reminder-composer.tsx`, `recipient-numbers.tsx`, `contact-dialogs.tsx` (under `src/components/collections/whatsapp-billing/`) | UI states, recipient saves, hydration, inline previews, no preview side effects |
| Templates, rules, history | `templates-panel.tsx`, `automations-panel.tsx`, `automation-editor.tsx`, `history-panel.tsx` | All tab actions, filters, batching, retry/export, permission-based visibility |
| Schedule/render | `src/lib/collections/whatsapp-billing/schedule.ts`; `render.ts`; `src/lib/whatsapp/templates.ts` | Karachi and IANA calendar math, cycle keys, approved named-param render |
| Documents/provider | `resolve-document.ts`, `document-pdf.ts`, `document-metadata.ts`, `party-send.ts`, `provider.ts` (under billing lib) | Latest invoice resolver, PDF bytes, Meta upload+POST, 3 retries, own/platform account |
| Webhook | `src/app/api/whatsapp/billing-webhook/route.ts` | Auth/HMAC, idempotency, atomic monotonic status. The billing cron route and `vercel.json` were removed. |
| Database | ORM schema + actual migrations/indexes + audit log implementation | Constraints, uniqueness, safe deletes, decimal accuracy, query plans, tenancy |

**Project discovery rule:** the source document is a behavioral contract, not proof of implementation or test coverage. If paths are renamed or code differs, update the traceability report with the actual path; still evaluate against stated behavior. If `../WHATSAPP-BILLING.md` exists in the repository, read it for approved env/sandbox setup and webhook configuration, but do not assume it was included in the uploaded document.

## 5. Recommended automation architecture for the test agent

### Layer 1: deterministic unit tests

Use the project's existing test framework (do not force a new one unnecessarily). Exercise pure phone parsing, date/age and period bounds, status rank, active filter composition, stable sorting, 1,000 selection merge cap, 500 audience cap, notice sanitization, CSV escaping, amount threshold, PDF metadata/filename, ISO week/calendar quarter, timezone `nextRunAt` and cycle generation. Prefer table-driven parameterized tests. Ensure deterministic fake time and fixtures.

### Layer 2: DB-backed integration tests

Run against disposable schema/DB with migrations/indexes applied. Test actions with actual authorization context, service calls, unique claims, retries, tenant isolation, creation/edit of rules, audit and constraint enforcement. For concurrency, launch genuinely parallel requests/processes (not two awaits in one sequential loop), synchronize at claim/send boundaries with barriers, and assert both DB rows and intercepted outbound call counts. Assert the **absence** of side effects on unauthorized/invalid operations.

### Layer 3: provider/document contract tests

Mock external Meta transport at the HTTP boundary and assert requests and response handling exactly. Inject success, error classes, timeout, request connection reset, duplicate delivery IDs and 429/500. For webhooks, build signed fixtures over **raw UTF-8 bytes**. For PDF, verify bytes are PDF, inspect text and document-specific values; visually smoke-test layout for Unicode and large amounts. Run one sandbox Meta test-recipient test only if explicitly allowed and all guards pass; never use a real receivable contact.

### Layer 4: browser end-to-end (E2E)

Cover the four role views on desktop and mobile, tab state/URL, responsive queue/card, every drawer, filters/selection, composer preview, mocked send progress/results, test-send, rules, history, retry and CSV. Capture traces on failure. Intercept only the external provider; allow the browser to use real staging application/server actions and test DB.

### Layer 5: chaos/property-based and extended regression

Use deterministic random seeds to generate open/closed receivables, varied dates/timezones, mixed phones, company contexts, concurrent action ordering, provider outcomes and webhook arrival permutations. Essential properties:

```text
PROP-01 No customer send when closed, deleted, balance <= 0.005, opted-out or invalid phone at server check.
PROP-02 No outbound request under unauthorized actor, cross-tenant target or unsupported template.
PROP-03 For one tenant+receivable+cycle: at most one active claim and one safely attributable accepted send (verify external ambiguity separately).
PROP-04 All outbound templates are erp_party_document, with correct tenant, live party/amount and matching attachment.
PROP-05 Failed-to-queued retry never creates a new message row; non-failed retry never sends.
PROP-06 Delivery/read state never regresses after any permutation of concurrent valid webhook events.
PROP-07 At most 40 *new attempted invoices* per single automation invocation, no duplicate attempts within cycle.
PROP-08 Aggregate KPI/export/selection values equal DB oracle queries under the same tenant+filters.
PROP-09 Paused automation is never run by cron, but Run now may process up to 40.
PROP-10 No production credentials/customer communications are touched during tests.
```

### Data oracle and side-effect accounting for send cases

For every send/test/retry/automation scenario record:

```text
Receivable(before) -> server revalidation -> cycle/claim (insert or failed→queued)
-> resolved invoice (collection invoice or payment request)
-> generated PDF (hash, filename, inspected text)
-> Meta upload count and media id -> Meta POST count/payload/recipient/provider id
-> WhatsAppBillingMessage(after) -> audit row(s) -> queue/history/TODAY projected state
```

A valid **skipped** result should generally produce **zero Meta posts**; a valid **failed** result may leave one reused or newly failed message row, depending on when it fails. A provider-accepted-but-not-persisted case is *ambiguous*, not a safe green pass: mark it a possible duplication exposure and require an operationally sound recovery approach.

## 6. Known ambiguities / high-value design reviews (do not assume bugs)

These must be raised as **DECISION_REQUIRED** when the implementation cannot be reconciled with the supplied specification:

1. **Per-invoice vs per-party opt-out:** UI says “Do not message this party,” but writes `Receivable.doNotMessage`. Should one party's opt-out propagate to other receivables? Existing specification only establishes per-receivable storage. This may be a consent/compliance concern, not merely a UX issue.
2. **Exactly-once external delivery is not guaranteed by a DB unique index:** if Meta accepts a POST but the app crashes before persisting provider ID, retry can duplicate an external message. Inspect provider idempotency support and design a queued/unknown/reconciliation pathway; do not invent guarantee.
3. **Stuck queued rows:** unique cycle stops duplicate requests but can block recovery after process death. Specify a safe stale-claim lease/reaper procedure without blindly resending ambiguous requests.
4. **Automation crossing period boundary:** when 85 invoices require hourly continuation and midnight changes the cycle, determine whether unfinished prior cycle audience carries over, resets or is abandoned. Avoid unintended twice-in-one-day reminders.
5. **Scheduler 60-second cap:** one cron invocation loops *all due automations*, with potentially 40 PDF render/uploads per rule. Quantify realistic throughput; plan checkpointing/queuing if over budget.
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

## 7. Release blocking criteria

**Block release** if any of these are detected: real/sandbox recipient routing ambiguity; send despite opt-out/paid/deleted/zero balance; cross-tenant data read or write; missing action-level permission enforcement; duplicate external send under a reproducible race; wrong invoice PDF or balance; fraudulent webhook status changes; error paths that falsely record delivered/sent; automation runaway or repeating same batch without advancing; failed retry creating duplicate customer messages; secrets exposed in exports/logs; or uncontrolled production writes during tests.

A release may proceed with documented P2/P3 defects only after product owner accepts them and all P0 and P1 cases pass or carry an explicit approved exception. Any unresolved **DECISION_REQUIRED** affecting financial accuracy, opt-out, data isolation, or message duplication must be treated as P0 risk until resolved.

## 8. Required artifacts from the executing AI agent

Output these files **after actually running tests** (not as fabricated placeholders):

- `reports/whatsapp-billing-test-results.json`: per-ID machine-readable results with severity, fixture, evidence/trace path, expected, actual, defect ID, original status and retest status.
- `reports/whatsapp-billing-test-report.md`: tested modules, environment isolation, totals by P0/P1/P2/P3 and PASS/FAIL/BLOCKED/DECISION_REQUIRED, executed test commands, coverage/traceability, observed failure sequences and recommended release status.
- `reports/whatsapp-billing-bugs.md`: one entry per confirmed defect including business impact, reproduction, expected vs actual, root cause, changed paths, tests added, patch commit and retest evidence.
- `reports/whatsapp-billing-open-decisions.md`: only scenarios whose behavior is genuinely unspecified; state risks, viable alternatives and requested owner decision.
- New/updated automated tests in repository and **minimal verified bug fixes**. Include migrations and rollback strategy only if schema change is unavoidable.

### Suggested JSON result object

```json
{
  "test_id": "WAB-I004",
  "priority": "P0",
  "status": "FAIL",
  "environment": "isolated-staging",
  "code_revision": "<git-sha>",
  "actor": "U-SEND",
  "tenant": "T-A",
  "fixture": "R-OPEN",
  "expected": "One outbound POST for one manual cycle under two-tab race",
  "actual": "<observed outcome; never fabricate>",
  "db_assertions": "<redacted query/result reference>",
  "provider_calls": "<mock transport trace reference>",
  "screenshot_or_trace": "<artifact reference if present>",
  "defect_id": "<issue id or null>",
  "fix_commit": "<sha or null>",
  "retest_status": "<PASS/FAIL/BLOCKED/not run>"
}
```

### Suggested defect format

```text
Defect: WAB-BUG-### — concise title
Severity: P0/P1/P2/P3
References: WAB-XXXX, source spec §N, changed source files/lines
Precondition: tenant/actor/fixture/clock/provider mode
Steps: reproducible numbered actions
Expected: precise UI + DB + outbound behavior
Actual: exact mismatch and count of external side effects
Evidence: redacted SQL diff, request/response, logs, screenshot
Root cause: minimal technical cause (not speculative)
Fix: changed logic/schema + why correct
Regression: test name/command, result and confidence limits
Side effects: migration/rollback/operational precautions
```

## 9. Copy-paste execution instruction for the coding / SQA agent

> You are the senior SQA lead and bug-fix engineer for the WhatsApp Billing module. Read this **entire** QA plan and the original *WhatsApp Billing — use cases, user flows, UI, and data flow* specification. You have repository and DB access, but you **must** use a disposable isolated database and intercepted Meta transport; never contact real customers or mutate production. Map each test ID to actual code, fixtures and oracles. Run baseline checks, then implement/execute all P0, P1 and P2 scenarios, including true parallel races, timezone travel, malicious direct server action calls, PDF verification, webhook signatures and Meta failure injection. For every scenario record independent UI/API/DB/provider evidence, never infer PASS from a toast alone. Detect and fix confirmed defects using minimal safe patches and automated regression tests. Rerun all impacted tests and full smoke regressions. Don't silently change specifications. Report blocked and product-decision cases separately; do not claim a test ran unless it did. Produce the reports described in §8 and a go/no-go release recommendation with residual risks.

---

**End of test specification.** All WAB-* cases above are designed from the uploaded product flow plus explicitly labeled SQA failure/hardening hypotheses. Code inspection and execution are still required to establish actual defects.
