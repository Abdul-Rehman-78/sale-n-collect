# Inbox implementation

The inbox is a focused list-and-reader workspace inside the ERP shell. Per the revised request, there is no second mailbox sidebar, folder navigation, starred-mail UI, Sent/Drafts/Outbox/Archive/Spam/Trash pages, shared/personal groups, account-creation dialog, or shortcut to email settings. New account creation and folder organization actions have also been removed from the server-action API.

Existing email settings remain the source of account connections. The inbox keeps reading, search, recipient composing/reply/forward, attachments, internal draft autosave, durable sending and cancellation. Draft and queued-send storage support composing internally; they do not expose separate mailbox folders. Provider synchronization imports incoming messages and marks opened messages read.

## Activation

Apply `supabase/migrations/20261108183125_mailbox_workspace.sql` to the intended development database first. It depends on the existing email scheduler's pg_cron, pg_net, Vault configuration, and second-based scheduling support. Vault `app_public_url` and `email_tick_secret` must match the deployment and `EMAIL_TICK_SECRET`. The migration creates the private `mailbox-files` bucket.

The mailbox migration was applied to jadeedx-erp-dev on 2026-11-08. All eight tables have RLS enabled, the attachment bucket is private, and both scheduled jobs are registered. Vault app_public_url and email_tick_secret are not configured yet, so scheduled HTTP dispatch requires that deployment configuration. No live provider accounts were connected and no test messages were sent. The page shows a setup notice if storage is absent. Browser verification reached the sign-in page, so authenticated visual QA is outstanding.

## Remaining original-release work

The revised scope supersedes the original full-mail-client plan. The initial implementation still needs paginated inbox backfill/change reconciliation, Gmail account-specific OAuth, outgoing pairing for legacy IMAP connections, gateway-level account routing and delivery policy integration, uncertain-send reconciliation, and live provider/cron acceptance tests. Forward attachment copying, inline CID rendering, recipient autocomplete, authenticated accessibility/mobile QA, and offline draft recovery remain unimplemented.

Private content remains protected by owner/membership checks throughout the server DAL. Mailbox sends stay out of legacy tenant-wide delivery logs until those readers can enforce mailbox ACLs. Existing document email/PDF/WhatsApp sending remains unchanged.

## UI test data

`node --env-file=.env.local scripts/seed-mailbox-ui.mjs` creates or refreshes the owner-only demo inbox for `abdullah.mughal.9777@gmail.com` on `jadeedx-erp-dev`. It is restricted to that development project and uses stable fixture IDs, so rerunning does not duplicate rows or modify real connections. The seed contains 24 messages across 16 conversations, initially 7 unread and 5 with actual downloadable attachments. Original MIME messages are stored in the private attachment bucket.

Demo connections use the `demo:mailbox-ui:` namespace. Provider reads and refreshes are bypassed, scheduled sync excludes them, and sending is disabled in storage, the queue action, and the worker. Compose/reply drafts remain testable without transmitting mail. The navigation label is **Email Inbox**, directly below **WhatsApp Inbox**, with no Email accordion.
