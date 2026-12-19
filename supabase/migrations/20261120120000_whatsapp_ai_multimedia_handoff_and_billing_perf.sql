BEGIN;

-- 1. Register new dynamic LLM capabilities for WhatsApp multimedia (Superadmin AI Providers)
CREATE OR REPLACE FUNCTION public.is_valid_llm_capability_key(key TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT key = ANY (ARRAY[
    'purchase_import_text','purchase_import_vision','insights_narration',
    'insights_assistant','business_report_narration','name_translation',
    'whatsapp_auto_reply','knowledge_embedding',
    'whatsapp_media_vision','whatsapp_voice_transcription'
  ]::text[]);
$$;

-- 2. Attachment content hash + extraction cache (prevents duplicate vision/STT calls)
ALTER TABLE public."WhatsAppInboxAttachment"
  ADD COLUMN IF NOT EXISTS "contentSha256" text,
  ADD COLUMN IF NOT EXISTS "extractionStatus" text NOT NULL DEFAULT 'none'
    CHECK ("extractionStatus" IN ('none','processing','done','failed','skipped')),
  ADD COLUMN IF NOT EXISTS extraction jsonb;

CREATE INDEX IF NOT EXISTS "WhatsAppInboxAttachment_tenant_sha256_idx"
  ON public."WhatsAppInboxAttachment" ("tenantId", "contentSha256")
  WHERE "contentSha256" IS NOT NULL;

-- 3. Extracted payment proof ledger (idempotent, anti-duplicate, auditable)
CREATE TABLE IF NOT EXISTS public."WhatsAppPaymentReceipt" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" text NOT NULL,
  "conversationId" uuid NOT NULL REFERENCES public."WhatsAppConversation"(id) ON DELETE CASCADE,
  "messageId" uuid NOT NULL REFERENCES public."WhatsAppInboxMessage"(id) ON DELETE CASCADE,
  "attachmentId" uuid NOT NULL REFERENCES public."WhatsAppInboxAttachment"(id) ON DELETE CASCADE,
  "contentSha256" text NOT NULL DEFAULT '',
  "transactionRef" text,
  amount numeric,
  currency text NOT NULL DEFAULT 'PKR',
  "bankName" text,
  "senderName" text,
  "receiverName" text,
  "receiverAccountLast4" text,
  "transactionDate" text,
  "transactionStatus" text NOT NULL DEFAULT 'unknown',
  confidence double precision,
  status text NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review','auto_recorded','confirmed','rejected','duplicate')),
  "guardrailReasons" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "matchedReceivableId" text,
  "matchedInvoiceNo" text,
  "paymentId" text,
  "paymentKind" text CHECK ("paymentKind" IS NULL OR "paymentKind" IN ('full','partial')),
  "remainingAfter" numeric,
  "replyMessageId" uuid,
  "draftReplyText" text,
  "reviewedBy" text,
  "reviewedAt" timestamptz,
  "rawExtraction" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "messageId")
);

CREATE INDEX IF NOT EXISTS "WhatsAppPaymentReceipt_tenant_conv_idx"
  ON public."WhatsAppPaymentReceipt" ("tenantId", "conversationId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "WhatsAppPaymentReceipt_tenant_sha256_idx"
  ON public."WhatsAppPaymentReceipt" ("tenantId", "contentSha256", "createdAt" DESC)
  WHERE "contentSha256" <> '';

-- Database-enforced anti-double-credit on normalized bank transaction reference (TID/RRN/STAN)
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppPaymentReceipt_tenant_txref_recorded_uidx"
  ON public."WhatsAppPaymentReceipt" ("tenantId", lower(btrim("transactionRef")))
  WHERE "transactionRef" IS NOT NULL
    AND btrim("transactionRef") <> ''
    AND status IN ('auto_recorded', 'confirmed');

-- 4. Persisted lazy cache for cycle-scoped human handoff co-pilot briefs
CREATE TABLE IF NOT EXISTS public."WhatsAppHandoffBrief" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" text NOT NULL,
  "conversationId" uuid NOT NULL REFERENCES public."WhatsAppConversation"(id) ON DELETE CASCADE,
  "handoffRunId" uuid,
  "cycleAnchorAt" timestamptz,
  "cycleMessageCount" integer NOT NULL DEFAULT 0,
  "throughMessageSeq" bigint NOT NULL,
  summary text NOT NULL,
  "keyPoints" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "suggestedReplies" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "billingSnapshot" jsonb NOT NULL DEFAULT '{}'::jsonb,
  language text NOT NULL DEFAULT 'en',
  provider text,
  model text,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppHandoffBrief_cache_uidx"
  ON public."WhatsAppHandoffBrief" (
    "tenantId",
    "conversationId",
    coalesce("handoffRunId", '00000000-0000-0000-0000-000000000000'::uuid),
    "throughMessageSeq"
  );

CREATE INDEX IF NOT EXISTS "WhatsAppHandoffBrief_tenant_conv_latest_idx"
  ON public."WhatsAppHandoffBrief" ("tenantId", "conversationId", "createdAt" DESC);

-- RLS & grants on new tables (server/service_role only)
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['WhatsAppPaymentReceipt','WhatsAppHandoffBrief'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- 5. Fast open-receivable phone-digits lookup index (last 10 digits)
CREATE INDEX IF NOT EXISTS "Receivable_tenant_phone_digits_open_idx"
  ON public."Receivable" ("tenantId", right(regexp_replace(coalesce("contactPhone", ''), '[^0-9]', '', 'g'), 10))
  WHERE "deletedAt" IS NULL AND status NOT IN ('paid', 'written_off');

-- 6. Storage bucket for content-hashed Collection Invoice PDF cache (reduces Chromium CPU)
INSERT INTO storage.buckets(id, name, public, file_size_limit)
VALUES ('collection-pdf-cache', 'collection-pdf-cache', false, 15728640)
ON CONFLICT(id) DO NOTHING;

-- 7. Single-pass SQL RPC for WhatsApp Billing monthly bridge KPI (replaces 20,000-row scan in Node)
CREATE OR REPLACE FUNCTION public.billing_monthly_bridge_summary(p_tenant_id text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'count', coalesce(count(*), 0)::integer,
    'outstanding', coalesce(sum(greatest(0, r."amountTotal" - r."amountPaid")), 0)::double precision
  )
  FROM public."Receivable" r
  WHERE r."tenantId" = p_tenant_id
    AND r."deletedAt" IS NULL
    AND r."cadence" = 'monthly'
    AND r.status NOT IN ('paid', 'written_off')
    AND (r."amountTotal" - r."amountPaid") > 0.005;
$$;

REVOKE ALL ON FUNCTION public.billing_monthly_bridge_summary(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_monthly_bridge_summary(text) TO service_role;

-- 7b. Return monthlyBridge inline inside billing_queue_page (zero extra round-trip on Pending Cash load)
CREATE OR REPLACE FUNCTION public.billing_queue_page(
  p_tenant_id text,
  p_scope text,
  p_filters jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  result jsonb;
  search_text text := coalesce(p_filters->>'q', '');
  invoice_term text := coalesce(p_filters->>'invoiceTerm', '');
  search_pattern text;
  invoice_search_pattern text;
  current_page bigint := greatest(1, coalesce(nullif(p_filters->>'page', '')::bigint, 1));
  current_page_size integer := greatest(1, least(100, coalesce(nullif(p_filters->>'pageSize', '')::integer, 25)));
  page_start bigint;
  sort_key text := coalesce(nullif(p_filters->>'sort', ''), 'dueDate');
  sort_direction text := CASE WHEN p_filters->>'dir' = 'desc' THEN 'desc' ELSE 'asc' END;
BEGIN
  page_start := (current_page - 1) * current_page_size;
  search_pattern := '%' || replace(replace(replace(search_text, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';
  invoice_search_pattern := '%' || replace(replace(replace(invoice_term, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';

  IF p_tenant_id IS NULL OR btrim(p_tenant_id) = '' THEN
    RETURN jsonb_build_object(
      'truncated', false,
      'searchCapped', false,
      'total', 0,
      'summary', jsonb_build_object('outstanding', 0, 'readyCount', 0, 'overdueCount', 0, 'blockedCount', 0),
      'parties', '[]'::jsonb,
      'employees', '[]'::jsonb,
      'rows', '[]'::jsonb,
      'monthlyBridge', jsonb_build_object('count', 0, 'outstanding', 0)
    );
  END IF;

  WITH scope AS NOT MATERIALIZED (
    SELECT
      r.id, r."tenantId", r."referenceNo", r."partyType", r."partyName", r."contactPhone",
      r."doNotMessage", r."invoiceDate", r."dueDate", r."amountTotal", r."amountPaid", r.status, r."parentId"
    FROM public."Receivable" r
    WHERE r."tenantId" = p_tenant_id
      AND r."deletedAt" IS NULL
      AND (
        (p_scope = 'monthly' AND r."cadence" = 'monthly')
        OR (
          p_scope IS DISTINCT FROM 'monthly'
          AND r.status NOT IN ('paid', 'written_off')
          AND r."cadence" <> 'monthly'
          AND (r."amountTotal" - r."amountPaid") > 0.005
        )
      )
  ),
  invoice_hits AS MATERIALIZED (
    SELECT ci."receivableId"
    FROM public."CollectionInvoice" ci
    WHERE ci."tenantId" = p_tenant_id
      AND invoice_term <> ''
      AND ci.status <> 'void'
      AND ci."mergedIntoId" IS NULL
      AND ci."receivableId" IS NOT NULL
      AND ci."invoiceNo" ILIKE invoice_search_pattern ESCAPE E'\\'
    LIMIT 500
  ),
  filtered AS MATERIALIZED (
    SELECT s.*, count(*) OVER () AS match_total
    FROM scope s
    WHERE (coalesce(p_filters->>'partyType', '') = '' OR s."partyType" = p_filters->>'partyType')
      AND (coalesce(p_filters->>'partyName', '') = '' OR s."partyName" = p_filters->>'partyName')
      AND (coalesce(p_filters->>'employeeName', '') = '' OR (s."partyType" = 'employee' AND s."partyName" = p_filters->>'employeeName'))
      AND (coalesce(p_filters->>'status', '') = '' OR s.status = p_filters->>'status')
      AND (coalesce(p_filters->>'overdueOnly', '') <> 'true' OR (s."dueDate" IS NOT NULL AND s."dueDate" < (p_filters->>'today')::date))
      AND (
        (nullif(p_filters->>'dateFrom', '') IS NULL AND nullif(p_filters->>'dateTo', '') IS NULL)
        OR (
          (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) IS NOT NULL
          AND (nullif(p_filters->>'dateFrom', '') IS NULL OR (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) >= nullif(p_filters->>'dateFrom', '')::date)
          AND (nullif(p_filters->>'dateTo', '') IS NULL OR (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) <= nullif(p_filters->>'dateTo', '')::date)
        )
      )
      AND (
        search_text = ''
        OR s."referenceNo" ILIKE search_pattern ESCAPE E'\\'
        OR s."partyName" ILIKE search_pattern ESCAPE E'\\'
        OR s."contactPhone" ILIKE search_pattern ESCAPE E'\\'
        OR s.id IN (SELECT invoice_hits."receivableId" FROM invoice_hits)
      )
  ),
  ranked AS MATERIALIZED (
    SELECT f.*, row_number() OVER (ORDER BY f."dueDate" NULLS LAST, f.id) AS scan_rank
    FROM filtered f
    ORDER BY f."dueDate" NULLS LAST, f.id
    LIMIT 20001
  ),
  picked AS MATERIALIZED (
    SELECT * FROM ranked WHERE scan_rank <= 20000
  ),
  summary_candidates AS MATERIALIZED (
    SELECT
      p.*,
      EXISTS (
        SELECT 1
        FROM public."CollectionInvoice" ci
        WHERE ci."tenantId" = p."tenantId"
          AND ci."receivableId" = p.id
          AND ci.status <> 'void'
          AND ci."mergedIntoId" IS NULL
      ) AS has_invoice
    FROM picked p
  ),
  summary_phone AS MATERIALIZED (
    SELECT
      s.*,
      greatest(0, s."amountTotal" - s."amountPaid") AS balance,
      CASE
        WHEN btrim(coalesce(s."contactPhone", '')) = '' THEN false
        WHEN left(btrim(s."contactPhone"), 1) = '+' THEN
          regexp_replace(replace(btrim(s."contactPhone"), '-', ''), '[[:space:]]', '', 'g') ~ '^[+][1-9][0-9]{7,14}$'
        ELSE
          regexp_replace(coalesce(s."contactPhone", ''), '[^0-9]', '', 'g')
            ~ '^(9665[0-9]{8}|923[0-9]{9}|05[0-9]{8}|03[0-9]{9}|5[0-9]{8}|3[0-9]{9})$'
      END AS phone_ok
    FROM summary_candidates s
  ),
  summary_totals AS MATERIALIZED (
    SELECT jsonb_build_object(
      'outstanding', coalesce(sum(s.balance) FILTER (WHERE s.status NOT IN ('paid', 'written_off') AND s.balance > 0.005), 0),
      'readyCount', count(*) FILTER (WHERE s.status NOT IN ('paid', 'written_off') AND s.balance > 0.005 AND s.has_invoice AND s.phone_ok AND s."doNotMessage" IS NOT TRUE),
      'overdueCount', count(*) FILTER (WHERE s.status NOT IN ('paid', 'written_off') AND s.balance > 0.005 AND s."dueDate" < (p_filters->>'today')::date),
      'blockedCount', count(*) FILTER (WHERE s.status NOT IN ('paid', 'written_off') AND s.balance > 0.005 AND (s."doNotMessage" IS TRUE OR NOT s.phone_ok))
    ) AS summary
    FROM summary_phone s
  ),
  sort_values AS MATERIALIZED (
    SELECT
      p.*,
      CASE WHEN sort_key = 'invoiceNo' THEN coalesce((
        SELECT ci."invoiceNo"
        FROM public."CollectionInvoice" ci
        WHERE ci."tenantId" = p."tenantId" AND ci."receivableId" = p.id AND ci.status <> 'void' AND ci."mergedIntoId" IS NULL
        ORDER BY ci."createdAt" DESC LIMIT 1
      ), p."referenceNo") END AS invoice_sort_value,
      CASE WHEN sort_key = 'lastSent' THEN (
        SELECT m."sentAt"
        FROM public."WhatsAppBillingMessage" m
        WHERE m."tenantId" = p."tenantId" AND m."receivableId" = p.id AND coalesce(m."documentKind", 'invoice') <> 'tax_return'
        ORDER BY m."createdAt" DESC LIMIT 1
      ) END AS last_sent_sort_value
    FROM picked p
  ),
  sorted AS MATERIALIZED (
    SELECT p.*,
      row_number() OVER (
        ORDER BY
          CASE WHEN sort_key = 'partyName' AND sort_direction = 'asc' THEN lower(p."partyName") END ASC NULLS LAST,
          CASE WHEN sort_key = 'partyName' AND sort_direction = 'desc' THEN lower(p."partyName") END DESC NULLS LAST,
          CASE WHEN sort_key = 'invoiceDate' AND sort_direction = 'asc' THEN p."invoiceDate" END ASC NULLS FIRST,
          CASE WHEN sort_key = 'invoiceDate' AND sort_direction = 'desc' THEN p."invoiceDate" END DESC NULLS LAST,
          CASE WHEN sort_key = 'amount' AND sort_direction = 'asc' THEN p."amountTotal" END ASC NULLS LAST,
          CASE WHEN sort_key = 'amount' AND sort_direction = 'desc' THEN p."amountTotal" END DESC NULLS LAST,
          CASE WHEN sort_key = 'balance' AND sort_direction = 'asc' THEN greatest(0, p."amountTotal" - p."amountPaid") END ASC NULLS LAST,
          CASE WHEN sort_key = 'balance' AND sort_direction = 'desc' THEN greatest(0, p."amountTotal" - p."amountPaid") END DESC NULLS LAST,
          CASE WHEN sort_key = 'age' AND sort_direction = 'asc' THEN CASE WHEN p."dueDate" IS NULL THEN 0 ELSE greatest(0, (p_filters->>'today')::date - p."dueDate") END END ASC NULLS LAST,
          CASE WHEN sort_key = 'age' AND sort_direction = 'desc' THEN CASE WHEN p."dueDate" IS NULL THEN 0 ELSE greatest(0, (p_filters->>'today')::date - p."dueDate") END END DESC NULLS LAST,
          CASE WHEN sort_key = 'lastSent' AND sort_direction = 'asc' THEN coalesce(p.last_sent_sort_value::text, '') END ASC,
          CASE WHEN sort_key = 'lastSent' AND sort_direction = 'desc' THEN coalesce(p.last_sent_sort_value::text, '') END DESC,
          CASE WHEN sort_key = 'invoiceNo' AND sort_direction = 'asc' THEN lower(p.invoice_sort_value) END ASC NULLS LAST,
          CASE WHEN sort_key = 'invoiceNo' AND sort_direction = 'desc' THEN lower(p.invoice_sort_value) END DESC NULLS LAST,
          CASE WHEN sort_key = 'dueDate' AND sort_direction = 'asc' THEN coalesce(p."dueDate", '9999-12-31'::date) END ASC,
          CASE WHEN sort_key = 'dueDate' AND sort_direction = 'desc' THEN coalesce(p."dueDate", '9999-12-31'::date) END DESC,
          p."dueDate" NULLS LAST,
          p.id
      ) AS result_rank
    FROM sort_values p
  ),
  page_rows AS MATERIALIZED (
    SELECT * FROM sorted WHERE result_rank > page_start AND result_rank <= page_start + current_page_size
  ),
  hydrated_page AS MATERIALIZED (
    SELECT
      p.*,
      coalesce(inv."invoiceNo", p."referenceNo") AS invoice_no,
      inv."invoiceNo" IS NOT NULL AS has_invoice,
      msg.status AS message_status,
      msg."sentAt" AS message_sent_at
    FROM page_rows p
    LEFT JOIN LATERAL (
      SELECT ci."invoiceNo"
      FROM public."CollectionInvoice" ci
      WHERE ci."tenantId" = p."tenantId" AND ci."receivableId" = p.id AND ci.status <> 'void' AND ci."mergedIntoId" IS NULL
      ORDER BY ci."createdAt" DESC LIMIT 1
    ) inv ON true
    LEFT JOIN LATERAL (
      SELECT m.status, m."sentAt"
      FROM public."WhatsAppBillingMessage" m
      WHERE m."tenantId" = p."tenantId" AND m."receivableId" = p.id AND coalesce(m."documentKind", 'invoice') <> 'tax_return'
      ORDER BY m."createdAt" DESC LIMIT 1
    ) msg ON true
  )
  SELECT jsonb_build_object(
    'truncated', coalesce((SELECT max(match_total) FROM ranked), 0) > 20000,
    'searchCapped', (SELECT count(*) FROM invoice_hits) >= 500,
    'total', least(coalesce((SELECT max(match_total) FROM ranked), 0), 20000),
    'parties', CASE WHEN coalesce((p_filters->>'includeFacets')::boolean, true) THEN coalesce((
      SELECT jsonb_agg(DISTINCT s."partyName") FROM scope s WHERE coalesce(s."partyName", '') <> ''
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'employees', CASE WHEN coalesce((p_filters->>'includeFacets')::boolean, true) THEN coalesce((
      SELECT jsonb_agg(DISTINCT s."partyName") FROM scope s WHERE s."partyType" = 'employee' AND coalesce(s."partyName", '') <> ''
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'summary', coalesce((SELECT s.summary FROM summary_totals s), jsonb_build_object(
      'outstanding', 0, 'readyCount', 0, 'overdueCount', 0, 'blockedCount', 0
    )),
    'monthlyBridge', CASE WHEN p_scope IS DISTINCT FROM 'monthly' THEN public.billing_monthly_bridge_summary(p_tenant_id) ELSE NULL END,
    'rows', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', s.id, 'referenceNo', s."referenceNo", 'partyType', s."partyType", 'partyName', s."partyName",
        'contactPhone', s."contactPhone", 'doNotMessage', s."doNotMessage", 'invoiceDate', s."invoiceDate",
        'dueDate', s."dueDate", 'amountTotal', s."amountTotal", 'amountPaid', s."amountPaid",
        'status', s.status, 'parentId', s."parentId", 'invoiceNo', s.invoice_no, 'hasInvoice', s.has_invoice,
        'messageStatus', s.message_status, 'sentAt', s.message_sent_at
      ) ORDER BY s.result_rank)
      FROM hydrated_page s
    ), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.billing_queue_page(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_queue_page(text, text, jsonb) TO service_role;

-- 8. Single-pass SQL RPC for WhatsApp Billing Delivery History "Today" summary (replaces 4 x 2,000-row Node scans)
CREATE OR REPLACE FUNCTION public.billing_log_today_summary(
  p_tenant_id text,
  p_today_start timestamptz,
  p_today_end timestamptz
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH today_rows AS (
    SELECT
      m.id,
      m.status,
      m."receivableId",
      m."balanceAmount",
      m."createdAt",
      m."sentAt",
      m."deliveredAt",
      m."readAt",
      (
        (m."sentAt" IS NOT NULL AND m."sentAt" >= p_today_start AND m."sentAt" <= p_today_end)
        OR (m."createdAt" >= p_today_start AND m."createdAt" <= p_today_end)
      ) AS initiated_today,
      (m."deliveredAt" IS NOT NULL AND m."deliveredAt" >= p_today_start AND m."deliveredAt" <= p_today_end) AS delivered_today,
      (m."readAt" IS NOT NULL AND m."readAt" >= p_today_start AND m."readAt" <= p_today_end) AS read_today
    FROM public."WhatsAppBillingMessage" m
    WHERE m."tenantId" = p_tenant_id
      AND (
        m."createdAt" >= p_today_start
        OR m."sentAt" >= p_today_start
        OR m."deliveredAt" >= p_today_start
        OR m."readAt" >= p_today_start
      )
  ),
  reminded_per_receivable AS (
    SELECT DISTINCT ON (tr."receivableId")
      tr."receivableId",
      tr."balanceAmount"
    FROM today_rows tr
    WHERE tr.initiated_today
      AND tr.status IN ('sent', 'delivered', 'read')
      AND tr."receivableId" IS NOT NULL
    ORDER BY tr."receivableId", tr."createdAt" DESC
  )
  SELECT jsonb_build_object(
    'sentToday', coalesce((
      SELECT count(*) FROM today_rows tr
      WHERE tr.initiated_today AND tr.status IN ('sent', 'delivered', 'read')
    ), 0)::integer,
    'delivered', coalesce((
      SELECT count(*) FROM today_rows tr
      WHERE tr.status IN ('delivered', 'read')
        AND (tr.delivered_today OR (tr.initiated_today AND tr."deliveredAt" IS NULL))
    ), 0)::integer,
    'read', coalesce((
      SELECT count(*) FROM today_rows tr
      WHERE tr.status = 'read'
        AND (tr.read_today OR (tr.initiated_today AND tr."readAt" IS NULL))
    ), 0)::integer,
    'failed', coalesce((
      SELECT count(*) FROM today_rows tr
      WHERE tr.initiated_today AND tr.status = 'failed'
    ), 0)::integer,
    'amountReminded', coalesce((
      SELECT sum(r."balanceAmount") FROM reminded_per_receivable r
    ), 0)::double precision
  );
$$;

REVOKE ALL ON FUNCTION public.billing_log_today_summary(text, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_log_today_summary(text, timestamptz, timestamptz) TO service_role;

-- 9. Fast phone-digits open receivables lookup RPC (used by payment proof matcher & handoff billing snapshot)
CREATE OR REPLACE FUNCTION public.find_open_receivables_by_phone(
  p_tenant_id text,
  p_phone_digits text,
  p_party_id text DEFAULT NULL
)
RETURNS TABLE(
  id text,
  "referenceNo" text,
  "partyId" text,
  "partyName" text,
  "contactPhone" text,
  "amountTotal" numeric,
  "amountPaid" numeric,
  "dueDate" date,
  "invoiceDate" date,
  status text,
  "parentId" text,
  "latestInvoiceNo" text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH digits AS (
    SELECT right(regexp_replace(coalesce(p_phone_digits, ''), '[^0-9]', '', 'g'), 10) AS last10
  ),
  matched_parents AS (
    SELECT cp.id
    FROM public."CollectionParent" cp, digits d
    WHERE cp."tenantId" = p_tenant_id
      AND d.last10 <> ''
      AND right(regexp_replace(coalesce(cp."whatsappPhone", ''), '[^0-9]', '', 'g'), 10) = d.last10
  )
  SELECT
    r.id,
    r."referenceNo",
    r."partyId",
    r."partyName",
    r."contactPhone",
    r."amountTotal",
    r."amountPaid",
    r."dueDate",
    r."invoiceDate",
    r.status,
    r."parentId",
    coalesce(inv."invoiceNo", r."referenceNo") AS "latestInvoiceNo"
  FROM public."Receivable" r
  CROSS JOIN digits d
  LEFT JOIN LATERAL (
    SELECT ci."invoiceNo"
    FROM public."CollectionInvoice" ci
    WHERE ci."tenantId" = r."tenantId"
      AND ci."receivableId" = r.id
      AND ci.status <> 'void'
      AND ci."mergedIntoId" IS NULL
    ORDER BY ci."createdAt" DESC
    LIMIT 1
  ) inv ON true
  WHERE r."tenantId" = p_tenant_id
    AND r."deletedAt" IS NULL
    AND r.status NOT IN ('paid', 'written_off')
    AND (r."amountTotal" - r."amountPaid") > 0.005
    AND (
      (d.last10 <> '' AND right(regexp_replace(coalesce(r."contactPhone", ''), '[^0-9]', '', 'g'), 10) = d.last10)
      OR (p_party_id IS NOT NULL AND btrim(p_party_id) <> '' AND r."partyId" = p_party_id)
      OR (r."parentId" IS NOT NULL AND r."parentId" IN (SELECT mp.id FROM matched_parents mp))
    )
  ORDER BY r."dueDate" ASC NULLS LAST, r."createdAt" ASC
  LIMIT 25;
$$;

REVOKE ALL ON FUNCTION public.find_open_receivables_by_phone(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_open_receivables_by_phone(text, text, text) TO service_role;

-- 10. Include attachment extraction metadata & thread payment receipts in whatsapp_inbox_thread RPC
CREATE OR REPLACE FUNCTION public.whatsapp_inbox_thread(
  p_tenant text,
  p_phone text,
  p_conversation uuid,
  p_before bigint DEFAULT 0,
  p_take integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH conversation AS MATERIALIZED (
    SELECT c.*
    FROM public."WhatsAppConversation" c
    WHERE c.id = p_conversation
      AND c."tenantId" = p_tenant
      AND c."phoneNumberId" = p_phone
  ),
  page AS MATERIALIZED (
    SELECT m.*
    FROM public."WhatsAppInboxMessage" m
    WHERE m."tenantId" = p_tenant
      AND m."phoneNumberId" = p_phone
      AND m."conversationId" = p_conversation
      AND (coalesce(p_before, 0) <= 0 OR m.seq < p_before)
    ORDER BY m.seq DESC
    LIMIT least(100, greatest(1, coalesce(p_take, 50))) + 1
  ),
  visible AS MATERIALIZED (
    SELECT * FROM page
    ORDER BY seq DESC
    LIMIT least(100, greatest(1, coalesce(p_take, 50)))
  )
  SELECT jsonb_build_object(
    'conversation', (SELECT to_jsonb(c) || jsonb_build_object('unread', 0) FROM conversation c),
    'messages', coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.seq) FROM visible v), '[]'::jsonb),
    'hasMore', (SELECT count(*) > least(100, greatest(1, coalesce(p_take, 50))) FROM page),
    'attachments', coalesce((
      SELECT jsonb_object_agg(a.id::text, jsonb_build_object(
        'id', a.id, 'mime', a.mime, 'filename', a.filename,
        'state', a.state, 'storagePath', a."storagePath",
        'extractionStatus', a."extractionStatus",
        'extraction', a.extraction
      ))
      FROM public."WhatsAppInboxAttachment" a
      WHERE a."tenantId" = p_tenant
        AND a."phoneNumberId" = p_phone
        AND EXISTS (SELECT 1 FROM visible v WHERE v.payload->>'attachmentId' = a.id::text)
    ), '{}'::jsonb),
    'paymentReceipts', coalesce((
      SELECT jsonb_agg(to_jsonb(pr) ORDER BY pr."createdAt" DESC)
      FROM public."WhatsAppPaymentReceipt" pr
      WHERE pr."tenantId" = p_tenant
        AND pr."conversationId" = p_conversation
        AND pr."messageId" IN (SELECT v.id FROM visible v)
    ), '[]'::jsonb)
  )
  FROM conversation;
$$;

REVOKE ALL ON FUNCTION public.whatsapp_inbox_thread(text,text,uuid,bigint,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_inbox_thread(text,text,uuid,bigint,integer)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
