# WhatsApp Billing — implementation-targeted SQA test plan

**Version:** 1.0  
**Prepared:** 2026-10-24  
**Module:** `/collections/whatsapp`  
**Source basis:** supplied *WhatsApp Billing — use cases, user flows, UI, and data flow* (1,151 lines), especially §§2–15.  
**Execution state:** **NOT RUN**. No repository checkout, live database, deployment, network environment or Meta test credentials were supplied; this is a specification-grounded execution plan, not a claim that source code or runtime behavior was inspected.  
**Scope:** 375 individual tests across 15 domains; 122 P0, 252 P1, 1 P2.

## Acceptance and execution contract

A test agent with repository, staging database and deployment access must implement/run these cases rather than merely scan the code. For each test, record **actual result, assertion evidence (query/log/test run/screenshots), status PASS/FAIL/BLOCKED**, environment, commit SHA, actor/tenant and timestamp. Do **not** mark a case PASS from code inspection alone when runtime or database behavior is asserted. Use a sandbox tenant and intercepted Meta provider; never send bulk tests to customer numbers. Do not alter production receivables. File every confirmed mismatch in the defect report with reproducible evidence and run regression after a fix.

**Priorities:** P0 = release-blocking security/privacy, wrong recipient, duplicate send, missed automation, irreversible state/money issue; P1 = core correctness, validations, resilience, accessibility; P2 = lower-impact usability/documented navigation.  
**Result vocabulary:** NOT RUN, PASS, FAIL, BLOCKED, N/A (with justification). **Every case currently has NOT RUN**, and the Actual/evidence column must be filled at execution.

### Minimum environment and deterministic data

1. **Two isolated tenants (A and B)**, each with admin, view-only, send-only, automate-only, and superadmin-in-company test identities. Set combinations of `collections.receivables.view`, `collections.whatsapp.view`, `.send`, `.automate`, plus disabled Collections module.
2. **Receivable matrix:** pending/invoice_ready/sent/under_process/disputed/paid/written_off/deleted; partial and full payment; boundaries 0.0049/0.0050/0.0051; missing/invalid/Pakistani/Saudi/E.164 phone; opt-out; missing and future/past due date; company/employee/individual; overlapping names; invoice variants (none, valid, void, merged, multiple).
3. **Messages:** queued/sent/delivered/read/failed, unknown status, manual/automation/test, created/sent/delivered across Karachi midnight; ambiguous provider outcomes; duplicate cycle and provider IDs in isolated fixtures.
4. **Calendars:** injectable clock/timezone with Asia/Karachi midnight, week/month/quarter/year boundaries, leap day and a daylight-saving timezone. Do not mutate the host clock in shared test environments.
5. **Controlled integrations:** Meta Cloud API/upload emulator with HTTP 200/400/429/5xx, code 131000, timeout, missing id, callback ordering and latency; Chromium PDF success/failure; webhook signature generator; cron invocation harness; server action direct-call harness; DB/audit assertions.
6. **Volume datasets:** >20,000 open receivables, >5,000 history messages, 1,001 selectable records, 501 search hits, 85 matching automation rows, up to 40 queued PDFs; keep production-safe fixtures isolated.

### Source inspection and test orchestration

Inspect `src/actions/whatsapp-billing.ts` first to enumerate **all** exported actions and their auth gates; inspect `src/lib/collections/whatsapp-billing/` for parsing, query and send logic; compare UI behavior in components under `src/components/collections/whatsapp-billing/`, plus `whatsapp-billing-workspace.tsx`. Inspect the two API routes, Supabase migrations, `vercel.json`, and shared collections/WhatsApp functions. For every P0/P1 relevant test, combine UI/integration assertions with DB state and external mock call counts. Use unique fixture identifiers `QA-WAB-A-*` and `QA-WAB-B-*`. Capture before/after row snapshots and provider request log; restore DB snapshots and environment flags after every test. Use barriers or fake time to force races (ordinary sequential runs do **not** verify concurrency).

**Coverage map**

| Domain | Tests | Key files / behavior |
| --- | ---: | --- |
| Environment, fixtures, schema and data integrity (`SET`) | 20 | §§4, 12, 15; Supabase billing migrations |
| Authentication, permissions, roles and tenant isolation (`ACL`) | 22 | §§2, 3, 12; page.tsx, actions/whatsapp-billing.ts |
| Open receivables, invoice resolution, status and KPIs (`QUE`) | 28 | §§4, 5; service.ts, billing-age.ts, resolve-document.ts |
| Search, date filters, sorting, pagination and URL state (`URL`) | 30 | §§3, 4, 5.1–5.2; billing-url-state.ts, billing-filters.ts |
| Selection, bulk audiences and cross-page state (`SEL`) | 22 | §§5.3–5.5; workspace.ts, pending-queue.tsx |
| Contact editing and eligibility (`CON`) | 17 | §§4, 5.6–5.7, 6.2; phone.ts, contact-dialogs.tsx, recipient-numbers.tsx |
| Composer, manual sending, cycles and concurrency (`CMP`) | 30 | §§6.1–6.4; reminder-composer.tsx, sendBillingReminder |
| Document selection, PDF correctness, templates and provider payload (`PDF`) | 29 | §§1, 6.4–6.6; resolve-document.ts, document-pdf.ts, render.ts, party-send.ts |
| Notice templates, sample preview and test sends (`TPL`) | 20 | §§1, 6.5, 7–8; templates-panel.tsx, contact-dialogs.tsx |
| Automation creation, editing, filters, next-run math and CRUD (`AUT`) | 34 | §§9.1–9.4; automation-editor.tsx, schedule.ts, whatsapp-billing.ts |
| Automation runs, cycles, locking, hourly cron and resilience (`RUN`) | 31 | §§9.3, 9.5–9.6; service.ts, schedule.ts, cron route |
| Delivery history, summary metrics, filters, retry and persistence (`HIS`) | 30 | §§10.1–10.5; history-panel.tsx, service.ts |
| Meta webhook handshake, HMAC, status ordering and tenant safety (`WH`) | 24 | §§6.4, 11; webhook route, provider message id index |
| CSV export correctness, safety and access (`CSV`) | 12 | §§2, 10.6; history export server action |
| Security, privacy, performance, accessibility, regression and recovery (`SEC`) | 26 | §§2–3, 5, 6, 9, 11–15; cross-module |

## Executable test catalog

### SET — Environment, fixtures, schema and data integrity

**Source anchors:** §§4, 12, 15; Supabase billing migrations.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **SET-001** | P0 | Disposable database with full migrations | Apply the three named billing migrations in order; introspect billing tables and indexes | Tables, FKs, partial uniqueness and lookup indexes match the documented relationships; no migration errors. | — | NOT RUN |
| **SET-002** | P0 | Earlier migration introduced a unique tenant/metaTemplateName constraint | Apply 20261023140000_whatsapp_billing_shared_template.sql; seed all three notices with the shared Meta name | Three notice rows coexist per tenant; obsolete unique constraint removed. | — | NOT RUN |
| **SET-003** | P0 | Tenants A and B seeded | Insert same receivable referenceNo, invoice number and cycle key under both tenants | No cross-tenant uniqueness collision or reference linkage. | — | NOT RUN |
| **SET-004** | P0 | Receivable and WhatsAppBillingMessage columns available | Inspect FK and delete semantics for receivableId and automationId; delete a rule in a fixture | Message history survives automation deletion; no orphan or FK failure blocks delete. | — | NOT RUN |
| **SET-005** | P0 | Two concurrent first visits to tenant without templates | Request queue/templates from separate sessions simultaneously | Exactly the three named notice rows are seeded once; no duplicate and no partial template set. | — | NOT RUN |
| **SET-006** | P1 | Legacy tenant with 3 deprecated Meta template names | Load templates; inspect persisted names and displayed choices | Legacy values normalize to erp_party_document; all three notice types remain accessible. | — | NOT RUN |
| **SET-007** | P1 | Tenant with only 1 or 2 template rows | Load templates; inspect available notices and default | Missing notices are not silently added if spec says seed only at zero; UI handles missing options without a broken selection. | — | NOT RUN |
| **SET-008** | P0 | Open receivable with associated two collection invoices, one void and one merged | Load queue and PDF resolver | Only latest non-void, unmerged invoice qualifies; fallback is reference/payment request when none qualify. | — | NOT RUN |
| **SET-009** | P0 | Receivable with amountPaid greater than amountTotal | Load queue and attempt send action with its id | Negative/zero balance excluded and send skipped without producing PDF, message, or audit send. | — | NOT RUN |
| **SET-010** | P1 | Receivable changed by another Collections workflow | Update amountPaid/status in transaction; reload WhatsApp queue | Same current Receivable row is reflected; no shadow invoice copy or stale outstanding balance. | — | NOT RUN |
| **SET-011** | P0 | Two actors updating doNotMessage/phone | Perform simultaneous writes; inspect final Receivable row and audit events | Last-write behavior is explicit, no unrelated financial columns overwritten, and each committed change auditable. | — | NOT RUN |
| **SET-012** | P1 | Receivable with fractional money around 0.005 | Create balances 0.0049, 0.0050, 0.0051; load queue and send guard | First two are closed by epsilon check; 0.0051 remains open consistently across queue, selection and send. | — | NOT RUN |
| **SET-013** | P0 | One receivable with two simultaneous same-cycle sends | Invoke action concurrently; query unique key (tenantId,receivableId,cycleKey) | At most one row and one external send for that cycle. | — | NOT RUN |
| **SET-014** | P1 | Test message receivableId NULL, unique test UUID cycle key | Send two different tests; inspect rows/index behavior | Both tests persist independently; partial unique index does not block legitimate tests. | — | NOT RUN |
| **SET-015** | P1 | Tenant with 20,001 open receivables | Load queue total/KPIs and compare direct DB truth | Truncation at the documented 20,000 ceiling is surfaced or corrected, not silently reported as exhaustive figures. | — | NOT RUN |
| **SET-016** | P0 | SQL privileges and RLS policies available | Query each WhatsApp table under two tenant-user contexts and service role | Client/session scope prevents cross-tenant reads and writes; service role code always applies tenant checks. | — | NOT RUN |
| **SET-017** | P1 | Corrupt status or unknown template references in fixtures | Open queue, history, automation list | Unknown statuses show Not Sent/defined fallback; unavailable notices do not crash rendering. | — | NOT RUN |
| **SET-018** | P1 | Missing billing tables / PGRST205 response injected | Load queue; attempt select/compose/test | schemaReady=false, unavailable state visible, no sending or selection controls; receivable counts behave as documented. | — | NOT RUN |
| **SET-019** | P1 | Repaired schema after previous missing-table load | Refresh queue/templates | Previously unavailable view recovers without stale schemaReady=false. | — | NOT RUN |
| **SET-020** | P0 | Connection, Meta and PDF mocks installed | Prove outward HTTP call interception using a test recipient; inspect ledger | Tests never send to real customer numbers; Meta payload/response, timestamps and audit are observable. | — | NOT RUN |

### ACL — Authentication, permissions, roles and tenant isolation

**Source anchors:** §§2, 3, 12; page.tsx, actions/whatsapp-billing.ts.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **ACL-001** | P0 | Unauthenticated browser | Navigate directly to /collections/whatsapp and call each exported server action | Route and actions refuse access; zero sensitive data returned or modified. | — | NOT RUN |
| **ACL-002** | P0 | Authenticated session without collections.whatsapp.view | Open route directly and via sidebar | Permission redirect occurs; no protected queue, rules or history HTML leaked. | — | NOT RUN |
| **ACL-003** | P0 | whatsapp.view but no collections.receivables.view | Open route and invoke list/actions | Redirects to /collections; direct actions denied. | — | NOT RUN |
| **ACL-004** | P1 | View-only user with both required view keys | Visit all four tabs | Queue data, templates preview, rules read-only and history/export visible; checkboxes and mutations hidden. | — | NOT RUN |
| **ACL-005** | P0 | View-only user | Invoke sendWhatsAppBillingOne and retryWhatsAppBillingMessage bypassing UI | Action denies; no message insertion, provider call or audit send. | — | NOT RUN |
| **ACL-006** | P0 | View-only user | Invoke updateWhatsAppBillingPhone, previewWhatsAppBilling and test action bypassing UI | Every send-key action denied and stored phone/opt-out remain unchanged. | — | NOT RUN |
| **ACL-007** | P0 | View-only user | Invoke create/edit/delete/pause/run-automation actions bypassing UI | Every mutate automation action denied with no DB or provider effects. | — | NOT RUN |
| **ACL-008** | P1 | User with whatsapp.send but no whatsapp.automate | Open queue, templates, automations, history | Select, compose, edit contact, test and retry available; automation mutation controls absent. | — | NOT RUN |
| **ACL-009** | P1 | User with whatsapp.automate but no whatsapp.send | Select invoices, choose notice, open automate drawer | Fixed audience accepted; composer/test/retry remain hidden; Use notice does not open composer. | — | NOT RUN |
| **ACL-010** | P0 | Automation-only user | Call sendWhatsAppBillingOne and test action directly | Send actions denied despite selection permission. | — | NOT RUN |
| **ACL-011** | P0 | Send-only user | Call createAutomation, runAutomation, toggleActive directly | Automation writes denied even with send rights. | — | NOT RUN |
| **ACL-012** | P0 | Admin at tenant A | Pass tenant B receivableId to selection, contact update, preview and send | Not found/denied; no response reveals B record and no B mutation. | — | NOT RUN |
| **ACL-013** | P0 | Admin at tenant A | Pass tenant B templateId in send, preview, automation create and test | Cross-tenant template is rejected and never used in Meta payload. | — | NOT RUN |
| **ACL-014** | P0 | Admin at tenant A | Pass tenant B automation id to view/edit/toggle/run/delete | Denied/not found; B rule and history unchanged. | — | NOT RUN |
| **ACL-015** | P0 | Admin at tenant A | Pass tenant B message id to retry and details | Denied/not found; no B retries or metadata leakage. | — | NOT RUN |
| **ACL-016** | P0 | Admin at tenant A | Set URL search/date filters that match only tenant B rows | A remains empty with zero aggregates; no B rows in CSV. | — | NOT RUN |
| **ACL-017** | P0 | Company permissions revoked mid-tab session | After rendering UI, disable send key; invoke previously available action | Server re-authorizes and denies; old canSend flag not trusted. | — | NOT RUN |
| **ACL-018** | P0 | Superadmin impersonating tenant A | Invoke A action with B resource id and inspect created rows | Superadmin bypasses permission keys but never tenant boundaries. | — | NOT RUN |
| **ACL-019** | P1 | Company Collections module disabled | Attempt direct navigation and exported action | All related functions deny/redirect despite stale client flags. | — | NOT RUN |
| **ACL-020** | P1 | User with only whatsapp.view and receivables.view | Export filtered history | CSV export succeeds without send rights; respects tenant and caps. | — | NOT RUN |
| **ACL-021** | P0 | User passes manipulated client canSend=true or canAutomate=true | Replay server actions with unauthorized identity | UI flags have no effect on server authorization. | — | NOT RUN |
| **ACL-022** | P1 | User changes active company while previous tab remains mounted | Refresh, send or edit a saved selection | Previous tenant selection, templates and data cannot be acted upon in the new tenant. | — | NOT RUN |

### QUE — Open receivables, invoice resolution, status and KPIs

**Source anchors:** §§4, 5; service.ts, billing-age.ts, resolve-document.ts.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **QUE-001** | P0 | Fixture with deletedAt populated | Load queue and all matching selection windows | Soft-deleted receivable absent, cannot compose or send by stale id. | — | NOT RUN |
| **QUE-002** | P0 | Receivables with statuses paid and written_off, positive balances | Load queue; force direct send | Excluded from all queue counts and skipped on send. | — | NOT RUN |
| **QUE-003** | P0 | Pending receivable with zero/negative balance | Load queue and KPIs | Absent from open candidate set and outstanding aggregates. | — | NOT RUN |
| **QUE-004** | P1 | Open status invoice_ready, sent, under_process, disputed | Load queue and status filter | All remain eligible candidates if balance positive; collection status not confused with WhatsApp delivery status. | — | NOT RUN |
| **QUE-005** | P1 | Receivable with exactly 0.005 outstanding | Load queue/KPIs | Excluded according to epsilon cutoff. | — | NOT RUN |
| **QUE-006** | P1 | Receivable with 0.006 outstanding | Load queue/KPIs | Included; formatted amount and totals consistent. | — | NOT RUN |
| **QUE-007** | P0 | Multiple CollectionInvoices for one receivable with timestamp ties | Load queue and send document; compare chosen invoice | Stable, documented tie-break or deterministic newest record; never attach random/wrong invoice. | — | NOT RUN |
| **QUE-008** | P1 | Only void or merged-away CollectionInvoices | Load queue then preview | referenceNo shown; hasCollectionInvoice=false; PDF is Payment request. | — | NOT RUN |
| **QUE-009** | P1 | Valid latest unmerged CollectionInvoice exists | Load queue and preview | collection invoice number used in table, search, preview PDF filename and send attachment. | — | NOT RUN |
| **QUE-010** | P1 | Collection invoice becomes void after composer preview | Send targeted receivable | Server re-resolves and attaches correct latest unvoided invoice or fallback, never stale void PDF. | — | NOT RUN |
| **QUE-011** | P1 | Receivable missing referenceNo and no collection invoice | Load queue, preview and PDF | Safe fallback/validation; no crash or PDF for an unrelated invoice. | — | NOT RUN |
| **QUE-012** | P1 | No WhatsAppBillingMessage rows | Load queue | Status shows Not Sent; lastSentAt blank; no database not_sent row generated. | — | NOT RUN |
| **QUE-013** | P1 | Latest message status queued/sent/delivered/read/failed | Load queue for each latest status | Correct pill colors/labels and stored latest message date shown. | — | NOT RUN |
| **QUE-014** | P1 | Two message rows with same createdAt for different cycles | Load queue | Latest message has deterministic tie-break; status does not randomly change between refreshes. | — | NOT RUN |
| **QUE-015** | P1 | Queue has message with unknown/legacy status | Load queue | Not Sent fallback without crash, history remains reviewable. | — | NOT RUN |
| **QUE-016** | P1 | Mobile Pakistan local valid, Saudi local valid, explicit E.164 valid | Load queue | Each is selectable when not opted out and positive balance. | — | NOT RUN |
| **QUE-017** | P1 | Landline, malformed international code, blank number, and letters | Load queue | Row visible, unselectable, with correct Missing phone or Invalid phone hint. | — | NOT RUN |
| **QUE-018** | P0 | Valid number but doNotMessage=true | Load queue and open details | Row visible but unselectable, clearly Opted out and no send path. | — | NOT RUN |
| **QUE-019** | P1 | Due date yesterday, today, tomorrow in Karachi | Load on a frozen clock | ageDays=1,0,0 respectively; overdue count includes only yesterday. | — | NOT RUN |
| **QUE-020** | P1 | Due date missing/invalid | Load queue and apply bounded period | No due date displayed, ageDays=0, excluded from bounded date search. | — | NOT RUN |
| **QUE-021** | P1 | Local date around 00:00 Asia/Karachi | Freeze clock at 23:59:59 and 00:00:01 | Due/overdue age and calendar boundary switch on Karachi date not server timezone. | — | NOT RUN |
| **QUE-022** | P1 | Filtered set spans three pages | Compare Outstanding/Ready/Overdue/Needs attention to direct DB counts | KPIs sum/count all matching rows, not only visible page. | — | NOT RUN |
| **QUE-023** | P1 | One opted-out overdue receivable | Load KPIs | Counts under Overdue and Needs attention; not Ready to remind. | — | NOT RUN |
| **QUE-024** | P1 | Dataset with huge money and fractional cents | Load queue/KPIs and inspect pkr formatting | Monetary total accurate without floating-point drift; no scientific notation or NaN. | — | NOT RUN |
| **QUE-025** | P1 | One receivable paid via Pending Cash List | Without full reload, refresh WhatsApp Billing | Updated status/balance/eligibility consistent with shared Receivable. | — | NOT RUN |
| **QUE-026** | P1 | Queue temporarily returns server error | Load/refresh and press Try again | Accessible error alert appears; retry reloads without losing unrelated tab state. | — | NOT RUN |
| **QUE-027** | P1 | Empty tenant; filtered empty tenant | Load queue with and without filter | Correct distinct empty messages; Clear filters available only on filtered empty state. | — | NOT RUN |
| **QUE-028** | P1 | More than one latest message candidate across tenants | Query A queue while B has newer same receivable reference | A never displays B status or last sent timestamp. | — | NOT RUN |

### URL — Search, date filters, sorting, pagination and URL state

**Source anchors:** §§3, 4, 5.1–5.2; billing-url-state.ts, billing-filters.ts.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **URL-001** | P1 | Default page URL | Load with no query params | Pending tab, dueDate ascending, page 1, pageSize 25, no unnecessary defaults in URL. | — | NOT RUN |
| **URL-002** | P1 | Deep links ?tab=monthly/templates/logs | Open each URL from a new browser session | Correct tab appears and resources load; refresh preserves tab. `?tab=automations` opens Monthly and rewrites to `tab=monthly`. | — | NOT RUN |
| **URL-003** | P1 | Deep link ?tab=not-real | Load URL | Falls back to Pending cash safely. | — | NOT RUN |
| **URL-004** | P1 | Queue search with exact party, phone, referenceNo | Enter each term and wait 300ms | Matches correct tenant records; new search resets page 1 and clears selection. | — | NOT RUN |
| **URL-005** | P1 | Collection-invoice display number differs from receivable referenceNo | Search invoice number | Correct open receivable found, not merely referenceNo matches. | — | NOT RUN |
| **URL-006** | P1 | Search includes percent, underscore, backslash or 121+ characters | Submit value directly in URL/action | Wildcards escaped/removed as described, capped, no broad accidental matches or error. | — | NOT RUN |
| **URL-007** | P1 | 501 collection invoice numbers match search lookup | Search a common substring; compare direct DB result | Search cap behavior identified and no misleading total presented as complete without explicit limit. | — | NOT RUN |
| **URL-008** | P1 | User types rapidly with 300ms debounce | Enter a, ab, abc with variable network latency | Final results and URL reflect abc only; stale previous response cannot overwrite them. | — | NOT RUN |
| **URL-009** | P1 | This week period with frozen Monday and Sunday | Apply This week | Range exactly Monday–Sunday in Asia/Karachi, inclusive. | — | NOT RUN |
| **URL-010** | P1 | This month on first/last day including leap February | Apply This month | Accurate inclusive month boundaries and expected matching dates. | — | NOT RUN |
| **URL-011** | P1 | This quarter in January/April/July/October boundaries | Apply This quarter | Quarter boundaries correct across year transition. | — | NOT RUN |
| **URL-012** | P1 | Custom period missing from or to | Open drawer and press Apply | Apply blocked with expected validation; URL and live filters unchanged. | — | NOT RUN |
| **URL-013** | P1 | Custom from date later than to | Press Apply and call server with forged range | Both client and server reject or return a controlled validation error. | — | NOT RUN |
| **URL-014** | P1 | Custom from equals to | Apply custom range | Includes that Karachi calendar date only. | — | NOT RUN |
| **URL-015** | P1 | Date field due vs invoice | Apply each with fixtures having distinct dates | Only chosen field controls range; missing chosen dates excluded. | — | NOT RUN |
| **URL-016** | P1 | Party type/company, employee and individual seeded | Apply each choice | Correct type-specific rows; AND conjunction with status/search/overdue. | — | NOT RUN |
| **URL-017** | P1 | Employee name and party name options from open unfiltered set | Open filter drawer after narrow search | Options still reflect open audience for tenant, not only page/filter slice. | — | NOT RUN |
| **URL-018** | P1 | Party and employee with same display name in different types | Apply exact filters | No accidental OR/substring matching; expected exact field semantics. | — | NOT RUN |
| **URL-019** | P1 | Status collection filters Pending/Invoice Ready/Sent/Under Process/Disputed | Apply each | Filters use Receivable status, not WhatsApp delivery; paid/written_off absent. | — | NOT RUN |
| **URL-020** | P1 | Queue with dates missing and sort dueDate ascending/descending | Sort in both directions | Null due dates sort last when oldest-first; inverse ordering deterministic. | — | NOT RUN |
| **URL-021** | P1 | Every sort option populated | Exercise dueDate/invoiceDate/amount/balance/age/lastSent/invoiceNo/partyName asc/desc | Results reflect documented keys; data in hydrated sort fields matches final order. | — | NOT RUN |
| **URL-022** | P1 | >pageSize matches and page=2 | Change sort/filter, then refresh | Page resets to 1 as documented; page-only movement does not reset ordering or selection. | — | NOT RUN |
| **URL-023** | P1 | pageSize changed from 25 to 100 | Change page size and inspect URL | Page resets 1, pageSize persists across Clear filters and refresh. | — | NOT RUN |
| **URL-024** | P1 | URL page=-1, 0, huge, NaN, pageSize=17 | Load direct links | Invalid values sanitized; no empty/error from negative offsets or excessive page size. | — | NOT RUN |
| **URL-025** | P1 | Filters applied in drawer but user closes without Apply | Open, modify draft, close and reopen | Live filters, URL, selection unaffected; draft discarded. | — | NOT RUN |
| **URL-026** | P1 | Drawer Reset pressed | Press Reset then Apply | Default audience restored while pageSize preserved. | — | NOT RUN |
| **URL-027** | P1 | Active chips present | Remove one chip and then Clear filters | Only targeted filter removed first; Clear restores all defaults except pageSize. | — | NOT RUN |
| **URL-028** | P2 | Back button after filter edits (replaceState) | Edit search/filter then press Back | Does not step through each filter edit; shared URL on refresh retains current filters. | — | NOT RUN |
| **URL-029** | P1 | Queue selection with multiple pages | Change audience filter vs sort/page-only | Audience changes clear selection; sorting/pagination preserve it. | — | NOT RUN |
| **URL-030** | P1 | Concurrent rapid filter edits with fetches delayed in reverse completion order | Change filters quickly | Last filters win in UI and URL; old response not displayed. | — | NOT RUN |

### SEL — Selection, bulk audiences and cross-page state

**Source anchors:** §§5.3–5.5; workspace.ts, pending-queue.tsx.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **SEL-001** | P1 | View-only user | Click row/header checkboxes using keyboard and pointer | Disabled, not keyboard-selectable and not placed in selected map. | — | NOT RUN |
| **SEL-002** | P1 | Send user, current page 25 rows including 3 opted-out | Select this page | Only 22 selectable rows included; toolbar total uses outstanding balances of exactly selected rows. | — | NOT RUN |
| **SEL-003** | P1 | First 3 of 20 eligible on page selected | Inspect header checkbox then select all | Mixed state first; checked after all selectable rows selected. | — | NOT RUN |
| **SEL-004** | P1 | Selected all rows on current page | Click header checkbox again | Only current-page selections cleared, selections on other pages remain. | — | NOT RUN |
| **SEL-005** | P1 | Selection spans three pages | Navigate pages and sorts | Selected id set and amount persist; no duplicates and no improper resets. | — | NOT RUN |
| **SEL-006** | P1 | An already selected receivable newly opted out elsewhere | Refresh queue and open composer | Current-page selection removed on refresh; off-page stale selection removed during composer re-read. | — | NOT RUN |
| **SEL-007** | P1 | Selected receivable balance changes elsewhere | Refresh and open composer | Refreshed amount used in selection bar for current page; composer replaces all snapshots from DB. | — | NOT RUN |
| **SEL-008** | P1 | Exactly 1,000 selected | Attempt selecting one more checkbox and another bulk option | Cap toast, count remains 1,000; no overflow. | — | NOT RUN |
| **SEL-009** | P0 | 999 selected and two simultaneous checkbox interactions | Trigger rapid selection handlers | Atomic cap invariant <=1,000 holds. | — | NOT RUN |
| **SEL-010** | P1 | Bulk matching 1,025 eligible | Click Select all matching | Only first 1,000 according to current sort selected; explanatory toast shown. | — | NOT RUN |
| **SEL-011** | P1 | Filtered set contains nonselectable rows between eligible rows | Select first 1,000 matching | Exactly first 1,000 eligible selected, not first 1,000 raw rows. | — | NOT RUN |
| **SEL-012** | P1 | Select by party type for Company/Employee/Individual | Use each bulk menu option | Only eligible rows of selected type and current audience added. | — | NOT RUN |
| **SEL-013** | P1 | Age buckets at 0,1,7,8,30,31,60,61 days | Select each age bucket | Inclusive/exclusive boundaries match menu definitions. | — | NOT RUN |
| **SEL-014** | P1 | Balance buckets 9,999.99,10,000,49,999.99,50,000,100,000,100,000.01 | Select each bucket | No overlaps/gaps: <10k, [10k,50k), [50k,100k], >100k. | — | NOT RUN |
| **SEL-015** | P1 | Party bulk menu with same party names and multiple invoices | Select Party X | All eligible matching receivables selected, no extra parties. | — | NOT RUN |
| **SEL-016** | P1 | Bulk selection-window request already loading | Click trigger/multiple options | Trigger disabled and no racing audience merges or duplicate requests. | — | NOT RUN |
| **SEL-017** | P0 | Forged selectionWindow action with unauthorized ids/filter and limit >1000 | Invoke server action directly | Tenant scope, normalized filters, <=1,000 server cap, only eligible rows returned. | — | NOT RUN |
| **SEL-018** | P1 | Selected rows; schema query begins failing | Reload queue | Selection/compose disabled in schemaReady=false; stale selection cannot send. | — | NOT RUN |
| **SEL-019** | P1 | Selected rows then switch to Templates and back | Navigate tabs | Selection persists and chosen notice can open composer. | — | NOT RUN |
| **SEL-020** | P1 | Selected rows then change due-date filter | Apply new filter | Selection cleared; aggregate bar hidden. | — | NOT RUN |
| **SEL-021** | P1 | Preselected 750 rows; bulk select finds 500 new rows | Select bulk option | 1,000 cap enforced consistently, no silently partial unexplained selection beyond cap. | — | NOT RUN |
| **SEL-022** | P1 | Duplicate ids in server selection-window results | Merge incoming rows | Unique id set, correct summed amount and count. | — | NOT RUN |

### CON — Contact editing and eligibility

**Source anchors:** §§4, 5.6–5.7, 6.2; phone.ts, contact-dialogs.tsx, recipient-numbers.tsx.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **CON-001** | P1 | Send user, row with blank contactPhone | Edit contact and save valid 0300 Pakistan mobile | Number normalized to E.164; row selectable on refresh; audit update_phone without raw number. | — | NOT RUN |
| **CON-002** | P1 | Send user, row with valid Saudi local mobile | Save contact and reload | Accepted and normalized consistently despite Pakistan-only helper text. | — | NOT RUN |
| **CON-003** | P1 | Input in +92 and +966 E.164 forms | Save each and check DB | Proper international forms accepted unchanged/canonically normalized. | — | NOT RUN |
| **CON-004** | P1 | Invalid number: short/long/landline/alphabetic/emoji | Attempt save | Client blocks; direct server update action rejects; original DB unchanged. | — | NOT RUN |
| **CON-005** | P1 | Empty phone, opt-out unchecked | Press Save | Validation prevents save with documented error. | — | NOT RUN |
| **CON-006** | P1 | Empty phone, opt-out checked | Press Save | Blank contactPhone allowed, doNotMessage=true; row remains but unselectable. | — | NOT RUN |
| **CON-007** | P1 | Valid phone, opt-out checked | Save and reload | Phone may be stored but selection/send blocked by doNotMessage. | — | NOT RUN |
| **CON-008** | P0 | Opted-out row while composer already open | Toggle opt-out in another session, then press Send | Send-time server guard skips and provider is never called. | — | NOT RUN |
| **CON-009** | P1 | Invalid phone while composer open | Edit recipient number locally without Save, press Send | Send disabled until all numbers saved/valid. | — | NOT RUN |
| **CON-010** | P1 | Valid changed phone in composer | Save number then inspect DB, audit, composer and next send | Receivable updated before send; new destination used. | — | NOT RUN |
| **CON-011** | P0 | Stale composer selection and recipient telephone changed by other user | Save/send without refresh | Server uses DB-current phone or rejects stale input, never sends to an unsaved draft number. | — | NOT RUN |
| **CON-012** | P1 | Contact updated by WhatsApp page | Open same receivable in Pending Cash List | Shared contactPhone matches; no detached contact record. | — | NOT RUN |
| **CON-013** | P1 | Contact update simulated DB write failure | Press Save | Error surfaced, old phone retained; no success toast or false audit event. | — | NOT RUN |
| **CON-014** | P0 | Authenticated user of tenant A with B receivableId | Call update phone action | B row and audit untouched; rejects id. | — | NOT RUN |
| **CON-015** | P1 | Contact edited and user presses backdrop/cancel | Close drawer without Save | No mutation, draft discarded/retained consistently on reopen. | — | NOT RUN |
| **CON-016** | P1 | Contact details for missing due date/status and invalid phone | Open Invoice details drawer | All fields render safe fallbacks and correct eligibility description. | — | NOT RUN |
| **CON-017** | P0 | Malicious input includes markup/newlines/injection | Submit as phone/contact value through direct action | Validations reject unsafe input; no HTML/script or DB query injection and no sensitive value in error. | — | NOT RUN |

### CMP — Composer, manual sending, cycles and concurrency

**Source anchors:** §§6.1–6.4; reminder-composer.tsx, sendBillingReminder.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **CMP-001** | P1 | CanSend user with 5 selected eligible invoices | Click Compose reminders | Checking state appears; loader refreshes IDs; review displays current count/total. | — | NOT RUN |
| **CMP-002** | P1 | One selected invoice paid, one deleted, one opted out, one invalid phone | Open composer | Ineligible invoices removed, warning displays removed count, selected map updated. | — | NOT RUN |
| **CMP-003** | P1 | All selected invoices become ineligible | Open composer | Empty eligible state and no active Send button. | — | NOT RUN |
| **CMP-004** | P1 | Composer selection loader throws | Open composer and press Try again after recovery | Error state, Try again re-fetches selection and preview, no send while errored. | — | NOT RUN |
| **CMP-005** | P1 | Selection loader given 1,001 forged ids | Invoke directly with send rights | Server rejects cap rather than trusting client selection bar. | — | NOT RUN |
| **CMP-006** | P1 | Composer with first eligible invoice | Load preview | Filled chat bubble and PDF filename for first recipient, not another row; PDF itself not rendered. | — | NOT RUN |
| **CMP-007** | P1 | Composer dropdown switched Friendly -> Final | Change notice while preview request in flight | Final notice preview wins; Send stays disabled until matching preview loads. | — | NOT RUN |
| **CMP-008** | P1 | Composer with valid saved contacts | Review summary and Send label | Count, outstanding, notice and Send N agree with refreshed selection. | — | NOT RUN |
| **CMP-009** | P1 | One unsaved/invalid edited phone | Attempt to send | Send disabled with save-recipient message; no server mutation. | — | NOT RUN |
| **CMP-010** | P0 | Double-click Send / keyboard Enter repeat | Trigger rapid send twice | Single batch lock; duplicate sends blocked both client and server. | — | NOT RUN |
| **CMP-011** | P0 | Same invoice sent by two users/tabs simultaneously | Trigger sendWhatsAppBillingOne in parallel | Unique cycle row; one provider send; second skip/in-progress result. | — | NOT RUN |
| **CMP-012** | P0 | Client supplies forged future or yesterday cycleKey | Send via server action | Server uses current Asia/Karachi manual:YYYY-MM-DD and dedupe remains effective. | — | NOT RUN |
| **CMP-013** | P1 | One eligible invoice sent earlier same Karachi day | Send again | Skipped Already reminded in this cycle; no second external call. | — | NOT RUN |
| **CMP-014** | P1 | Same invoice sent yesterday Karachi day | Send today | New manual cycle permitted if still eligible. | — | NOT RUN |
| **CMP-015** | P0 | Row turns paid or written_off after preview | Press Send | Server skips with This invoice is closed and never calls Meta. | — | NOT RUN |
| **CMP-016** | P0 | Balance becomes <=0.005 after preview | Press Send | Server skips Nothing left to collect; no PDF or Meta call. | — | NOT RUN |
| **CMP-017** | P0 | Phone blank/invalid/opt-out after preview | Press Send | Server skips with appropriate reason; no message send attempt. | — | NOT RUN |
| **CMP-018** | P0 | Client chooses template id outside the three notices | Send direct action | Rejected with controlled error and no Meta call. | — | NOT RUN |
| **CMP-019** | P1 | Missing template in DB | Send selected row | Failed Choose a message template; log/action behavior agrees with specification. | — | NOT RUN |
| **CMP-020** | P0 | PDF generator throws before Meta upload | Send selected row | Same row transitions queued -> failed, error recorded, audit of failed attempt, other batch invoices continue. | — | NOT RUN |
| **CMP-021** | P1 | One action throws in 5-invoice batch | Run composer batch | 4 other rows still processed, failed counter and error row shown. | — | NOT RUN |
| **CMP-022** | P1 | 5-invoice batch with successes, skips and failures | Watch progress and results | Done progress, accurate Sent/Skipped/Failed counters and outcome ordering. | — | NOT RUN |
| **CMP-023** | P1 | Manual batch in progress | Switch tab, dismiss drawer, click navigation link | Tab triggers disabled, close blocked, leave guard text shown; no accidental second batch. | — | NOT RUN |
| **CMP-024** | P1 | User confirms leave during multi-invoice client loop | Navigate away and check DB/provider calls | Already sent effects durable; remaining invoices not falsely reported sent; user warned about interruption. | — | NOT RUN |
| **CMP-025** | P1 | Batch completed with failures | Click Review failed messages | History opens status=failed page 1; errors available to retry. | — | NOT RUN |
| **CMP-026** | P1 | Batch completed without failures | Click View delivery history | History opens all statuses page 1. | — | NOT RUN |
| **CMP-027** | P1 | Batch completed | Inspect selection/queue/results | Selection cleared, queue reload starts, results remain visible until Done. | — | NOT RUN |
| **CMP-028** | P0 | 1,000-invoice manual selection | Send in controlled mock environment; observe cap and total time | At most 1,000 independent sends, counters exact, no shared transaction corruption or uncontrolled API rate. | — | NOT RUN |
| **CMP-029** | P0 | Service crashes after queued insert and before provider call | Re-run same cycle; inspect queued row | Identify durable recovery/lease mechanism; must not permanently strand eligible reminders without a safe retry option. | — | NOT RUN |
| **CMP-030** | P0 | Network timeout after Meta accepted send but before response | Invoke one send with ambiguous outcome; attempt retry | External duplicates prevented or ambiguity surfaced, not blindly resent as definitely failed. | — | NOT RUN |

### PDF — Document selection, PDF correctness, templates and provider payload

**Source anchors:** §§1, 6.4–6.6; resolve-document.ts, document-pdf.ts, render.ts, party-send.ts.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **PDF-001** | P0 | One receivable with valid unmerged collection invoice | Preview then send to mocked Meta | Attached PDF is correct collection invoice for tenant/receivable, with matching document number. | — | NOT RUN |
| **PDF-002** | P0 | Receivable without eligible collection invoice | Preview and send | One-page A4 Payment request PDF includes correct party, ref, date, total, due, current balance. | — | NOT RUN |
| **PDF-003** | P0 | CollectionInvoice query fails | Attempt send | No wrong fallback invoice silently substituted; failed outcome and controlled collection invoice load error. | — | NOT RUN |
| **PDF-004** | P0 | Chromium PDF renderer fails | Attempt send | Logged failed with specific PDF generation error; provider not called. | — | NOT RUN |
| **PDF-005** | P0 | Invoice PDF uses internal auth-dependent URLs | Generate in background cron context without cookies | Attachment renders complete data/images without signed-in browser session. | — | NOT RUN |
| **PDF-006** | P0 | Tenant A and B each have same invoice number | Render A PDF in A and B contexts | Content and branding never cross company boundaries. | — | NOT RUN |
| **PDF-007** | P1 | Receivable modified after preview before send | Update amountPaid/company/party metadata then send | Sent PDF and template current data consistent, not obsolete preview snapshot. | — | NOT RUN |
| **PDF-008** | P1 | Long party name (200 chars), long invoice number, unicode Urdu characters | Preview and send | Parameter limits 100/40 applied, unicode preserved safely and PDF name sanitized. | — | NOT RUN |
| **PDF-009** | P1 | Party name empty, company name empty | Build preview and actual send | Sent params Customer/us; UI placeholder Amekit Sales and Collect; no empty template arguments. | — | NOT RUN |
| **PDF-010** | P1 | Company display name ends in multiple periods/whitespace | Render template payload | Trailing period removed as required; punctuation not duplicated in approved sentence. | — | NOT RUN |
| **PDF-011** | P1 | Null/unparseable invoiceDate and dueDate | Render message | Not available literal for missing dates; no blank payload or invalid date. | — | NOT RUN |
| **PDF-012** | P1 | All three notice types | Build payload for each | notice_type exactly Friendly reminder, Overdue notice, Final notice; no Document notice from Billing. | — | NOT RUN |
| **PDF-013** | P0 | Malicious party/invoice names containing <script>, quotes, path traversal | Generate PDF and filename | HTML escaped; file name contains only approved safe characters and cannot escape upload filesystem path. | — | NOT RUN |
| **PDF-014** | P1 | Filename with 80-character non-ASCII name and punctuation | Render filename | Safe 40-char party segment or party fallback; correct document number behavior and .pdf. | — | NOT RUN |
| **PDF-015** | P1 | Amounts with decimals/negative payment adjustments | Generate body and PDF | Accurate formatting, balances and totals agree; no NaN/Infinity. | — | NOT RUN |
| **PDF-016** | P1 | Live Meta approved body available | Fetch/load approved template | Live body displayed and only named supported parameters substituted correctly. | — | NOT RUN |
| **PDF-017** | P1 | Live Meta template endpoint down / account not ready | Load preview | Fallback WHATSAPP_PARTY_DOCUMENT_BODY used visibly without implying account is ready to send. | — | NOT RUN |
| **PDF-018** | P0 | Payload param party name etc contain newline and control characters | Send mocked Meta payload | All fields single-line capped; no unsupported placeholders or control injection. | — | NOT RUN |
| **PDF-019** | P0 | Own-account selected, connection not ready | Try manual, test, cron and retry | All fail without platform account fallback; no token/phone id leakage. | — | NOT RUN |
| **PDF-020** | P0 | Own account ready, approved template on own WABA | Trigger all send paths | Own token and phone ID always used; never mixed with platform credentials. | — | NOT RUN |
| **PDF-021** | P0 | Platform account selected | Trigger send/test/retry/cron | Platform sender/credentials used; unrelated OTP flows remain unaffected. | — | NOT RUN |
| **PDF-022** | P1 | WHATSAPP_BILLING_DRY_RUN=true in test env | Send eligible row | No Meta request; local dryrun_ provider id; row/audit sent and dedupe effective. | — | NOT RUN |
| **PDF-023** | P0 | DRY_RUN mistakenly enabled in production configuration | Inspect deployment env and try safe canary | Production does not falsely mark messages delivered/sent solely because dry-run set; deployment control/alert exists. | — | NOT RUN |
| **PDF-024** | P1 | Meta upload fails | Send one invoice | Failed message with upload error; template send endpoint never called with absent header media. | — | NOT RUN |
| **PDF-025** | P1 | Meta responds HTTP 429 twice then success | Send mocked provider requests | Exactly 3 attempts, backoff ~400ms then ~800ms, one final sent result. | — | NOT RUN |
| **PDF-026** | P1 | Meta responds 400 permanent error | Send mocked provider | One call, immediate failed result, no 2 unnecessary retries. | — | NOT RUN |
| **PDF-027** | P1 | Meta responds 5xx, Graph code 131000, network error, or missing message id | Exercise each | Retry up to 3 within configured backoff; final outcome accurately persisted. | — | NOT RUN |
| **PDF-028** | P0 | Meta accepts message and webhook delivered arrives before finalizeSuccessfulSend | Deliver webhook in controlled race | Finalization preserves delivered/read and fills missing providerMessageId/sentAt. | — | NOT RUN |
| **PDF-029** | P1 | Error string >300 chars or contains secret | Inject Meta error | Stored error truncated <=300 chars and secret/password/token redacted. | — | NOT RUN |

### TPL — Notice templates, sample preview and test sends

**Source anchors:** §§1, 6.5, 7–8; templates-panel.tsx, contact-dialogs.tsx.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **TPL-001** | P1 | Tenant with seeded three notices | Open Message templates | Only Friendly reminder, Overdue notice, Final notice shown, default correctly highlighted. | — | NOT RUN |
| **TPL-002** | P1 | User selects each notice | Inspect preview card and aria-pressed | Selected state, name and sample body agree; Meta message body itself not editable. | — | NOT RUN |
| **TPL-003** | P1 | Live Meta approved body cannot be loaded | Open templates | Fallback body renders with visible sample invoice; no page crash. | — | NOT RUN |
| **TPL-004** | P1 | View-only user | Open templates | Can preview, cannot Use notice or Send test. | — | NOT RUN |
| **TPL-005** | P1 | Send user with queue selection | Click Templates -> Use notice | Stores id, returns Pending, opens composer with selected notice. | — | NOT RUN |
| **TPL-006** | P1 | No selection | Click Use notice | Returns Pending and toasts instruction; no empty composer. | — | NOT RUN |
| **TPL-007** | P1 | Automation-only user | Click Use notice with selection | Returns Pending with chosen notice; no composer or test. | — | NOT RUN |
| **TPL-008** | P1 | Notice row deleted/changed in another session | Select old notice and revisit queue | Workspace falls back to default then first valid notice. | — | NOT RUN |
| **TPL-009** | P1 | Tenant has no notice rows due schema failure | Open templates and Try again after repair | Controlled no-notices/error state then recovered list. | — | NOT RUN |
| **TPL-010** | P0 | Test sender without send permission | Directly invoke test server action | Denied; no test message or Meta call. | — | NOT RUN |
| **TPL-011** | P1 | Test sender valid number + selected notice | Send test | Row receivableId=NULL, party Test, invoice TEST, trigger test, unique test:{uuid}, balance 0, audit test_send. | — | NOT RUN |
| **TPL-012** | P1 | Test sender with invalid/blank phone | Press Send test; separately call action directly | Validation rejects both paths without DB/provider change. | — | NOT RUN |
| **TPL-013** | P1 | Test user chooses different notice | Change dropdown in test drawer | Sample preview changes notice_type and correct sample file RCV-2026-0001_sample.pdf. | — | NOT RUN |
| **TPL-014** | P1 | Test from queue, composer and templates | Launch through each entry point | Same send guard/account and current chosen notice applied; nested composer remains intact. | — | NOT RUN |
| **TPL-015** | P0 | Test send for customer whose manual cycle already used | Send test and inspect customer message rows | Test neither consumes nor mutates customer's manual or automation cycle. | — | NOT RUN |
| **TPL-016** | P1 | Test message accepted by Meta | Inspect today metrics and history | Test counts toward sent/delivered/read/failed as appropriate but contributes zero to Amount reminded. | — | NOT RUN |
| **TPL-017** | P1 | Test Meta path fails | Open test drawer and Send | Failure remains visible in drawer; failed test history log available for retry. | — | NOT RUN |
| **TPL-018** | P0 | Failed test message retried | Retry in history | Same test log row claimed, sample PDF resent (never customer data), actor label updated, no customer receivable used. | — | NOT RUN |
| **TPL-019** | P1 | Direct call to unused save/delete template actions without automate key | Invoke with view/send-only users | Rejected server-side; no unapproved notice can be introduced through page. | — | NOT RUN |
| **TPL-020** | P0 | Admin calls unused template write endpoints with arbitrary name | Create a fourth/broken notice, then attempt send | Sending still rejects anything outside approved three; no arbitrary Meta body sent. | — | NOT RUN |

### AUT — Automation creation, editing, filters, next-run math and CRUD

**Source anchors:** §§9.1–9.4; automation-editor.tsx, schedule.ts, whatsapp-billing.ts.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **AUT-001** | P1 | Auto user with no selected queue rows | Click Automations -> New automation | Draft defaults Dynamic filters copied from current queue filters; 09:00/Asia-Karachi, weekly Monday, active. | — | NOT RUN |
| **AUT-002** | P1 | Auto user with 12 selected rows | Click queue Automate | Editor opens Fixed invoices with exactly those ids; not dynamic audience. | — | NOT RUN |
| **AUT-003** | P1 | Queue selection >500 | Open Automate and save fixed rule | Client/server enforce max 500 without truncated audience misrepresentation. | — | NOT RUN |
| **AUT-004** | P1 | Fixed rule with zero ids | Click Create and forge action payload | Both client/server reject with specified 1–500 validation. | — | NOT RUN |
| **AUT-005** | P1 | Name blank or >80 characters | Try create/edit | Client/server reject and preserve draft with clear error. | — | NOT RUN |
| **AUT-006** | P1 | Valid name, notice omitted | Try create/edit | Choose a notice enforced on client and server. | — | NOT RUN |
| **AUT-007** | P0 | Client sends template id belonging to another tenant or fourth notice | Invoke create/edit action | Rejected, no cross-tenant rule or sending. | — | NOT RUN |
| **AUT-008** | P1 | Automation custom date range missing/inverted | Save dynamic filter rule | Client/server reject malformed custom audience range. | — | NOT RUN |
| **AUT-009** | P1 | JSON serialized filters >8,000 chars | Invoke action directly | Rejected and persisted rule unchanged. | — | NOT RUN |
| **AUT-010** | P1 | Duplicate fixed receivable ids | Save payload with repeats | Deduped before persistence, still max 500 unique ids and correct count. | — | NOT RUN |
| **AUT-011** | P0 | Fixed audience includes B-tenant ids | Create rule from A | Server rejects/filters foreign ids; execution never targets tenant B. | — | NOT RUN |
| **AUT-012** | P1 | New dynamic rule from queue with period=all/search/status/overdue | Save then reopen | Filter snapshot exactly preserved and shown as chips; future runs reevaluate it. | — | NOT RUN |
| **AUT-013** | P1 | Fixed rule with recently paid/opted out row | Save and execute later | Rule may hold id, but send-time eligibility skips it and never sends. | — | NOT RUN |
| **AUT-014** | P1 | Open editor with audience names not loaded | Switch to Dynamic filters | Fetches loadWhatsAppBillingAudienceNames and populates valid party/employee options. | — | NOT RUN |
| **AUT-015** | P1 | Editing existing automation | Open editor | Audience disabled until Replace saved audience is checked; saved filters/ids intact. | — | NOT RUN |
| **AUT-016** | P1 | Editing rule, toggle Replace audience then untoggle | Change draft and uncheck | Restores original audience id list and filters exactly. | — | NOT RUN |
| **AUT-017** | P1 | Existing fixed rule and nonempty queue selection | Check Replace saved audience -> Use current queue selection | Replaces fixed ids only upon explicit choice and save. | — | NOT RUN |
| **AUT-018** | P1 | Existing rule, no queue selection | Inspect Use current queue selection control | Control disabled; cannot accidentally replace with empty audience. | — | NOT RUN |
| **AUT-019** | P1 | Existing rule, only name/notice edited | Save changes | nextRunAt unchanged and active state preserved. | — | NOT RUN |
| **AUT-020** | P1 | Existing rule, weekday/frequency/time/timezone changed | Save changes | nextRunAt recomputed in requested timezone; no retained stale timestamp. | — | NOT RUN |
| **AUT-021** | P1 | Existing rule with pulled-forward continuation nextRunAt | Edit non-schedule field | Pulled-forward nextRunAt remains unchanged. | — | NOT RUN |
| **AUT-022** | P1 | Active rule, click Pause then Activate | Inspect persisted isActive/nextRunAt | Flag immediately saved with toggle_schedule audit; nextRunAt unchanged. | — | NOT RUN |
| **AUT-023** | P1 | Weekly all weekdays Sunday–Saturday | Compute nextRunAt for each with frozen clock | Correct next occurrence at local HH:mm; past time rolls forward a week. | — | NOT RUN |
| **AUT-024** | P1 | Monthly day 1 and 28 across Feb/leap years | Preview/save next run | Correct month math, no missing date/overshoot. | — | NOT RUN |
| **AUT-025** | P1 | Quarterly day 1 and 28 near year boundary | Preview/save next run | Only Jan/Apr/Jul/Oct first-month dates; correct year rollover. | — | NOT RUN |
| **AUT-026** | P0 | Rule timezone with DST (e.g. America/New_York) | Schedule across spring/fall DST boundaries | Next run handles nonexistent/ambiguous local times deterministically and never duplicates same cycle. | — | NOT RUN |
| **AUT-027** | P1 | Invalid timezone or time 24:00 / 9:00 / 09:60 | Forge create/edit payload | Rejected with safe validation, no scheduler crash. | — | NOT RUN |
| **AUT-028** | P1 | Weekly Monday 09:00 Asia/Karachi | Freeze time Monday 08:59 vs 09:01 | Next run is same Monday first, next week second; displayed timezone correct. | — | NOT RUN |
| **AUT-029** | P1 | Editor has unsaved dirty fields | Attempt close/back/navigation | Discard changes confirmation; Keep editing retains draft, Discard restores persisted rule. | — | NOT RUN |
| **AUT-030** | P1 | Automation saving in flight | Navigate or dismiss | Leave guard warns and prevents lost/misreported write. | — | NOT RUN |
| **AUT-031** | P1 | User deletes rule with message history | Confirm Delete | Rule removed, historical WhatsAppBillingMessage preserved, audit delete_schedule recorded. | — | NOT RUN |
| **AUT-032** | P0 | User of tenant A requests B rule deletion | Invoke delete action | B rule and messages unchanged; no identifying data leakage. | — | NOT RUN |
| **AUT-033** | P1 | Deleted rule open in stale edit drawer | Save edit | Controlled Automation was not found error, no replacement record. | — | NOT RUN |
| **AUT-034** | P1 | Duplicate identical automation names | Create separate rules | Names supported or explicitly validated; schedule execution distinct by rule id. | — | NOT RUN |

### RUN — Automation runs, cycles, locking, hourly cron and resilience

**Source anchors:** §§9.3, 9.5–9.6; service.ts, schedule.ts, cron route.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **RUN-001** | P0 | Weekly rule due, 39 eligible rows | Execute Run now / cron under Meta mock | Exactly 39 attempted, lastRunAt updated, nextRunAt next weekly cycle. | — | NOT RUN |
| **RUN-002** | P0 | Rule with 41 eligible unattempted rows | Execute once | <=40 attempts, incomplete=true, nextRunAt pulled forward; remaining row not lost. | — | NOT RUN |
| **RUN-003** | P0 | Active rule with 85 eligible rows | Execute three hourly ticks | Exactly 40+40+5 attempted, no duplicated attempts in same cycle; nextRunAt advances after complete. | — | NOT RUN |
| **RUN-004** | P1 | Paused rule with 85 eligible rows | Invoke Run now repeatedly | Each explicit click sends up to 40; cron never processes paused rule, rule stays paused. | — | NOT RUN |
| **RUN-005** | P1 | Paused rule and future nextRunAt | Press Run now | Does not require due time; still obeys cycle dedupe. | — | NOT RUN |
| **RUN-006** | P0 | Fixed rule audience includes paid, deleted, opted-out, invalid number | Execute | Ineligible ids skipped, no Meta request for them; other valid ids still processed. | — | NOT RUN |
| **RUN-007** | P0 | Dynamic overdue filter rule; records paid/newly created since save | Execute on future date | Fresh eligible current audience selected; paid drop out, newly matching included. | — | NOT RUN |
| **RUN-008** | P0 | Weekly cycle contains previously sent row and failed row | Execute again | Neither attempted again automatically; failed row reserved for explicit history retry. | — | NOT RUN |
| **RUN-009** | P1 | Same receivable, same rule, subsequent ISO week | Run across ISO-week boundary | New auto cycle key allows reminder in new week if eligible. | — | NOT RUN |
| **RUN-010** | P1 | Same receivable, monthly and quarterly rule | Freeze month/quarter boundaries and execute | Keys auto:{id}:YYYY-MM and YYYY-Q# reset only when correct period changes. | — | NOT RUN |
| **RUN-011** | P0 | Two different automation rules target same receivable in same week | Execute both | Independent rule cycle keys; both permitted according to policy; verify rate/opt-out constraints. | — | NOT RUN |
| **RUN-012** | P1 | Customer received a manual reminder today and is in due automation rule | Execute rule | Independent keys allow automation send; do not incorrectly dedupe cross-trigger. | — | NOT RUN |
| **RUN-013** | P0 | Two cron instances overlap on same due rule | Invoke route concurrently with slow provider | Every receivable at most one external send per rule-cycle; schedule cursor not corrupted. | — | NOT RUN |
| **RUN-014** | P0 | Cron and Run now invoked concurrently for same rule | Overlap both | No duplicate provider sends; coherent incomplete/last/next timestamps. | — | NOT RUN |
| **RUN-015** | P0 | Two workers racing claim of failed auto message through history | Retry same failed id concurrently | Only one claim succeeds and one provider send; other skipped. | — | NOT RUN |
| **RUN-016** | P1 | One of 40 sends fails with PDF or Meta error | Execute batch | Other invoices continue; failed counts/audit correct and cycle continues to next invoice. | — | NOT RUN |
| **RUN-017** | P0 | Unexpected throw in one automation run during cron | Have two rules due, first throws | automation_run_error recorded, second still attempted; route returns aggregate status. | — | NOT RUN |
| **RUN-018** | P0 | Rule deleted or paused mid-run | Start slow batch, then delete/pause | No unbounded post-deletion sends; define safe consistent transition, preserve history/audit. | — | NOT RUN |
| **RUN-019** | P0 | Tenant account disabled/unready after rule saved | Invoke cron | Failed message recorded without fallback to platform sender; other tenant rules continue. | — | NOT RUN |
| **RUN-020** | P1 | Cron request missing Authorization | GET /api/cron/whatsapp-billing | 401 {ok:false}, no rule execution. | — | NOT RUN |
| **RUN-021** | P1 | Cron request bearer token wrong, with close prefix | GET with wrong token | 401 and no work; no timing-sensitive secret leak. | — | NOT RUN |
| **RUN-022** | P0 | Correct CRON_SECRET and due active rule | GET route | Returns {ok,ran,sent,failed,skipped}; only due active rules across all tenants processed. | — | NOT RUN |
| **RUN-023** | P0 | CRON_SECRET absent in deployment | Call endpoint without token | Fails closed, never allows anonymous execution. | — | NOT RUN |
| **RUN-024** | P0 | Large due workload (multiple tenants, >40 eligible per rule) | Simulate 60s maxDuration, slow PDF/Meta | Work stops/requeues durably within Vercel limit; later tick continues without phantom successes. | — | NOT RUN |
| **RUN-025** | P0 | Cron endpoint invocation frequency constrained to daily | Compare expected hourly schedule to platform plan/runtime | Deployment can honor 15 * * * * or alert/declare reduced cadence; no undocumented missed reminders. | — | NOT RUN |
| **RUN-026** | P1 | Rule schedule changed during long run | Save edited schedule before run finishes | Completion does not blindly clobber newly saved nextRunAt/timezone/frequency. | — | NOT RUN |
| **RUN-027** | P1 | Run now with no currently eligible audience | Execute rule | No messages; completion updates lastRunAt/nextRunAt correctly; not permanent due loop. | — | NOT RUN |
| **RUN-028** | P1 | Dynamic filter cap or >20k receivables | Execute weekly rule and compare DB audience | No silent starvation of eligible tail due to listing/window cutoff. | — | NOT RUN |
| **RUN-029** | P0 | 40-attempt batch contains all failed rows and new rows later in sort order | Run next hour | Previously failed rows excluded; new rows advance and do not starve. | — | NOT RUN |
| **RUN-030** | P1 | Rule timezone differs from Asia/Karachi | Freeze clock around timezone midnight | Automation key based on rule timezone; manual key still based on Karachi. | — | NOT RUN |
| **RUN-031** | P1 | Cron returns after response with 40 completed records | Inspect metrics and audit | Counters and automation_run audit match actual message transitions, no partial aggregate misreport. | — | NOT RUN |

### HIS — Delivery history, summary metrics, filters, retry and persistence

**Source anchors:** §§10.1–10.5; history-panel.tsx, service.ts.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **HIS-001** | P1 | Tenant has messages across statuses and triggers | Load Delivery history | Newest createdAt descending, correct notice, trigger, status and error per row. | — | NOT RUN |
| **HIS-002** | P1 | No history vs filters with zero matches | Open both states | Appropriate distinct empty-state copy; no exceptions. | — | NOT RUN |
| **HIS-003** | P1 | History search by party, invoice and phone | Search each | Only correct tenant messages returned; search debounces 300ms. | — | NOT RUN |
| **HIS-004** | P1 | Search with %,_,\,comma,quotes,asterisk,period etc | Submit via URL | Sanitized as documented; punctuation-only query returns zero rows, not all rows. | — | NOT RUN |
| **HIS-005** | P1 | logFrom/logTo equal date | Filter | Inclusive Karachi createdAt date; results match despite different sentAt timezone. | — | NOT RUN |
| **HIS-006** | P1 | logFrom later than logTo | Apply/query directly | Controlled start-date error and retryable UI state. | — | NOT RUN |
| **HIS-007** | P1 | logStatus=queued/sent/delivered/read/failed | Filter each | Correct matching statuses; not_sent never appears as persisted status. | — | NOT RUN |
| **HIS-008** | P1 | History filters changed at page 5 | Change status/search/date | logPage becomes 1 and other filters survive; history params do not alter queue params. | — | NOT RUN |
| **HIS-009** | P1 | Same tenant 120 logs with pagination sizes 15,25,50,100 | Page and refresh | Totals and page slicing consistent, no repeated/omitted rows. | — | NOT RUN |
| **HIS-010** | P1 | Failed logs on page 1 and page 2 | Press Retry failed on this page | Only currently visible failed ids used; count matches visible page. | — | NOT RUN |
| **HIS-011** | P1 | History row missing sentAt | Open list/details | Sent time displays Created {time}; details show created and blank sent safely. | — | NOT RUN |
| **HIS-012** | P1 | Failed message with >2-line error | Compare desktop/mobile card/detail | Desktop clamps and mobile/detail shows full safe text. | — | NOT RUN |
| **HIS-013** | P1 | Test, manual, automation and retried auto logs | Open details | Trigger labels match documented values; retry auto uses Automation · Rule fallback. | — | NOT RUN |
| **HIS-014** | P1 | Today messages created/sent today Karachi | Load Today strip while list filter excludes them | Today counts ignore list filters and use Karachi date. | — | NOT RUN |
| **HIS-015** | P1 | Message created yesterday, sent today | Load Today strip | Included through sentAt today union; status-specific metrics correct. | — | NOT RUN |
| **HIS-016** | P0 | Message created and sent yesterday, delivered today | Post webhook and reload Today strip | Resolve spec contradiction: metric either includes based on delivery date with explicit query, or document corrected to exclude; behavior must match chosen policy. | — | NOT RUN |
| **HIS-017** | P1 | Two successful messages today same receivable, different cycles | Compute Amount reminded | Count balance once, using latest createdAt snapshot, not sum twice. | — | NOT RUN |
| **HIS-018** | P1 | Test row with successful status today | Compute Today strip | In sent/delivered/read counts but excluded from Amount reminded. | — | NOT RUN |
| **HIS-019** | P1 | Failure row has never had sentAt | Compute Failed today | CreatedAt used for date fallback, counted once. | — | NOT RUN |
| **HIS-020** | P0 | Retrying row status sent, read or queued | Call retry directly | Skipped Only a failed message can be retried; no provider call. | — | NOT RUN |
| **HIS-021** | P0 | Retrying row with receivable paid, deleted, opted out, invalid phone or zero balance | Retry each | Skip with reason; no Meta call; original failed row must not be improperly marked sent. | — | NOT RUN |
| **HIS-022** | P0 | Failed manual row retried same Karachi day | Retry | Same message row and original cycle key; eligible retry can become sent, not new log entry. | — | NOT RUN |
| **HIS-023** | P0 | Failed automation row retried after next-cycle start | Retry old log id | Same original cycle preserved; no duplicate/new-cycle overwrite or unintended current-period message. | — | NOT RUN |
| **HIS-024** | P0 | Two users retry same failed message simultaneously | Fire action twice | Atomic failed->queued claim; one external attempt only. | — | NOT RUN |
| **HIS-025** | P0 | Retry row missing template reference | Invoke retry | Controlled failed This message has no template, no provider call. | — | NOT RUN |
| **HIS-026** | P1 | Retry batch of 10 with intermittent thrown actions | Retry failed page | Loop continues; exact sent/failed/skipped summary and final reload. | — | NOT RUN |
| **HIS-027** | P1 | Retry in flight | Try dismiss, change tabs, navigate away | Busy drawer protected and leave guard shown. | — | NOT RUN |
| **HIS-028** | P1 | Failed test message | Retry and inspect same id | Test sample resent, no customer invoice, actor label updated. | — | NOT RUN |
| **HIS-029** | P1 | Retry Meta fails again | Inspect log after completion | Existing row remains failed with updated error and audit; no duplicate history row. | — | NOT RUN |
| **HIS-030** | P0 | Sent row receives delivered/read webhook while retry UI stale | Click Retry from stale failure drawer | Server rejects as non-failed; newer delivered/read status not downgraded. | — | NOT RUN |

### WH — Meta webhook handshake, HMAC, status ordering and tenant safety

**Source anchors:** §§6.4, 11; webhook route, provider message id index.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **WH-001** | P0 | Valid hub.mode=subscribe, exact configured verify token | GET webhook with hub.challenge | Responds with challenge only and successful status. | — | NOT RUN |
| **WH-002** | P0 | Wrong/missing verify token or hub.mode | GET webhook | 403 Forbidden, never echoes challenge. | — | NOT RUN |
| **WH-003** | P0 | WHATSAPP_APP_SECRET configured and correct raw-body signature | POST sample statuses payload | Authenticated event accepted; matching message updated. | — | NOT RUN |
| **WH-004** | P0 | WHATSAPP_APP_SECRET configured and incorrect/missing signature | POST statuses | 403; no DB status mutations. | — | NOT RUN |
| **WH-005** | P0 | WHATSAPP_APP_SECRET unset | POST unsigned fake delivered/read payload | Documented behavior accepts unsigned data; flag as security release-blocker until explicitly secured or accepted with risk sign-off. | — | NOT RUN |
| **WH-006** | P1 | Invalid JSON payload with valid HMAC | POST webhook | {ok:true} with no DB changes; no thrown error. | — | NOT RUN |
| **WH-007** | P1 | Well-formed payload without entry/changes/statuses | POST webhook | Safe noop success, no database mutation. | — | NOT RUN |
| **WH-008** | P1 | statuses with unknown status, missing id or unrelated id | POST webhook | Ignore; unrelated rows unchanged. | — | NOT RUN |
| **WH-009** | P0 | Provider id maps to 1 message | Post sent/delivered/read sequentially | Correct forward status and sentAt/deliveredAt/readAt populated once. | — | NOT RUN |
| **WH-010** | P0 | Delivered then sent webhook | Post events in reverse order | Retains delivered, does not downgrade. | — | NOT RUN |
| **WH-011** | P0 | Read then delivered or failed webhook | Post events out of order | Retains read and readAt, does not downgrade. | — | NOT RUN |
| **WH-012** | P1 | Failed before success/queued state | Post failed event with error title/message | Failure stored with provider text or Delivery failed, subsequent legitimate recovery transitions consistent. | — | NOT RUN |
| **WH-013** | P1 | Delivered webhook arrives for message whose status was failed | Post delivered with matching provider id | Monotonic status logic resolves according to specified ordering and clears or preserves errors consistently with user-visible state. | — | NOT RUN |
| **WH-014** | P0 | Provider status arrives before providerMessageId saved | Send with synchronous fake webhook before finalization | Receipt eventually applied or safely replayed; no irreversible loss of delivery evidence. | — | NOT RUN |
| **WH-015** | P0 | Provider message id collision simulated across two tenant accounts | Post webhook from tenant A origin | No unrelated tenant B message updated; account/source mapping validated. | — | NOT RUN |
| **WH-016** | P0 | Same providerMessageId manually placed on >5 rows | POST one receipt | Limit of five must not hide or incorrectly update ambiguous matches; log and reject unsafe collisions. | — | NOT RUN |
| **WH-017** | P1 | Webhook body contains 100 statuses | POST valid signed payload | Every known appropriate status processed idempotently; bounded runtime/DB load. | — | NOT RUN |
| **WH-018** | P1 | Identical webhook delivered three times | Replay exact raw body/signature | Only one effective transition and stable timestamps; no duplicate message rows/audits. | — | NOT RUN |
| **WH-019** | P1 | Webhook failed event after read | POST failed | Ignored, no error/status pollution. | — | NOT RUN |
| **WH-020** | P1 | Non-failure status after earlier transient failed error | POST later sent/delivered | Status and displayed error are consistent; stale red error not misleading on success. | — | NOT RUN |
| **WH-021** | P0 | Database throws while applying webhook | POST correctly signed statuses | Returns 500 for provider retry; no mixed misleading {ok:true} success. | — | NOT RUN |
| **WH-022** | P1 | Signature computed against normalized JSON rather than raw bytes | Sign altered whitespace/order differently | Reject mismatching raw-body signature; no parsed-body signature bypass. | — | NOT RUN |
| **WH-023** | P0 | Extremely large or deeply nested status payload | POST signed oversize/complex request | Bounded safe processing with no denial of service or uncontrolled memory/CPU. | — | NOT RUN |
| **WH-024** | P1 | Status timestamp missing or impossible | Post authenticated event | Safe timestamp fallback and chronological invariants; no invalid DB timestamp. | — | NOT RUN |

### CSV — CSV export correctness, safety and access

**Source anchors:** §§2, 10.6; history export server action.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **CSV-001** | P1 | View-only user with 3 matching history rows | Export CSV | Succeeds with view rights; exactly header and 3 correct rows for tenant. | — | NOT RUN |
| **CSV-002** | P0 | Tenant A exports unfiltered while B has history | Export | No tenant B rows or recipient phones leaked. | — | NOT RUN |
| **CSV-003** | P1 | History filters status/date/search set | Export CSV | Export uses same filter semantics, regardless of UI page; starts at page 1. | — | NOT RUN |
| **CSV-004** | P1 | 5,001 matching rows | Click Export first 5,000 | Exactly 5,000 rows + header, filename correct and cap toast shown. | — | NOT RUN |
| **CSV-005** | P1 | Exactly 5,000 matching rows | Export | Exactly 5,000 data rows, no unnecessary cap notice. | — | NOT RUN |
| **CSV-006** | P1 | Export with zero rows or UI in error/loading | Inspect button/action | Disabled appropriately, no blank/corrupt download from UI. | — | NOT RUN |
| **CSV-007** | P1 | CSV includes commas, quotes, CR, LF and Unicode in party/error | Export and parse in spreadsheet/library | Every field quoted; internal quotes doubled; row boundaries intact; UTF-8 BOM + CRLF. | — | NOT RUN |
| **CSV-008** | P0 | CSV cells start =,+,-,@ | Export and open in formula-capable spreadsheet | Dangerous leading characters prefixed safely; no formula execution. | — | NOT RUN |
| **CSV-009** | P0 | CSV cells start spaces/tabs/Unicode invisible chars before = or @ | Export then open | Injection cannot bypass defense via leading whitespace/control characters. | — | NOT RUN |
| **CSV-010** | P1 | Mixed message rows have sentAt NULL and non-NULL | Export | Date uses sentAt or createdAt fallback in Asia/Karachi, display statuses and trigger labels correct. | — | NOT RUN |
| **CSV-011** | P1 | User attempts CSV export with direct forged exportAll/pageSize=1000000 | Call server action | Still max 5,000 and proper authorization/tenant scoping. | — | NOT RUN |
| **CSV-012** | P1 | Download on narrow mobile viewport | Tap icon-only export | Accessible name same as desktop label; download initiated. | — | NOT RUN |

### SEC — Security, privacy, performance, accessibility, regression and recovery

**Source anchors:** §§2–3, 5, 6, 9, 11–15; cross-module.

| Test ID | Priority | Preconditions / fixture | Execution steps | Expected result | Actual / evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **SEC-001** | P0 | Authenticated low-privilege user | Call every server action enumerated in actions/whatsapp-billing.ts using resource ids from another tenant | All actions independently enforce permissions and tenant scoping, including unused template endpoints. | — | NOT RUN |
| **SEC-002** | P0 | User controls party name, invoice number, error text, search and filters | Inject XSS/HTML into UI, PDF and CSV fields | Data safely encoded in each output context; no script execution. | — | NOT RUN |
| **SEC-003** | P0 | External provider mock captures HTTP requests | Inspect logged secrets/token/recipient/PDF content in console, server logs, audit | Credentials absent from user responses and ordinary logs; audit phone data minimized. | — | NOT RUN |
| **SEC-004** | P0 | Opt-out true after audience resolution but just before provider submit | Introduce race barrier between eligibility check and Meta HTTP call | Identify whether send honors freshest opt-out; no new send after committed opt-out if policy demands atomic exclusion. | — | NOT RUN |
| **SEC-005** | P0 | Tenant A own WABA id and tenant B platform WABA | Exercise A/B concurrent sends and webhooks | Credentials, PDFs, provider ids and history never cross accounts. | — | NOT RUN |
| **SEC-006** | P0 | Untrusted URL q, filters JSON, CSV export and action ids | Fuzz SQL-like / JSON / prototype-pollution payloads | Inputs sanitized/validated, no raw query injection or prototype mutation. | — | NOT RUN |
| **SEC-007** | P1 | Phone/address GDPR-like personal data in error logs | Force provider error with personal number | Error returned to user avoids exposing token/third-party private info; history restricted by view permission. | — | NOT RUN |
| **SEC-008** | P1 | 20k open receivables with collection invoice lookup | Load queue, sort by lastSent/invoiceNo, filter and select | Capture DB query count, duration and memory; no obvious N+1 and bounded response size. | — | NOT RUN |
| **SEC-009** | P1 | 5k history rows with filters/export | Measure server CPU/memory/DB duration | Completes within deployed runtime limits; no unbounded full-table materialization. | — | NOT RUN |
| **SEC-010** | P1 | 1,000 manual sends with 250ms gaps + slow provider | Measure total job and interruption behavior | UI remains responsive, per-invoice progress correct; no invisible deadlock or dropped errors. | — | NOT RUN |
| **SEC-011** | P0 | Cron workload with 40 PDFs and provider backoff per rule | Load test under 60s maxDuration | Scheduler does not overrun execution budget and silently lose continuation state. | — | NOT RUN |
| **SEC-012** | P1 | Tablet, md, desktop breakpoints | Test all tabs with narrow and wide windows | No horizontal overflow, collapsed columns contain due/status/invoice data, drawers 28rem/36rem as specified. | — | NOT RUN |
| **SEC-013** | P1 | Phone width, safe-area inset and on-screen keyboard | Open composer/test/contact/automation drawers | Right sheet full width, scroll/footer accessible, buttons >=44px. | — | NOT RUN |
| **SEC-014** | P1 | English-only Collections inside Roman Urdu/Urdu ERP | Toggle host localization/direction | All WhatsApp controls LTR, lang=en, no RTL mirroring of data input/buttons. | — | NOT RUN |
| **SEC-015** | P1 | Keyboard-only user | Navigate tabs, filters, menus, checkboxes, dialogs and progress | Focus order coherent, Escape/confirm semantics safe, visible focus, screen reader names present. | — | NOT RUN |
| **SEC-016** | P1 | Screen reader and async load | Trigger skeleton/selection changes/progress | Meaningful accessible loading titles, live selected count and outcome statuses announced. | — | NOT RUN |
| **SEC-017** | P1 | 300ms search debounce during rapid tab switching | Move away/back while old request returns | No memory leak or stale tab data overwrite; mounted draft persists as documented. | — | NOT RUN |
| **SEC-018** | P1 | Manual send currently busy, background queue changes | Change source Receivable from another tab | Send guard remains effective; UI has predictable error/reconciliation state. | — | NOT RUN |
| **SEC-019** | P0 | Collections module changes receivable payment/merge/void after billing message | Revisit pending, preview, history | Invoice/PDF/current balance correct; history retains original send snapshot and not retroactively rewritten. | — | NOT RUN |
| **SEC-020** | P0 | Other module uses erp_party_document with notice_type Document notice | Execute sale/purchase document send then billing send | Billing only three notices; shared Meta template still valid; no regression in document sends. | — | NOT RUN |
| **SEC-021** | P1 | Platform account used for signup/login OTP | Execute independent OTP workflows after billing refactor | OTP path unchanged by billing account selection or shared template migration. | — | NOT RUN |
| **SEC-022** | P1 | Billing module migration applied to existing production-like dataset | Run reversible deployment in staging | Existing receivables/invoices intact, no duplicate legacy templates, indexes created without downtime surprises. | — | NOT RUN |
| **SEC-023** | P0 | Message processing interrupted by process kill after each state step | Inject kill after claim, PDF, upload, Meta send, final DB update | Recovery protects against duplicate external sends and stuck queued rows with reconciliation/audits. | — | NOT RUN |
| **SEC-024** | P1 | AuditEvent insert fails after Meta accepted message | Simulate audit DB failure | Provider success not falsely converted into retryable send failure; audit inconsistency detected for repair. | — | NOT RUN |
| **SEC-025** | P1 | Concurrent writes of webhook + finalizer + retry | Stress same message record | Monotonic status/read timestamp, atomic claims, no lost provider id or error regression. | — | NOT RUN |
| **SEC-026** | P1 | Idempotency tests repeated after a bug fix | Re-run affected test plus manual/automation/test/receipt/CSV smoke set | Previously passing paths stay correct and no new cross-module defect introduced. | — | NOT RUN |

## Verification evidence format

For each execution, append a log row or test runner attachment keyed to the exact test ID with: `environment`, `git SHA`, `tenant`, `actor/role`, `fixture ids`, `request/response (redacted)`, `DB before/after rows`, `Meta mock upload/send count and payload hash`, `audit rows`, `expected vs actual`, `PASS/FAIL/BLOCKED`, `defect id` (if failed), and `fix commit` (if re-tested). Store sanitized PDFs/screenshots for attachment assertions. When concurrency cases fail intermittently, run >=30 repetitions with synchronized starts and preserve traces.

### Release decision

Do not approve release while any P0 is FAIL/BLOCKED, any unexplained tenant leakage or unauthorized send is observed, or any unowned race may duplicate a real WhatsApp message. P1 failures need triage and documented acceptance. Run P0 suite and relevant P1 suite after all fixes, plus a full integration smoke across Collections, customer document sends, Meta webhook, cron, history and CSV.
