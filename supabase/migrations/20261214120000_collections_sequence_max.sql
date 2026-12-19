-- CPU audit #9 (S4): highest receivable reference, collection invoice and sale invoice sequence for a
-- tenant in one call. generateBatch and the numbering helpers used to read every row of three tables
-- (one PostgREST page per 1,000 rows) just to find the largest suffix.
--
-- Same parsing as maxReferenceSequence (src/lib/collections/reference-sequence.ts):
-- PREFIX-NNN or PREFIX-YYYY-NNN, trimmed. Soft-deleted receivables still count, as before.
CREATE OR REPLACE FUNCTION public.get_collections_sequence_max(
  p_tenant text,
  p_ref_prefix text,
  p_invoice_prefix text,
  p_sale_prefix text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'receivable', COALESCE((
      SELECT max((regexp_match(btrim(r."referenceNo"),
        '^' || regexp_replace(p_ref_prefix, '([^[:alnum:]_ ])', '\\\1', 'g') || '-(?:\d{4}-)?(\d{1,15})$'))[1]::bigint)
      FROM public."Receivable" r
      WHERE r."tenantId" = p_tenant
    ), 0),
    'invoice', COALESCE((
      SELECT max((regexp_match(btrim(c."invoiceNo"),
        '^' || regexp_replace(p_invoice_prefix, '([^[:alnum:]_ ])', '\\\1', 'g') || '-(?:\d{4}-)?(\d{1,15})$'))[1]::bigint)
      FROM public."CollectionInvoice" c
      WHERE c."tenantId" = p_tenant
    ), 0),
    'sale', CASE WHEN p_sale_prefix IS NULL THEN 0 ELSE COALESCE((
      SELECT max((regexp_match(d."number",
        '^' || regexp_replace(p_sale_prefix, '([^[:alnum:]_ ])', '\\\1', 'g') || '-(\d{1,15})$'))[1]::bigint)
      FROM public."Document" d
      WHERE d."tenantId" = p_tenant AND d."type" = 'sale_invoice'
    ), 0) END
  );
$$;

REVOKE ALL ON FUNCTION public.get_collections_sequence_max(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_collections_sequence_max(text, text, text, text) TO service_role;
