-- Schedules the automatic recurring billing job. Apply this LAST, after:
--   1. 20261130150000_recurring_billing_scheduler.sql is applied,
--   2. the /api/internal/recurring/tick route is deployed, and
--   3. the Vault secret recurring_tick_secret (and app_public_url) exist and RECURRING_TICK_SECRET is set in Vercel.
-- Scheduling before the route is live only produces 404s in cron.job_run_details.
--
-- Slots: every 10 minutes from 09:00 to 09:50 Karachi (04:00-04:50 UTC; Karachi has no DST).
-- Each slot runs only recurring_billing_tick_invoke(), which checks recurring_billing_has_work() in SQL and calls
-- the app only when something is due. On an idle day that is six tiny queries and no Vercel invocation.
-- The extra slots drain batches larger than the route's per-call cap, and give each failed send its daily retry.
--
-- Idempotent: re-running replaces the job.
--
-- Kill switch (manual):
--   select cron.unschedule('recurring-billing-daily');

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'recurring-billing-daily') THEN
    PERFORM cron.unschedule('recurring-billing-daily');
  END IF;
END
$$;

SELECT cron.schedule(
  'recurring-billing-daily',
  '*/10 4 * * *',
  $cron$SELECT public.recurring_billing_tick_invoke();$cron$
);
