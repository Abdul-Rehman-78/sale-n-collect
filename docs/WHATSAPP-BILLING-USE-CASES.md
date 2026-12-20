# WhatsApp Billing — use cases, user flows, UI, and data flow

Route: `/collections/whatsapp`  
Sidebar: **Collections → WhatsApp Billing** (`MessageCircle`)  
Page: `src/app/(erp)/collections/whatsapp/page.tsx`  
Workspace: `src/components/collections/whatsapp-billing-workspace.tsx`  
Server actions: `src/actions/whatsapp-billing.ts`  
Domain service: `src/lib/collections/whatsapp-billing/service.ts`

This page sends payment reminders for open collection receivables. It reads the same `Receivable` rows as **Pending Cash List**. It does not copy invoices into a second list.

Setup, environment variables, and the Meta webhook URL are in [WHATSAPP-BILLING.md](../WHATSAPP-BILLING.md). This document is the product flow: who can do what, what each tab shows, what each control does, and where the data goes.

The whole Collections module, including this page, is English-only. The workspace wraps content in `EnglishOnlyContent` and `erp-english-only-pane` (`dir="ltr"`, `lang="en"`). Copy stays English and left-to-right when the rest of the ERP is Roman Urdu or اردو.

---

## 1. What the page is for

A collections user opens WhatsApp Billing to:

1. See which open receivables can receive a WhatsApp reminder.
2. Choose a notice type: **Friendly reminder**, **Overdue notice**, or **Final notice**.
3. Send that notice now, with each recipient’s own PDF and outstanding balance.
4. Schedule the same notice on a weekly, monthly, or quarterly rule.
5. Watch delivery, export the log, and retry failures.

The WhatsApp message is always the approved Meta utility template `erp_party_document`. The three notice names are the `notice_type` parameter. The page does not edit the Meta body. Sale and purchase document sends use the same template with `notice_type` **Document notice**. Billing never sends that fourth label.

Approved body (fallback when Meta’s live definition cannot be loaded):

> Hello {{party_name}}. This is your {{notice_type}}. Please find your {{document_label}} number {{document_number}} dated {{document_date}} from {{company_name}} attached to this message. The total is {{total_amount}}. The due date is {{due_date}}. The balance is {{balance_amount}}. Thank you for your business.

The PDF is the message header. If the receivable has a non-void collection invoice that was not merged into another invoice, the PDF is that collection invoice. Otherwise the PDF is a one-page **Payment request** with party, number, date, total, due date, and balance.

---

## 2. Who can open it

The page loads only for a signed-in company session.

| Check | Key | If missing |
| --- | --- | --- |
| Route view | `collections.whatsapp.view` | Redirect away from the route (`assertViewPermissionOrRedirect`) |
| Pending Cash List | `collections.receivables.view` | Redirect to `/collections` |
| Send | `collections.whatsapp.send` | View-only. Compose, test, contact edit, and retry are hidden |
| Automations | `collections.whatsapp.automate` | Rules can be seen. Create, edit, pause, run, and delete are hidden |

Every server action also requires `collections.receivables.view` plus the key for that action. View actions use `collections.whatsapp.view`. Send, preview, contact updates, test, and retry use `collections.whatsapp.send`. Automation writes, including the unused template save and delete actions, use `collections.whatsapp.automate`. All queries are scoped to the logged-in `tenantId`.

The three keys are on by default until a superadmin turns the Collections module, or those keys, off for the company. A superadmin acting inside a company bypasses permission keys and stays scoped to that tenant.

`canSend` and `canAutomate` are decided on the server and passed into the client workspace. The client hides controls from those flags. The server still rejects a direct call without the key.

### What each role sees

**View only** (`collections.whatsapp.view` and Pending Cash List, without send or automate)

- Pending cash KPIs, search, filters, table, and invoice details.
- Checkboxes are disabled.
- No **Compose reminders**, **Send test**, **Edit contact**, **New automation**, or **Retry**.
- Automations list is read-only (Active / Paused text, no switch, empty row menu).
- Templates can be previewed. **Use notice** and **Send test** are hidden (`canUse` is send or automate).
- Delivery history can be filtered and exported. Retry controls are hidden. Export is a view action.

**Send, no automate**

- Everything in view, plus selection, compose, test, contact edit, and history retry.
- **Automate** on the selection bar is hidden.
- The Automations tab stays read-only.

**Automate, no send**

- Selection is allowed (`canSelect = canSend || canAutomate`) so a fixed audience can be built.
- **Compose reminders** and **Send test** are hidden.
- **Automate** opens the new-automation drawer with the current selection.
- **Use notice** on Templates switches to Pending cash and stores the notice. It does not open the composer, because `canSend` is false. A toast says: “Notice selected. Choose invoices in the queue to continue.”
- History retry stays hidden.

**Send and automate** (company admin by default)

- Full page.

---

## 3. Screen map and shared chrome

```mermaid
flowchart LR
  nav["Collections sidebar"] --> page["/collections/whatsapp"]
  page --> tabs["Tab bar"]
  tabs --> pending["Pending cash"]
  tabs --> auto["Automations"]
  tabs --> tpl["Message templates"]
  tabs --> hist["Delivery history"]
  pending --> compose["Compose reminders drawer"]
  pending --> filters["Filter invoices drawer"]
  pending --> detail["Invoice details drawer"]
  pending --> contact["Edit contact drawer"]
  pending --> test["Send test drawer"]
  compose --> test
  tpl --> test
  auto --> editor["New / edit automation drawer"]
  auto --> confirm["Run or delete confirm drawer"]
  hist --> msg["Message details drawer"]
  hist --> retry["Retry confirm drawer"]
```

The tab bar is a card (`rounded-2xl`, `bg-card`) with four triggers. The active tab uses the soft-lavender pill (`--color-violet-soft`) and ink text, the same tone as the sidebar active nav. Each trigger is at least 44px tall.

| Tab id | Full label | Short label (narrow) | Icon | Panel |
| --- | --- | --- | --- | --- |
| `pending` | Pending cash | Pending | `ListFilter` | `PendingQueue` |
| `automations` | Automations | Automations | `CalendarClock` | `AutomationsPanel` |
| `templates` | Message templates | Templates | `Layers` | `TemplatesPanel` |
| `logs` | Delivery history | History | `History` | `HistoryPanel` |

Default tab is **Pending cash**. The URL omits `tab` for that tab. Other tabs set `?tab=monthly`, `?tab=templates`, or `?tab=logs`. An old `?tab=automations` link opens Monthly and is rewritten to `tab=monthly`. An unknown `tab` value falls back to pending.

### Shared chrome

- Filters, search, page, and history filters are written into the query string with `history.replaceState`. They survive refresh and can be shared as a link. Browser back is not a tab history stack, because the page does not call `pushState`.
- A tab is mounted the first time it is opened (`keepMounted`) and stays mounted, so a later return does not reset local draft state inside that tab.
- While a manual batch is sending, every tab trigger is disabled. Leaving the page is blocked by a navigation guard: “Reminders are still sending. Leaving may interrupt the remaining invoices. Leave this page?”
- Drawers are right-side sheets. On phones they are full width. On `md` and up they are `28rem` (narrow) or `36rem`, inset 12px, with a 24px radius. They are forced LTR. The body scrolls with the scrollbar hidden. The footer respects the bottom safe area. A busy drawer ignores backdrop and close until the work finishes.
- Primary buttons are forest green. Destructive confirms use a red tint. Touch targets are at least 44px on phones and 40px from `md`.
- Loading states are pulse skeletons with a screen-reader title. Errors are an alert with **Try again**. Empty states use an inbox icon and one sentence of guidance.
- Money uses `pkr()` (PKR with thousands separators). Dates in the queue use the print date format. Timestamps use `en-GB` medium date and short time in **Asia/Karachi**, unless an automation row passes its own timezone.
- Status pills use `PlatformStatusLabel`: failed is danger, delivered and read are success, queued is warning, sent and not-sent are muted. Display labels are **Not Sent**, **Queued**, **Sent**, **Delivered**, **Read**, **Failed**.

### URL state

Pending-cash audience (only non-default values are written):

| Query | Meaning | Default |
| --- | --- | --- |
| `q` | Search | empty |
| `period` | `all`, `weekly`, `monthly`, `quarterly`, `custom` | `all` |
| `dateField` | `due` or `invoice` | `due` |
| `from`, `to` | Custom range, `YYYY-MM-DD` | empty |
| `partyType` | `company`, `employee`, `individual` | empty |
| `partyName` | Exact party | empty |
| `employee` | Exact employee party name (`employeeName` in state) | empty |
| `status` | Receivable status key | empty |
| `overdue` | `1` when overdue only | off |
| `sort` | See sort list below | `dueDate` |
| `dir` | `asc` or `desc` | `asc` |
| `page` | 1-based | `1` |
| `pageSize` | 15, 25, 50, or 100 | `25` |

History filters use a separate prefix so they do not collide with the queue: `logFrom`, `logTo`, `logStatus`, `logQ`, `logPage`, `logPageSize`.

Changing any audience filter (everything except page, page size, sort, and direction) clears the in-memory selection. Paging and sorting keep the selection. Any filter patch other than a page-only change resets the queue to page 1.

### What the workspace loads

| Resource | When it loads | Action |
| --- | --- | --- |
| Queue | Pending tab is active | `loadWhatsAppBilling(filters)` |
| Notice rows | Automations, Templates, composer, or test drawer | `loadWhatsAppBillingTemplates`, then only the three notice names are kept |
| Approved Meta body | Templates, composer, or test drawer | `loadWhatsAppBillingApprovedTemplate` |

The chosen notice id is kept in memory. If that id disappears, the workspace falls back to the default notice, then the first notice. The queue payload also includes template rows, so the composer can open before the dedicated template request finishes.

---

## 4. Where the queue comes from

```mermaid
flowchart TD
  recv["Receivable rows for this tenant"] --> open{"Deleted, paid, written off, or balance ≤ 0.005?"}
  open -->|yes| hide["Hidden from WhatsApp Billing"]
  open -->|no| cand["Open candidate"]
  inv["Newest non-void CollectionInvoice not merged into another"] --> cand
  msg["Latest WhatsAppBillingMessage for that receivable"] --> cand
  cand --> filt["AND filters from the URL"]
  filt --> sort["Sort"]
  sort --> page["Slice to the current page"]
  page --> ui["Pending cash table"]
```

`listBillingWorkspace` loads every open receivable for the tenant (paged, up to 20,000 rows), applies filters, sorts, then hydrates only the current page with invoice numbers and the latest message. When the scan hits that ceiling, the queue says totals can be incomplete. Invoice-number search stops at 500 matches and says so.

A receivable is **open** when:

- `deletedAt` is null
- status is not `paid` or `written_off`
- outstanding balance (`amountTotal − amountPaid`) is greater than `0.005`

Invoice number on the row:

- The newest non-void `CollectionInvoice` for that receivable whose `mergedIntoId` is empty, if one exists.
- Otherwise the receivable `referenceNo`.

`hasCollectionInvoice` is true only when a collection invoice number was found. That flag decides the PDF later: collection invoice versus payment-request statement.

WhatsApp status on the row is the latest `WhatsAppBillingMessage` for that receivable: `queued`, `sent`, `delivered`, `read`, or `failed`. No message, or an unknown status, means **Not Sent**. `lastSentAt` is that message’s `sentAt`. `not_sent` is not stored in the database.

A row is **selectable** only when all of these are true:

- Phone parses through `billingPhone` (`parsePkMobile`: Pakistan and Saudi local mobiles, and explicit E.164 such as `+92…` or `+966…`).
- `doNotMessage` is false.
- Balance is still above `0.005`.

Missing phone, invalid phone, and opted-out rows stay in the list. Their checkbox is disabled. The mobile card shows **Missing phone**, **Invalid phone**, or **Opted out**. The desktop contact line uses the warning ink color when the phone is not valid, and an extra **Opted out** line when that flag is set.

Party types are **Company**, **Employee**, and **Individual** (`BILLING_PARTY_LABEL`).

Search (`q`, max 120 characters after sanitize) matches the displayed invoice number, party name, and phone. It also matches collection-invoice numbers: up to 500 non-void invoice hits, ignoring invoices that were merged into another. `%`, `_`, and `\` are stripped from the invoice lookup term, which is capped at 80 characters.

Period bounds use the **Asia/Karachi** calendar:

| Period | Range |
| --- | --- |
| All dates | No date filter |
| This week | Monday through Sunday |
| This month | First through last day of the current month |
| This quarter | Current calendar quarter |
| Custom dates | Inclusive `from` / `to` |

The date field is the due date unless **Invoice date** is chosen. A row with a missing date fails a bounded period.

### KPI strip

Four compact cards. On phones the first card (Outstanding, lime) spans the full width; the other three sit in one row with centered text. On `md` and up they are four equal cards. Values are an em dash until the first payload arrives.

| Card | Value | Scope |
| --- | --- | --- |
| Outstanding | Sum of balances, PKR. Hint: “Matching invoices” | Every invoice matching the current filters, not just this page |
| Ready to remind | Count of selectable rows | Same filtered set |
| Overdue invoices | Count with `ageDays > 0` | Same filtered set |
| Needs attention | Count of non-selectable rows. Hint: “Contact or opt-out” | Same filtered set |

`ageDays` is whole days after the due date on the **Asia/Karachi** calendar (`billingAgeDays`). A missing or unparseable due date is 0, shown as **No due date**. A future or same-day due date is **Not overdue**. A positive age is red: “N day(s) overdue”. The count uses `en-PK` grouping.

Overdue in the KPI includes invoices that cannot be messaged. Ready to remind does not.

### Schema-not-ready

If listing templates fails because the billing tables are missing (`PGRST205` or schema cache), the queue action returns `schemaReady: false` and an empty template list. The table area says **WhatsApp billing is unavailable** and offers refresh. Selection, compose, and test stay disabled. Open receivables can still be counted; the failure is isolated to the template query.

---

## 5. Tab: Pending cash

Section label for assistive tech: “Pending cash reminders”.

### 5.1 Toolbar

The search and filter card sticks to the top of the scrolling pane (`sticky top-0`, `rounded-3xl`). On desktop this is one filter row. The selection bar is a second row and appears only after at least one invoice is selected. There is no third toolbar row.

| Control | Interaction |
| --- | --- |
| Search | Placeholder “Search party, invoice or phone”. Debounced 300ms into `q`. |
| Date period | **All dates**, **This week**, **This month**, **This quarter**, **Custom dates**. Choosing Custom opens the filter drawer and does not apply until **Apply filters**. Other periods apply immediately and clear `from` / `to`. |
| Overdue | Toggle. Pressed state uses the lavender pill. Sets `overdueOnly`. |
| Filters | Opens the filter drawer. The button shows a count badge when chips exist. |
| Refresh | Reloads the queue. The icon spins while loading. |

Active filters render as removable chips under the toolbar, plus **Clear filters**. Clearing restores defaults but keeps the current page size. Chip labels:

- `Search: …`
- `This week` / `This month` / `This quarter` / `start → end`
- `Invoice date` when the date field is invoice date (due date is the default and has no chip)
- `Type: company|employee|individual`
- Party name
- `Employee: …`
- Collection status label
- `Overdue only`

### 5.2 Filter drawer

Title **Filter invoices**. Description: “Choose the audience for your reminders.”

Fields (all AND):

| Field | Options |
| --- | --- |
| Period | Same five periods |
| Date applies to | Due date (default) or Invoice date |
| From / To | Shown only for Custom dates. ERP date picker. Apply is blocked when either date is empty or From is after To: “Choose a valid start and end date.” |
| Party type | All types, Company, Employee, Individual |
| Collection status | All statuses, then Pending, Invoice Ready, Sent, Under Process, Disputed. Paid and Written Off are omitted because those receivables are already excluded. |
| Party | All parties, plus every party name on the open (unfiltered) receivable set. Shows **Loading…** until names exist. |
| Employee | All employees, plus employee party names from that same open set |
| Sort invoices | Due date oldest/newest, balance high/low, party A–Z, invoice number, invoice date newest, most recently reminded, invoice total highest, most overdue |
| Overdue invoices only | Checkbox |

**Reset** restores defaults in the draft and keeps page size. **Apply filters** writes the draft to the URL, resets to page 1, and closes the drawer. Closing without Apply discards the draft.

Sort keys stored in the URL: `dueDate`, `invoiceDate`, `amount`, `balance`, `age`, `lastSent`, `invoiceNo`, `partyName`. Default sort is due date ascending. A missing due date sorts as `9999`, so it falls last when sorting oldest first. Last-sent and invoice-number sorts hydrate those fields for the whole filtered set before sorting. Other sorts use the candidate snapshot.

### 5.3 Selection bar

Appears only when at least one invoice is selected. Lavender bar, live region. On phones the action buttons sit on their own full-width row inside the bar.

- “N selected · PKR …”
- Subtitle: “Outstanding balance” (sum of selected balances, including invoices on other pages)
- **Clear**
- **Automate** when `canAutomate` is true. Switches to the Automations tab and opens **New automation** once templates have loaded. Disabled while the queue is loading.
- **Compose reminders** when `canSend` is true. Disabled until the queue has loaded and `schemaReady` is true.

Selection lives in the workspace, not in the URL. It survives paging, sorting, and tab changes. It is cleared when audience filters change. After each queue refresh, rows that are no longer selectable are dropped from the selection; rows still on the current page are replaced with fresh snapshots (balance, phone, dates). Rows selected on other pages keep their last snapshot until compose re-reads them.

### 5.4 Select invoices menu

Shown when the user can send or automate. Disabled while loading, while a bulk select is in flight, when the schema is not ready, or when the filtered total is 0. The trigger reads **Selecting…** during a server window.

| Item | Effect |
| --- | --- |
| Select this page | Adds selectable rows on the current page only. No extra request. |
| Select all matching | Adds every selectable row in the filtered audience, in current sort order |
| Select first 1,000 matching | Same menu item, relabeled when ready-to-remind count is above 1,000. A toast says “Selected the first 1,000 matching invoices.” |
| Clear selection | Empties the map |
| Type · Company / Employee / Individual | Selectable rows of that party type inside the current filters |
| Not overdue, 1–7, 8–30, 31–60, 61+ days overdue | Age buckets. “Not overdue” is `ageDays <= 0` |
| Balance · under 10,000 / 10,000–50,000 / 50,000–100,000 / over 100,000 | Outstanding balance buckets. Under 10,000 is `< 10000`. 10k–50k is `< 50000`. 50k–100k is `<= 100000`. Above that is over 100,000. |
| Party · {name} | One option per party on the open receivable set |

Bulk options other than “this page” and “clear” call `loadWhatsAppBillingSelectionWindow`. The server re-reads open receivables, reapplies filters, keeps selectable matches, and returns at most 1,000 rows.

Hard cap: **1,000 invoices**. Adding past the cap toasts “Select up to 1,000 invoices at a time.” and does not add the overflowing rows. A single checkbox toggle that would cross the cap is ignored and shows the same toast. The cap is checked against the current map before the state update, so a burst of clicks still reports the limit.

The page header checkbox selects or clears selectable rows on the current page. It is mixed when only some of them are selected. Non-selectable rows are never included. A selected row uses a lavender row tint.

Footer copy: “Select up to 1,000 invoices per send.” Rows-per-page dropdown and the shared list footer (page controls) sit under the table. The footer is hidden when the schema is not ready.

### 5.5 Invoice table and mobile cards

Desktop (`md` and up) is a table. Phones are stacked cards (`PlatformMobileCardList`). While a reload is in flight and data is already on screen, the list dims and ignores pointer events.

There is no separate Age column and no separate invoice-total column. Pending days sit under the due date. The invoice total is the small “of …” line under outstanding.

Desktop columns:

| Column | Content |
| --- | --- |
| Checkbox | Select this invoice |
| Party / contact | Party name (opens details), type, phone, opt-out line |
| Invoice | Number (opens details) and invoice date |
| Due | Date and overdue sentence. Positive age is `text-destructive` |
| Outstanding | Balance, and “of {invoice total}”, right-aligned |
| WhatsApp | Status pill and last sent time, or “No reminder sent” |
| Actions | Kebab |

Below a wide desktop width the invoice and status columns collapse into the party cell (CSS in `billing-workspace.css`) so the row still fits. The condensed party cell then also shows the due line and status.

Mobile card: checkbox, party, invoice number, type, kebab, due block, outstanding, status, and either the phone or the blocked reason.

Row menu:

- **Invoice details** — always
- **Edit contact** — only when `canSend`

There is no per-row “send this one” action. Sending always goes through the composer so the user reviews the notice and the refreshed audience.

Empty copy:

- No filters: “No pending invoices. Invoices with an outstanding balance will appear here.”
- Filters match nothing: “No matching invoices. Change or clear your filters to see more invoices.” plus **Clear filters**

### 5.6 Invoice details drawer

Narrow drawer. Title is the invoice number. Description is the party name.

- Outstanding balance (large), total, and paid
- Invoice date, due date and age, party type, collection status
- WhatsApp mobile, messaging state (**Eligible**, **Opted out**, or **Contact needs attention**)
- WhatsApp status and last sent time

Footer **Edit contact** (send permission only) closes details and opens the contact drawer.

### 5.7 Edit contact drawer

Title **Edit contact**. Description “{party} · {invoice}”.

| Field | Behavior |
| --- | --- |
| WhatsApp mobile | `inputMode="tel"`. Placeholder `0300 1234567`. |
| Do not message this party | Checkbox. Helper: “Opted-out invoices cannot receive reminders or be selected for an automation.” |

Save rules on the client:

- A non-empty number must pass `billingPhone`.
- An empty number is allowed only when opt-out is checked.
- Otherwise: “Enter a valid Pakistan mobile number, for example 0300 1234567.”

Save calls `updateWhatsAppBillingPhone`, which writes `Receivable.contactPhone` (E.164, or blank when opting out with no number) and `Receivable.doNotMessage`, then an audit row `update_phone` (actor, opt-out flag, and whether a phone was stored — the raw number is not put in the audit payload). The server’s own invalid-phone sentence is “Enter a Pakistan mobile number (03xx).” Toast: “Contact updated.” The queue reloads. A number that becomes valid makes the row selectable. Opt-out removes it from the selection on the next queue refresh.

The same phone is shared by every surface that reads `Receivable.contactPhone` (Pending Cash List uses the same row). The detector accepts Pakistan and Saudi mobiles even though the helper copy says Pakistan.

### 5.8 Send test (from the queue)

Icon button **Send test message** in the list header, visible with send permission, disabled until the schema is ready. It opens the test drawer with the workspace’s current notice (the chosen template, else the default template, else the first template). The test flow is in [section 8](#8-send-a-test-message).

---

## 6. Use case: send reminders now

Actor: user with `collections.whatsapp.send`.  
Goal: WhatsApp one notice to a chosen set of open invoices, once per Karachi calendar day.

### 6.1 Steps

1. Open **Pending cash**.
2. Optionally search, set a period, toggle overdue, or apply the filter drawer.
3. Select invoices with checkboxes or **Select invoices**.
4. Confirm the lavender bar: count and outstanding total.
5. Choose the notice first if needed: **Message templates → Use notice**. If a selection already exists and the user can send, that action both stores the notice and opens the composer. Otherwise it toasts and stays on the queue.
6. Press **Compose reminders**.

### 6.2 Composer drawer

The drawer opens immediately and starts in **Checking selected invoices**.

Load:

1. `loadWhatsAppBillingSelection` re-reads those receivable ids (view permission is enough for the re-read; send permission is required to open the drawer).
2. Closed, deleted, zero-balance, missing-phone, invalid-phone, and opted-out rows are dropped. The server also rejects more than 1,000 ids.
3. The parent selection is replaced with the fresh eligible rows.
4. Phase becomes **review**.
5. `previewWhatsAppBilling` loads the first remaining invoice’s filled message and PDF filename. Preview does not render a PDF. Changing the notice reloads the preview.

If some of the original selection dropped out, a warning says: “N invoice(s) are no longer eligible and were removed. The count and balance above have been updated.”

Review contents:

| Block | What the user sees |
| --- | --- |
| Summary | Eligible count and their outstanding total |
| Recipient numbers | One phone field per invoice, scrolling after a few rows. A saved valid number shows **Saved**. An edit shows **Save number**. Send stays disabled until every number is saved and valid (`contactsReady`). Saving calls the same contact update as Edit contact, with opt-out forced off. Helper: “Changes are saved to the invoice contact before sending.” Unsaved state adds “Save recipient numbers to enable sending.” |
| Notice | Dropdown of the three notice names. Changing it reloads the preview. |
| Message preview | WhatsApp chat bubble for the **first** recipient only: company name as the business (or “Amekit Sales and Collect” when the company name is blank), filled body, and that invoice’s PDF filename. Caption: “For {party} · {invoice}”. |
| Send test | Icon button **Send test to my number**. Opens the test drawer on top of the composer. |
| Note | “Each recipient receives their own invoice PDF and outstanding balance. Already-reminded invoices are skipped for this cycle.” |

Footer:

- **Cancel** closes the drawer. The selection remains.
- **Send N reminders** is disabled while loading, while the preview is loading, while phones are unsaved, or while an error is showing. The label uses the refreshed count.

Empty after refresh: “No eligible invoices remain. Return to the queue to update contacts or select other invoices.” and no send button.

Errors offer **Try again**, which reloads selection and preview.

### 6.3 Sending

Pressing send:

1. Sets a send lock so a double click cannot start a second batch.
2. Disables tab changes.
3. The client builds `manualCycleKey(new Date())` and sends it with each call. The server **ignores** that value and computes `manual:YYYY-MM-DD` again in Asia/Karachi at the moment the action runs. A forged yesterday or future key cannot bypass the daily dedupe.
4. Sends **one invoice at a time**, in list order, with a 250ms gap between calls.
5. Each call is `sendWhatsAppBillingOne`. A thrown error is recorded as failed and the loop continues.
6. The drawer title becomes **Sending reminders**. Description: “Keep this page open until the batch finishes.”
7. A progress bar and Sent / Skipped / Failed counters update after each invoice. Each outcome row shows party, invoice number, status, and error text. Sent uses a check. Skipped and failed use a warning icon.
8. The button reads “Sending {done}/{total}”.
9. When the loop finishes, the title becomes **Reminder results**, the selection is cleared, and the queue reloads in the background. The user can still read the outcome list. The send lock is released only after the loop, including when a call throws.

Footer after the batch:

- **Done** closes the drawer.
- **Review failed messages** when any send failed. Switches to Delivery history with status `failed` and page 1.
- **View delivery history** when nothing failed. Switches to history with the status filter cleared and page 1.

Leaving during sending raises the navigation guard. Closing the drawer is blocked while `busy` is true.

### 6.4 What one send does on the server

`sendBillingReminder` rechecks the world at send time. The composer’s preview is not trusted.

```mermaid
sequenceDiagram
  participant UI as Composer
  participant Act as sendWhatsAppBillingOne
  participant Svc as sendBillingReminder
  participant DB as Supabase
  participant PDF as Chromium PDF
  participant WA as Meta Cloud API

  UI->>Act: receivableId, templateId, cycleKey
  Note over Act: cycleKey replaced with today's Karachi manual key
  Act->>Svc: tenant, actor, trigger manual
  Svc->>DB: load Receivable
  alt closed, deleted, zero balance, opted out, bad phone
    Svc-->>UI: skipped + reason
  else eligible
    Svc->>DB: load notice row
    Svc->>DB: look up message for tenant + receivable + cycleKey
    alt queued, sent, delivered, or read
      Svc-->>UI: skipped Already reminded in this cycle
    else no row, or failed row claimed
      Svc->>DB: insert or claim WhatsAppBillingMessage status queued
      Svc->>PDF: collection invoice or payment-request HTML
      alt PDF failed
        Svc->>DB: status failed
        Svc-->>UI: failed
      else PDF ok
        Svc->>WA: upload PDF, post erp_party_document
        Note over Svc,WA: up to 3 tries on retryable errors
        Svc->>DB: sent + provider id, or failed + error
        Note over Svc,DB: a delivered or read status is kept
        Svc->>DB: audit send
        Svc-->>UI: sent or failed
      end
    end
  end
```

Skip reasons returned to the outcome list:

| Reason | When |
| --- | --- |
| Invoice was not found. | Missing or soft-deleted |
| This invoice is closed. | Status `paid` or `written_off` |
| Nothing left to collect. | Balance ≤ 0.005 |
| This party opted out. | `doNotMessage` |
| Phone number is missing. | Blank phone |
| Phone number is not a valid mobile. | Phone fails the detector |
| Already reminded in this cycle. | A non-failed message already exists for `manual:YYYY-MM-DD` |
| This reminder is already being processed. | A failed row could not be claimed because another request already moved it to `queued` |

Fail reasons include a missing template (“Choose a message template.”), a row that is not one of the three notices, PDF generation failure, WhatsApp turned off (“WhatsApp is disabled.”), not configured (“WhatsApp is not configured.”), company account not ready (“This company's WhatsApp account is not ready.”), template not approved (“WhatsApp document template is not approved yet.”), upload failure, or a Meta error. The stored error is truncated to 300 characters. A skipped invoice does not write an audit row. A sent or failed attempt does.

Cycle rule for **Send now**: one successful (or in-flight) reminder per receivable per Karachi day. A failed row in that same day can be retried. Tomorrow’s send uses a new `manual:` key and is allowed again even if today’s message was delivered.

Claiming a failed row uses `updateMany` where status is still `failed`. Two users or two tabs cannot both send the same cycle. A unique index on `(tenantId, receivableId, cycleKey)` covers the insert race. The loser of that race re-reads the row and either skips or claims the failed row.

`sendWithBackoff` tries the Meta call up to 3 times. Retryable failures are HTTP 429, HTTP 5xx, Graph codes 1, 2, and 131000, a missing message id, or a network throw. The wait is 400ms, then 800ms. A non-retryable error returns immediately.

If Meta’s webhook marks the row `delivered` or `read` before the send function writes success, `finalizeSuccessfulSend` keeps that status, fills `sentAt` only when it was empty, stores `providerMessageId`, and clears the error. A later success write does not downgrade a receipt.

### 6.5 Message contents

Named parameters on `erp_party_document`:

| Parameter | Source | Cap |
| --- | --- | --- |
| `party_name` | Receivable party name. Empty falls back to “Customer”. | 100 |
| `notice_type` | Friendly reminder, Overdue notice, or Final notice | 40 |
| `document_label` | “Collection invoice” or “Payment request” | 60 |
| `document_number` | Collection invoice number, else receivable reference | 40 |
| `document_date` | Invoice date, or **Not available** | 40 |
| `company_name` | Logged-in company name. A blank company name becomes “us” in the sent body. The on-screen bubble uses “Amekit Sales and Collect” when the page was given a blank name. | 100 |
| `total_amount` | Invoice total, formatted money | 40 |
| `due_date` | Due date, or **Not available** | 40 |
| `balance_amount` | Current outstanding balance | 40 |

Empty parameters are not sent. A missing date is the literal **Not available**. Amounts use the party-document money format. Text is collapsed to one line before the per-field cap. The company value must not end with a period, because the approved sentence already places a period after `{{company_name}}`.

PDF filename: `{documentNumber}_{party}.pdf`. The party segment keeps letters, digits, underscore, hyphen, and spaces (spaces become underscores), falls back to `party`, and is cut at 40 characters.

WhatsApp account (`resolveCompanyWhatsAppSendingAccount`):

- **Amekit Sales and Collect WhatsApp** (`accountSource: platform`) uses platform env credentials.
- **This company’s Meta account** (`own`) is used only when connection health is **ready**. If it is not ready, the send fails with “This company's WhatsApp account is not ready.” Billing does not fall back to the Amekit Sales and Collect number.
- The template must be approved on that account. An unpublished Meta app can return a message id and still deliver only to numbers added as test recipients.
- `WHATSAPP_BILLING_DRY_RUN=true` marks the message sent and stores a local `dryrun_…` id without calling Meta. Dry run still requires the earlier eligibility checks and still writes the message row.

After Meta accepts the message, status is `sent` and `providerMessageId` is stored, unless a receipt already arrived. Delivered and read arrive later on the webhook (section 11). The queue’s WhatsApp column updates on the next refresh. Nothing in the UI polls Meta.

Audit action for a manual send: entity `WhatsAppBilling`, action `send`, with invoice number, template id, status, trigger, and actor.

### 6.6 Which PDF is attached

```mermaid
flowchart TD
  start["Receivable"] --> find["Newest non-void CollectionInvoice with empty mergedIntoId"]
  find -->|found| inv["Render that collection invoice HTML to PDF"]
  find -->|none| stmt["One-page Payment request HTML to PDF"]
  inv --> header["WhatsApp document header"]
  stmt --> header
```

`resolveBillingDocument` chooses the document. `loadBillingDocumentPdf` renders it with Chromium and no signed-in browser session, so the hourly job can use the same path. Preview uses the same document choice and returns only the filename and filled body.

Collection-invoice failures returned to the user:

- “Could not load the collection invoice.”
- “Could not generate the collection invoice PDF.”

The payment-request page is A4, titled **Payment request**, and lists party, number, date, total, due date, and balance under the company name.

---

## 7. Tab: Message templates

Section label: “Message templates”.  
Heading: **Message templates**. Subtitle: “Choose the notice used in your payment reminder.”

This tab does not edit Meta copy. The three rows are `WhatsAppBillingTemplate` records seeded for the tenant the first time templates are listed (`ensureDefaultBillingTemplates`). Seeding runs only when the tenant has zero template rows. Legacy Meta names `jadeedx_billing_friendly`, `jadeedx_billing_overdue`, and `jadeedx_billing_final` are rewritten to `erp_party_document` when found. Any template whose name is not one of the three notices is filtered out of the UI.

| Notice | Intent copy on the card | Seeded default |
| --- | --- | --- |
| Friendly reminder | A polite reminder about an outstanding invoice. | Default (`isDefault`) |
| Overdue notice | A follow-up for an invoice past its due date. | |
| Final notice | A final follow-up before further collection action. | |

The old per-notice body strings stored on the row are not what WhatsApp sends. The preview fills the approved `erp_party_document` body. The notice name is only `notice_type`.

### Layout

Two columns from `lg` up: notice list on the left, preview card on the right (320–420px). Stacked below that.

Left card:

- Title **Reminder notices**. Subtitle: “The notice changes; the document message stays consistent.”
- One button per notice. The selected row is a lavender pill with a check. Pressed state is `aria-pressed`.
- Footer: “Every reminder includes the recipient’s collection invoice or payment request PDF.”

Right card:

- **Message preview** and a **Sample invoice** chip.
- Chat bubble for a fixed sample, not a live receivable:
  - Party: Al-Noor Traders
  - Document: Collection invoice `COL-0011`
  - Date: 22 Oct 2026
  - Due: 29 Oct 2026
  - Total and balance: 150,000
  - Company: the logged-in company name, or “Amekit Sales and Collect”
  - PDF filename: `COL-0011_Al-Noor_Traders.pdf`
- Caption: `{template name} · Read-only message preview` (`erp_party_document` unless the live Meta name differs).
- **Send test** when the user can send.
- **Use notice** when the user can send or automate.

### Use notice

1. Stores that template id in the workspace.
2. Switches to **Pending cash**.
3. If the user can send and at least one invoice is already selected, opens **Compose reminders** with that notice.
4. Otherwise toasts: “Notice selected. Choose invoices in the queue to continue.”

The chosen id is kept when the user later opens the composer from the queue, as long as that template still exists. If it does not, the workspace falls back to the default notice, then the first notice.

Loading, error, and “No notices available. Try refreshing after the WhatsApp billing setup is complete.” states replace the grid. **Try again** reloads both the template list and the approved body.

The approved body is loaded from Meta for the company’s ready sending account (own WABA or platform). If the account is not ready, Meta cannot be read, or the body is blank, the preview uses `WHATSAPP_PARTY_DOCUMENT_BODY`.

Server actions `saveWhatsAppBillingTemplate` and `deleteWhatsAppBillingTemplate` exist and require automate permission. This page does not call them. Users do not create a fourth notice here.

---

## 8. Send a test message

Opened from:

- Pending cash header (test-tube icon)
- Composer preview (test-tube icon)
- Templates card (**Send test**)

Requires `collections.whatsapp.send`. The drawer is narrow. Title **Send a test message**. Description: “Preview the reminder on your own WhatsApp number.”

| Field | Behavior |
| --- | --- |
| Notice | The three notice names. Changing it updates the sample preview. |
| Your WhatsApp number | Same phone rules. Placeholder `0300 1234567`. Client error: “Enter your Pakistan mobile number, for example 0300 1234567.” |
| Explainer | “This test uses sample invoice details. It does not remind a customer or count against their reminder cycle.” |
| Template preview | Sample party **Al-Noor Traders**, document **Collection invoice**, number **RCV-2026-0001**, date and due from ISO `2026-10-22`, total and balance **150,000**, PDF `RCV-2026-0001_sample.pdf`. This sample is not the Templates-tab `COL-0011` sample. |

**Send test**:

1. Validates the phone and that a notice is selected (“Choose a notice first.”).
2. Inserts a `WhatsAppBillingMessage` with `receivableId` null, party name **Test**, invoice **TEST**, balance 0, trigger `test`, and a unique cycle key `test:{uuid}`.
3. Builds a small sample PDF (“Amekit Sales and Collect sample collection invoice”), not a customer invoice.
4. Sends `erp_party_document` with notice type set to the chosen notice, through the same account and backoff path as a real reminder.
5. Updates the log row to sent or failed.
6. Writes audit `test_send`.
7. Toast “Test message sent.” and the drawer closes. A non-sent result stays in the drawer with the error.

A test does not use `manual:YYYY-MM-DD`, so it does not block that customer’s daily reminder. It does appear in Delivery history (party **Test**, invoice **TEST**) and in today’s sent/delivered/read/failed counts when the timestamps match today. It does not add to **Amount reminded**, because that sum skips null receivable ids. Retry of a failed test resends the sample, not a customer invoice, and rewrites the triggered-by line to `Test · {current actor}`.

---

## 9. Tab: Automations

Section label: “Reminder automations”.

Heading **Automations**. Subtitle is “N active · N paused”, or “Recurring reminders for your pending invoices.” when the list is empty.

Header actions:

- Refresh
- **New automation** (automate permission). Disabled until at least one notice has loaded.

Helper under the list: “Active rules are checked hourly. Each run processes up to 40 new invoices; larger audiences continue in subsequent runs. Paused rules can be run manually, one batch at a time.”

### 9.1 Rule card

Each rule is a row in a white card:

- Name
- Notice name, or “Notice unavailable” if the template id no longer matches
- Schedule: “Every {Weekday}”, “Monthly · day {n}”, or “Quarterly · day {n}”, plus `HH:mm` and the timezone
- Audience: “N fixed invoices” or “Dynamic audience”
- For filters: chip labels joined with “ · ”, or “All eligible pending invoices”
- For a fixed list: “Paid or opted-out invoices are skipped.”
- Next scheduled: formatted in the rule’s timezone, or **Paused**
- Last run: same formatting, or an em dash when there is no last run

Controls when the user can automate:

- Switch: **Pause** / **Activate**. Immediate save via `setWhatsAppBillingAutomationActive`. Does not change `nextRunAt`.
- Menu: **Edit automation**, **Run now**, **Delete automation** (destructive)

Without automate permission the switch is replaced by the words Active or Paused, and the menu is empty.

Empty state: “No automations yet. Create a recurring reminder for selected invoices or an audience that updates at each run.” **Create automation** is shown when the user can automate.

### 9.2 Create or edit drawer

Title **New automation** or **Edit automation**. Description: “Set who receives the reminder and when it repeats.”

Opened from **New automation**, from the queue’s **Automate** button, or from **Edit automation**. The queue’s **Automate** button only opens the drawer after templates have loaded. If the user opens the editor before the queue has loaded party names, the editor fetches `loadWhatsAppBillingAudienceNames`.

| Section | Fields |
| --- | --- |
| Name | Required, max 80 characters. Placeholder “Weekly overdue reminders”. |
| Audience | Two radios. |
| Message | Notice dropdown. |
| Schedule | Repeat, weekday or day, time, timezone, Active checkbox. |
| Preview | Next run and a one-line audience summary. |

**Fixed invoices**

- Up to **500** receivable ids.
- A new rule opened from the queue’s **Automate** button starts in this mode when something is selected, and stores those ids.
- A new rule opened from the Automations header with an empty selection starts in **Dynamic filters** instead, copying the queue’s current filters.
- Paid, closed, deleted, opted-out, and bad-phone invoices are skipped at run time. The saved id list is not a guarantee they will send.
- When editing, **Use current queue selection (N)** appears only after **Replace the saved audience** is checked and the audience radio is Fixed invoices. It copies whatever is selected on Pending cash right now. The button is disabled when that selection is empty.

**Dynamic filters**

- Same filter fields as the queue, plus a search field (“Party, invoice or phone”).
- A new rule copies the queue’s current filters.
- The audience is evaluated again at each run, so newly eligible invoices are included and paid ones drop out.
- Custom dates must be a valid range before save (“Choose a valid audience date range.”).

**Editing an existing rule**

- Audience controls start disabled.
- Checkbox **Replace the saved audience**. Unchecking restores the saved audience, ids, and filters.
- Helper: “The saved {N invoice audience | dynamic filters} will be kept.”
- Changing the schedule (frequency, time, timezone, weekday or day) recomputes the next run.
- Leaving the schedule unchanged keeps the stored `nextRunAt`, including a run that was pulled forward because a previous batch was incomplete.
- Pause/resume and other non-schedule edits do not move the next run.

**Schedule**

| Repeat | Extra field | Next-run rule |
| --- | --- | --- |
| Weekly | Weekday, Sunday–Saturday. Default Monday (`1`). | That weekday at the chosen time |
| Monthly | Day of month, 1–28. Default 1. | That day each month |
| Quarterly | “Day of quarter’s first month”, 1–28 | That day in January, April, July, and October |

Time is an `HH:mm` input. Default **09:00**. Timezone is a text field. Default **Asia/Karachi**. An invalid timezone or time is rejected on save (“Enter a time as HH:mm.” / “Enter a valid timezone.”). The preview line says the hourly scheduler processes the rule after that time. The cron runs at minute 15 of every hour (`15 * * * *`), so a 09:00 rule is picked up on the 09:15 run, not at 09:00 exactly.

The preview shows the saved time in the rule timezone. Automatic sending is off, so nothing runs at that time until someone uses **Run now**.

**Active** defaults on for a new rule. An existing rule keeps its saved active flag in the draft until save.

Save buttons: **Create automation** or **Save changes**. Toasts: “Automation created.” / “Automation updated.”

Client checks before the request:

- Name present (“Enter an automation name.”)
- Notice chosen (“Choose a notice.”)
- Fixed audience has 1–500 ids (“Select between 1 and 500 invoices, or use dynamic filters.”)
- Dynamic custom range is valid

Server checks the same, plus the notice must be one of the three approved names, filters JSON must be under 8,000 characters, ids are deduped, and the template must belong to the tenant. A missing rule on edit throws “Automation was not found.” Audit action: `schedule`.

Dirty close asks **Discard changes?** (“Your automation changes have not been saved.”) with **Keep editing** and **Discard changes**. Body: “The saved automation will stay as it is.” A navigation guard uses “Discard unsaved automation changes and leave?” while the draft is dirty or a save is in flight.

### 9.3 Run now

Confirm drawer **Run automation now?** Copy: “This sends the next batch to eligible invoices in the saved audience. Existing reminders in this cycle are not sent again.”

**Run now** calls `runWhatsAppBillingAutomation`. The button shows “Working…”. The drawer stays open and cannot be dismissed until the request returns.

Toast:

- Success: “Sent N, skipped N, failed N.”
- If any failed, the same sentence is an error toast.
- If the batch stopped at 40 and more invoices remain:
  - Active rule: “More invoices will continue in the next scheduler run.”
  - Paused rule: “More invoices remain. Run again to continue this paused rule.”

Paused rules are not picked up by the hourly job. **Run now** still sends one batch of up to 40. The user repeats **Run now** to continue a paused rule. Run now does not check `nextRunAt`.

### 9.4 Delete

Confirm drawer **Delete automation?** Copy: “This removes the recurring rule. Its message history is retained.”

Delete removes the `WhatsAppBillingAutomation` row only. `WhatsAppBillingMessage` rows stay in Delivery history. Audit action: `delete_schedule`. Toast: “Automation deleted.”

### 9.5 What a run does

```mermaid
flowchart TD
  start["Run now"] --> due{"Active and nextRunAt due? Run now skips this check"}
  due -->|no| skip["Leave the rule"]
  due -->|yes| audience["Resolve audience"]
  audience --> fixed["Fixed: re-check saved ids, keep still-eligible"]
  audience --> dyn["Dynamic: open receivables matching saved filters, selectable only"]
  fixed --> cycle["Cycle key for this week, month, or quarter"]
  dyn --> cycle
  cycle --> done{"Any message already exists for this automation and cycle?"}
  done -->|yes, including failed| later["Skip. Failed rows wait for explicit Retry"]
  done -->|no| batch["Take up to 40"]
  batch --> send["sendBillingReminder trigger automation"]
  send --> gap["250ms gap"]
  gap --> more{"More than 40 still unattempted?"}
  more -->|yes| pull["Set nextRunAt to now so the next hourly tick continues. Paused stays paused."]
  more -->|no| advance["Set lastRunAt now and nextRunAt to the following period"]
```

Cycle keys (timezone of the rule):

| Frequency | Key |
| --- | --- |
| Weekly | `auto:{ruleId}:{iso-week}` such as `2026-W43` |
| Monthly | `auto:{ruleId}:YYYY-MM` |
| Quarterly | `auto:{ruleId}:YYYY-Q1` … `Q4` |

A receivable can receive an automation reminder once per that cycle, including a failed attempt. The next week, month, or quarter is a new key, so the rule can remind them again if they are still eligible. A manual send uses `manual:YYYY-MM-DD` and does not consume the automation cycle. They are independent. The continuation check is “any message for this automation id and cycle key”, so a failed row blocks the rule from sending that invoice again in the same cycle.

Inside one cycle, a **failed** attempt counts as already attempted. The next batch moves on to other invoices. The failed invoice is retried from Delivery history, not by running the rule again. That avoids starving the rest of the audience.

Each automation message is stored with `automationId`, trigger `automation`, and `triggeredBy` “Automation · {rule name}”. The history label uses the rule name. The actor is stored on the audit row. Per-invoice audit action: `automation_send`. The run itself audits `automation_run` with sent, failed, skipped, incomplete, and actor.

When the audience is exhausted, `lastRunAt` is set and `nextRunAt` moves to the following period, computed from one second after now so the same instant is not chosen again. When more than 40 invoices remain, an active rule whose `nextRunAt` is still in the future is pulled to now so the next hourly tick continues. A paused rule’s `nextRunAt` is also pulled forward, but the cron ignores paused rules, so the user must press **Run now** again.

Batch size is 40. One invoice’s failure does not stop the rest of the batch. One rule throwing inside the cron is audited as `automation_run_error` and the loop continues.

### 9.6 No automatic scheduler

There is no Vercel cron and no `/api/cron/whatsapp-billing` route. Automations send only from **Run now**. There is no separate queue worker.

---

## 10. Tab: Delivery history

Section label: “Delivery history”.  
Heading **Delivery history**. Subtitle: “Track reminders and resolve delivery failures.”

### 10.1 Today strip

A card labeled **Today · Asia/Karachi**. These numbers ignore the list filters. Sent counts messages whose sent time, or created time when there is no sent time, is today. Delivered and Read also include a message that was sent earlier and received that receipt today. Amount reminded still counts only messages initiated today, once per invoice.

| Metric | Included statuses |
| --- | --- |
| Sent | `sent`, `delivered`, `read` |
| Delivered | `delivered`, `read` |
| Read | `read` |
| Failed | `failed` |
| Amount reminded | Sum of `balanceAmount` for sent/delivered/read, once per receivable. Newest `createdAt` wins when the same receivable has more than one matching message. Test rows have a null receivable id, so they do not add to the amount. |

Failed count is red when it is above zero. On phones the amount spans both columns. Values are an em dash until the first payload arrives.

### 10.2 Filters

Sticky card:

| Control | Writes |
| --- | --- |
| Search “Search party or invoice” | `logQ`, debounced 300ms. Server matches party name, invoice number, and phone. Characters `% _ \ , ( ) " * .` are turned into spaces. A query that becomes empty after that cleanup returns no rows. |
| From / To date pickers | `logFrom`, `logTo`. Compared as Karachi calendar days against `createdAt`, not `sentAt`. |
| Status | All statuses, Queued, Sent, Delivered, Read, Failed. **Not Sent** is not a log status. |
| Refresh | Reloads the current query |
| Export | CSV of the filtered set |

If From is after To, the loader throws “The start date must be before the end date.” and the panel shows the error state.

Chips remove one filter at a time. A status chip shows the raw key (`Status: failed`), not the display label. Changing a filter resets to page 1. Changing page does not.

### 10.3 Message list

Header: “Messages {total}”. When the user can send and the current page has failed rows, **Retry failed on this page (N)** opens the retry confirm for those ids only. Failures on other pages are not included.

Desktop columns: Recipient / invoice, Notice / trigger, Sent time, Status, actions.  
A missing `sentAt` shows “Created {time}”.  
The error, when present, is clamped to two lines on desktop and shown in full on the phone card. On a narrow desktop the notice and status fold into the recipient cell.

A missing template name displays **Template**.

Row menu:

- **Message details**
- **Retry message** when the user can send and the status is failed

Empty copy:

- No filters: “No reminders sent yet. Sent reminders and delivery updates will appear here.”
- Filters: “No matching messages. Try another date range, status, or search.”

Footer: “CSV exports include up to 5,000 matching messages.” Page size 15 / 25 / 50 / 100, default 25. The list is ordered by `createdAt` descending.

### 10.4 Message details

Narrow drawer. Title **Message details**. Description “{party} · {invoice}”.

Fields: delivery pill, WhatsApp number (display format), notice, triggered by, created, sent, and the error in a red tint when present.

Triggered-by strings written at send time:

| Trigger | Label |
| --- | --- |
| Manual compose | `Manual · {user name, or email when the name is blank}` |
| Automation, including the hourly job | `Automation · {rule name}` |
| Test | `Test · {user name or email}` |
| Retry of an automation message | `Automation · Rule`, because retry does not pass the rule name back into the label |
| Retry of a test | `Test · {current actor}` after a successful resend |

Footer **Retry message** only for a failed row with send permission. It closes the details drawer and opens the retry confirm for that one id.

### 10.5 Retry

Confirm title “Retry N failed message(s)?” Copy: “Only these failed messages will be retried.” Body: “Current balances, contact eligibility, and reminder-cycle checks will be applied again.”

The loop calls `retryWhatsAppBillingMessage` one id at a time. The button shows “Retrying {done}/{total}”. A thrown error counts as failed and the loop continues. A navigation guard blocks leaving: “Messages are still retrying. Leaving may interrupt the remaining messages. Leave this page?”

Toast: “Sent N, failed N, skipped N.” An error toast when any failed. Then the confirm closes, details close, and the list reloads.

Server rules:

- A missing message returns failed: “Message was not found.”
- Only status `failed` can be retried. Anything else returns skipped: “Only a failed message can be retried.”
- A row with no template returns failed: “This message has no template.”
- A customer message calls `sendBillingReminder` again with the **same** `cycleKey`, template, and original trigger (manual or automation). Closed invoices, opt-outs, bad phones, and zero balances skip. A second tab that already claimed the row skips with “This reminder is already being processed.”
- A test message (`receivableId` null) is claimed from `failed` to `queued` and the sample PDF is sent again. A second claim skips with “This message is already being retried.”

Retry does not create a second log row. It updates the failed row.

### 10.6 Export CSV

Button label **Export CSV**, or **Export first 5,000** when the filtered total is above 5,000. On phones the label is icon-only (`ArrowUpFromLine`); the accessible name carries the same words. Disabled while loading, exporting, in error, or when the total is 0. While running, the desktop label is **Exporting…**.

The file is `whatsapp-billing-logs.csv` (UTF-8 BOM, CRLF). Columns:

Date, Party, Invoice, Notice, Status, Error, Triggered by

Date is the sent time, or the created time when sent is empty, formatted in Asia/Karachi. Status is the display label (Sent, Delivered, Read, Failed, Queued). Values that start with `=`, `+`, `@`, or `-`, including when whitespace or invisible characters sit in front, are prefixed with a quote so a spreadsheet does not treat them as formulas. Every field is quoted, and quotes inside a field are doubled. A toast notes when the export was capped at 5,000. The export request uses the view permission and `exportAll`, which forces page 1 and a 5,000-row cap.

---

## 11. Delivery updates from Meta

Webhook: `GET` and `POST /api/whatsapp/billing-webhook`.

- GET is the Meta subscribe handshake. It echoes `hub.challenge` when `hub.mode=subscribe` and `hub.verify_token` matches `WHATSAPP_WEBHOOK_VERIFY_TOKEN`. Otherwise it returns 403 Forbidden.
- POST reads `entry[].changes[].value.statuses[]`.
- When `WHATSAPP_APP_SECRET` is set, `x-hub-signature-256` must match `sha256=` plus an HMAC-SHA256 of the raw body. A missing secret, a bad signature, or a body larger than 1 MB is rejected. Unsigned requests are not accepted.
- Invalid JSON returns `{ ok: true }` and applies nothing.
- Each status with an id and a known status is applied only when exactly one message has that `providerMessageId`. A collision across rows is ignored. A receipt that arrives before the id is saved is kept and applied when the send stores the id.

Status only moves forward: failed → queued → sent → delivered → read. An older “sent” after “delivered” is ignored. A failure after delivered or read is ignored. A failure before that overwrites status and stores the error title or message, or “Delivery failed.” A later sent, delivered, or read status clears the previous error.

Timestamps:

- `sentAt` filled on sent if it was empty
- `deliveredAt` filled on delivered or read if it was empty
- `readAt` set on read

The queue and history show the new pill after the next load. Nothing in the UI polls Meta. `getStatus` on the provider returns `unknown` on purpose. Graph has no message-status read used by this feature.

A thrown error while applying statuses returns `{ ok: false }` with status 500.

---

## 12. End-to-end data model

```mermaid
flowchart LR
  subgraph existing ["Already in Collections"]
    R["Receivable"]
    CI["CollectionInvoice"]
  end
  subgraph billing ["WhatsApp billing tables"]
    T["WhatsAppBillingTemplate"]
    A["WhatsAppBillingAutomation"]
    M["WhatsAppBillingMessage"]
  end
  R -->|"contactPhone, doNotMessage, balance, dates, party"| UI["Pending cash"]
  CI -->|"invoice number and PDF"| UI
  T -->|"three notice rows"| UI
  UI -->|"manual send and test"| M
  A -->|"hourly or Run now"| M
  M -->|"providerMessageId"| WH["Meta webhook"]
  WH -->|"delivered / read / failed"| M
  M --> H["Delivery history"]
  UI --> AUD["AuditEvent entity WhatsAppBilling"]
```

| Table | Written by the page | Read by the page |
| --- | --- | --- |
| `Receivable` | Phone and `doNotMessage` from Edit contact or the composer | Open invoices, balances, party, dates, status |
| `CollectionInvoice` | Not written | Invoice number, PDF source. Merged-away and void invoices are ignored |
| `WhatsAppBillingTemplate` | Seeded on first load. Legacy Meta names rewritten. No editor on this page | Notice dropdowns and history notice names |
| `WhatsAppBillingAutomation` | Create, edit, pause, delete, next/last run | Automations list |
| `WhatsAppBillingMessage` | Every send, test, retry, and webhook update | Queue status, history, today’s metrics, cycle dedupe |
| `AuditEvent` | See the action list below. Entity is `WhatsAppBilling` | Not shown on this page |

Message statuses stored on the row: `queued` → `sent` → `delivered` → `read`, or `failed` from queued. The queue also shows `not_sent` when no message exists. That value is not stored.

`WhatsAppBillingMessage` columns used by these flows: `tenantId`, `receivableId` (null for tests), `phone` (E.164), `templateId`, `automationId`, `providerMessageId`, `status`, `error`, `cycleKey`, `trigger` (`manual`, `automation`, or `test`), `triggeredBy`, `createdBy`, `partyName`, `invoiceNo`, `balanceAmount`, `sentAt`, `deliveredAt`, `readAt`, `createdAt`.

Audit actions:

| Action | When |
| --- | --- |
| `update_phone` | Contact save. Payload has opt-out, actor, and whether a phone was stored. |
| `send` | Manual reminder sent or failed |
| `test_send` | Test sent or failed |
| `automation_send` | One invoice inside a rule run, sent or failed |
| `schedule` | Create or edit a rule |
| `toggle_schedule` | Pause or activate |
| `delete_schedule` | Delete a rule |
| `automation_run` | End of a rule batch |
| `automation_run_error` | A rule threw inside the cron |

Indexes that matter to these flows:

- Unique `(tenantId, receivableId, cycleKey)` where the receivable and cycle are present, so one reminder row exists per cycle.
- `providerMessageId` for the webhook.
- `(tenantId, createdAt)` for history.
- Automation `(tenantId, isActive, nextRunAt)` for due rules when someone runs them.
- `WhatsAppBillingTemplate_meta` is a non-unique index on `(tenantId, metaTemplateName)` so the three notices can share `erp_party_document`. The original migration created it unique; `20261023140000_whatsapp_billing_shared_template.sql` drops that uniqueness.

---

## 13. Worked scenarios

### A. Remind one overdue customer today

1. Collections → WhatsApp Billing.
2. Press **Overdue**.
3. Search the party. Open the row menu → **Edit contact** if the phone is missing, save `0300…`.
4. Select the row. The bar shows “1 selected · PKR …”.
5. **Compose reminders**. Confirm the number says Saved. Leave the notice on Friendly reminder, or switch to Overdue notice and wait for the preview.
6. **Send 1 reminder**.
7. Outcome **sent**. **View delivery history**. The row is Manual · {you}, status Sent, until Meta posts delivered or read.

If the same invoice is selected again today, the composer still lists it, and the send returns **skipped** / “Already reminded in this cycle.”

### B. Test the wording before a batch

1. Message templates → Final notice → **Send test**.
2. Enter your own mobile. **Send test**.
3. The customer list is unchanged. History shows party Test, invoice TEST.
4. Return to Pending cash and send the real batch when the sample looks right.

### C. Weekly overdue rule for everyone who is selectable

1. Pending cash → Overdue toggle, so the filter chip exists.
2. Select nothing.
3. Automations → **New automation**.
4. Name “Weekly overdue”. Audience **Dynamic filters** (already copied, including overdue only). Notice **Overdue notice**. Repeat Weekly, Monday, 09:00, Asia/Karachi. Active on.
5. **Create automation**. Next scheduled shows the coming Monday 09:00 in Karachi.
6. **Run now** sends up to 40 eligible invoices. History shows Automation · Weekly overdue. If more match, `nextRunAt` stays due and another **Run now** continues. After the audience is exhausted, the next run jumps to the following Monday.
7. An invoice that failed stays failed for that ISO week. Retry it from Delivery history. The rule’s next batch does not retry it.

### D. Fixed list of 12 invoices, paused until you say so

1. Select the 12 on Pending cash (or select by party / amount).
2. **Automate**.
3. Audience is **Fixed invoices**, “12 invoice(s)”. Pick a notice and a monthly day. Uncheck **Active**.
4. **Create automation**. The card says Paused and “Next scheduled: Paused”.
5. **Run now** sends one batch (all 12, since 12 < 40). Paid or opted-out ids in the 12 are skipped. The rule stays paused. Further months do not send until it is activated or **Run now** is used again.

### E. A send fails because the PDF or WhatsApp account is down

1. The composer shows that invoice under Failed with the error string.
2. **Review failed messages** opens history filtered to Failed.
3. Fix the contact, the invoice, or the company WhatsApp connection.
4. **Retry message**. The same log row moves back through queued to sent or failed. Balance and opt-out are checked again. The daily or automation cycle key does not change, so the retry still occupies that cycle.

### F. Staff who can look but not send

1. They open the page and read KPIs, filters, templates, rules, and history.
2. Checkboxes do not toggle. Compose, test, Automate, New automation, and Retry are absent.
3. Export CSV still works. It is a view action.

### G. Company uses its own WhatsApp number

1. Company settings set the sending account to **this company’s Meta account**, and the connection health is ready, with `erp_party_document` approved on that WABA.
2. Send now, Send test, retry, and the hourly job all use that token and phone number id.
3. If the connection is not ready, each of those sends fails with “This company's WhatsApp account is not ready.” The Amekit Sales and Collect platform number is not used as a fallback.
4. Signup OTP, login OTP, and password notices stay on the platform number. They are not part of this page.

---

## 14. UI states checklist

| State | Where | What the user gets |
| --- | --- | --- |
| First load | Each tab | Skeleton, “Loading …” for assistive tech |
| Reload with data | Queue, history, automations | Previous content dims and ignores clicks |
| No open invoices | Queue | “No pending invoices. Invoices with an outstanding balance will appear here.” |
| Filters match nothing | Queue | “No matching invoices” and **Clear filters** |
| Schema missing | Queue | “WhatsApp billing is unavailable” |
| Nothing selected | Queue | No lavender bar. Table still selectable if permitted |
| Selection over 1,000 | Queue | Toast, extra rows not added |
| Phones unsaved in composer | Composer | “Save recipient numbers to enable sending.” Send disabled |
| Selection all became ineligible | Composer | “No eligible invoices remain” |
| Sending | Composer + tab bar | Progress, tabs disabled, close disabled, leave guard |
| Batch done | Composer | Sent / skipped / failed and a link into history |
| No rules | Automations | “No automations yet” and **Create automation** when permitted |
| Dirty automation | Editor | Discard drawer, and a leave guard |
| No notices | Templates | “No notices available” |
| No messages | History | “No reminders sent yet” |
| History date range inverted | History | “The start date must be before the end date.” |
| Retry in progress | History | Confirm button counts, leave guard |
| Permission denied on the action | Server | The action throws. The UI shows the error text in a toast or in the drawer |

---

## 15. Source map

| Concern | File |
| --- | --- |
| Page gate | `src/app/(erp)/collections/whatsapp/page.tsx` |
| Tabs, URL, selection, composer host | `src/components/collections/whatsapp-billing-workspace.tsx` |
| Pending cash | `src/components/collections/whatsapp-billing/pending-queue.tsx` |
| Filter fields and chips | `src/components/collections/whatsapp-billing/billing-filters.tsx` |
| Composer | `src/components/collections/whatsapp-billing/reminder-composer.tsx` |
| Phone list inside the composer | `src/components/collections/whatsapp-billing/recipient-numbers.tsx` |
| Edit contact and test | `src/components/collections/whatsapp-billing/contact-dialogs.tsx` |
| Automations list | `src/components/collections/whatsapp-billing/automations-panel.tsx` |
| Automation drawer | `src/components/collections/whatsapp-billing/automation-editor.tsx` |
| Templates | `src/components/collections/whatsapp-billing/templates-panel.tsx` |
| History | `src/components/collections/whatsapp-billing/history-panel.tsx` |
| Drawers, buttons, status, dates | `src/components/collections/whatsapp-billing/billing-ui.tsx` |
| Fetch guard | `src/components/collections/whatsapp-billing/use-billing-resource.ts` |
| Layout CSS | `src/components/collections/whatsapp-billing/billing-workspace.css` |
| Actions | `src/actions/whatsapp-billing.ts` |
| Queue, send, rules, log, webhook apply | `src/lib/collections/whatsapp-billing/service.ts` |
| Caps and selection merge | `src/lib/collections/whatsapp-billing/workspace.ts` |
| URL read and write | `src/lib/collections/whatsapp-billing/billing-url-state.ts` |
| Karachi overdue age | `src/lib/collections/whatsapp-billing/billing-age.ts` |
| Cycle keys and next run | `src/lib/collections/whatsapp-billing/schedule.ts` |
| Notice names and approved-body fill | `src/lib/collections/whatsapp-billing/render.ts` |
| Phone detector | `src/lib/collections/whatsapp-billing/phone.ts` |
| PDF choice | `src/lib/collections/whatsapp-billing/resolve-document.ts`, `document-pdf.ts`, `document-metadata.ts` |
| Meta send | `src/lib/collections/whatsapp-billing/party-send.ts`, `provider.ts` |
| Template body and payload | `src/lib/whatsapp/templates.ts` (`WHATSAPP_PARTY_DOCUMENT_BODY`, `buildPartyDocumentPayload`) |
| Company vs platform account | `src/lib/whatsapp/company-connection.ts` |
| Automatic runs | Removed. No `vercel.json` cron and no `/api/cron/whatsapp-billing` route. |
| Webhook | `src/app/api/whatsapp/billing-webhook/route.ts` |
| Permissions | `src/lib/permissions/catalog.ts` |
| Sidebar | `src/lib/nav.ts`, icon in `src/lib/erp-nav-groups.ts` |
| Schema | `supabase/migrations/20261022120000_whatsapp_billing.sql`, `20261023124441_whatsapp_billing_query_indexes.sql`, `20261023140000_whatsapp_billing_shared_template.sql` |
