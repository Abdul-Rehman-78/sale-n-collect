-- Sale invoice templates (utility bill) and the document fields they need.
--
-- 1. Document: which centralized invoice template renders the document, plus utility-bill
--    header fields. All are non-FBR except the usual grandTotal/taxAmount/line values.
-- 2. Party: tariff category used on utility bills.
-- 3. DocumentMeterReading: one meter reading row per document (document-level readings for now).
-- 4. PlatformTemplate: registers inv_fbr_utility_bill as an explicit-grant invoice template.
-- 5. insert_document_bundle: persists the new header keys and the optional meter reading.

-- 1. Document header ------------------------------------------------------------------------
ALTER TABLE public."Document" ADD COLUMN IF NOT EXISTS "invoiceTemplateId" text NOT NULL DEFAULT 'inv_fbr_tax_standard';
ALTER TABLE public."Document" ADD COLUMN IF NOT EXISTS "dueDate" text NOT NULL DEFAULT '';
ALTER TABLE public."Document" ADD COLUMN IF NOT EXISTS "billingPeriod" text NOT NULL DEFAULT '';
ALTER TABLE public."Document" ADD COLUMN IF NOT EXISTS "readingDate" text NOT NULL DEFAULT '';
ALTER TABLE public."Document" ADD COLUMN IF NOT EXISTS "arrearsAmount" double precision NOT NULL DEFAULT 0;
ALTER TABLE public."Document" ADD COLUMN IF NOT EXISTS "adjustmentAmount" double precision NOT NULL DEFAULT 0;
ALTER TABLE public."Document" ADD COLUMN IF NOT EXISTS "incomeTaxAmount" double precision NOT NULL DEFAULT 0;
ALTER TABLE public."Document" ADD COLUMN IF NOT EXISTS "lateSurchargeAmount" double precision NOT NULL DEFAULT 0;
ALTER TABLE public."Document" ADD COLUMN IF NOT EXISTS "totalPayable" double precision NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "Document_invoiceTemplateId_idx" ON public."Document" ("tenantId", "invoiceTemplateId");

-- 2. Party -------------------------------------------------------------------------------
ALTER TABLE public."Party" ADD COLUMN IF NOT EXISTS "tariffCategory" text NOT NULL DEFAULT '';

-- 3. DocumentMeterReading ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."DocumentMeterReading" (
  "id" text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "tenantId" text NOT NULL,
  "documentId" text NOT NULL,
  "meterNo" text NOT NULL DEFAULT '',
  "meterType" text NOT NULL DEFAULT '',
  "previousReading" double precision NOT NULL DEFAULT 0,
  "currentReading" double precision NOT NULL DEFAULT 0,
  "consumedUnits" double precision NOT NULL DEFAULT 0,
  "readingDate" text NOT NULL DEFAULT '',
  "createdAt" text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS "DocumentMeterReading_documentId_idx" ON public."DocumentMeterReading" ("documentId");

ALTER TABLE public."DocumentMeterReading" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."DocumentMeterReading" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public."DocumentMeterReading" TO service_role;

-- 4. PlatformTemplate: utility bill invoice template ---------------------------------------
-- Defaults are the company-editable values shown on the bill. Companies override them through
-- TenantTemplateConfig.overrideDefinition (saveTenantTemplateOverride).
INSERT INTO "PlatformTemplate" (
  "id", "channel", "module", "category", "name", "description",
  "grantPolicy", "companyEditable", "metaTemplateName", "variables", "definition", "sortOrder"
) VALUES (
  'inv_fbr_utility_bill', 'invoice', 'sales', 'fbr_utility_bill', 'Electricity Backup Generation Bill',
  'FBR sales invoice for electricity consumers: meter readings, due date, arrears, late surcharge and bank accounts.',
  'explicit_grant', true, NULL,
  '["doc_number", "doc_date", "doc_due_date", "billing_period", "reading_date", "fbr_invoice_no", "meter_no", "meter_type", "previous_reading", "current_reading", "consumed_units", "buyer_name", "buyer_cnic_or_ntn", "buyer_address", "tariff_category", "seller_name", "seller_ntn", "seller_address"]'::jsonb,
  '{
    "templateKey": "utility_bill",
    "heading": "BACKUP GENERATION BILL",
    "dueDays": 11,
    "lateSurchargePercent": 8.5,
    "bankAccounts": [
      { "bankName": "Soneri Bank", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "0303", "accountNo": "", "iban": "PK37SONE0030320007850547" },
      { "bankName": "Allied Bank", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "0062", "accountNo": "", "iban": "PK70ABPA0010035550910016" },
      { "bankName": "Bank Al Habib", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "0356", "accountNo": "", "iban": "PK09BAHL0356008100000301" },
      { "bankName": "Faysal Bank", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "3127", "accountNo": "", "iban": "PK69FAYS3127301900234171" },
      { "bankName": "Askari Bank Limited", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "0003", "accountNo": "", "iban": "PK40ASCM0003871650000910" },
      { "bankName": "United Bank", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "2132", "accountNo": "", "iban": "PK74UNIL0109000336179438" }
    ],
    "customerServicePhones": ["0301 4911067", "0423-5322555", "0308-4449696", "0317-4215976", "111-000-096 Ext-157 & 192"],
    "complaintEmails": ["qazal@thelakecity.com.pk", "faizan@thelakecity.com.pk"],
    "payment": {
      "note": "Please share the evidence of online payment on the emails mentioned below.",
      "disclaimer": "The Lake City Holdings / Management (Pvt) Ltd and its Management has no nexus whatsoever with the attached advertisement (if any), hence can not be held responsible for any claim."
    }
  }'::jsonb,
  305
)
ON CONFLICT ("id") DO UPDATE SET
  "channel" = EXCLUDED."channel",
  "module" = EXCLUDED."module",
  "category" = EXCLUDED."category",
  "name" = EXCLUDED."name",
  "description" = EXCLUDED."description",
  "grantPolicy" = EXCLUDED."grantPolicy",
  "companyEditable" = EXCLUDED."companyEditable",
  "variables" = EXCLUDED."variables",
  "definition" = COALESCE("PlatformTemplate"."definition", EXCLUDED."definition"),
  "sortOrder" = EXCLUDED."sortOrder",
  "updatedAt" = now();

-- 5. insert_document_bundle: new header keys and meter reading ----------------------------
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
    "scenarioId", "invoiceRefNo", "fbrInvoiceNumber", "fbrEnvironment", "quotationConfig",
    "invoiceTemplateId", "dueDate", "billingPeriod", "readingDate", "arrearsAmount", "adjustmentAmount",
    "incomeTaxAmount", "lateSurchargeAmount", "totalPayable"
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
    COALESCE(p_document->>'quotationConfig', ''),
    COALESCE(NULLIF(p_document->>'invoiceTemplateId', ''), 'inv_fbr_tax_standard'),
    COALESCE(p_document->>'dueDate', ''),
    COALESCE(p_document->>'billingPeriod', ''),
    COALESCE(p_document->>'readingDate', ''),
    COALESCE((p_document->>'arrearsAmount')::double precision, 0),
    COALESCE((p_document->>'adjustmentAmount')::double precision, 0),
    COALESCE((p_document->>'incomeTaxAmount')::double precision, 0),
    COALESCE((p_document->>'lateSurchargeAmount')::double precision, 0),
    COALESCE((p_document->>'totalPayable')::double precision, 0)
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

  IF p_document ? 'meterReading' AND jsonb_typeof(p_document->'meterReading') = 'object' THEN
    INSERT INTO public."DocumentMeterReading" (
      "tenantId", "documentId", "meterNo", "meterType", "previousReading", "currentReading",
      "consumedUnits", "readingDate", "createdAt"
    ) VALUES (
      p_document->>'tenantId',
      p_document->>'id',
      COALESCE(p_document->'meterReading'->>'meterNo', ''),
      COALESCE(p_document->'meterReading'->>'meterType', ''),
      COALESCE((p_document->'meterReading'->>'previousReading')::double precision, 0),
      COALESCE((p_document->'meterReading'->>'currentReading')::double precision, 0),
      COALESCE((p_document->'meterReading'->>'consumedUnits')::double precision, 0),
      COALESCE(p_document->'meterReading'->>'readingDate', ''),
      COALESCE(p_document->>'updatedAt', '')
    );
  END IF;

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
