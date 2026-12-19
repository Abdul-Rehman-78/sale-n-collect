# CPU metering (Vercel Fluid Active CPU)

Vercel Hobby does not expose per-route CPU (Observability Plus is Pro) and keeps only one hour of runtime
logs, so the app can meter itself and store the samples in the database.

The audit workflow (`/cpu-usage-audit`, run about every 2 days) keeps its memory in [CPU-AUDIT-LOG.md](./CPU-AUDIT-LOG.md):
shipped fixes, what to re-check, and audit history. Update that file in any change that affects CPU.

Production uses the same Supabase project as dev (`jadeedx-erp-dev`), so the `CpuMeterSample` table lives there.

## Turn it on

1. Apply the migrations in order on the dev project:
   - `supabase/migrations/20261113120000_cpu_meter.sql` (first round, already applied)
   - `supabase/migrations/20261113150000_cpu_meter_aggregates.sql` (second round: `calls` column, aggregated rows, round trips).
     **Required before a build with the new code writes samples.** Without the `calls` column, inserts fail and
     the meter warns once in the server log.
2. In Vercel, add the environment variable `CPU_METER=1` to the `fbr-erp` Production environment and redeploy.
   `SUPABASE_SERVICE_ROLE_KEY` must be set there too (it is used to write samples).
3. Use the app normally for a few busy days. The spikes in the usage chart are the days to cover.

Turn it off by removing `CPU_METER` and redeploying. With it unset, `meterCpu` is a plain function call and
nothing is written, and the Supabase clients use the stock `fetch`.

## Read it

```sql
select * from "CpuMeterSummary";   -- top operations by total CPU, last 7 days, top-level only
```

Columns: `calls`, `totalCpuMs`, `avgCpuMs`, `maxCpuMs`, `chromiumCpuMs`, `avgWallMs`, `cleanSamples`,
`dbCalls`, `avgDbCalls`, `cleanCpuMs`, `estCpuMs`.

- `dbCalls` / `avgDbCalls`: Supabase round trips under the operation. A label with a high `avgDbCalls` is a
  query fan-out problem, even when its CPU is small.
- `maxCpuMs` uses single-call rows only, because an aggregated row is a sum.

Per-day shape, to line it up with the Vercel usage chart:

```sql
select date_trunc('day', "at") as day, label,
       round(sum("cpuMs" + "childCpuMs")::numeric / 1000, 1) as cpu_seconds, sum("calls") as calls
from "CpuMeterSample"
where "at" > now() - interval '14 days' and not nested
group by 1, 2 order by 1 desc, 3 desc;
```

Nested rows (the layout and page labels include the auth reads below them) are kept in the table. To see them:

```sql
select label, sum("calls") as calls, round(sum("cpuMs" + "childCpuMs")::numeric / 1000, 1) as cpu_seconds,
       sum(coalesce(("meta" ->> 'db')::numeric, 0)) as db_calls
from "CpuMeterSample"
where "at" > now() - interval '1 day' and nested
group by 1 order by 3 desc;
```

## What is metered

| Label | Where | Kind |
| --- | --- | --- |
| `page:erp-layout` | ERP layout render, every navigation (`src/app/(erp)/layout.tsx`) | top-level |
| `page:whatsapp-inbox` | Inbox page server render | top-level |
| `page:home-dashboard` | Home dashboard data load | top-level |
| `page:collections-receivables`, `page:settings-company` | Server render of Pending Cash List and Company settings (added to cover unmetered `auth:session@` paths) | top-level |
| `auth:session` | `getSession` (session cookie, user row, profile) | nested under most requests |
| `auth:permissions` | `resolvePermissionsForRequest` (memoised per request, so cache hits are counted with near-zero CPU) | nested |
| `api:<route> <METHOD>` | Route handlers (PDF, finance, editor search, imports, AI, webhooks, mailbox, email tick) | top-level |
| `api:notifications/unread-count GET` | The bell's unread count (`src/app/api/notifications/unread-count/route.ts`, logic in `src/lib/notification-unread.ts`); replaced the server action `unreadNotificationCount` | top-level |
| `api:whatsapp/inbox/<segment> <METHOD>` | Inbox API per endpoint: `summary`, `realtime`, `conversations/list`, `conversations/thread`, `contacts`, `media`, `messages`, `read`, `templates`, `assignees`, `other` | top-level |
| `action:<file>.<name>` | Server actions: heavy ones (save and post documents, FBR submit, imports, billing sends, reports, insights, collections lists, add inventory) and the polled ones (mailbox load, purchase import status; the bell's unread count is now a route, below), and the collections page loaders (`action:collection-parents.list`, `action:collection-receivable-settings.forEntry`) | top-level or nested |
| `action:whatsapp-billing.retryWhatsAppBillingMessage` | One retry from Delivery history (`src/actions/whatsapp-billing.ts`). `meta.batch` is true when the call is part of a multi-message retry, which skips the page refresh and refreshes once at the end | top-level |
| `auth:session@<path>` | `getSession` called with no metered operation above it, so the request came from an unmetered page, action or route. `<path>` is the request path cut to three segments with ids as `[id]`. It counts those requests and the session cost, not the whole request | top-level |
| `layout:company`, `layout:settings`, `layout:sidebar-layout`, `layout:password-gate`, `layout:whatsapp-connection`, `layout:approvals-count` | Sub-steps of `page:erp-layout`. The layout row minus these is render and serialisation cost. Steps run in parallel, so read their db and wall columns, not their CPU | nested |
| `dash:finance`, `dash:finance.read`, `dash:finance.fbr-logs`, `dash:collections`, `dash:recurring`, `dash:bank-rec`, `dash:whatsapp`, `dash:ops` | Home dashboard slice loaders (`src/lib/dashboard/loaders/slices.ts`), counted on cache misses only. Slices run in parallel, so read db and wall, not CPU. Finance build time is `dash:finance` minus `.read` minus `.fbr-logs` | nested |
| `dash:layout`, `dash:company` | Layout and company reads in `src/app/(erp)/(home)/page.tsx` | nested |
| `receivables-page:session`, `receivables-page:template-grants`, `receivables-page:used-services` | Steps of `page:collections-receivables`: session and permissions, the batched template-grant lookup, and the used-services cache miss loader | nested |
| `webhook:config-reload` | Config reload after a failed signature check in `api:whatsapp/webhook/[webhookKey] POST` | nested |
| `layout:bundle` | The single `get_erp_layout_bundle` call (logo settings, sidebar settings, WhatsApp connection, approvals count, unread notification count, admin storage inputs). When it appears, `layout:sidebar-layout`, `layout:sidebar-pins`, `layout:whatsapp-connection`, `layout:approvals-count` and `layout:storage` no longer do (they stay as the fallback) | nested |
| `media:prepare`, `media:dynamic-pdf`, `media:proxy` | Steps of `api:whatsapp/inbox/media GET`: attachment preparation, on-the-fly PDF render, and byte proxying of audio, video, text and PDF | nested |
| `webhook:config`, `webhook:status` (and, only on the fallback path, `webhook:receipt`, `webhook:receipt-pricing`, `webhook:usage-status`, `webhook:billing-status`) | Steps of `api:whatsapp/webhook/[webhookKey] POST`: config load, and the delivery-status write (`apply_whatsapp_webhook_status`, one database call; the four separate writes remain as the fallback) | nested |
| `action:collections.saveReceivableMissingDetails`, `action:collections.setReceivableBoardCadence`, `action:collection-parents.clearCollectionTaxReturn`, `action:collection-receivable-settings.save` | Receivable page actions that were unmetered (`auth:session@/collections/receivables`) | top-level |
| `action:collections.listReceivables.key` | The session, permission and tenant checks that run before `listReceivables` starts its own meter (they used to appear as unmetered `auth:session@/collections/receivables`) | nested |
| `collections:list.load-receivables`, `collections:list.details` | Sub-steps of `action:collections.listReceivables`: the base read, and the detail reads (one `get_receivable_list_details` call; the chunked per-table reads remain as the fallback) plus the assigned-user and sent-status reads | nested |
| `action:company-bank-accounts.list`, `action:collection-receivable-settings.load`, `action:collections.getSettings`, `action:collections.listReceivablePayments`, `action:collection-parents.members`, `action:collection-parents.linkCandidates`, `action:collection-parents.previewGroups` | Receivable-page actions that were unmetered (audit #5) | top-level |
| `action:fbr-hs-lookup.lookupHsCodeForItemName`, `.lookupHsCodesForItemNames`, `.lookupHsOptionsForItemName`, `action:items.ensureCatalogItemFromLine`, `action:items.createCatalogItemQuick`, `action:document-editor-open.loadDocumentEditorLookups`, `.loadSaleDocumentPrintTemplates`, `action:document-editor-fiscal.loadFiscalEditorData`, `.loadSaleInvoiceEditorData`, `action:fbr-scenario-buyers.ensureFbrScenarioBuyer`, `action:invoice-templates.getPartyMeterSnapshotForBill`, `action:parties.checkPartyFbrRegistration`, `action:parties.createParty`, `action:name-translation.translateDisplayName`, `action:fbr-audit-trail.getFbrAuditTrailText`, `action:catalog-search.searchCatalogItems` | The invoice editor's server actions (audit #7, P1). Before this they were unmetered, so each call showed as `auth:session@/docs/sale_invoice/new` or `/[id]` plus a top-level `auth:permissions`; those rows should now fall to near zero and the cost appears under these labels (`auth:session` and `auth:permissions` move to nested) | top-level or nested |
| `save:gate`, `save:fbr config`, `save:production live at`, `save:load existing`, `save:strict validation`, `save:save validation`, `save:resolve lines`, `save:invoice template`, `save:number clash`, `save:allocate number`, `save:persist invoice`, `save:load scoped`, `save:template extras`, `save:load current`, `save:accounting commit`, `save:collections link`, `save:cancel open approvals`, `save:replace accounting entries`, `save:audit`, `save:print template`, `save:load fiscal draft`, `save:FBR submission`, `save:final read` | Steps of `action:documents.saveDocument` (audit #7, P2): `stage()` in `src/actions/documents.ts`. Drafts take about 16 DB calls and posts about 76, so compare `db` and wall per step to find where the posts spend it. Steps run in sequence (except `resolve lines`, which runs beside the financial-year read), so their CPU adds up to most of the parent | nested |
| `cache:<name> hit`, `cache:<name> miss` | Short in-process caches: `inbox-summary-unread`, `inbox-summary-ai`, `app-setting`, `account-setting`, `wa-connection`, `approval-count`, `receivables-list`, `notification-unread`, `collections-collected`, `company-storage`, `receivable-used-services`, `collection-print-template`, `collection-flyer-grant`, `collection-template-heading`, `wa-webhook-config`, `collection-pdf-memory`, `collection-pdf-storage`, `insights-finance`, `insights-collections`, `insights-bank-rec`, `insights-operations`, `insights-activity`, `insights-whatsapp`, `insights-email`, `insights-detail`, `insights-whatsapp-day`. The hit share is how often the cache saved a read | top-level or nested |
| `pdf:invoice-print`, `pdf:html`, `pdf:business-report` | The three Chromium render paths. Includes Chromium's own CPU and whether the browser was cold-started. `pdf:html` is usually nested (billing sends), so its Chromium CPU is in `childCpuMs` of the nested row: read nested rows, not only top-level ones | top-level or nested |
| `after:billing-inbox-record`, `after:whatsapp-inbound-pipeline` | Work scheduled with `after()` for WhatsApp billing sends and inbound webhook messages | nested |
| `action:collections.<name>`, `action:collections-invoices.<name>`, `action:collection-parents.<name>` | Receivable page actions added in audit #3 (detail, save, delete, transition, bulk paid, templates, invoice generate and send, tax return, pending invoices) | top-level or nested |
| `recurring:tick`, `recurring:tick.due`, `recurring:tick.generate`, `recurring:tick.send`, `recurring:tick.deliver`, `recurring:delivery-log` | The daily recurring-billing job (`src/lib/collections/recurring/scheduler.ts`, route `api:internal/recurring/tick POST`). `recurring:tick` is the whole tick (`meta`: dryRun, candidates, generated, sent, skipped, failed, deferred); `.due` is the one `recurring_billing_due` read (`meta.rows`); `.generate` and `.send` are one item each (`meta`: status, tenant id); `.deliver` is the email/WhatsApp sends of one item (`meta`: email, whatsapp), with the Chromium render nested as `pdf:html` or `pdf:invoice-print`; `recurring:delivery-log` is the Delivery history write (`delivery-log.ts`, also called from the manual send actions, `meta`: rows, trigger). `meta` never holds names, contacts or messages. The SQL gate that decides whether the app is called at all runs inside Postgres (pg_cron), so it costs no Vercel CPU and is read from `cron.job_run_details`, not from this table | top-level (`recurring:tick` under the route label) and nested |
| `recurring:generate.bootstrap`, `recurring:generate.sequences`, `recurring:generate.item` | Sub-steps of `action:collections-recurring.generateBatch` (CPU audit #9, S4; the batch row has `meta.items`): the plan, party, item and settings reads; the highest existing sequence for receivable references, collection invoices and sale invoices (one `get_collections_sequence_max` call, the paged table reads remain as the fallback); and one plan item each (lock, create, deliver) | nested |
| `dash:whatsapp.templates`, `dash:whatsapp.stats`, `dash:whatsapp.log`, `dash:whatsapp.inbox` | Sub-steps of `dash:whatsapp` (CPU audit #9, S3). The template names are read once and shared by `.stats` and `.log` | nested |
| `invoice-pdf:bundle`, `invoice-pdf:standard` | The two paths of `api:docs/[type]/[id]/invoice-pdf GET` (CPU audit #9, S1). `meta.docKey` is an 8 character hash of tenant and document id, used only to count repeat renders. `invoice-pdf:bundle` has `meta.path`: `direct` (bill HTML printed from memory, no `invoice-html` request) or `url` (fallback to the old URL render). Document email still uses the URL render | nested |
| `action:collections.listReceivables` `meta.reason` | Why the list was requested (CPU audit #9, S2): `page` (server render), `filter`, `search-base`, `search-fuzzy`, `deferred`, `after-write`, `retry`, `board`, `export`, `unknown`. Not part of the in-flight dedupe key | top-level |

Add more with `meterCpu("label", async (handle) => ...)` from `src/lib/cpu-meter.ts`.

Not metered: the Edge middleware (`src/middleware.ts`) runs on Vercel's Edge runtime, where `process.cpuUsage` is
not available. Client-side polling runs in the browser and is not billed as Active CPU; count those requests in
the edge logs instead.

## How the rows are written

- **Heavy samples** (cpu >= `CPU_METER_MIN_CPU_MS`, default 5 ms, or wall >= `CPU_METER_MIN_WALL_MS`, default 250 ms)
  are written one row per call.
- **Light samples** are summed in memory per label, nested flag and concurrency bucket, and flushed every
  `CPU_METER_AGGREGATE_MS` (default 60 s) as one row with `calls` = the count. Cheap high-frequency work is
  counted exactly. An aggregated row has `meta.agg = true`. A timer (not tied to a request) writes the last
  window even when the instance goes idle, but an instance that is frozen or killed before the timer runs
  can still lose up to one window. Samples lost to the caps (500 labels, 200 queued single rows) are written
  as a `meter:dropped` row with `calls` = how many, so a non-zero row means the totals are a lower bound.
- Writes happen after the response (`after()`), so metering adds no latency. Each write is one small batched insert.

## How to read the numbers

- `cpuMs` is Node process CPU. Fluid runs several requests on one instance, so a sample with `peakConcurrent > 1`
  also contains other requests' CPU. Prefer rows with `peakConcurrent = 1` (counted in `cleanSamples`).
  Concurrency is counted per top-level operation: a nested operation shares its parent's counter, so nesting
  alone never marks a row as concurrent. (A layout and a page of the same request are two top-level
  operations that overlap, so they can still show 2.) The aggregated rows are split by `peakConcurrent > 1`.
- `totalCpuMs` is the raw sum and over-counts under concurrency. `cleanCpuMs` sums only rows that ran alone, and
  `estCpuMs` scales the clean average to all calls. The view is ordered by `estCpuMs` (the raw total when a
  label never ran alone).
- `childCpuMs` is headless Chromium, read from Linux `/proc` (zero off Linux). Vercel bills it as Active CPU even
  though Node cannot see it. `meta.coldLaunch = true` means that sample paid the Chromium start-up.
- Time spent waiting on Supabase, PRAL or an LLM is wall time, not CPU. A slow label with a small `cpuMs` is not a
  CPU problem. Use `meta.db` and `meta.dbMs` to see how much of the wall time was database round trips.
- `nested = true` rows ran inside another metered operation. The summary view excludes them so nothing is counted twice.
- `meta.db` counts the Supabase HTTP requests made while the operation ran, including nested operations. It is
  zero unless `CPU_METER=1` (the clients are only wrapped when metering is on).
- Aggregated rows are flushed by the next metered call after the interval. A quiet instance can hold its last
  aggregate until it serves another request, so the newest minute may be missing from a read taken right after.

## Clean up

```sql
delete from "CpuMeterSample" where "at" < now() - interval '14 days';
-- or, when finished:
drop view "CpuMeterSummary"; drop table "CpuMeterSample";
```

### Reading the recurring billing job

```sql
-- Per day: ticks, items and their cost (nested rows are the steps; read childCpuMs for Chromium)
select date_trunc('day', "at") as day, label, sum("calls") as calls,
       round(sum("cpuMs" + "childCpuMs")::numeric / nullif(sum("calls"), 0), 1) as avg_cpu_ms,
       round(sum(coalesce(("meta" ->> 'db')::numeric, 0)) / nullif(sum("calls"), 0), 1) as avg_db
from "CpuMeterSample"
where label like 'recurring:%' or label = 'api:internal/recurring/tick POST'
group by 1, 2 order by 1 desc, 2;

-- Did the Postgres gate run, and how often did it call the app? (no Vercel CPU; read this from the database)
select j.jobname, d.status, count(*) as runs, round(avg(extract(epoch from d.end_time - d.start_time))::numeric, 3) as avg_s
from cron.job_run_details d join cron.job j using (jobid)
where j.jobname = 'recurring-billing-daily' and d.start_time > now() - interval '7 days'
group by 1, 2;
```

An idle day should show 6 gate runs and 0 `api:internal/recurring/tick POST` calls. More than 6 route calls on one day means a
retry storm (check `recurring:tick.send` with `status = failed`).

