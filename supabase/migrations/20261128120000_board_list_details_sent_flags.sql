-- Collection Board performance (2026-11-28 audit).
--
-- 1. get_receivable_list_details gains p_include_sent_flags. When true it also returns `sentIds`: the receivables
--    that have a sent status-history row, a sent/delivered dispatch, an invoice WhatsApp billing message that is
--    sent/delivered/read (not a payment thank-you), or a sent/delivered email billing message. The board used to
--    read those four tables in separate 150-id chunks (about 24 round trips for 800 receivables).
-- 2. The invoice read is a UNION of two index-friendly branches instead of one OR join (which seq-scanned).
-- 3. CollectionInvoiceLine gets an index on receivableId (it only had one on invoiceId).
--
-- The new function has the same four leading parameters, so the app version that calls it with four named
-- parameters keeps working (the fifth defaults to false). The old four-argument overload is dropped so a call
-- is never ambiguous.

CREATE INDEX IF NOT EXISTS "CollectionInvoiceLine_receivable"
  ON public."CollectionInvoiceLine" ("receivableId")
  WHERE "receivableId" IS NOT NULL;

DROP FUNCTION IF EXISTS public.get_receivable_list_details(text, text[], boolean, boolean);

CREATE OR REPLACE FUNCTION public.get_receivable_list_details(
  p_tenant text,
  p_ids text[],
  p_include_dispatches boolean DEFAULT true,
  p_include_payments_history boolean DEFAULT true,
  p_include_sent_flags boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH lines AS (
    SELECT l."invoiceId", l."receivableId"
    FROM public."CollectionInvoiceLine" l
    WHERE l."receivableId" = ANY (p_ids)
  ),
  invs AS (
    SELECT i."id", i."receivableId", i."invoiceNo", i."total", i."status", i."createdAt", i."issueDate", i."mergedIntoId"
    FROM public."CollectionInvoice" i
    WHERE i."tenantId" = p_tenant AND i."receivableId" = ANY (p_ids)
    UNION
    SELECT i."id", i."receivableId", i."invoiceNo", i."total", i."status", i."createdAt", i."issueDate", i."mergedIntoId"
    FROM public."CollectionInvoice" i
    WHERE i."tenantId" = p_tenant AND i."id" IN (SELECT "invoiceId" FROM lines)
  )
  SELECT jsonb_build_object(
    'invoices', COALESCE((SELECT jsonb_agg(to_jsonb(invs)) FROM invs), '[]'::jsonb),
    'lines', COALESCE((SELECT jsonb_agg(to_jsonb(lines)) FROM lines), '[]'::jsonb),
    'dispatches', CASE WHEN p_include_dispatches THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('receivableId', d."receivableId", 'channel', d."channel", 'status', d."status", 'sentAt', d."sentAt")
        ORDER BY d."sentAt" DESC
      )
      FROM public."CollectionDispatchLog" d
      WHERE d."tenantId" = p_tenant AND d."receivableId" = ANY (p_ids)
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'payments', CASE WHEN p_include_payments_history THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('receivableId', p."receivableId", 'amount', p."amount", 'paidOn', p."paidOn", 'approvalStatus', p."approvalStatus")
      )
      FROM public."ReceivablePayment" p
      WHERE p."tenantId" = p_tenant AND p."receivableId" = ANY (p_ids)
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'history', CASE WHEN p_include_payments_history THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('receivableId', h."receivableId", 'toStatus', h."toStatus", 'changedAt', h."changedAt")
      )
      FROM public."ReceivableStatusHistory" h
      WHERE h."tenantId" = p_tenant AND h."receivableId" = ANY (p_ids)
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'sentIds', CASE WHEN p_include_sent_flags THEN COALESCE((
      SELECT jsonb_agg(DISTINCT x.rid)
      FROM (
        SELECT h."receivableId" AS rid
        FROM public."ReceivableStatusHistory" h
        WHERE h."tenantId" = p_tenant AND h."receivableId" = ANY (p_ids) AND h."toStatus" = 'sent'
        UNION ALL
        SELECT d."receivableId"
        FROM public."CollectionDispatchLog" d
        WHERE d."tenantId" = p_tenant AND d."receivableId" = ANY (p_ids) AND d."status" IN ('sent', 'delivered')
        UNION ALL
        SELECT w."receivableId"
        FROM public."WhatsAppBillingMessage" w
        WHERE w."tenantId" = p_tenant AND w."receivableId" = ANY (p_ids)
          AND w."status" IN ('sent', 'delivered', 'read')
          AND COALESCE(w."documentKind", 'invoice') = 'invoice'
          AND COALESCE(w."trigger", '') <> 'payment_thanks'
        UNION ALL
        SELECT e."receivableId"
        FROM public."EmailBillingMessage" e
        WHERE e."tenantId" = p_tenant AND e."receivableId" = ANY (p_ids) AND e."status" IN ('sent', 'delivered')
      ) x
      WHERE x.rid IS NOT NULL
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
$$;

REVOKE ALL ON FUNCTION public.get_receivable_list_details(text, text[], boolean, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_receivable_list_details(text, text[], boolean, boolean, boolean) TO service_role;
