# Company-owned WhatsApp Inbox

The ERP inbox is `/whatsapp/inbox`. It is independent of Collections WhatsApp Billing. It supports human messaging only. Company admins have access by default; grant staff **WhatsApp Inbox → View / Send messages** through the existing permissions screens. Viewing requires a configured own account; sending also requires a healthy account and verified receiving webhook. Platform sends and authentication messages never enter this inbox.

## Development preview

On the configured Amekit Sales and Collect dev Supabase project, the allowlisted company admin can open a client-only preview without creating a webhook or inbox records. It shows nine fictional conversations and a populated sample thread, labels the page **Preview mode**, and disables sends. The fixture does not call inbox APIs or Meta. Remove the targeted preview branch in the inbox page and `preview-data.ts` after the review.

## Deploy

1. Apply `20261030210748_whatsapp_inbox.sql`, all seven `202610302131xx_whatsapp_inbox_realtime_step_*.sql` migrations, the `20261102*_whatsapp_*.sql` migrations, and `20261102124918_20261102124102_company_bank_details.sql` in timestamp order to the intended database. Use the project's migration tooling or `psql --single-transaction --set ON_ERROR_STOP=1 --file …` for each migration. The inbox migration creates six RLS-protected server-only tables, service-role RPCs, a private Storage bucket, and permission defaults. The Realtime migrations create a database role with access only to authorized private Broadcast topics. Resolve duplicate own phone IDs before applying the inbox migration.
2. Create a P-256 key pair. Keep the private key in the server environment only:

   ```sh
   openssl ecparam -name prime256v1 -genkey -noout -out inbox-realtime-ec.pem
   openssl pkcs8 -topk8 -nocrypt -in inbox-realtime-ec.pem -out inbox-realtime-pkcs8.pem
   ```

   Export the public JWK and choose a stable `kid` that you will reuse in both Supabase and the app. For example, using Node:

   ```sh
   node -e 'const c=require("node:crypto"); const k=c.createPrivateKey(require("node:fs").readFileSync("inbox-realtime-pkcs8.pem")); console.log(JSON.stringify({...c.createPublicKey(k).export({format:"jwk"}),kid:"jadeedx-inbox-2026",alg:"ES256",use:"sig"}))'
   ```

   Add that **public** JWK as a trusted ES256 signing key in Supabase Auth. Set `SUPABASE_INBOX_REALTIME_ES256_PRIVATE_KEY` to the PKCS#8 PEM and `SUPABASE_INBOX_REALTIME_ES256_KID` to the same `kid` in the app's server environment. PEM newlines may be entered literally or as `\\n`. The app mints five-minute receive-only tokens; the signing key and service-role key are never sent to the browser.
3. Deploy the app. Server configuration requires `SUPABASE_SERVICE_ROLE_KEY`, the realtime signing variables above, and the existing `LLM_SECRETS_ENCRYPTION_KEY`. When signing variables are missing, the inbox labels live updates as unavailable and uses five-second visible-inbox polling plus 30-second unread polling. After ten failed automatic reconnect retries, both retry and polling stop until manual refresh or a page reload. Configure the trusted signing key to restore realtime updates; temporary socket failures use reconnecting status and bounded retry backoff.
4. In **Settings → My Company → WhatsApp**, save/test the company's own WABA, number and access token. Save its Meta App ID and App Secret in **Receiving webhook**. Superadmin-managed connections use the same controls on the company WhatsApp tab.
5. Copy the callback URL and verification token to that company's Meta app webhook settings. Verify the callback, subscribe to the `messages` field, and ensure that app is subscribed to the intended WABA. Use a publicly reachable HTTPS deployment for callbacks; localhost URLs cannot receive Meta requests.
6. Send an inbound message from a controlled test phone and verify it appears. A client message opens the 24-hour reply window. Business templates do not reopen it. Test text and an attachment, then check delivery/read receipts, unread badges, and notifications from another ERP page.

The App Secret is encrypted and never returned. The verification token can be copied only by a connection editor. Tokens are preserved when secret inputs are left blank. Changing app/phone/WABA configuration resets webhook verification. Replacing the business number does not reuse old threads; reconnecting the original number restores its history.

## Approved after-hours reply templates

The inbox shows only these five approved English reply templates. Their approved content is loaded from Meta. Use them when the 24-hour customer-service window is closed; sending a template does not reopen that window. `{{customer_name}}` is prefilled from the WhatsApp profile name when available, and `{{reference}}` can be entered in the template dialog. Store bank information in **Settings → My Company → Company details → Bank details**. For the updated bank template, the inbox reads the bank name, account title, account number, and IBAN from separate lines and fills their corresponding variables. The earlier single `{{bank_details}}` variable remains supported as a one-line fallback.

`request_follow_up`

```text
Hi *{{customer_name}}*, we're following up on your request. Would you like us to continue?
```

`waiting_for_details`

```text
Hi *{{customer_name}}*, we're waiting for details to complete your request. Please reply when convenient.
```

`quote_follow_up`

```text
Hi *{{customer_name}}*, your quote *{{reference}}* is ready. Would you like to proceed?
```

`support_follow_up`

```text
Hi *{{customer_name}}*, need more help?

Tell us a suitable time, and our team will contact you.
```

`bank_account_details`

```text
Hi *{{customer_name}}*, our bank details are:

Bank: *{{bank_name}}*
Account title: *{{account_title}}*
Account number: *{{account_number}}*
IBAN: *{{iban_number}}*

Please let us know once payment is made.
```

## Files and delivery

Files use signed direct uploads to private Storage, avoiding application request-body size limits. The server validates file size/type and verifies JPEG/PNG/PDF signatures before uploading to Meta. Limits: JPEG/PNG 5 MB; audio/video 16 MB; supported documents 100 MB. One file per message. Audio is uploaded; there is no microphone recorder.

Incoming media is persisted after the webhook response. Pending/failed downloads are retained and retried up to three times on thread requests; permanently unavailable media keeps its message placeholder. No cron or external worker is required. File links are authorized through the session and expire after two minutes. Accepted ERP document/billing sends are mirrored best-effort; a history-storage failure does not turn an accepted send into a failed send or block email.

## Performance behavior

The inbox page renders the first 25 conversations and the selected thread from the same permission-checked server context. List rows, unread totals, and the next cursor come from one RPC. Conversation details load only when the details panel opens. In each tab, list snapshots are memory-cached for 30 seconds; up to 20 inactive threads keep their latest 200 messages, while the open thread retains its loaded history. Reconnect, focus, and manual refresh reconcile server snapshots without discarding the open thread. Ordinary complete Broadcast events update cached messages, conversation previews, unread counts, and attachment state directly.

Incoming-media preparation uses a short database lease so overlapping thread requests do not download the same Meta media twice. Ready attachment metadata and signed previews are fetched in batches. For request diagnosis, set `DB_TRACE=1` to log the inbox's database and Storage timings; inbox API responses include a `Server-Timing` header. Compare performance with a production build because development compilation time is not representative of request latency.

Each send reserves a client request ID before contacting Meta. An uncertain network outcome is displayed as **unconfirmed**, with no automatic resend. Delivery receipts are durable even if they arrive before the send response. Meta API errors show a failure on the message. No historical import is performed.

## Verification

- `npm run test -- src/lib/whatsapp src/lib/permissions`
- `npm run check:i18n`
- `npx tsc --noEmit`
- `npm run lint`
- `npm run build`
- `supabase/tests/whatsapp-inbox.sql` against a disposable database after all listed migrations; all fixtures roll back. Covers replay deduplication, tenant/sender isolation, independent read markers, combined unread totals, query filters, keyset pagination, exclusive media leases, and early/non-regressing receipts.
