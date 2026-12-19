-- Collections overview: "collected" counts cash only. Discounts and waivers are settlement rows that
-- reduce the balance but are not money received, so they are excluded from the payments list.
CREATE OR REPLACE FUNCTION public.get_collections_overview_base(
  p_tenant text,
  p_history_limit integer DEFAULT 8
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'rows', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', r."id", 'referenceNo', r."referenceNo", 'partyName', r."partyName", 'contactPhone', r."contactPhone",
          'status', r."status", 'amountTotal', r."amountTotal", 'amountPaid', r."amountPaid", 'dueDate', r."dueDate",
          'createdAt', r."createdAt", 'invoiceDate', r."invoiceDate"
        ) ORDER BY r."id"
      )
      FROM public."Receivable" r
      WHERE r."tenantId" = p_tenant AND r."deletedAt" IS NULL
    ), '[]'::jsonb),
    'payments', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'receivableId', p."receivableId", 'amount', p."amount", 'paidOn', p."paidOn", 'approvalStatus', p."approvalStatus"
        ) ORDER BY p."id"
      )
      FROM public."ReceivablePayment" p
      WHERE p."tenantId" = p_tenant AND p."approvalStatus" = 'approved' AND p."kind" = 'payment'
    ), '[]'::jsonb),
    'history', COALESCE((
      SELECT jsonb_agg(to_jsonb(e) ORDER BY e."changedAt" DESC, e."id" DESC)
      FROM (
        SELECT h."id", h."receivableId", h."changedAt", h."fromStatus", h."toStatus", h."reason", h."changedByName"
        FROM public."ReceivableStatusHistory" h
        JOIN public."Receivable" r
          ON r."id" = h."receivableId" AND r."tenantId" = p_tenant AND r."deletedAt" IS NULL
        WHERE h."tenantId" = p_tenant
        ORDER BY h."changedAt" DESC, h."id" DESC
        LIMIT GREATEST(p_history_limit, 1)
      ) e
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.get_collections_overview_base(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_collections_overview_base(text, integer) TO service_role;
