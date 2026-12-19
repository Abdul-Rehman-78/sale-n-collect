-- Parent groups share a WhatsApp number. Member receivables, invoices, and files stay separate.

CREATE TABLE IF NOT EXISTS public."CollectionParent" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "name" text NOT NULL,
  "entityType" text NOT NULL DEFAULT 'company',
  "whatsappPhone" text NOT NULL DEFAULT '',
  "centralizedDelivery" boolean NOT NULL DEFAULT false,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "CollectionParent_tenant"
  ON public."CollectionParent" ("tenantId", "name");

ALTER TABLE public."Receivable"
  ADD COLUMN IF NOT EXISTS "parentId" text;

CREATE INDEX IF NOT EXISTS "Receivable_parent"
  ON public."Receivable" ("tenantId", "parentId")
  WHERE "parentId" IS NOT NULL;

CREATE TABLE IF NOT EXISTS public."CollectionTaxReturn" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "receivableId" text NOT NULL,
  "fileName" text NOT NULL DEFAULT '',
  "mimeType" text NOT NULL DEFAULT 'application/pdf',
  "fileSize" integer NOT NULL DEFAULT 0,
  "fileData" text NOT NULL DEFAULT '',
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "CollectionTaxReturn_receivable"
  ON public."CollectionTaxReturn" ("tenantId", "receivableId");

ALTER TABLE public."WhatsAppBillingMessage"
  ADD COLUMN IF NOT EXISTS "parentId" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "parentName" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "documentKind" text NOT NULL DEFAULT 'invoice';

ALTER TABLE public."CollectionParent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CollectionTaxReturn" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "collection_parent_all" ON public."CollectionParent";
DROP POLICY IF EXISTS "collection_tax_return_all" ON public."CollectionTaxReturn";

-- Queue rows carry the parent id. The latest invoice message, not a tax-return file, sets the status.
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
BEGIN
  IF p_tenant_id IS NULL OR btrim(p_tenant_id) = '' THEN
    RETURN jsonb_build_object(
      'truncated', false,
      'searchCapped', false,
      'parties', '[]'::jsonb,
      'employees', '[]'::jsonb,
      'rows', '[]'::jsonb
    );
  END IF;

  WITH scope AS (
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
      AND strpos(lower(ci."invoiceNo"), lower(p_filters->>'invoiceTerm')) > 0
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
        OR strpos(
          lower(coalesce(s."referenceNo", '') || ' ' || coalesce(s."partyName", '') || ' ' || coalesce(s."contactPhone", '')),
          lower(p_filters->>'q')
        ) > 0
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
