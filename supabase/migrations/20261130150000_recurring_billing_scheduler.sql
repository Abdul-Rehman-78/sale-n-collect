-- Automatic recurring billing: the database side. This migration does NOT schedule anything.
-- The cron job lives in 20261130150100_schedule_recurring_billing_cron.sql, applied after the app route is deployed.
--
-- What runs automatically (decided with the product owner):
--   * Collection plans: generate the month's invoice on the billing day, then send it on the channels the plan uses.
--   * Sale-invoice plans: SEND ONLY. The job never creates, posts or fiscalizes a sale invoice. It sends a run that
--     someone already generated, once it is posted and either fiscalized or not an FBR plan.
--   * A failed or held send is retried once per day, at most 3 attempts.
--
-- The functions below answer "is anything due?" in SQL so an idle day never calls the app.
-- They are deliberately a little permissive: the app route re-checks every candidate with the TypeScript
-- schedule rules (evaluatePlanSchedule), which stay the authority. A false positive costs one cheap call.
--
-- Karachi has no daylight saving, so "today" is always (now() at time zone 'Asia/Karachi')::date.

ALTER TABLE public."RecurringBillingRun"
  ADD COLUMN IF NOT EXISTS "sendAttempts" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastAttemptAt" timestamptz;

-- Sale-plan sends scan generated runs by billing date.
CREATE INDEX IF NOT EXISTS "RecurringBillingRun_generated_billing_date"
  ON public."RecurringBillingRun" ("billingDate")
  WHERE "status" = 'generated';

-- Mirrors effectiveBillingDateForMonth in src/lib/collections/recurring/schedule.ts.
-- p_month is any date inside the month. Returns null when the plan does not bill that month.
CREATE OR REPLACE FUNCTION public.recurring_effective_billing_date(
  p_start date,
  p_end date,
  p_day integer,
  p_last boolean,
  p_month date
) RETURNS date
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_first date := date_trunc('month', p_month)::date;
  v_last_day integer := extract(day FROM (v_first + interval '1 month - 1 day'))::integer;
  v_clamped integer;
  v_resolved date;
  v_effective date;
BEGIN
  IF v_first < date_trunc('month', p_start)::date THEN
    RETURN NULL;
  END IF;

  IF p_last THEN
    v_clamped := v_last_day;
  ELSE
    v_clamped := greatest(1, least(28, coalesce(p_day, 1)));
  END IF;
  v_resolved := v_first + (least(v_clamped, v_last_day) - 1);

  -- Mid-month start: a billing day before the start date bills on the start date itself.
  IF v_first = date_trunc('month', p_start)::date AND v_resolved < p_start THEN
    v_effective := p_start;
  ELSE
    v_effective := v_resolved;
  END IF;

  IF p_end IS NOT NULL AND v_effective > p_end THEN
    RETURN NULL;
  END IF;
  RETURN v_effective;
END;
$$;

-- Work the scheduler may do today, oldest billing date first.
--   kind = 'generate': a collection plan with no invoice yet for the current month.
--   kind = 'send':     a generated run with a channel the plan uses that has not been sent.
CREATE OR REPLACE FUNCTION public.recurring_billing_due(
  p_today date DEFAULT NULL,
  p_limit integer DEFAULT 25
) RETURNS TABLE (
  kind text,
  tenant_id text,
  plan_id text,
  run_id text,
  billing_month text,
  billing_date date
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH today AS (
    SELECT coalesce(p_today, (now() AT TIME ZONE 'Asia/Karachi')::date) AS d
  ),
  gen AS (
    SELECT
      'generate'::text AS kind,
      p."tenantId" AS tenant_id,
      p."id" AS plan_id,
      NULL::text AS run_id,
      to_char(t.d, 'YYYY-MM') AS billing_month,
      e.eff AS billing_date
    FROM public."RecurringPlan" p
    CROSS JOIN today t
    CROSS JOIN LATERAL (
      SELECT public.recurring_effective_billing_date(
        p."startDate", p."endDate", p."billingDay", p."isLastDayOfMonth", t.d
      ) AS eff
    ) e
    WHERE p."status" = 'active'
      AND p."invoiceMode" = 'collection_receivable'
      AND e.eff IS NOT NULL
      AND e.eff <= t.d
      -- No live or finished run for the month. A 'generating' lock older than 5 minutes is stale and may be retaken.
      AND NOT EXISTS (
        SELECT 1 FROM public."RecurringBillingRun" r
        WHERE r."tenantId" = p."tenantId"
          AND r."planId" = p."id"
          AND r."billingMonth" = to_char(t.d, 'YYYY-MM')
          AND (
            r."status" = 'generated'
            OR (r."status" = 'generating' AND r."triggeredAt" > now() - interval '5 minutes')
          )
      )
      -- At most 3 failed or skipped attempts per month, one per day.
      AND (
        SELECT count(*) FROM public."RecurringBillingRun" r
        WHERE r."tenantId" = p."tenantId"
          AND r."planId" = p."id"
          AND r."billingMonth" = to_char(t.d, 'YYYY-MM')
          AND r."status" IN ('failed', 'skipped')
      ) < 3
      AND NOT EXISTS (
        SELECT 1 FROM public."RecurringBillingRun" r
        WHERE r."tenantId" = p."tenantId"
          AND r."planId" = p."id"
          AND r."billingMonth" = to_char(t.d, 'YYYY-MM')
          AND r."status" IN ('failed', 'skipped')
          AND (r."triggeredAt" AT TIME ZONE 'Asia/Karachi')::date >= t.d
      )
  ),
  snd AS (
    SELECT
      'send'::text AS kind,
      r."tenantId" AS tenant_id,
      r."planId" AS plan_id,
      r."id" AS run_id,
      r."billingMonth" AS billing_month,
      r."billingDate" AS billing_date
    FROM public."RecurringBillingRun" r
    JOIN public."RecurringPlan" p
      ON p."id" = r."planId" AND p."tenantId" = r."tenantId"
    CROSS JOIN today t
    WHERE r."status" = 'generated'
      AND p."status" = 'active'
      AND r."billingDate" <= t.d
      -- Same 45-day window as pendingDeliveryChannels in delivery.ts.
      AND t.d - r."billingDate" <= 45
      AND (
        (p."sendEmailOnPost" AND r."emailOutcome" <> 'sent')
        OR (p."sendWhatsAppOnPost" AND r."whatsappOutcome" <> 'sent')
      )
      AND r."sendAttempts" < 3
      -- One attempt per Karachi day.
      AND (r."lastAttemptAt" IS NULL OR (r."lastAttemptAt" AT TIME ZONE 'Asia/Karachi')::date < t.d)
      AND (
        (
          r."invoiceMode" = 'sale_invoice'
          AND p."postingBehavior" = 'post'
          AND EXISTS (
            SELECT 1 FROM public."Document" d
            WHERE d."id" = r."documentId"
              AND d."tenantId" = r."tenantId"
              AND d."status" = 'posted'
              AND coalesce(d."cancelled", false) = false
              -- Not fiscalized yet is skipped here, so it neither wakes the app nor uses an attempt.
              AND (NOT p."submitToFbr" OR d."fbrStatus" = 'fiscalized')
          )
        )
        OR (
          r."invoiceMode" = 'collection_receivable'
          AND EXISTS (
            SELECT 1 FROM public."CollectionInvoice" ci
            WHERE ci."id" = r."collectionInvoiceId"
              AND ci."tenantId" = r."tenantId"
              AND ci."status" <> 'void'
              AND ci."mergedIntoId" IS NULL
          )
        )
      )
  )
  SELECT u.kind, u.tenant_id, u.plan_id, u.run_id, u.billing_month, u.billing_date
  FROM (SELECT * FROM gen UNION ALL SELECT * FROM snd) u
  ORDER BY u.billing_date, u.tenant_id, u.plan_id
  LIMIT greatest(1, p_limit);
$$;

-- The cheap daily question: is there anything to do? Used by the cron job before it calls the app.
CREATE OR REPLACE FUNCTION public.recurring_billing_has_work(p_today date DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.recurring_billing_due(p_today, 1));
$$;

-- Posts to the app route, but only when there is work. Raises when a Vault secret is missing, so the failure
-- shows in cron.job_run_details instead of silently skipping a billing day.
--
-- ONE-TIME VAULT SETUP (the app_public_url secret may already exist from the email scheduler):
--   select vault.create_secret('<same value as RECURRING_TICK_SECRET in Vercel>', 'recurring_tick_secret',
--     'Bearer token for /api/internal/recurring/tick');
--   select vault.create_secret('https://erp.jadeedx.com', 'app_public_url', 'Public ERP origin, no trailing slash');
CREATE OR REPLACE FUNCTION public.recurring_billing_tick_invoke()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_base text;
  v_token text;
BEGIN
  IF NOT public.recurring_billing_has_work() THEN
    RETURN NULL;
  END IF;

  SELECT decrypted_secret INTO v_base
  FROM vault.decrypted_secrets WHERE name = 'app_public_url';
  SELECT decrypted_secret INTO v_token
  FROM vault.decrypted_secrets WHERE name = 'recurring_tick_secret';

  IF coalesce(v_base, '') = '' OR coalesce(v_token, '') = '' THEN
    RAISE EXCEPTION 'recurring billing tick: Vault secrets app_public_url and recurring_tick_secret must both be set';
  END IF;

  RETURN net.http_post(
    url := rtrim(v_base, '/') || '/api/internal/recurring/tick',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_token
    ),
    timeout_milliseconds := 300000
  );
END;
$$;

REVOKE ALL ON FUNCTION public.recurring_effective_billing_date(date, date, integer, boolean, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recurring_billing_due(date, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recurring_billing_has_work(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recurring_billing_tick_invoke() FROM PUBLIC, anon, authenticated;

-- The route reads the due list with the service role.
GRANT EXECUTE ON FUNCTION public.recurring_effective_billing_date(date, date, integer, boolean, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.recurring_billing_due(date, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.recurring_billing_has_work(date) TO service_role;
