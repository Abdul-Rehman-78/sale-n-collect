-- Preserve quotationConfig on Document and showItemNumber on DocumentLine when inserting document bundles.

CREATE OR REPLACE FUNCTION public.insert_document_bundle(
  p_document jsonb,
  p_lines jsonb,
  p_import_id text,
  p_linked_at text
) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  line jsonb;
  linked integer;
BEGIN
  INSERT INTO public."Document" (
    id, "tenantId", type, number, date, "partyId", "locationId", "posCounterId", "jobId", "fyId",
    status, "fbrStatus", "fbrIrn", "fbrQrPayload", "taxInclusive", notes, subtotal, "taxAmount",
    discount, "grandTotal", "sourceId", cancelled, "createdAt", "updatedAt", "poNo", "deliveryChallanNo",
    "scenarioId", "invoiceRefNo", "fbrInvoiceNumber", "fbrEnvironment", "quotationConfig"
  ) VALUES (
    p_document->>'id',
    p_document->>'tenantId',
    p_document->>'type',
    p_document->>'number',
    p_document->>'date',
    NULLIF(p_document->>'partyId', ''),
    NULLIF(p_document->>'locationId', ''),
    NULLIF(p_document->>'posCounterId', ''),
    NULLIF(p_document->>'jobId', ''),
    NULLIF(p_document->>'fyId', ''),
    COALESCE(NULLIF(p_document->>'status', ''), 'draft'),
    COALESCE(NULLIF(p_document->>'fbrStatus', ''), 'draft'),
    NULLIF(p_document->>'fbrIrn', ''),
    NULLIF(p_document->>'fbrQrPayload', ''),
    COALESCE((p_document->>'taxInclusive')::boolean, true),
    COALESCE(p_document->>'notes', ''),
    COALESCE((p_document->>'subtotal')::double precision, 0),
    COALESCE((p_document->>'taxAmount')::double precision, 0),
    COALESCE((p_document->>'discount')::double precision, 0),
    COALESCE((p_document->>'grandTotal')::double precision, 0),
    NULLIF(p_document->>'sourceId', ''),
    COALESCE((p_document->>'cancelled')::boolean, false),
    p_document->>'createdAt',
    p_document->>'updatedAt',
    COALESCE(p_document->>'poNo', ''),
    COALESCE(p_document->>'deliveryChallanNo', ''),
    COALESCE(p_document->>'scenarioId', ''),
    COALESCE(p_document->>'invoiceRefNo', ''),
    NULLIF(p_document->>'fbrInvoiceNumber', ''),
    COALESCE(NULLIF(p_document->>'fbrEnvironment', ''), 'sandbox'),
    COALESCE(p_document->>'quotationConfig', '')
  );

  FOR line IN SELECT value FROM jsonb_array_elements(COALESCE(p_lines, '[]'::jsonb))
  LOOP
    INSERT INTO public."DocumentLine" (
      id, "documentId", "itemId", description, "descriptionUr", qty, rate, "taxRate", "hsCode", amount,
      "itemCode", "uomCode", "saleType", "sroScheduleNo", "sroItemSerialNo", "furtherTax", "extraTax",
      "fedPayable", "salesTaxWithheldAtSource", "fixedNotifiedValueOrRetailPrice", discount, "rateId", "rateDesc",
      "showItemNumber"
    ) VALUES (
      COALESCE(NULLIF(line->>'id', ''), gen_random_uuid()::text),
      p_document->>'id',
      COALESCE(line->>'itemId', ''),
      COALESCE(line->>'description', ''),
      COALESCE(line->>'descriptionUr', ''),
      COALESCE((line->>'qty')::double precision, 0),
      COALESCE((line->>'rate')::double precision, 0),
      COALESCE((line->>'taxRate')::double precision, 0),
      COALESCE(line->>'hsCode', ''),
      COALESCE((line->>'amount')::double precision, 0),
      COALESCE(line->>'itemCode', ''),
      COALESCE(NULLIF(line->>'uomCode', ''), 'pcs'),
      COALESCE(NULLIF(line->>'saleType', ''), 'Goods at Standard Rate (default)'),
      COALESCE(line->>'sroScheduleNo', ''),
      COALESCE(line->>'sroItemSerialNo', ''),
      COALESCE((line->>'furtherTax')::double precision, 0),
      COALESCE((line->>'extraTax')::double precision, 0),
      COALESCE((line->>'fedPayable')::double precision, 0),
      COALESCE((line->>'salesTaxWithheldAtSource')::double precision, 0),
      COALESCE((line->>'fixedNotifiedValueOrRetailPrice')::double precision, 0),
      COALESCE((line->>'discount')::double precision, 0),
      COALESCE(line->>'rateId', ''),
      COALESCE(line->>'rateDesc', ''),
      COALESCE((line->>'showItemNumber')::boolean, false)
    );
  END LOOP;

  IF p_import_id IS NOT NULL AND btrim(p_import_id) <> '' THEN
    UPDATE public."PurchaseDocumentImport"
    SET "documentId" = p_document->>'id',
        "extractionStatus" = 'linked',
        "updatedAt" = COALESCE(NULLIF(p_linked_at, ''), p_document->>'updatedAt')
    WHERE id = p_import_id
      AND "tenantId" = p_document->>'tenantId'
      AND ("documentId" IS NULL OR "documentId" = p_document->>'id');
    GET DIAGNOSTICS linked = ROW_COUNT;
    IF linked = 0 THEN
      RAISE EXCEPTION 'import_link_failed';
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.insert_document_bundle(jsonb, jsonb, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.insert_document_bundle(jsonb, jsonb, text, text) TO service_role;
