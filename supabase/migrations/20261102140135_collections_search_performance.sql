-- Trigram indexes keep the existing case-insensitive substring searches
-- selective without changing what a user can search for.
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

CREATE INDEX IF NOT EXISTS "Receivable_search_reference_gin"
  ON public."Receivable" USING gin ("referenceNo" extensions.gin_trgm_ops)
  WHERE "deletedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "Receivable_search_party_gin"
  ON public."Receivable" USING gin ("partyName" extensions.gin_trgm_ops)
  WHERE "deletedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "Receivable_search_contact_gin"
  ON public."Receivable" USING gin ("contactName" extensions.gin_trgm_ops)
  WHERE "deletedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "Receivable_search_description_gin"
  ON public."Receivable" USING gin ("description" extensions.gin_trgm_ops)
  WHERE "deletedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "Receivable_search_project_gin"
  ON public."Receivable" USING gin ("projectRef" extensions.gin_trgm_ops)
  WHERE "deletedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "Receivable_search_tags_gin"
  ON public."Receivable" USING gin ("tags" extensions.gin_trgm_ops)
  WHERE "deletedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "Receivable_search_phone_gin"
  ON public."Receivable" USING gin ("contactPhone" extensions.gin_trgm_ops)
  WHERE "deletedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "CollectionInvoice_search_number_gin"
  ON public."CollectionInvoice" USING gin ("invoiceNo" extensions.gin_trgm_ops)
  WHERE status <> 'void' AND "mergedIntoId" IS NULL AND "receivableId" IS NOT NULL;

-- Return only one page of enriched invoice rows; calculate summary totals in
-- SQL so large searches do not send every match back to the application.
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
      'rows', '[]'::jsonb
    );
  END IF;

  WITH scope AS NOT MATERIALIZED (
    SELECT
      r.id,
      r."tenantId",
      r."referenceNo",
      r."partyType",
      r."partyName",
      r."contactPhone",
      r."doNotMessage",
      r."invoiceDate",
      r."dueDate",
      r."amountTotal",
      r."amountPaid",
      r.status,
      r."parentId"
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
      AND (
        coalesce(p_filters->>'employeeName', '') = ''
        OR (s."partyType" = 'employee' AND s."partyName" = p_filters->>'employeeName')
      )
      AND (coalesce(p_filters->>'status', '') = '' OR s.status = p_filters->>'status')
      AND (
        coalesce(p_filters->>'overdueOnly', '') <> 'true'
        OR (s."dueDate" IS NOT NULL AND s."dueDate" < (p_filters->>'today')::date)
      )
      AND (
        (nullif(p_filters->>'dateFrom', '') IS NULL AND nullif(p_filters->>'dateTo', '') IS NULL)
        OR (
          (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) IS NOT NULL
          AND (
            nullif(p_filters->>'dateFrom', '') IS NULL
            OR (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) >= nullif(p_filters->>'dateFrom', '')::date
          )
          AND (
            nullif(p_filters->>'dateTo', '') IS NULL
            OR (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) <= nullif(p_filters->>'dateTo', '')::date
          )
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
      'outstanding', coalesce(sum(s.balance) FILTER (
        WHERE s.status NOT IN ('paid', 'written_off') AND s.balance > 0.005
      ), 0),
      'readyCount', count(*) FILTER (
        WHERE s.status NOT IN ('paid', 'written_off')
          AND s.balance > 0.005
          AND s.has_invoice
          AND s.phone_ok
          AND s."doNotMessage" IS NOT TRUE
      ),
      'overdueCount', count(*) FILTER (
        WHERE s.status NOT IN ('paid', 'written_off')
          AND s.balance > 0.005
          AND s."dueDate" < (p_filters->>'today')::date
      ),
      'blockedCount', count(*) FILTER (
        WHERE s.status NOT IN ('paid', 'written_off')
          AND s.balance > 0.005
          AND (s."doNotMessage" IS TRUE OR NOT s.phone_ok)
      )
    ) AS summary
    FROM summary_phone s
  ),
  sort_values AS MATERIALIZED (
    SELECT
      p.*,
      CASE WHEN sort_key = 'invoiceNo' THEN coalesce((
        SELECT ci."invoiceNo"
        FROM public."CollectionInvoice" ci
        WHERE ci."tenantId" = p."tenantId"
          AND ci."receivableId" = p.id
          AND ci.status <> 'void'
          AND ci."mergedIntoId" IS NULL
        ORDER BY ci."createdAt" DESC
        LIMIT 1
      ), p."referenceNo") END AS invoice_sort_value,
      CASE WHEN sort_key = 'lastSent' THEN (
        SELECT m."sentAt"
        FROM public."WhatsAppBillingMessage" m
        WHERE m."tenantId" = p."tenantId"
          AND m."receivableId" = p.id
          AND coalesce(m."documentKind", 'invoice') <> 'tax_return'
        ORDER BY m."createdAt" DESC
        LIMIT 1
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
    SELECT *
    FROM sorted
    WHERE result_rank > page_start AND result_rank <= page_start + current_page_size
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
      WHERE ci."tenantId" = p."tenantId"
        AND ci."receivableId" = p.id
        AND ci.status <> 'void'
        AND ci."mergedIntoId" IS NULL
      ORDER BY ci."createdAt" DESC
      LIMIT 1
    ) inv ON true
    LEFT JOIN LATERAL (
      SELECT m.status, m."sentAt"
      FROM public."WhatsAppBillingMessage" m
      WHERE m."tenantId" = p."tenantId"
        AND m."receivableId" = p.id
        AND coalesce(m."documentKind", 'invoice') <> 'tax_return'
      ORDER BY m."createdAt" DESC
      LIMIT 1
    ) msg ON true
  )
  SELECT jsonb_build_object(
    'truncated', coalesce((SELECT max(match_total) FROM ranked), 0) > 20000,
    'searchCapped', (SELECT count(*) FROM invoice_hits) >= 500,
    'total', least(coalesce((SELECT max(match_total) FROM ranked), 0), 20000),
    'parties', CASE WHEN coalesce((p_filters->>'includeFacets')::boolean, true) THEN coalesce((
      SELECT jsonb_agg(DISTINCT s."partyName")
      FROM scope s
      WHERE coalesce(s."partyName", '') <> ''
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'employees', CASE WHEN coalesce((p_filters->>'includeFacets')::boolean, true) THEN coalesce((
      SELECT jsonb_agg(DISTINCT s."partyName")
      FROM scope s
      WHERE s."partyType" = 'employee' AND coalesce(s."partyName", '') <> ''
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'summary', coalesce((SELECT s.summary FROM summary_totals s), jsonb_build_object(
      'outstanding', 0,
      'readyCount', 0,
      'overdueCount', 0,
      'blockedCount', 0
    )),
    'rows', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', s.id,
        'referenceNo', s."referenceNo",
        'partyType', s."partyType",
        'partyName', s."partyName",
        'contactPhone', s."contactPhone",
        'doNotMessage', s."doNotMessage",
        'invoiceDate', s."invoiceDate",
        'dueDate', s."dueDate",
        'amountTotal', s."amountTotal",
        'amountPaid', s."amountPaid",
        'status', s.status,
        'parentId', s."parentId",
        'invoiceNo', s.invoice_no,
        'hasInvoice', s.has_invoice,
        'messageStatus', s.message_status,
        'sentAt', s.message_sent_at
      ) ORDER BY s.result_rank)
      FROM hydrated_page s
    ), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.billing_queue_page(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_queue_page(text, text, jsonb) TO service_role;

-- Preserve the full-scan endpoint for bulk selection, but make its q predicates
-- use the same trigram indexes as the page endpoint.
CREATE OR REPLACE FUNCTION public.billing_queue_candidates(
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
  search_pattern text;
  invoice_search_pattern text;
BEGIN
  search_pattern := '%' || replace(replace(replace(search_text, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';
  invoice_search_pattern := '%' || replace(replace(replace(coalesce(p_filters->>'invoiceTerm', ''), E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';

  IF p_tenant_id IS NULL OR btrim(p_tenant_id) = '' THEN
    RETURN jsonb_build_object(
      'truncated', false,
      'searchCapped', false,
      'parties', '[]'::jsonb,
      'employees', '[]'::jsonb,
      'rows', '[]'::jsonb
    );
  END IF;

  WITH scope AS NOT MATERIALIZED (
    SELECT r.*
    FROM public."Receivable" r
    WHERE r."tenantId" = p_tenant_id
      AND r."deletedAt" IS NULL
      AND (
        (p_scope = 'monthly' AND r."cadence" = 'monthly')
        OR (
          p_scope IS DISTINCT FROM 'monthly'
          AND r."status" NOT IN ('paid', 'written_off')
          AND r."cadence" <> 'monthly'
          AND (r."amountTotal" - r."amountPaid") > 0.005
        )
      )
  ),
  invoice_hits AS (
    SELECT ci."receivableId"
    FROM public."CollectionInvoice" ci
    WHERE ci."tenantId" = p_tenant_id
      AND coalesce(p_filters->>'invoiceTerm', '') <> ''
      AND ci.status <> 'void'
      AND ci."mergedIntoId" IS NULL
      AND ci."receivableId" IS NOT NULL
      AND ci."invoiceNo" ILIKE invoice_search_pattern ESCAPE E'\\'
    LIMIT 500
  ),
  filtered AS (
    SELECT s.id, s."dueDate"
    FROM scope s
    WHERE (coalesce(p_filters->>'partyType', '') = '' OR s."partyType" = p_filters->>'partyType')
      AND (coalesce(p_filters->>'partyName', '') = '' OR s."partyName" = p_filters->>'partyName')
      AND (
        coalesce(p_filters->>'employeeName', '') = ''
        OR (s."partyType" = 'employee' AND s."partyName" = p_filters->>'employeeName')
      )
      AND (coalesce(p_filters->>'status', '') = '' OR s."status" = p_filters->>'status')
      AND (
        coalesce(p_filters->>'overdueOnly', '') <> 'true'
        OR (s."dueDate" IS NOT NULL AND s."dueDate" < (p_filters->>'today')::date)
      )
      AND (
        (nullif(p_filters->>'dateFrom', '') IS NULL AND nullif(p_filters->>'dateTo', '') IS NULL)
        OR (
          (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) IS NOT NULL
          AND (
            nullif(p_filters->>'dateFrom', '') IS NULL
            OR (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) >= nullif(p_filters->>'dateFrom', '')::date
          )
          AND (
            nullif(p_filters->>'dateTo', '') IS NULL
            OR (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) <= nullif(p_filters->>'dateTo', '')::date
          )
        )
      )
      AND (
        coalesce(p_filters->>'q', '') = ''
        OR s."referenceNo" ILIKE search_pattern ESCAPE E'\\'
        OR s."partyName" ILIKE search_pattern ESCAPE E'\\'
        OR s."contactPhone" ILIKE search_pattern ESCAPE E'\\'
        OR s.id IN (SELECT invoice_hits."receivableId" FROM invoice_hits)
      )
  ),
  ranked AS (
    SELECT filtered.id, filtered."dueDate"
    FROM filtered
    ORDER BY filtered."dueDate" NULLS LAST, filtered.id
    LIMIT 20001
  ),
  picked AS (
    SELECT ranked.id
    FROM ranked
    ORDER BY ranked."dueDate" NULLS LAST, ranked.id
    LIMIT 20000
  ),
  hydrated AS (
    SELECT
      r.id,
      r."referenceNo",
      r."partyType",
      r."partyName",
      r."contactPhone",
      r."doNotMessage",
      r."invoiceDate",
      r."dueDate",
      r."amountTotal",
      r."amountPaid",
      r.status,
      r."parentId",
      inv."invoiceNo" AS latest_invoice,
      msg.status AS message_status,
      msg."sentAt" AS message_sent_at
    FROM picked
    JOIN public."Receivable" r ON r.id = picked.id AND r."tenantId" = p_tenant_id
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
    LEFT JOIN LATERAL (
      SELECT m.status, m."sentAt"
      FROM public."WhatsAppBillingMessage" m
      WHERE m."tenantId" = r."tenantId"
        AND m."receivableId" = r.id
        AND coalesce(m."documentKind", 'invoice') <> 'tax_return'
      ORDER BY m."createdAt" DESC
      LIMIT 1
    ) msg ON true
  )
  SELECT jsonb_build_object(
    'truncated', (SELECT count(*) FROM ranked) > 20000,
    'searchCapped', (SELECT count(*) FROM invoice_hits) >= 500,
    'parties', COALESCE((
      SELECT jsonb_agg(DISTINCT s."partyName")
      FROM scope s
      WHERE coalesce(s."partyName", '') <> ''
    ), '[]'::jsonb),
    'employees', COALESCE((
      SELECT jsonb_agg(DISTINCT s."partyName")
      FROM scope s
      WHERE s."partyType" = 'employee' AND coalesce(s."partyName", '') <> ''
    ), '[]'::jsonb),
    'rows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', h.id,
        'referenceNo', h."referenceNo",
        'partyType', h."partyType",
        'partyName', h."partyName",
        'contactPhone', h."contactPhone",
        'doNotMessage', h."doNotMessage",
        'invoiceDate', h."invoiceDate",
        'dueDate', h."dueDate",
        'amountTotal', h."amountTotal",
        'amountPaid', h."amountPaid",
        'status', h.status,
        'parentId', h."parentId",
        'invoiceNo', h.latest_invoice,
        'messageStatus', h.message_status,
        'sentAt', h.message_sent_at
      ))
      FROM hydrated h
    ), '[]'::jsonb)
  )
  INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.billing_queue_candidates(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_queue_candidates(text, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
