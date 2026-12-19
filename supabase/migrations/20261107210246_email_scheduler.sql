-- Email control center scheduler: pg_cron calls the tick route every 5 minutes.
-- The tick route runs the document email queue and the Collections email billing automations.
--
-- Vercel Hobby rejects hourly crons, so scheduling lives in Postgres (pg_cron + pg_net).
--
-- ONE-TIME VAULT SETUP (per environment, after this migration; the vault extension ships with Supabase):
--   select vault.create_secret('<same value as EMAIL_TICK_SECRET in Vercel>', 'email_tick_secret',
--     'Bearer token for /api/internal/email/tick');
--   select vault.create_secret('https://erp.jadeedx.com', 'app_public_url',
--     'Public ERP origin, no trailing slash');
--   To rotate: select vault.update_secret('<secret id from vault.secrets>', '<new value>');
--   and set EMAIL_TICK_SECRET to the same new value in Vercel.
--
-- The bearer token and origin are read from Vault when the job runs. They are never stored in cron.job.
-- Idempotent: re-running unschedules the existing job first.
--
-- Rollback (manual):
--   select cron.unschedule('email-center-tick');
--   drop function if exists public.email_center_tick_invoke();
--   delete from vault.secrets where name in ('email_tick_secret', 'app_public_url');
-- Extensions are left installed because other features may use them.

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

-- Posts to the tick route. Raises when a Vault secret is missing, so the failure shows in cron.job_run_details.
CREATE OR REPLACE FUNCTION public.email_center_tick_invoke()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_base text;
  v_token text;
BEGIN
  SELECT decrypted_secret INTO v_base
  FROM vault.decrypted_secrets
  WHERE name = 'app_public_url';

  SELECT decrypted_secret INTO v_token
  FROM vault.decrypted_secrets
  WHERE name = 'email_tick_secret';

  IF coalesce(v_base, '') = '' OR coalesce(v_token, '') = '' THEN
    RAISE EXCEPTION 'email tick: Vault secrets app_public_url and email_tick_secret must both be set';
  END IF;

  RETURN net.http_post(
    url := rtrim(v_base, '/') || '/api/internal/email/tick',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_token
    ),
    timeout_milliseconds := 120000
  );
END;
$$;

REVOKE ALL ON FUNCTION public.email_center_tick_invoke() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email-center-tick') THEN
    PERFORM cron.unschedule('email-center-tick');
  END IF;
END
$$;

SELECT cron.schedule(
  'email-center-tick',
  '*/5 * * * *',
  $cron$SELECT public.email_center_tick_invoke();$cron$
);
