# WhatsApp Billing

Collections → **WhatsApp Billing** sends payment reminders for pending receivables. It reads the same `Receivable` rows as Pending Cash List. It does not copy them.

Party types on that list are **Company**, **Employee**, and **Individual**.

## Setup

1. Apply `supabase/migrations/20261022120000_whatsapp_billing.sql` on the dev Supabase project before using the page.
2. Approve the utility template `erp_party_document` on the WhatsApp account this company sends from (Amekit Sales and Collect platform number, or the company’s own Meta account when that connection is ready). Business-initiated messages cannot use free-form text. The three older names `jadeedx_billing_friendly`, `jadeedx_billing_overdue`, and `jadeedx_billing_final` are not used.
3. On Pending Cash, pick **Friendly reminder**, **Final notice**, or **Overdue notice**. That choice is the `notice_type` parameter. The Templates tab previews the approved wording. It does not edit a separate Meta body.
4. Set these server environment variables (see `.env.example`). Do not commit real values. A company that uses its own number sends with the credentials saved on that company, not these platform variables.

| Variable | Purpose |
| --- | --- |
| `WHATSAPP_ENABLED` | `true` to call Meta |
| `WHATSAPP_ACCESS_TOKEN` | Cloud API token |
| `WHATSAPP_PHONE_NUMBER_ID` | Sender phone number ID |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | Business account ID (for your Meta app setup) |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | String you choose; Meta sends it when you subscribe the webhook |
| `WHATSAPP_APP_SECRET` | Required for status webhooks. Unsigned requests are rejected |
| `WHATSAPP_BILLING_DRY_RUN` | `true` marks a send as sent without calling Meta. Ignored in production |

Webhook URL: `https://<your-domain>/api/whatsapp/billing-webhook`

Subscribe the WhatsApp field `messages` in the Meta app. The GET handshake uses `WHATSAPP_WEBHOOK_VERIFY_TOKEN`. Delivery, read, and failed updates are written onto `WhatsAppBillingMessage`.

## Scheduler

There is no Vercel cron and no `CRON_SECRET` route. Automations send only when someone uses **Run now** or **Send now**.

Each invoice is reminded once per cycle (`manual:YYYY-MM-DD` for Send now, `auto:<rule>:<week|month|quarter>` for a rule). A failed send can be retried. A second successful send in the same cycle is skipped.

Each **Run now** sends at most 40 messages per rule. Run again to continue a larger audience. One failure does not stop the rest of the batch.

There is no Redis or BullMQ in this app.

## Use

- **Pending cash** shows outstanding balance, eligible invoices, overdue invoices, and contact/opt-out issues across the full filtered result. Search, period, and overdue controls stay above the queue; **Filters** opens the advanced audience controls. Filters combine with AND and stay in the URL.
- Select up to **1,000 invoices** across pages. Selection survives sorting and tab changes and clears when audience filters change. Missing/invalid phones and opted-out invoices cannot be selected; **Edit contact** is available in the invoice action menu.
- **Compose reminders** refreshes selected invoices, removes newly ineligible records, and shows the first recipient’s message, attachment filename, count, and current outstanding balance. Confirm **Send N reminders** to start. Progress and sent/skipped/failed outcomes stay in the drawer; leaving during sending is guarded.
- A bill with **no collection invoice yet** is still selectable. The invoice is generated (once, idempotent) when you press Send, and the dialog says how many will be generated; this needs `collections.invoice.generate`. **Automations** are the exception: they still skip bills with no invoice, so nothing is created unattended.
- **Send test** uses sample invoice text and your own number. It does not count as that customer’s daily reminder.
- **Automations** has a rule library and a create/edit drawer. Rules target up to **500 fixed invoices** or an editable dynamic filter audience. Editing keeps the saved audience unless you explicitly replace it. Pause/resume and non-schedule edits preserve the next scheduled run. Delete removes the rule, not the log.
- Each automation processes up to **40 unattempted invoices per cycle** per run. Failed attempts remain available for explicit retry and do not block later recipients. A partial run leaves the rest for another **Run now**. Paused rules stay paused and can be continued with **Run now**, one batch at a time.
- **Message templates** previews the three notice types with labelled sample data. **Use notice** carries the choice into the pending queue or its current composer.
- **Delivery history** separates **Today · Asia/Karachi** metrics from the filtered list. Filters stay in the URL, and pagination supports 15/25/50/100 rows. CSV exports include up to **5,000 matching messages**. Individual failures or **Retry failed on this page (N)** can be retried after confirmation.
- Sending rechecks closed/deleted invoices, balances, contact eligibility, and reminder cycles. Failed-message retries are claimed atomically to prevent two users or tabs from sending the same cycle concurrently.

Opening the page requires Pending Cash List access and **WhatsApp Billing**. Sending and automation rules use **WhatsApp Billing — send reminders** and **WhatsApp Billing — manage automations**. Those keys are on until a superadmin turns them off. Sends and schedule changes are written to the audit log.

Each reminder attaches a PDF as the `erp_party_document` header. When the receivable has a collection invoice, that invoice is the PDF. Otherwise the header is a one-page payment request with the same party, number, date, total, due date, and balance as the message. The send renders that PDF without a signed-in browser session.
