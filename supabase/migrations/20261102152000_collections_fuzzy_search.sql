-- Fuzzy search is a fallback for searches with no exact hits. The word
-- similarity operators use the trigram indexes added by the search
-- performance migration.

CREATE OR REPLACE FUNCTION public.receivable_fuzzy_search(
  p_tenant_id text,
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
  search_text text := btrim(coalesce(p_filters->>'q', ''));
  today date := coalesce(nullif(p_filters->>'today', '')::date, (now() AT TIME ZONE 'Asia/Karachi')::date);
  sort_key text := coalesce(nullif(p_filters->>'sort', ''), 'priority');
BEGIN
  IF p_tenant_id IS NULL OR btrim(p_tenant_id) = '' OR char_length(search_text) < 3 THEN
    RETURN jsonb_build_object('total', 0, 'suggestion', '', 'truncated', false, 'rows', '[]'::jsonb);
  END IF;

  WITH scoped AS NOT MATERIALIZED (
    SELECT r.*
    FROM public."Receivable" r
    WHERE r."tenantId" = p_tenant_id
      AND r."deletedAt" IS NULL
  ),
  field_hits AS (
    SELECT r.id, r."referenceNo" AS suggestion,
      extensions.word_similarity(search_text, r."referenceNo") AS score, 1 AS field_rank
    FROM scoped r
    WHERE search_text OPERATOR(extensions.<%) r."referenceNo"
    UNION ALL
    SELECT r.id, r."partyName", extensions.word_similarity(search_text, r."partyName"), 2
    FROM scoped r
    WHERE search_text OPERATOR(extensions.<%) r."partyName"
    UNION ALL
    SELECT r.id, r."contactName", extensions.word_similarity(search_text, r."contactName"), 3
    FROM scoped r
    WHERE search_text OPERATOR(extensions.<%) r."contactName"
    UNION ALL
    SELECT r.id, r.description, extensions.word_similarity(search_text, r.description), 4
    FROM scoped r
    WHERE search_text OPERATOR(extensions.<%) r.description
    UNION ALL
    SELECT r.id, r."projectRef", extensions.word_similarity(search_text, r."projectRef"), 5
    FROM scoped r
    WHERE search_text OPERATOR(extensions.<%) r."projectRef"
    UNION ALL
    SELECT r.id, r.tags, extensions.word_similarity(search_text, r.tags), 6
    FROM scoped r
    WHERE search_text OPERATOR(extensions.<%) r.tags
  ),
  best_hit AS MATERIALIZED (
    SELECT DISTINCT ON (h.id) h.id, h.suggestion, h.score
    FROM field_hits h
    WHERE h.score >= 0.60
    ORDER BY h.id, h.score DESC, h.field_rank
  ),
  filtered AS MATERIALIZED (
    SELECT r.*, h.score, h.suggestion
    FROM scoped r
    JOIN best_hit h ON h.id = r.id
    WHERE ((coalesce(p_filters->>'openOnly', '') <> 'true'
        AND coalesce(p_filters->>'overdueOnly', '') <> 'true'
        AND coalesce(p_filters->>'ageing', '') = '')
      OR (r.status NOT IN ('paid', 'written_off') AND (r."amountTotal" - r."amountPaid") > 0.005))
    AND (jsonb_array_length(coalesce(p_filters->'statuses', '[]'::jsonb)) = 0
      OR r.status IN (SELECT jsonb_array_elements_text(coalesce(p_filters->'statuses', '[]'::jsonb))))
    AND (coalesce(p_filters->>'awaitingPaymentOnly', '') <> 'true'
      OR (r.status IN ('invoiced', 'sent', 'in_process') AND (r."amountTotal" - r."amountPaid") > 0.005))
    AND (coalesce(p_filters->>'overdueOnly', '') <> 'true'
      OR (r."dueDate" IS NOT NULL AND r."dueDate" < today AND r.status NOT IN ('paid', 'written_off')))
    AND (coalesce(p_filters->>'partyType', '') = '' OR r."partyType" = p_filters->>'partyType')
    AND (nullif(p_filters->>'from', '') IS NULL OR r."dueDate" >= nullif(p_filters->>'from', '')::date)
    AND (nullif(p_filters->>'from', '') IS NULL OR r."dueDate" IS NOT NULL)
    AND (nullif(p_filters->>'to', '') IS NULL OR r."dueDate" <= nullif(p_filters->>'to', '')::date)
    AND (coalesce(p_filters->>'ageing', '') = '' OR
      CASE
        WHEN r."dueDate" IS NULL THEN 'undated'
        WHEN r."dueDate" >= today THEN 'current'
        WHEN today - r."dueDate" <= 30 THEN '1-30'
        WHEN today - r."dueDate" <= 60 THEN '31-60'
        WHEN today - r."dueDate" <= 90 THEN '61-90'
        ELSE '90+'
      END = p_filters->>'ageing')
  ),
  ranked AS MATERIALIZED (
    SELECT f.*,
      count(*) OVER () AS total_matches,
      row_number() OVER (ORDER BY
        f.score DESC,
        CASE WHEN sort_key = 'newest' THEN f."createdAt" END DESC NULLS LAST,
        CASE WHEN sort_key = 'balance' THEN (f."amountTotal" - f."amountPaid") END DESC NULLS LAST,
        CASE WHEN sort_key = 'priority' AND f."dueDate" < today AND f.status NOT IN ('paid', 'written_off') THEN 1 ELSE 0 END DESC,
        CASE WHEN sort_key = 'priority' THEN f."dueDate" END ASC NULLS LAST,
        f."createdAt" DESC,
        f.id
      ) AS result_rank
    FROM filtered f
  ),
  page_rows AS MATERIALIZED (
    SELECT * FROM ranked WHERE result_rank <= 20000
  )
  SELECT jsonb_build_object(
    'total', least(coalesce((SELECT max(total_matches) FROM ranked), 0), 20000),
    'truncated', coalesce((SELECT max(total_matches) FROM ranked), 0) > 20000,
    'suggestion', coalesce((SELECT suggestion FROM page_rows ORDER BY result_rank LIMIT 1), ''),
    'rows', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'score', p.score, 'suggestion', p.suggestion) ORDER BY p.result_rank)
      FROM page_rows p
    ), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.receivable_fuzzy_search(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.receivable_fuzzy_search(text, jsonb) TO service_role;

-- WhatsApp queue fuzzy fallback returns aggregate counts for the complete
-- fuzzy result, while hydrating only the requested queue page.
CREATE OR REPLACE FUNCTION public.billing_queue_fuzzy_page(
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
  search_text text := btrim(coalesce(p_filters->>'q', ''));
  today date := coalesce(nullif(p_filters->>'today', '')::date, (now() AT TIME ZONE 'Asia/Karachi')::date);
  current_page bigint := greatest(1, coalesce(nullif(p_filters->>'page', '')::bigint, 1));
  current_page_size integer := greatest(1, least(100, coalesce(nullif(p_filters->>'pageSize', '')::integer, 25)));
  page_start bigint;
  sort_key text := coalesce(nullif(p_filters->>'sort', ''), 'dueDate');
  sort_direction text := CASE WHEN p_filters->>'dir' = 'desc' THEN 'desc' ELSE 'asc' END;
BEGIN
  page_start := (current_page - 1) * current_page_size;
  IF p_tenant_id IS NULL OR btrim(p_tenant_id) = '' OR char_length(search_text) < 3 THEN
    RETURN jsonb_build_object(
      'truncated', false, 'searchCapped', false, 'total', 0,
      'summary', jsonb_build_object('outstanding', 0, 'readyCount', 0, 'overdueCount', 0, 'blockedCount', 0),
      'parties', '[]'::jsonb, 'employees', '[]'::jsonb, 'rows', '[]'::jsonb, 'suggestion', ''
    );
  END IF;

  WITH scope_rows AS NOT MATERIALIZED (
    SELECT r.*
    FROM public."Receivable" r
    WHERE r."tenantId" = p_tenant_id
      AND r."deletedAt" IS NULL
      AND ((p_scope = 'monthly' AND r.cadence = 'monthly') OR
        (p_scope IS DISTINCT FROM 'monthly' AND r.status NOT IN ('paid', 'written_off')
          AND r.cadence <> 'monthly' AND (r."amountTotal" - r."amountPaid") > 0.005))
  ),
  field_hits AS (
    SELECT s.id, s."partyName" AS suggestion, extensions.word_similarity(search_text, s."partyName") AS score, 1 AS field_rank
    FROM scope_rows s WHERE search_text OPERATOR(extensions.<%) s."partyName"
    UNION ALL
    SELECT s.id, s."referenceNo", extensions.word_similarity(search_text, s."referenceNo"), 2
    FROM scope_rows s WHERE search_text OPERATOR(extensions.<%) s."referenceNo"
    UNION ALL
    SELECT s.id, s."contactPhone", extensions.word_similarity(search_text, s."contactPhone"), 3
    FROM scope_rows s WHERE search_text OPERATOR(extensions.<%) s."contactPhone"
    UNION ALL
    SELECT s.id, ci."invoiceNo", extensions.word_similarity(search_text, ci."invoiceNo"), 4
    FROM scope_rows s
    JOIN public."CollectionInvoice" ci ON ci."tenantId" = s."tenantId" AND ci."receivableId" = s.id
    WHERE ci.status <> 'void' AND ci."mergedIntoId" IS NULL
      AND search_text OPERATOR(extensions.<%) ci."invoiceNo"
  ),
  best_hit AS MATERIALIZED (
    SELECT DISTINCT ON (h.id) h.id, h.suggestion, h.score
    FROM field_hits h
    WHERE h.score >= 0.60
    ORDER BY h.id, h.score DESC, h.field_rank
  ),
  filtered AS MATERIALIZED (
    SELECT s.*, h.score, h.suggestion,
      EXISTS (
        SELECT 1 FROM public."CollectionInvoice" ci
        WHERE ci."tenantId" = s."tenantId" AND ci."receivableId" = s.id
          AND ci.status <> 'void' AND ci."mergedIntoId" IS NULL
      ) AS has_invoice,
      CASE
        WHEN btrim(coalesce(s."contactPhone", '')) = '' THEN false
        WHEN left(btrim(s."contactPhone"), 1) = '+' THEN
          regexp_replace(replace(btrim(s."contactPhone"), '-', ''), '[[:space:]]', '', 'g') ~ '^[+][1-9][0-9]{7,14}$'
        ELSE regexp_replace(coalesce(s."contactPhone", ''), '[^0-9]', '', 'g')
          ~ '^(9665[0-9]{8}|923[0-9]{9}|05[0-9]{8}|03[0-9]{9}|5[0-9]{8}|3[0-9]{9})$'
      END AS phone_ok
    FROM scope_rows s
    JOIN best_hit h ON h.id = s.id
    WHERE (coalesce(p_filters->>'partyType', '') = '' OR s."partyType" = p_filters->>'partyType')
      AND (coalesce(p_filters->>'partyName', '') = '' OR s."partyName" = p_filters->>'partyName')
      AND (coalesce(p_filters->>'employeeName', '') = '' OR
        (s."partyType" = 'employee' AND s."partyName" = p_filters->>'employeeName'))
      AND (coalesce(p_filters->>'status', '') = '' OR s.status = p_filters->>'status')
      AND (coalesce(p_filters->>'overdueOnly', '') <> 'true' OR
        (s."dueDate" IS NOT NULL AND s."dueDate" < today))
      AND ((nullif(p_filters->>'dateFrom', '') IS NULL AND nullif(p_filters->>'dateTo', '') IS NULL) OR (
        (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) IS NOT NULL
        AND (nullif(p_filters->>'dateFrom', '') IS NULL OR
          (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) >= nullif(p_filters->>'dateFrom', '')::date)
        AND (nullif(p_filters->>'dateTo', '') IS NULL OR
          (CASE WHEN p_filters->>'dateField' = 'invoice' THEN s."invoiceDate" ELSE s."dueDate" END) <= nullif(p_filters->>'dateTo', '')::date)
      ))
  ),
  ranked AS MATERIALIZED (
    SELECT f.*,
      count(*) OVER () AS total_matches,
      CASE WHEN sort_key = 'invoiceNo' THEN coalesce((
        SELECT ci."invoiceNo" FROM public."CollectionInvoice" ci
        WHERE ci."tenantId" = f."tenantId" AND ci."receivableId" = f.id
          AND ci.status <> 'void' AND ci."mergedIntoId" IS NULL
        ORDER BY ci."createdAt" DESC LIMIT 1
      ), f."referenceNo") END AS invoice_sort_value,
      (SELECT m."sentAt" FROM public."WhatsAppBillingMessage" m
        WHERE sort_key = 'lastSent' AND m."tenantId" = f."tenantId" AND m."receivableId" = f.id
          AND coalesce(m."documentKind", 'invoice') <> 'tax_return'
        ORDER BY m."createdAt" DESC LIMIT 1) AS last_sent_sort_value
    FROM filtered f
  ),
  sorted AS MATERIALIZED (
    SELECT r.*,
      row_number() OVER (ORDER BY
        r.score DESC,
        CASE WHEN sort_key = 'partyName' AND sort_direction = 'asc' THEN lower(r."partyName") END ASC NULLS LAST,
        CASE WHEN sort_key = 'partyName' AND sort_direction = 'desc' THEN lower(r."partyName") END DESC NULLS LAST,
        CASE WHEN sort_key = 'invoiceDate' AND sort_direction = 'asc' THEN r."invoiceDate" END ASC NULLS FIRST,
        CASE WHEN sort_key = 'invoiceDate' AND sort_direction = 'desc' THEN r."invoiceDate" END DESC NULLS LAST,
        CASE WHEN sort_key = 'amount' AND sort_direction = 'asc' THEN r."amountTotal" END ASC NULLS LAST,
        CASE WHEN sort_key = 'amount' AND sort_direction = 'desc' THEN r."amountTotal" END DESC NULLS LAST,
        CASE WHEN sort_key = 'balance' AND sort_direction = 'asc' THEN greatest(0, r."amountTotal" - r."amountPaid") END ASC NULLS LAST,
        CASE WHEN sort_key = 'balance' AND sort_direction = 'desc' THEN greatest(0, r."amountTotal" - r."amountPaid") END DESC NULLS LAST,
        CASE WHEN sort_key = 'age' AND sort_direction = 'asc' THEN CASE WHEN r."dueDate" IS NULL THEN 0 ELSE greatest(0, today - r."dueDate") END END ASC NULLS LAST,
        CASE WHEN sort_key = 'age' AND sort_direction = 'desc' THEN CASE WHEN r."dueDate" IS NULL THEN 0 ELSE greatest(0, today - r."dueDate") END END DESC NULLS LAST,
        CASE WHEN sort_key = 'lastSent' AND sort_direction = 'asc' THEN coalesce(r.last_sent_sort_value::text, '') END ASC,
        CASE WHEN sort_key = 'lastSent' AND sort_direction = 'desc' THEN coalesce(r.last_sent_sort_value::text, '') END DESC,
        CASE WHEN sort_key = 'invoiceNo' AND sort_direction = 'asc' THEN lower(r.invoice_sort_value) END ASC NULLS LAST,
        CASE WHEN sort_key = 'invoiceNo' AND sort_direction = 'desc' THEN lower(r.invoice_sort_value) END DESC NULLS LAST,
        CASE WHEN sort_key = 'dueDate' AND sort_direction = 'asc' THEN coalesce(r."dueDate", '9999-12-31'::date) END ASC,
        CASE WHEN sort_key = 'dueDate' AND sort_direction = 'desc' THEN coalesce(r."dueDate", '9999-12-31'::date) END DESC,
        r."dueDate" NULLS LAST,
        r.id
      ) AS result_rank
    FROM ranked r
  ),
  picked AS MATERIALIZED (
    SELECT * FROM sorted WHERE result_rank <= 20000
  ),
  page_rows AS MATERIALIZED (
    SELECT * FROM picked WHERE result_rank > page_start AND result_rank <= page_start + current_page_size
  ),
  hydrated_page AS MATERIALIZED (
    SELECT p.*, coalesce(inv."invoiceNo", p."referenceNo") AS invoice_no,
      inv."invoiceNo" IS NOT NULL AS invoice_link,
      msg.status AS message_status, msg."sentAt" AS message_sent_at
    FROM page_rows p
    LEFT JOIN LATERAL (
      SELECT ci."invoiceNo" FROM public."CollectionInvoice" ci
      WHERE ci."tenantId" = p."tenantId" AND ci."receivableId" = p.id
        AND ci.status <> 'void' AND ci."mergedIntoId" IS NULL
      ORDER BY ci."createdAt" DESC LIMIT 1
    ) inv ON true
    LEFT JOIN LATERAL (
      SELECT m.status, m."sentAt" FROM public."WhatsAppBillingMessage" m
      WHERE m."tenantId" = p."tenantId" AND m."receivableId" = p.id
        AND coalesce(m."documentKind", 'invoice') <> 'tax_return'
      ORDER BY m."createdAt" DESC LIMIT 1
    ) msg ON true
  ),
  summary AS MATERIALIZED (
    SELECT jsonb_build_object(
      'outstanding', coalesce(sum(greatest(0, p."amountTotal" - p."amountPaid")) FILTER (
        WHERE p.status NOT IN ('paid', 'written_off') AND (p."amountTotal" - p."amountPaid") > 0.005
      ), 0),
      'readyCount', count(*) FILTER (
        WHERE p.status NOT IN ('paid', 'written_off') AND (p."amountTotal" - p."amountPaid") > 0.005
          AND p.has_invoice AND p.phone_ok AND p."doNotMessage" IS NOT TRUE
      ),
      'overdueCount', count(*) FILTER (
        WHERE p.status NOT IN ('paid', 'written_off') AND (p."amountTotal" - p."amountPaid") > 0.005
          AND p."dueDate" < today
      ),
      'blockedCount', count(*) FILTER (
        WHERE p.status NOT IN ('paid', 'written_off') AND (p."amountTotal" - p."amountPaid") > 0.005
          AND (p."doNotMessage" IS TRUE OR NOT p.phone_ok)
      )
    ) AS value
    FROM picked p
  )
  SELECT jsonb_build_object(
    'total', least(coalesce((SELECT max(total_matches) FROM sorted), 0), 20000),
    'truncated', coalesce((SELECT max(total_matches) FROM sorted), 0) > 20000,
    'searchCapped', false,
    'suggestion', coalesce((SELECT suggestion FROM sorted ORDER BY result_rank LIMIT 1), ''),
    'summary', coalesce((SELECT value FROM summary), jsonb_build_object('outstanding', 0, 'readyCount', 0, 'overdueCount', 0, 'blockedCount', 0)),
    'parties', '[]'::jsonb,
    'employees', '[]'::jsonb,
    'rows', coalesce((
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
        'invoiceNo', h.invoice_no,
        'hasInvoice', h.invoice_link,
        'messageStatus', h.message_status,
        'sentAt', h.message_sent_at
      ) ORDER BY h.result_rank) FROM hydrated_page h
    ), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.billing_queue_fuzzy_page(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_queue_fuzzy_page(text, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
