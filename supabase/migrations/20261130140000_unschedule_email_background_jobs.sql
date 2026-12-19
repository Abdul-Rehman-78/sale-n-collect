-- Unschedules the background email and mailbox pg_cron jobs so nothing polls on a timer.
-- These jobs are paused: they were failing every run because the Vault secrets they need are not set,
-- and background mailbox sync is also gated off in code (EMAIL_INBOX_BACKGROUND_SYNC).
--
-- Effect: email-center-tick no longer processes the document email queue or email automations on a
-- schedule. Mailbox sync and outbox do not run automatically.
--
-- The scheduling migrations (20261107210246_email_scheduler.sql, 20261108183125_mailbox_workspace.sql)
-- are left as history. The functions they create are left in place.
--
-- Idempotent: safe to re-run; a job that is not scheduled is skipped.
--
-- Re-enable (manual, only when wanted):
--   select cron.schedule('email-center-tick', '*/5 * * * *', $cron$SELECT public.email_center_tick_invoke();$cron$);
--   select cron.schedule('mailbox-outbox', '10 seconds', $cron$SELECT public.mailbox_outbox_invoke();$cron$);
--   select cron.schedule('mailbox-sync', '* * * * *', $cron$SELECT public.mailbox_sync_invoke();$cron$);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname IN ('email-center-tick', 'mailbox-outbox', 'mailbox-sync');
  END IF;
END $$;
