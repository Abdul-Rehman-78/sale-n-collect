-- WhatsApp Billing → Delivery history: range-scoped stats, per-template breakdown and
-- rolling Karachi week counts, all anchored on the queued day (createdAt) so the stat
-- cards always match the rows the list shows.

CREATE INDEX IF NOT EXISTS "WhatsAppBillingMessage_tenant_template_created_idx"
  ON public."WhatsAppBillingMessage" ("tenantId", "templateId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "WhatsAppBillingMessage_tenant_trigger_created_idx"
  ON public."WhatsAppBillingMessage" ("tenantId", "trigger", "createdAt" DESC);

-- Returns:
--   summary      counts per status and amountReminded for the filtered set (status is NOT a filter here,
--                so the status pills can show a count for every status)
--   byTemplate   one row per template key: templateId, '__thanks' (payment thank-yous), or '__unknown'
--   week         counts per Karachi day for [p_week_start, p_week_end], tenant-wide (ignores other filters)
CREATE OR REPLACE FUNCTION public.billing_log_range_stats(
  p_tenant_id text,
  p_from timestamptz,
  p_to timestamptz,
  p_template_id text,
  p_thanks boolean,
  p_unknown_template boolean,
  p_source text,
  p_search text,
  p_week_start timestamptz,
  p_week_end timestamptz
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH filtered AS (
    SELECT
      m.status,
      m."receivableId",
      m."balanceAmount",
      m."createdAt",
      m."templateId",
      m."documentKind"
    FROM public."WhatsAppBillingMessage" m
    WHERE m."tenantId" = p_tenant_id
      AND (p_from IS NULL OR m."createdAt" >= p_from)
      AND (p_to IS NULL OR m."createdAt" <= p_to)
      AND (p_template_id IS NULL OR m."templateId" = p_template_id)
      AND (NOT p_thanks OR m."documentKind" = 'payment_thanks')
      AND (NOT p_unknown_template OR (m."templateId" IS NULL AND coalesce(m."documentKind", 'invoice') <> 'payment_thanks'))
      AND (p_source IS NULL OR m."trigger" = p_source)
      -- NULL = no search; '' = a search was typed but had no usable term, so nothing matches.
      AND (
        p_search IS NULL
        OR (
          p_search <> ''
          AND (
            m."partyName" ILIKE '%' || p_search || '%'
            OR m."invoiceNo" ILIKE '%' || p_search || '%'
            OR m.phone ILIKE '%' || p_search || '%'
          )
        )
      )
  ),
  counts AS (
    SELECT
      count(*) AS total,
      count(*) FILTER (WHERE f.status = 'queued') AS queued,
      count(*) FILTER (WHERE f.status = 'sent') AS sent,
      count(*) FILTER (WHERE f.status = 'delivered') AS delivered,
      count(*) FILTER (WHERE f.status = 'read') AS read,
      count(*) FILTER (WHERE f.status = 'failed') AS failed
    FROM filtered f
  ),
  reminded AS (
    SELECT coalesce(sum(r."balanceAmount"), 0)::double precision AS amount
    FROM (
      SELECT DISTINCT ON (f."receivableId") f."receivableId", f."balanceAmount"
      FROM filtered f
      WHERE f."receivableId" IS NOT NULL
        AND f.status IN ('sent', 'delivered', 'read')
      ORDER BY f."receivableId", f."createdAt" DESC
    ) r
  ),
  by_template AS (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'key', g.key,
      'total', g.total,
      'queued', g.queued,
      'sent', g.sent,
      'delivered', g.delivered,
      'read', g.read,
      'failed', g.failed
    ) ORDER BY g.total DESC, g.key), '[]'::jsonb) AS rows
    FROM (
      SELECT
        CASE
          WHEN f."documentKind" = 'payment_thanks' THEN '__thanks'
          ELSE coalesce(f."templateId", '__unknown')
        END AS key,
        count(*) AS total,
        count(*) FILTER (WHERE f.status = 'queued') AS queued,
        count(*) FILTER (WHERE f.status = 'sent') AS sent,
        count(*) FILTER (WHERE f.status = 'delivered') AS delivered,
        count(*) FILTER (WHERE f.status = 'read') AS read,
        count(*) FILTER (WHERE f.status = 'failed') AS failed
      FROM filtered f
      GROUP BY 1
    ) g
  ),
  week AS (
    SELECT coalesce(jsonb_agg(jsonb_build_object('day', w.day, 'total', w.total) ORDER BY w.day), '[]'::jsonb) AS rows
    FROM (
      SELECT
        to_char((m."createdAt" AT TIME ZONE 'Asia/Karachi')::date, 'YYYY-MM-DD') AS day,
        count(*) AS total
      FROM public."WhatsAppBillingMessage" m
      WHERE m."tenantId" = p_tenant_id
        AND m."createdAt" >= p_week_start
        AND m."createdAt" <= p_week_end
      GROUP BY 1
    ) w
  )
  SELECT jsonb_build_object(
    'summary', (
      SELECT jsonb_build_object(
        'total', c.total,
        'queued', c.queued,
        'sent', c.sent,
        'delivered', c.delivered,
        'read', c.read,
        'failed', c.failed,
        'amountReminded', (SELECT amount FROM reminded)
      )
      FROM counts c
    ),
    'byTemplate', (SELECT rows FROM by_template),
    'week', (SELECT rows FROM week)
  );
$$;

REVOKE ALL ON FUNCTION public.billing_log_range_stats(text, timestamptz, timestamptz, text, boolean, boolean, text, text, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_log_range_stats(text, timestamptz, timestamptz, text, boolean, boolean, text, text, timestamptz, timestamptz) TO service_role;
