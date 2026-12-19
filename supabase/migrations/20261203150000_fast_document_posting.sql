-- Fast document posting & detail loading:
-- 1. Missing B-Tree indexes on hot lookup/delete paths (AppSetting, StockMove, JournalLine, JournalEntry,
--    Document.sourceId, Account, FbrConfig, Item, DocumentMeterReading, EmailMessage).
-- 2. Persistent FbrRefHsUom cache table so PRAL HS->UOM lookups survive serverless cold starts.
-- 3. Atomic SQL RPCs:
--    - allocate_next_document_number: advisory-locked O(log N) sequence allocation (no 1,000-row cap)
--    - load_save_document_context: 1-RTT loader for auth, permissions, validation, posting, FBR & collections context
--    - commit_save_document_bundle: 1-RTT atomic save + number allocation + post + audit + print template + guarded collections link
--    - commit_fbr_submission_result: 1-RTT FBR log inserts + document status update + approval consumption
--    - load_opened_document_bundle: 1-RTT document detail loader (header, lines, logs, party, location, template, meter, chain, emails, approval)

-- 1. Missing B-Tree indexes ------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS "AppSetting_tenant_key_idx"
  ON public."AppSetting" ("tenantId", key);

CREATE INDEX IF NOT EXISTS "AppSetting_key_idx"
  ON public."AppSetting" (key);

CREATE INDEX IF NOT EXISTS "StockMove_tenant_documentId_idx"
  ON public."StockMove" ("tenantId", "documentId");

CREATE INDEX IF NOT EXISTS "StockMove_documentId_idx"
  ON public."StockMove" ("documentId");

CREATE INDEX IF NOT EXISTS "JournalLine_entryId_idx"
  ON public."JournalLine" ("entryId");

CREATE INDEX IF NOT EXISTS "JournalEntry_tenant_memo_source_idx"
  ON public."JournalEntry" ("tenantId", memo, source);

CREATE INDEX IF NOT EXISTS "Document_tenant_sourceId_idx"
  ON public."Document" ("tenantId", "sourceId")
  WHERE ("sourceId" IS NOT NULL);

CREATE INDEX IF NOT EXISTS "Account_tenant_code_idx"
  ON public."Account" ("tenantId", code);

CREATE INDEX IF NOT EXISTS "FbrConfig_tenantId_idx"
  ON public."FbrConfig" ("tenantId");

CREATE INDEX IF NOT EXISTS "Item_tenant_sku_idx"
  ON public."Item" ("tenantId", sku);

CREATE INDEX IF NOT EXISTS "Item_tenant_name_idx"
  ON public."Item" ("tenantId", name);

CREATE INDEX IF NOT EXISTS "DocumentMeterReading_tenant_doc_idx"
  ON public."DocumentMeterReading" ("tenantId", "documentId");

CREATE INDEX IF NOT EXISTS "EmailMessage_tenant_domain_created_idx"
  ON public."EmailMessage" ("tenantId", "domainType", "domainId", "createdAt" DESC);

-- 2. Persistent PRAL HS -> UOM cache ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."FbrRefHsUom" (
  "hsCode" text PRIMARY KEY,
  "uoms" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "fetchedAt" text NOT NULL DEFAULT ''
);

ALTER TABLE public."FbrRefHsUom" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."FbrRefHsUom" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public."FbrRefHsUom" TO service_role;

-- 3. Keep insert_document_bundle aligned with extraTaxAmount and billConfigSnapshot ----------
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
    "incomeTaxAmount", "extraTaxAmount", "lateSurchargeAmount", "totalPayable", "billConfigSnapshot"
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
    COALESCE((p_document->>'extraTaxAmount')::double precision, 0),
    COALESCE((p_document->>'lateSurchargeAmount')::double precision, 0),
    COALESCE((p_document->>'totalPayable')::double precision, 0),
    NULLIF(p_document->>'billConfigSnapshot', '')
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

-- 5. Advisory-locked sequence allocator for Document numbers ---------------------------------
CREATE OR REPLACE FUNCTION public.allocate_next_document_number(
  p_tenant_id text,
  p_type text,
  p_prefix text
) RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_escaped text;
  v_max bigint := 0;
  v_seq bigint;
  v_padded text;
  v_candidate text;
  v_attempt integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('doc_num:' || p_tenant_id || ':' || p_type));

  v_escaped := regexp_replace(p_prefix, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g');

  SELECT COALESCE(MAX(
    CASE
      WHEN number ~ ('^' || v_escaped || '-[0-9]+$')
      THEN substring(number FROM '^' || v_escaped || '-([0-9]+)$')::bigint
      ELSE 0
    END
  ), 0)
  INTO v_max
  FROM public."Document"
  WHERE "tenantId" = p_tenant_id
    AND type = p_type
    AND number LIKE p_prefix || '-%';

  FOR v_attempt IN 0..24 LOOP
    v_seq := v_max + 1 + v_attempt;
    v_padded := CASE WHEN length(v_seq::text) < 4 THEN lpad(v_seq::text, 4, '0') ELSE v_seq::text END;
    v_candidate := p_prefix || '-' || v_padded;
    IF NOT EXISTS (
      SELECT 1 FROM public."Document"
      WHERE "tenantId" = p_tenant_id AND type = p_type AND number = v_candidate
    ) THEN
      RETURN v_candidate;
    END IF;
  END LOOP;

  RAISE EXCEPTION 'Could not allocate a unique document number';
END;
$$;

-- 6. Single-RTT context loader for saveDocument & review* ------------------------------------
CREATE OR REPLACE FUNCTION public.load_save_document_context(
  p_args jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user_id text := NULLIF(btrim(COALESCE(p_args->>'userId', '')), '');
  v_session_version integer := (p_args->>'sessionVersion')::integer;
  v_acting_tenant text := NULLIF(btrim(COALESCE(p_args->>'actingTenantId', '')), '');
  v_system_tenant text := NULLIF(btrim(COALESCE(p_args->>'systemTenantId', '')), '');
  v_doc_id text := NULLIF(btrim(COALESCE(p_args->>'docId', '')), '');
  v_doc_type text := COALESCE(p_args->>'docType', '');
  v_party_id text := NULLIF(btrim(COALESCE(p_args->>'partyId', '')), '');
  v_location_id text := NULLIF(btrim(COALESCE(p_args->>'locationId', '')), '');
  v_source_id text := NULLIF(btrim(COALESCE(p_args->>'sourceId', '')), '');
  v_source_import_id text := NULLIF(btrim(COALESCE(p_args->>'sourceImportId', '')), '');
  v_requested_number text := NULLIF(btrim(COALESCE(p_args->>'requestedNumber', '')), '');
  v_invoice_template_id text := COALESCE(NULLIF(btrim(COALESCE(p_args->>'invoiceTemplateId', '')), ''), 'inv_fbr_tax_standard');
  v_need_fbr boolean := COALESCE((p_args->>'needFbr')::boolean, false);
  v_need_company boolean := COALESCE((p_args->>'needCompany')::boolean, false);
  v_need_accounts boolean := COALESCE((p_args->>'needAccounts')::boolean, false);
  v_need_misc boolean := COALESCE((p_args->>'needMisc')::boolean, false);
  v_need_catalog_sync boolean := COALESCE((p_args->>'needCatalogSync')::boolean, false);
  v_need_fy boolean := COALESCE((p_args->>'needFy')::boolean, false);
  v_need_default_location boolean := COALESCE((p_args->>'needDefaultLocation')::boolean, false);
  v_need_collections boolean := COALESCE((p_args->>'needCollections')::boolean, false);
  v_need_fiscalize boolean := COALESCE((p_args->>'needFiscalize')::boolean, false);
  v_is_debit_note boolean := COALESCE((p_args->>'isDebitNote')::boolean, false);
  v_need_approval boolean := COALESCE((p_args->>'needApproval')::boolean, false);
  v_is_bill_template boolean := COALESCE((p_args->>'isBillTemplate')::boolean, false);
  v_is_utility_bill boolean := COALESCE((p_args->>'isUtilityBill')::boolean, false);
  v_is_rental_bill boolean := COALESCE((p_args->>'isRentalBill')::boolean, false);
  v_item_ids text[];
  v_hs_codes text[];

  v_user_row jsonb := NULL;
  v_user_role text := '';
  v_user_tenant text := '';
  v_tenant_id text := NULL;
  v_org_policies jsonb := '[]'::jsonb;
  v_user_assignments jsonb := '[]'::jsonb;
  v_existing_doc jsonb := NULL;
  v_existing_children jsonb := '[]'::jsonb;
  v_effective_source_id text := NULL;
  v_source_doc jsonb := NULL;
  v_source_doc_lines jsonb := '[]'::jsonb;
  v_party jsonb := NULL;
  v_party_region_name text := NULL;
  v_company jsonb := NULL;
  v_fbr_configs jsonb := '[]'::jsonb;
  v_prod_live_raw text := NULL;
  v_location_exists boolean := false;
  v_default_location_id text := NULL;
  v_valid_item_ids jsonb := '[]'::jsonb;
  v_accounts jsonb := '[]'::jsonb;
  v_misc_item_id text := NULL;
  v_catalog_sync_paused text := NULL;
  v_current_fy_id text := NULL;
  v_number_clash boolean := false;
  v_source_import jsonb := NULL;
  v_existing_import_doc jsonb := NULL;
  v_platform_template jsonb := NULL;
  v_tenant_template_config jsonb := NULL;
  v_meter_snapshot jsonb := NULL;
  v_taken_periods jsonb := '[]'::jsonb;
  v_existing_rental_rate double precision := NULL;
  v_open_approval jsonb := NULL;
  v_fbr_uoms jsonb := '[]'::jsonb;
  v_fbr_attempt_count integer := 0;
  v_hs_uom_cache jsonb := '{}'::jsonb;
  v_collections_feed_raw text := NULL;
  v_collections_settings_raw text := NULL;
  v_default_col_template jsonb := NULL;
  v_existing_receivable_id text := NULL;
  v_import_doc_id text := NULL;
BEGIN
  -- 1. Session & tenant resolution
  IF v_system_tenant IS NOT NULL THEN
    v_tenant_id := v_system_tenant;
    v_user_role := 'admin';
    v_user_row := jsonb_build_object(
      'id', COALESCE(v_user_id, 'system'),
      'role', 'admin',
      'tenantId', v_system_tenant,
      'active', true,
      'sessionVersion', 0,
      'name', COALESCE(p_args->>'systemActorName', 'System'),
      'email', ''
    );
  ELSIF v_user_id IS NOT NULL THEN
    SELECT to_jsonb(u.*)
    INTO v_user_row
    FROM public."AppUser" u
    WHERE u.id = v_user_id
    LIMIT 1;

    IF v_user_row IS NULL
       OR COALESCE((v_user_row->>'active')::boolean, false) IS NOT TRUE
       OR (v_session_version IS NOT NULL AND COALESCE((v_user_row->>'sessionVersion')::integer, 0) <> v_session_version)
    THEN
      RETURN jsonb_build_object('authenticated', false);
    END IF;

    v_user_role := COALESCE(v_user_row->>'role', '');
    v_user_tenant := btrim(COALESCE(v_user_row->>'tenantId', ''));

    IF v_user_role = 'superadmin' THEN
      IF v_acting_tenant IS NOT NULL AND v_acting_tenant <> 'platform' THEN
        IF EXISTS (SELECT 1 FROM public."Company" WHERE "tenantId" = v_acting_tenant) THEN
          v_tenant_id := v_acting_tenant;
        END IF;
      END IF;
    ELSIF v_user_tenant <> '' THEN
      v_tenant_id := v_user_tenant;
    END IF;
  ELSE
    RETURN jsonb_build_object('authenticated', false);
  END IF;

  IF v_tenant_id IS NULL THEN
    RETURN jsonb_build_object(
      'authenticated', true,
      'user', v_user_row,
      'tenantId', NULL
    );
  END IF;

  -- 2. Permissions (skip DB for superadmin)
  IF v_user_role <> 'superadmin' THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('permissionKey', "permissionKey", 'enabled', enabled)), '[]'::jsonb)
    INTO v_org_policies
    FROM public."OrgPermissionPolicy"
    WHERE "tenantId" = v_tenant_id;

    IF v_system_tenant IS NULL THEN
      SELECT COALESCE(jsonb_agg(jsonb_build_object('permissionKey', "permissionKey", 'enabled', enabled)), '[]'::jsonb)
      INTO v_user_assignments
      FROM public."UserPermissionAssignment"
      WHERE "userId" = v_user_id AND "tenantId" = v_tenant_id;
    END IF;
  END IF;

  -- 3. Existing document + children
  IF v_doc_id IS NOT NULL THEN
    SELECT to_jsonb(d.*)
    INTO v_existing_doc
    FROM public."Document" d
    WHERE d.id = v_doc_id AND d."tenantId" = v_tenant_id
    LIMIT 1;

    IF v_existing_doc IS NOT NULL THEN
      SELECT COALESCE(
        jsonb_agg(jsonb_build_object('id', id, 'type', type, 'status', status, 'cancelled', cancelled)),
        '[]'::jsonb
      )
      INTO v_existing_children
      FROM public."Document"
      WHERE "tenantId" = v_tenant_id AND "sourceId" = v_doc_id;
    END IF;
  END IF;

  -- 4. Source document (for sale return or stock-chain check)
  v_effective_source_id := COALESCE(v_source_id, NULLIF(v_existing_doc->>'sourceId', ''));
  IF v_effective_source_id IS NOT NULL THEN
    SELECT to_jsonb(d.*)
    INTO v_source_doc
    FROM public."Document" d
    WHERE d.id = v_effective_source_id AND d."tenantId" = v_tenant_id
    LIMIT 1;

    IF v_source_doc IS NOT NULL AND v_need_fiscalize AND v_is_debit_note THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(l.*)), '[]'::jsonb)
      INTO v_source_doc_lines
      FROM public."DocumentLine" l
      WHERE l."documentId" = v_effective_source_id;
    END IF;
  END IF;

  -- 5. Party & Region
  IF v_party_id IS NOT NULL THEN
    SELECT to_jsonb(p.*)
    INTO v_party
    FROM public."Party" p
    WHERE p.id = v_party_id AND p."tenantId" = v_tenant_id
    LIMIT 1;

    IF v_party IS NOT NULL AND NULLIF(v_party->>'regionId', '') IS NOT NULL THEN
      SELECT r.name INTO v_party_region_name
      FROM public."Region" r
      WHERE r.id = v_party->>'regionId' AND r."tenantId" = v_tenant_id
      LIMIT 1;
    END IF;
  END IF;

  -- 6. Company
  IF v_need_company THEN
    SELECT to_jsonb(c.*)
    INTO v_company
    FROM public."Company" c
    WHERE c."tenantId" = v_tenant_id
    LIMIT 1;
  END IF;

  -- 7. FBR config + productionLiveAt (only for fiscal doc types)
  IF v_need_fbr THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(fc.*)), '[]'::jsonb)
    INTO v_fbr_configs
    FROM public."FbrConfig" fc
    WHERE fc."tenantId" = v_tenant_id;

    SELECT s.value
    INTO v_prod_live_raw
    FROM public."AppSetting" s
    WHERE s."tenantId" = 'platform' AND s.key = 'superadmin_company_ops_v1'
    LIMIT 1;
  END IF;

  -- 8. Location
  IF v_location_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public."Location" WHERE id = v_location_id AND "tenantId" = v_tenant_id
    ) INTO v_location_exists;
  ELSIF v_need_default_location THEN
    SELECT id INTO v_default_location_id
    FROM public."Location"
    WHERE "tenantId" = v_tenant_id AND "isDefault" = true
    LIMIT 1;
  END IF;

  -- 9. Catalog item validation (for purchase docs)
  IF p_args ? 'validateItemIds' AND jsonb_typeof(p_args->'validateItemIds') = 'array' AND jsonb_array_length(p_args->'validateItemIds') > 0 THEN
    SELECT array_agg(val) INTO v_item_ids FROM jsonb_array_elements_text(p_args->'validateItemIds') AS val;
    SELECT COALESCE(jsonb_agg(id), '[]'::jsonb)
    INTO v_valid_item_ids
    FROM public."Item"
    WHERE "tenantId" = v_tenant_id AND id = ANY(v_item_ids);
  END IF;

  -- 10. Posting accounts
  IF v_need_accounts THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'code', code)), '[]'::jsonb)
    INTO v_accounts
    FROM public."Account"
    WHERE "tenantId" = v_tenant_id AND code IN ('1100', '2000', '4000', '2100', '1200');
  END IF;

  -- 11. MISC item, catalog sync paused, current FY
  IF v_need_misc THEN
    SELECT id INTO v_misc_item_id
    FROM public."Item"
    WHERE "tenantId" = v_tenant_id AND sku = 'MISC'
    LIMIT 1;
  END IF;

  IF v_need_catalog_sync THEN
    SELECT value INTO v_catalog_sync_paused
    FROM public."AppSetting"
    WHERE "tenantId" = v_tenant_id AND key = 'invoice_catalog_sync_paused'
    LIMIT 1;
  END IF;

  IF v_need_fy THEN
    SELECT id INTO v_current_fy_id
    FROM public."FinancialYear"
    WHERE "tenantId" = v_tenant_id AND "isCurrent" = true
    LIMIT 1;
  END IF;

  -- 12. Explicit number clash check (new docs only)
  IF v_doc_id IS NULL AND v_requested_number IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public."Document"
      WHERE "tenantId" = v_tenant_id AND type = v_doc_type AND number = v_requested_number
    ) INTO v_number_clash;
  END IF;

  -- 13. Purchase import source (draft creation from import)
  IF v_source_import_id IS NOT NULL THEN
    SELECT to_jsonb(pdi.*)
    INTO v_source_import
    FROM public."PurchaseDocumentImport" pdi
    WHERE pdi.id = v_source_import_id AND pdi."tenantId" = v_tenant_id
    LIMIT 1;

    v_import_doc_id := NULLIF(btrim(COALESCE(p_args->>'importCreationId', '')), '');
    IF v_import_doc_id IS NOT NULL THEN
      SELECT to_jsonb(d.*) || jsonb_build_object(
        'lines', COALESCE((SELECT jsonb_agg(to_jsonb(l.*)) FROM public."DocumentLine" l WHERE l."documentId" = d.id), '[]'::jsonb)
      )
      INTO v_existing_import_doc
      FROM public."Document" d
      WHERE d.id = v_import_doc_id AND d."tenantId" = v_tenant_id
      LIMIT 1;
    END IF;
  END IF;

  -- 14. Bill template metadata (utility/rental bill only)
  IF v_is_bill_template THEN
    SELECT to_jsonb(pt.*) INTO v_platform_template
    FROM public."PlatformTemplate" pt
    WHERE pt.id = v_invoice_template_id
    LIMIT 1;

    SELECT to_jsonb(ttc.*) INTO v_tenant_template_config
    FROM public."TenantTemplateConfig" ttc
    WHERE ttc."tenantId" = v_tenant_id AND ttc."templateId" = v_invoice_template_id
    LIMIT 1;

    IF v_party_id IS NOT NULL AND v_is_utility_bill THEN
      SELECT jsonb_build_object(
        'number', mr."meterNo",
        'type', mr."meterType",
        'previousReading', mr."currentReading"
      )
      INTO v_meter_snapshot
      FROM public."Document" d
      JOIN public."DocumentMeterReading" mr ON mr."documentId" = d.id
      WHERE d."tenantId" = v_tenant_id
        AND d."partyId" = v_party_id
        AND d."invoiceTemplateId" = 'inv_fbr_utility_bill'
        AND (v_doc_id IS NULL OR d.id <> v_doc_id)
      ORDER BY d."createdAt" DESC
      LIMIT 1;
    END IF;

    IF v_party_id IS NOT NULL THEN
      SELECT COALESCE(jsonb_agg(DISTINCT left("billingPeriod", 7) ORDER BY left("billingPeriod", 7)), '[]'::jsonb)
      INTO v_taken_periods
      FROM public."Document"
      WHERE "tenantId" = v_tenant_id
        AND "partyId" = v_party_id
        AND "invoiceTemplateId" = v_invoice_template_id
        AND COALESCE(cancelled, false) = false
        AND (v_doc_id IS NULL OR id <> v_doc_id)
        AND left(COALESCE("billingPeriod", ''), 7) ~ '^[0-9]{4}-[0-9]{2}$';
    END IF;

    IF v_doc_id IS NOT NULL AND v_is_rental_bill THEN
      SELECT l.rate INTO v_existing_rental_rate
      FROM public."DocumentLine" l
      WHERE l."documentId" = v_doc_id
      LIMIT 1;
    END IF;
  END IF;

  -- 15. Fiscalize extras
  IF v_need_approval AND v_doc_id IS NOT NULL THEN
    SELECT to_jsonb(fa.*)
    INTO v_open_approval
    FROM public."FiscalizeApproval" fa
    WHERE fa."tenantId" = v_tenant_id
      AND fa."documentId" = v_doc_id
      AND fa.status IN ('pending', 'approved')
    ORDER BY fa."createdAt" DESC
    LIMIT 1;
  END IF;

  IF v_need_fiscalize THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('code', code, 'name', name) ORDER BY name ASC), '[]'::jsonb)
    INTO v_fbr_uoms
    FROM public."FbrRefUom"
    WHERE "tenantId" = 'demo';

    IF v_doc_id IS NOT NULL THEN
      SELECT count(*)::integer INTO v_fbr_attempt_count
      FROM public."FbrSubmissionLog"
      WHERE "invoiceId" = v_doc_id;
    END IF;

    IF p_args ? 'hsCodes' AND jsonb_typeof(p_args->'hsCodes') = 'array' AND jsonb_array_length(p_args->'hsCodes') > 0 THEN
      SELECT array_agg(val) INTO v_hs_codes FROM jsonb_array_elements_text(p_args->'hsCodes') AS val;
      SELECT COALESCE(jsonb_object_agg("hsCode", jsonb_build_object('uoms', uoms, 'fetchedAt', "fetchedAt")), '{}'::jsonb)
      INTO v_hs_uom_cache
      FROM public."FbrRefHsUom"
      WHERE "hsCode" = ANY(v_hs_codes);
    END IF;
  END IF;

  -- 16. Collections sales-feed config (feedable sales types only)
  IF v_need_collections THEN
    SELECT value INTO v_collections_feed_raw
    FROM public."AppSetting"
    WHERE "tenantId" = v_tenant_id AND key = 'collections_sales_feed_v1'
    LIMIT 1;

    SELECT value INTO v_collections_settings_raw
    FROM public."AppSetting"
    WHERE "tenantId" = v_tenant_id AND key = 'collections_settings_v1'
    LIMIT 1;

    SELECT jsonb_build_object('id', id, 'type', type)
    INTO v_default_col_template
    FROM public."CollectionTemplate"
    WHERE "tenantId" = v_tenant_id AND "isDefault" = true AND "isActive" = true
    LIMIT 1;

    IF v_doc_id IS NOT NULL THEN
      SELECT id INTO v_existing_receivable_id
      FROM public."Receivable"
      WHERE "tenantId" = v_tenant_id AND "sourceDocumentId" = v_doc_id
      LIMIT 1;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'authenticated', true,
    'user', v_user_row,
    'tenantId', v_tenant_id,
    'orgPolicies', v_org_policies,
    'userAssignments', v_user_assignments,
    'existingDoc', v_existing_doc,
    'existingChildren', v_existing_children,
    'sourceDoc', v_source_doc,
    'sourceDocLines', v_source_doc_lines,
    'party', v_party,
    'partyRegionName', v_party_region_name,
    'company', v_company,
    'fbrConfigs', v_fbr_configs,
    'productionLiveAtRaw', v_prod_live_raw,
    'locationExists', v_location_exists,
    'defaultLocationId', v_default_location_id,
    'validItemIds', v_valid_item_ids,
    'accounts', v_accounts,
    'miscItemId', v_misc_item_id,
    'catalogSyncPaused', v_catalog_sync_paused,
    'currentFyId', v_current_fy_id,
    'numberClash', v_number_clash,
    'sourceImport', v_source_import,
    'existingImportDoc', v_existing_import_doc,
    'platformTemplate', v_platform_template,
    'tenantTemplateConfig', v_tenant_template_config,
    'meterSnapshot', v_meter_snapshot,
    'takenBillingPeriods', v_taken_periods,
    'existingRentalRate', v_existing_rental_rate,
    'openApproval', v_open_approval,
    'fbrUoms', v_fbr_uoms,
    'fbrAttemptCount', v_fbr_attempt_count,
    'hsUomCache', v_hs_uom_cache,
    'collectionsFeedRaw', v_collections_feed_raw,
    'collectionsSettingsRaw', v_collections_settings_raw,
    'defaultCollectionTemplate', v_default_col_template,
    'existingReceivableId', v_existing_receivable_id
  );
END;
$$;

-- 7. Single-RTT atomic save + number allocation + post + audit + print template + collections
CREATE OR REPLACE FUNCTION public.commit_save_document_bundle(
  p_args jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_is_new boolean := COALESCE((p_args->>'isNew')::boolean, true);
  v_post_mode text := COALESCE(p_args->>'postMode', 'draft'); -- draft | post | update | cancel
  v_tenant_id text := p_args->>'tenantId';
  v_doc jsonb := p_args->'document';
  v_lines jsonb := COALESCE(p_args->'lines', '[]'::jsonb);
  v_prefix text := COALESCE(NULLIF(p_args->>'prefix', ''), 'DOC');
  v_import_id text := NULLIF(btrim(COALESCE(p_args->>'importId', '')), '');
  v_now text := COALESCE(NULLIF(p_args->>'now', ''), to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  v_audit_action text := NULLIF(btrim(COALESCE(p_args->>'auditAction', '')), '');
  v_doc_id text := COALESCE(NULLIF(v_doc->>'id', ''), gen_random_uuid()::text);
  v_type text := v_doc->>'type';
  v_number text := NULLIF(btrim(COALESCE(v_doc->>'number', '')), '');
  v_bill_snapshot text := NULLIF(p_args->>'billConfigSnapshot', '');
  v_set_fbr_pending boolean := COALESCE((p_args->>'setFbrPending')::boolean, false);
  v_fbr_env text := COALESCE(NULLIF(v_doc->>'fbrEnvironment', ''), 'production');
  v_moves jsonb := p_args->'moves';
  v_journal jsonb := p_args->'journal';
  v_meter_reading jsonb := p_args->'meterReading';
  v_party_updates jsonb := p_args->'partyUpdates';
  v_update_print_tpl boolean := COALESCE((p_args->>'updatePrintTemplate')::boolean, false);
  v_print_format_id text := NULLIF(btrim(COALESCE(p_args->>'printFormatId', '')), '');
  v_collections jsonb := p_args->'collections';
  v_cancel_approvals_reason text := NULLIF(btrim(COALESCE(p_args->>'cancelApprovalsReason', '')), '');
  v_cancelled_approvals jsonb := '[]'::jsonb;
  v_old_line_ids jsonb := '[]'::jsonb;
  v_old_meter_ids jsonb := '[]'::jsonb;
  v_journal_arg jsonb := NULL;

  v_existing_status text;
  v_existing_fbr_status text;
  v_existing_cancelled boolean;
  v_existing_type text;
  v_existing_tenant text;
  v_existing_number text;
  v_existing_bill_snapshot text;
  v_was_draft boolean := false;
  v_final_status text := 'draft';
  v_final_fbr_status text := 'draft';
  v_line jsonb;
  v_linked integer;

  -- Print template setting update
  v_pt_id text;
  v_pt_val text;
  v_pt_map jsonb;
  v_pt_next jsonb;

  -- Collections linking variables
  v_col_linked boolean := false;
  v_col_error text := NULL;
  v_rcv_prefix text;
  v_rcv_escaped text;
  v_rcv_year text;
  v_rcv_max bigint;
  v_rcv_seq bigint;
  v_rcv_padded text;
  v_rcv_ref text;
  v_rcv_attempt integer;
  v_rcv_id text;
  v_col_inv_id text;
  v_col_tpl_id text;
  v_col_tpl_type text;
  v_col_inv_date date;
  v_col_due_date date;
  v_col_issue_date date;
  v_col_party_name text;
  v_col_desc text;
  v_col_at timestamptz;
BEGIN
  IF v_is_new THEN
    IF v_number IS NOT NULL THEN
      IF EXISTS (
        SELECT 1 FROM public."Document"
        WHERE "tenantId" = v_tenant_id AND type = v_type AND number = v_number
      ) THEN
        RAISE EXCEPTION 'Document_tenant_type_number_uidx';
      END IF;
    ELSE
      v_number := public.allocate_next_document_number(v_tenant_id, v_type, v_prefix);
    END IF;

    v_was_draft := true;
    v_final_status := 'draft';
    v_final_fbr_status := 'draft';

    INSERT INTO public."Document" (
      id, "tenantId", type, number, date, "partyId", "locationId", "posCounterId", "jobId", "fyId",
      status, "fbrStatus", "fbrIrn", "fbrQrPayload", "taxInclusive", notes, subtotal, "taxAmount",
      discount, "grandTotal", "sourceId", cancelled, "createdAt", "updatedAt", "poNo", "deliveryChallanNo",
      "scenarioId", "invoiceRefNo", "fbrInvoiceNumber", "fbrEnvironment", "quotationConfig",
      "invoiceTemplateId", "dueDate", "billingPeriod", "readingDate", "arrearsAmount", "adjustmentAmount",
      "incomeTaxAmount", "extraTaxAmount", "lateSurchargeAmount", "totalPayable", "billConfigSnapshot"
    ) VALUES (
      v_doc_id,
      v_tenant_id,
      v_type,
      v_number,
      COALESCE(v_doc->>'date', ''),
      NULLIF(v_doc->>'partyId', ''),
      NULLIF(v_doc->>'locationId', ''),
      NULLIF(v_doc->>'posCounterId', ''),
      NULLIF(v_doc->>'jobId', ''),
      NULLIF(v_doc->>'fyId', ''),
      'draft',
      'draft',
      NULL,
      NULL,
      COALESCE((v_doc->>'taxInclusive')::boolean, true),
      COALESCE(v_doc->>'notes', ''),
      COALESCE((v_doc->>'subtotal')::double precision, 0),
      COALESCE((v_doc->>'taxAmount')::double precision, 0),
      COALESCE((v_doc->>'discount')::double precision, 0),
      COALESCE((v_doc->>'grandTotal')::double precision, 0),
      NULLIF(v_doc->>'sourceId', ''),
      false,
      v_now,
      v_now,
      COALESCE(v_doc->>'poNo', ''),
      COALESCE(v_doc->>'deliveryChallanNo', ''),
      COALESCE(v_doc->>'scenarioId', ''),
      COALESCE(v_doc->>'invoiceRefNo', ''),
      NULL,
      v_fbr_env,
      COALESCE(v_doc->>'quotationConfig', ''),
      COALESCE(NULLIF(v_doc->>'invoiceTemplateId', ''), 'inv_fbr_tax_standard'),
      COALESCE(v_doc->>'dueDate', ''),
      COALESCE(v_doc->>'billingPeriod', ''),
      COALESCE(v_doc->>'readingDate', ''),
      COALESCE((v_doc->>'arrearsAmount')::double precision, 0),
      COALESCE((v_doc->>'adjustmentAmount')::double precision, 0),
      COALESCE((v_doc->>'incomeTaxAmount')::double precision, 0),
      COALESCE((v_doc->>'extraTaxAmount')::double precision, 0),
      COALESCE((v_doc->>'lateSurchargeAmount')::double precision, 0),
      COALESCE((v_doc->>'totalPayable')::double precision, 0),
      NULL
    );

    FOR v_line IN SELECT value FROM jsonb_array_elements(v_lines)
    LOOP
      INSERT INTO public."DocumentLine" (
        id, "documentId", "itemId", description, "descriptionUr", qty, rate, "taxRate", "hsCode", amount,
        "itemCode", "uomCode", "saleType", "sroScheduleNo", "sroItemSerialNo", "furtherTax", "extraTax",
        "fedPayable", "salesTaxWithheldAtSource", "fixedNotifiedValueOrRetailPrice", discount, "rateId", "rateDesc",
        "showItemNumber"
      ) VALUES (
        COALESCE(NULLIF(v_line->>'id', ''), gen_random_uuid()::text),
        v_doc_id,
        COALESCE(v_line->>'itemId', ''),
        COALESCE(v_line->>'description', ''),
        COALESCE(v_line->>'descriptionUr', ''),
        COALESCE((v_line->>'qty')::double precision, 0),
        COALESCE((v_line->>'rate')::double precision, 0),
        COALESCE((v_line->>'taxRate')::double precision, 0),
        COALESCE(v_line->>'hsCode', ''),
        COALESCE((v_line->>'amount')::double precision, 0),
        COALESCE(v_line->>'itemCode', ''),
        COALESCE(NULLIF(v_line->>'uomCode', ''), 'pcs'),
        COALESCE(NULLIF(v_line->>'saleType', ''), 'Goods at Standard Rate (default)'),
        COALESCE(v_line->>'sroScheduleNo', ''),
        COALESCE(v_line->>'sroItemSerialNo', ''),
        COALESCE((v_line->>'furtherTax')::double precision, 0),
        COALESCE((v_line->>'extraTax')::double precision, 0),
        COALESCE((v_line->>'fedPayable')::double precision, 0),
        COALESCE((v_line->>'salesTaxWithheldAtSource')::double precision, 0),
        COALESCE((v_line->>'fixedNotifiedValueOrRetailPrice')::double precision, 0),
        COALESCE((v_line->>'discount')::double precision, 0),
        COALESCE(v_line->>'rateId', ''),
        COALESCE(v_line->>'rateDesc', ''),
        COALESCE((v_line->>'showItemNumber')::boolean, false)
      );
    END LOOP;

    IF v_import_id IS NOT NULL THEN
      UPDATE public."PurchaseDocumentImport"
      SET "documentId" = v_doc_id,
          "extractionStatus" = 'linked',
          "updatedAt" = v_now
      WHERE id = v_import_id
        AND "tenantId" = v_tenant_id
        AND ("documentId" IS NULL OR "documentId" = v_doc_id);
      GET DIAGNOSTICS v_linked = ROW_COUNT;
      IF v_linked = 0 THEN
        RAISE EXCEPTION 'import_link_failed';
      END IF;
    END IF;
  ELSE
    SELECT status, "fbrStatus", cancelled, type, "tenantId", number, "billConfigSnapshot"
    INTO v_existing_status, v_existing_fbr_status, v_existing_cancelled, v_existing_type, v_existing_tenant, v_existing_number, v_existing_bill_snapshot
    FROM public."Document"
    WHERE id = v_doc_id
    FOR UPDATE;

    IF NOT FOUND OR v_existing_tenant IS DISTINCT FROM v_tenant_id THEN
      RAISE EXCEPTION 'document_not_found';
    END IF;
    IF v_existing_type IS DISTINCT FROM v_type THEN
      RAISE EXCEPTION 'document_type_mismatch';
    END IF;
    IF v_existing_fbr_status = 'fiscalized' AND v_post_mode <> 'cancel' THEN
      RAISE EXCEPTION 'document_fiscalized';
    END IF;
    IF v_post_mode = 'post' AND (v_existing_cancelled OR v_existing_status IS DISTINCT FROM 'draft') THEN
      RAISE EXCEPTION 'document_not_draft';
    END IF;
    IF v_post_mode = 'update' AND (v_existing_cancelled OR v_existing_status IS DISTINCT FROM 'posted') THEN
      RAISE EXCEPTION 'document_not_posted';
    END IF;

    v_number := v_existing_number;
    v_was_draft := (v_existing_status = 'draft');
    v_final_status := v_existing_status;
    v_final_fbr_status := v_existing_fbr_status;

    SELECT COALESCE(jsonb_agg(id), '[]'::jsonb)
    INTO v_old_line_ids
    FROM public."DocumentLine"
    WHERE "documentId" = v_doc_id;

    UPDATE public."Document"
    SET
      date = COALESCE(v_doc->>'date', date),
      "partyId" = NULLIF(v_doc->>'partyId', ''),
      "locationId" = NULLIF(v_doc->>'locationId', ''),
      "posCounterId" = NULLIF(v_doc->>'posCounterId', ''),
      "jobId" = NULLIF(v_doc->>'jobId', ''),
      "poNo" = COALESCE(v_doc->>'poNo', ''),
      "deliveryChallanNo" = COALESCE(v_doc->>'deliveryChallanNo', ''),
      notes = COALESCE(v_doc->>'notes', ''),
      "quotationConfig" = CASE WHEN v_doc ? 'quotationConfig' THEN COALESCE(v_doc->>'quotationConfig', '') ELSE "quotationConfig" END,
      discount = COALESCE((v_doc->>'discount')::double precision, 0),
      "taxInclusive" = COALESCE((v_doc->>'taxInclusive')::boolean, true),
      subtotal = COALESCE((v_doc->>'subtotal')::double precision, 0),
      "taxAmount" = COALESCE((v_doc->>'taxAmount')::double precision, 0),
      "grandTotal" = COALESCE((v_doc->>'grandTotal')::double precision, 0),
      "fbrEnvironment" = v_fbr_env,
      "scenarioId" = COALESCE(v_doc->>'scenarioId', ''),
      "invoiceRefNo" = COALESCE(v_doc->>'invoiceRefNo', ''),
      "sourceId" = CASE WHEN v_doc ? 'sourceId' THEN NULLIF(v_doc->>'sourceId', '') ELSE "sourceId" END,
      "invoiceTemplateId" = COALESCE(NULLIF(v_doc->>'invoiceTemplateId', ''), "invoiceTemplateId"),
      "dueDate" = COALESCE(v_doc->>'dueDate', ''),
      "billingPeriod" = COALESCE(v_doc->>'billingPeriod', ''),
      "readingDate" = COALESCE(v_doc->>'readingDate', ''),
      "arrearsAmount" = COALESCE((v_doc->>'arrearsAmount')::double precision, 0),
      "adjustmentAmount" = COALESCE((v_doc->>'adjustmentAmount')::double precision, 0),
      "incomeTaxAmount" = COALESCE((v_doc->>'incomeTaxAmount')::double precision, 0),
      "extraTaxAmount" = COALESCE((v_doc->>'extraTaxAmount')::double precision, 0),
      "lateSurchargeAmount" = COALESCE((v_doc->>'lateSurchargeAmount')::double precision, 0),
      "totalPayable" = COALESCE((v_doc->>'totalPayable')::double precision, 0),
      "updatedAt" = v_now
    WHERE id = v_doc_id AND "tenantId" = v_tenant_id;

    FOR v_line IN SELECT value FROM jsonb_array_elements(v_lines)
    LOOP
      INSERT INTO public."DocumentLine" (
        id, "documentId", "itemId", description, "descriptionUr", qty, rate, "taxRate", "hsCode", amount,
        "itemCode", "uomCode", "saleType", "sroScheduleNo", "sroItemSerialNo", "furtherTax", "extraTax",
        "fedPayable", "salesTaxWithheldAtSource", "fixedNotifiedValueOrRetailPrice", discount, "rateId", "rateDesc",
        "showItemNumber"
      ) VALUES (
        gen_random_uuid()::text,
        v_doc_id,
        COALESCE(v_line->>'itemId', ''),
        COALESCE(v_line->>'description', ''),
        COALESCE(v_line->>'descriptionUr', ''),
        COALESCE((v_line->>'qty')::double precision, 0),
        COALESCE((v_line->>'rate')::double precision, 0),
        COALESCE((v_line->>'taxRate')::double precision, 0),
        COALESCE(v_line->>'hsCode', ''),
        COALESCE((v_line->>'amount')::double precision, 0),
        COALESCE(v_line->>'itemCode', ''),
        COALESCE(NULLIF(v_line->>'uomCode', ''), 'pcs'),
        COALESCE(NULLIF(v_line->>'saleType', ''), 'Goods at Standard Rate (default)'),
        COALESCE(v_line->>'sroScheduleNo', ''),
        COALESCE(v_line->>'sroItemSerialNo', ''),
        COALESCE((v_line->>'furtherTax')::double precision, 0),
        COALESCE((v_line->>'extraTax')::double precision, 0),
        COALESCE((v_line->>'fedPayable')::double precision, 0),
        COALESCE((v_line->>'salesTaxWithheldAtSource')::double precision, 0),
        COALESCE((v_line->>'fixedNotifiedValueOrRetailPrice')::double precision, 0),
        COALESCE((v_line->>'discount')::double precision, 0),
        COALESCE(v_line->>'rateId', ''),
        COALESCE(v_line->>'rateDesc', ''),
        COALESCE((v_line->>'showItemNumber')::boolean, false)
      );
    END LOOP;
  END IF;

  -- Optional bill template extras: meter reading + party updates
  IF v_meter_reading IS NOT NULL AND jsonb_typeof(v_meter_reading) = 'object' THEN
    IF NOT v_is_new THEN
      SELECT COALESCE(jsonb_agg(id), '[]'::jsonb)
      INTO v_old_meter_ids
      FROM public."DocumentMeterReading"
      WHERE "documentId" = v_doc_id;
    END IF;

    INSERT INTO public."DocumentMeterReading" (
      "tenantId", "documentId", "meterNo", "meterType", "previousReading", "currentReading",
      "consumedUnits", "readingDate", "createdAt"
    ) VALUES (
      v_tenant_id,
      v_doc_id,
      COALESCE(v_meter_reading->>'meterNo', ''),
      COALESCE(v_meter_reading->>'meterType', ''),
      COALESCE((v_meter_reading->>'previousReading')::double precision, 0),
      COALESCE((v_meter_reading->>'currentReading')::double precision, 0),
      COALESCE((v_meter_reading->>'consumedUnits')::double precision, 0),
      COALESCE(v_meter_reading->>'readingDate', ''),
      v_now
    );
  END IF;

  IF v_party_updates IS NOT NULL AND jsonb_typeof(v_party_updates) = 'object'
     AND NULLIF(v_doc->>'partyId', '') IS NOT NULL
  THEN
    UPDATE public."Party"
    SET
      "tariffCategory" = CASE WHEN NULLIF(v_party_updates->>'tariffCategory', '') IS NOT NULL THEN v_party_updates->>'tariffCategory' ELSE "tariffCategory" END,
      "houseNo" = CASE WHEN NULLIF(v_party_updates->>'houseNo', '') IS NOT NULL THEN v_party_updates->>'houseNo' ELSE "houseNo" END,
      "monthlyRent" = CASE WHEN v_party_updates ? 'monthlyRent' AND v_party_updates->'monthlyRent' IS NOT NULL AND jsonb_typeof(v_party_updates->'monthlyRent') = 'number' THEN (v_party_updates->>'monthlyRent')::numeric ELSE "monthlyRent" END
    WHERE id = v_doc->>'partyId' AND "tenantId" = v_tenant_id;
  END IF;

  -- Accounting commit (post or update)
  IF v_post_mode = 'post' AND v_was_draft THEN
    IF v_journal IS NOT NULL AND jsonb_typeof(v_journal) = 'object' THEN
      v_journal_arg := v_journal || jsonb_build_object('number', 'JV-' || v_number, 'memo', v_number);
    ELSE
      v_journal_arg := NULL;
    END IF;

    PERFORM public.write_document_effects(v_doc_id, v_tenant_id, v_number, v_type, v_moves, v_journal_arg);

    v_final_status := 'posted';
    IF v_set_fbr_pending THEN
      v_final_fbr_status := 'pending';
    END IF;

    UPDATE public."Document"
    SET
      status = 'posted',
      "fbrStatus" = CASE WHEN v_set_fbr_pending THEN 'pending' ELSE "fbrStatus" END,
      "billConfigSnapshot" = CASE WHEN v_bill_snapshot IS NOT NULL AND COALESCE("billConfigSnapshot", '') = '' THEN v_bill_snapshot ELSE "billConfigSnapshot" END,
      "updatedAt" = v_now
    WHERE id = v_doc_id AND "tenantId" = v_tenant_id;

  ELSIF v_post_mode = 'update' THEN
    IF v_cancel_approvals_reason IS NOT NULL THEN
      WITH cancelled AS (
        UPDATE public."FiscalizeApproval"
        SET status = 'cancelled',
            "decisionNote" = v_cancel_approvals_reason,
            "updatedAt" = v_now::timestamptz
        WHERE "tenantId" = v_tenant_id
          AND "documentId" = v_doc_id
          AND status IN ('pending', 'approved')
        RETURNING jsonb_build_object(
          'id', id,
          'tenantId', "tenantId",
          'documentId', "documentId",
          'assignedTo', "assignedTo",
          'requestedBy', "requestedBy"
        ) AS row_json
      )
      SELECT COALESCE(jsonb_agg(row_json), '[]'::jsonb)
      INTO v_cancelled_approvals
      FROM cancelled;
    END IF;

    IF v_journal IS NOT NULL AND jsonb_typeof(v_journal) = 'object' THEN
      v_journal_arg := v_journal || jsonb_build_object('number', 'JV-' || v_number, 'memo', v_number);
    ELSE
      v_journal_arg := NULL;
    END IF;

    PERFORM public.write_document_effects(v_doc_id, v_tenant_id, v_number, v_type, v_moves, v_journal_arg);

    v_final_status := 'posted';
    UPDATE public."Document"
    SET status = 'posted', "updatedAt" = v_now
    WHERE id = v_doc_id AND "tenantId" = v_tenant_id;
  END IF;

  -- Audit event
  IF v_audit_action IS NOT NULL THEN
    INSERT INTO public."AuditEvent" (id, "tenantId", entity, "entityId", action, payload, "createdAt")
    VALUES (gen_random_uuid()::text, v_tenant_id, 'document', v_doc_id, v_audit_action, '{}', v_now);
  END IF;

  -- Print template override (only when actually changed)
  IF v_update_print_tpl THEN
    SELECT id, value INTO v_pt_id, v_pt_val
    FROM public."AppSetting"
    WHERE "tenantId" = v_tenant_id AND key = 'invoice_doc_print_templates'
    LIMIT 1
    FOR UPDATE;

    BEGIN
      v_pt_map := CASE WHEN v_pt_val IS NOT NULL AND btrim(v_pt_val) <> '' THEN v_pt_val::jsonb ELSE '{}'::jsonb END;
      IF jsonb_typeof(v_pt_map) <> 'object' THEN v_pt_map := '{}'::jsonb; END IF;
    EXCEPTION WHEN OTHERS THEN
      v_pt_map := '{}'::jsonb;
    END;

    IF v_print_format_id IS NOT NULL THEN
      v_pt_next := jsonb_set(v_pt_map, ARRAY[v_doc_id], to_jsonb(v_print_format_id), true);
    ELSE
      v_pt_next := v_pt_map - v_doc_id;
    END IF;

    IF v_pt_next IS DISTINCT FROM v_pt_map THEN
      IF v_pt_id IS NOT NULL THEN
        UPDATE public."AppSetting" SET value = v_pt_next::text WHERE id = v_pt_id;
      ELSIF v_print_format_id IS NOT NULL THEN
        INSERT INTO public."AppSetting" (id, "tenantId", key, value)
        VALUES (gen_random_uuid()::text, v_tenant_id, 'invoice_doc_print_templates', v_pt_next::text);
      END IF;
    END IF;
  END IF;

  -- Guarded Collections link (only on first post of a feedable sales invoice; never rolls back post)
  IF v_post_mode = 'post' AND v_was_draft
     AND v_collections IS NOT NULL AND jsonb_typeof(v_collections) = 'object'
     AND COALESCE((v_collections->>'enabled')::boolean, false) = true
     AND NULLIF(v_doc->>'partyId', '') IS NOT NULL
     AND COALESCE((v_doc->>'grandTotal')::double precision, 0) > 0
  THEN
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM public."Receivable"
        WHERE "tenantId" = v_tenant_id AND "sourceDocumentId" = v_doc_id
      ) THEN
        v_col_at := v_now::timestamptz;
        v_rcv_prefix := COALESCE(NULLIF(btrim(v_collections->>'referencePrefix'), ''), 'RCV');
        v_rcv_escaped := regexp_replace(v_rcv_prefix, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g');
        v_rcv_year := to_char(v_col_at AT TIME ZONE 'UTC', 'YYYY');

        PERFORM pg_advisory_xact_lock(hashtext('rcv_num:' || v_tenant_id));

        SELECT COALESCE(MAX(
          CASE
            WHEN "referenceNo" ~ ('^' || v_rcv_escaped || '-[0-9]{4}-[0-9]+$')
            THEN substring("referenceNo" FROM '^' || v_rcv_escaped || '-[0-9]{4}-([0-9]+)$')::bigint
            ELSE 0
          END
        ), 0)
        INTO v_rcv_max
        FROM public."Receivable"
        WHERE "tenantId" = v_tenant_id AND "referenceNo" LIKE v_rcv_prefix || '-%';

        v_rcv_ref := NULL;
        FOR v_rcv_attempt IN 0..9 LOOP
          v_rcv_seq := v_rcv_max + 1 + v_rcv_attempt;
          v_rcv_padded := CASE WHEN length(v_rcv_seq::text) < 6 THEN lpad(v_rcv_seq::text, 6, '0') ELSE v_rcv_seq::text END;
          v_rcv_ref := v_rcv_prefix || '-' || v_rcv_year || '-' || v_rcv_padded;
          EXIT WHEN NOT EXISTS (
            SELECT 1 FROM public."Receivable"
            WHERE "tenantId" = v_tenant_id AND "referenceNo" = v_rcv_ref
          );
          v_rcv_ref := NULL;
        END LOOP;

        IF v_rcv_ref IS NULL THEN
          RAISE EXCEPTION 'Could not allocate unique Receivable reference';
        END IF;

        v_rcv_id := gen_random_uuid()::text;
        v_col_party_name := COALESCE(NULLIF(btrim(v_collections->>'partyName'), ''), 'Customer ' || v_number);
        v_col_desc := COALESCE(NULLIF(btrim(v_collections->>'description'), ''), 'Sale invoice ' || v_number);
        v_col_inv_date := CASE WHEN COALESCE(v_doc->>'date', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN (v_doc->>'date')::date ELSE NULL END;
        v_col_due_date := CASE WHEN COALESCE(v_collections->>'dueDate', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN (v_collections->>'dueDate')::date ELSE NULL END;
        v_col_issue_date := COALESCE(v_col_inv_date, (v_col_at AT TIME ZONE 'UTC')::date);

        INSERT INTO public."Receivable" (
          id, "tenantId", "referenceNo", "partyType", "partyId", "partyName",
          "contactName", "contactEmail", "contactPhone", description, "projectRef",
          "workDate", "invoiceDate", "taxId", "dueDate", currency,
          "amountTotal", "amountPaid", "taxRate", "taxAmount", status, "boardPosition",
          "createdBy", source, notes, tags, "sourceDocumentId", "sourceDocumentNo",
          cadence, "createdAt", "updatedAt"
        ) VALUES (
          v_rcv_id, v_tenant_id, v_rcv_ref, 'company', v_doc->>'partyId', v_col_party_name,
          COALESCE(v_collections->>'contactName', ''),
          COALESCE(v_collections->>'contactEmail', ''),
          COALESCE(v_collections->>'contactPhone', ''),
          v_col_desc, '',
          NULL, v_col_inv_date, COALESCE(v_collections->>'taxId', ''), v_col_due_date, 'PKR',
          COALESCE((v_doc->>'grandTotal')::numeric, 0), 0, 0, COALESCE((v_doc->>'taxAmount')::numeric, 0),
          'pending', 0,
          NULL, 'sales', '', '', v_doc_id, v_number,
          'once', v_col_at, v_col_at
        );

        INSERT INTO public."ReceivableStatusHistory" (
          id, "tenantId", "receivableId", "fromStatus", "toStatus",
          "changedBy", "changedByName", "changedAt", reason, via
        ) VALUES (
          gen_random_uuid()::text, v_tenant_id, v_rcv_id, '', 'pending',
          NULL, 'Sales invoice', v_col_at, 'Linked from sales invoice ' || v_number, 'system'
        );

        v_col_linked := true;

        -- Nested sub-block: if creating CollectionInvoice fails, Receivable remains 'pending'
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM public."CollectionInvoice"
            WHERE "tenantId" = v_tenant_id AND "invoiceNo" = v_number
          ) THEN
            v_col_tpl_id := COALESCE(NULLIF(v_collections->>'templateTitleKey', ''), 'standard');
            v_col_tpl_type := COALESCE(NULLIF(v_collections->>'templateType', ''), 'standard');
            v_col_inv_id := gen_random_uuid()::text;

            INSERT INTO public."CollectionInvoice" (
              id, "tenantId", "invoiceNo", "receivableId", "partyId",
              "templateId", type, "partyName", "issueDate", "dueDate",
              currency, subtotal, tax, total, status, version,
              "createdBy", "createdAt", "updatedAt"
            ) VALUES (
              v_col_inv_id, v_tenant_id, v_number, v_rcv_id, v_doc->>'partyId',
              v_col_tpl_id, v_col_tpl_type, v_col_party_name, v_col_issue_date, v_col_due_date,
              'PKR',
              COALESCE((v_doc->>'subtotal')::numeric, 0),
              COALESCE((v_doc->>'taxAmount')::numeric, 0),
              COALESCE((v_doc->>'grandTotal')::numeric, 0),
              'final', 1,
              NULL, v_col_at, v_col_at
            );

            INSERT INTO public."CollectionInvoiceLine" (
              id, "invoiceId", "receivableId", description, qty, rate, amount
            )
            SELECT
              gen_random_uuid()::text,
              v_col_inv_id,
              v_rcv_id,
              COALESCE(NULLIF(btrim(l->>'description'), ''), v_number),
              COALESCE((l->>'qty')::numeric, 0),
              COALESCE((l->>'rate')::numeric, 0),
              COALESCE((l->>'amount')::numeric, COALESCE((l->>'qty')::numeric, 0) * COALESCE((l->>'rate')::numeric, 0))
            FROM jsonb_array_elements(v_lines) AS l;

            UPDATE public."Receivable"
            SET status = 'invoiced', "updatedAt" = v_col_at
            WHERE id = v_rcv_id AND "tenantId" = v_tenant_id;

            INSERT INTO public."ReceivableStatusHistory" (
              id, "tenantId", "receivableId", "fromStatus", "toStatus",
              "changedBy", "changedByName", "changedAt", reason, via
            ) VALUES (
              gen_random_uuid()::text, v_tenant_id, v_rcv_id, 'pending', 'invoiced',
              NULL, 'Sales invoice', v_col_at, 'Invoice ' || v_number || ' created from sale', 'system'
            );
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_col_error := SQLERRM;
        END;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_col_error := SQLERRM;
    END;
  END IF;

  RETURN jsonb_build_object(
    'id', v_doc_id,
    'number', v_number,
    'status', v_final_status,
    'fbrStatus', v_final_fbr_status,
    'collectionsLinked', v_col_linked,
    'collectionsError', v_col_error,
    'cancelledApprovals', v_cancelled_approvals,
    'previousLineIds', v_old_line_ids,
    'previousMeterIds', v_old_meter_ids
  );
END;
$$;

-- 8. Single-RTT FBR submission outcome writer ------------------------------------------------
CREATE OR REPLACE FUNCTION public.commit_fbr_submission_result(
  p_args jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_doc_id text := p_args->>'documentId';
  v_tenant_id text := p_args->>'tenantId';
  v_logs jsonb := COALESCE(p_args->'logs', '[]'::jsonb);
  v_patch jsonb := p_args->'docPatch';
  v_approval_id text := NULLIF(btrim(COALESCE(p_args->>'consumeApprovalId', '')), '');
  v_now text := COALESCE(NULLIF(p_args->>'now', ''), to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  v_log jsonb;
  v_consumed_approval jsonb := NULL;
BEGIN
  FOR v_log IN SELECT value FROM jsonb_array_elements(v_logs)
  LOOP
    INSERT INTO public."FbrSubmissionLog" (
      id, "invoiceId", "requestPayload", "responsePayload", "httpStatus", "attemptNumber", "submittedAt"
    ) VALUES (
      gen_random_uuid()::text,
      v_doc_id,
      COALESCE(v_log->>'requestPayload', ''),
      COALESCE(v_log->>'responsePayload', ''),
      COALESCE((v_log->>'httpStatus')::integer, 0),
      COALESCE((v_log->>'attemptNumber')::integer, 1),
      COALESCE(NULLIF(v_log->>'submittedAt', ''), v_now)
    );
  END LOOP;

  IF v_patch IS NOT NULL AND jsonb_typeof(v_patch) = 'object' THEN
    UPDATE public."Document"
    SET
      status = COALESCE(NULLIF(v_patch->>'status', ''), status),
      "fbrStatus" = COALESCE(NULLIF(v_patch->>'fbrStatus', ''), "fbrStatus"),
      "fbrIrn" = CASE WHEN v_patch ? 'fbrIrn' THEN v_patch->>'fbrIrn' ELSE "fbrIrn" END,
      "fbrInvoiceNumber" = CASE WHEN v_patch ? 'fbrInvoiceNumber' THEN v_patch->>'fbrInvoiceNumber' ELSE "fbrInvoiceNumber" END,
      "fbrQrPayload" = CASE WHEN v_patch ? 'fbrQrPayload' THEN v_patch->>'fbrQrPayload' ELSE "fbrQrPayload" END,
      "fbrEnvironment" = CASE WHEN v_patch ? 'fbrEnvironment' THEN v_patch->>'fbrEnvironment' ELSE "fbrEnvironment" END,
      "scenarioId" = CASE WHEN v_patch ? 'scenarioId' THEN v_patch->>'scenarioId' ELSE "scenarioId" END,
      "updatedAt" = v_now
    WHERE id = v_doc_id AND "tenantId" = v_tenant_id;
  END IF;

  IF v_approval_id IS NOT NULL THEN
    UPDATE public."FiscalizeApproval"
    SET
      status = CASE WHEN status = 'approved' THEN 'used' ELSE 'cancelled' END,
      "decisionNote" = CASE WHEN status = 'pending' THEN 'Invoice sent directly to FBR by a reviewer.' ELSE "decisionNote" END,
      "updatedAt" = v_now::timestamptz
    WHERE id = v_approval_id
      AND "tenantId" = v_tenant_id
      AND status IN ('pending', 'approved')
    RETURNING jsonb_build_object(
      'id', id,
      'tenantId', "tenantId",
      'documentId', "documentId",
      'assignedTo', "assignedTo",
      'requestedBy', "requestedBy"
    )
    INTO v_consumed_approval;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'consumedApproval', v_consumed_approval
  );
END;
$$;

-- 9. Single-RTT document detail loader for /docs/[type]/[id] ---------------------------------
CREATE OR REPLACE FUNCTION public.load_opened_document_bundle(
  p_args jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_tenant_id text := p_args->>'tenantId';
  v_type text := p_args->>'type';
  v_ref text := p_args->>'ref';
  v_fiscalize boolean := COALESCE((p_args->>'fiscalize')::boolean, false);
  v_user_id text := NULLIF(btrim(COALESCE(p_args->>'userId', '')), '');
  v_load_approval boolean := COALESCE((p_args->>'loadApproval')::boolean, false);
  v_is_uuid boolean := (v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');

  v_doc jsonb := NULL;
  v_doc_id text;
  v_party_id text;
  v_location_id text;
  v_source_id text;
  v_template_id text;
  v_lines jsonb := '[]'::jsonb;
  v_fbr_logs jsonb := '[]'::jsonb;
  v_party jsonb := NULL;
  v_location jsonb := NULL;
  v_print_template jsonb := NULL;
  v_pt_map_raw text := NULL;
  v_pt_default_raw text := NULL;
  v_pt_chosen_id text := NULL;
  v_meter jsonb := NULL;
  v_chain_source jsonb := NULL;
  v_chain_children jsonb := '[]'::jsonb;
  v_emails jsonb := '[]'::jsonb;
  v_approval jsonb := NULL;
BEGIN
  IF v_is_uuid THEN
    SELECT to_jsonb(d.*) INTO v_doc
    FROM public."Document" d
    WHERE d.id = v_ref AND d."tenantId" = v_tenant_id AND d.type = v_type
    LIMIT 1;
  END IF;

  IF v_doc IS NULL THEN
    SELECT to_jsonb(d.*) INTO v_doc
    FROM public."Document" d
    WHERE d."tenantId" = v_tenant_id AND d.type = v_type AND d.number = v_ref
    LIMIT 1;
  END IF;

  IF v_doc IS NULL AND NOT v_is_uuid THEN
    SELECT to_jsonb(d.*) INTO v_doc
    FROM public."Document" d
    WHERE d.id = v_ref AND d."tenantId" = v_tenant_id AND d.type = v_type
    LIMIT 1;
  END IF;

  IF v_doc IS NULL THEN
    RETURN NULL;
  END IF;

  v_doc_id := v_doc->>'id';
  v_party_id := NULLIF(v_doc->>'partyId', '');
  v_location_id := NULLIF(v_doc->>'locationId', '');
  v_source_id := NULLIF(v_doc->>'sourceId', '');
  v_template_id := COALESCE(NULLIF(v_doc->>'invoiceTemplateId', ''), 'inv_fbr_tax_standard');

  SELECT COALESCE(jsonb_agg(to_jsonb(l.*)), '[]'::jsonb)
  INTO v_lines
  FROM public."DocumentLine" l
  WHERE l."documentId" = v_doc_id;

  IF v_fiscalize THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(f.*) ORDER BY f."submittedAt" DESC), '[]'::jsonb)
    INTO v_fbr_logs
    FROM public."FbrSubmissionLog" f
    WHERE f."invoiceId" = v_doc_id;

    SELECT value INTO v_pt_map_raw
    FROM public."AppSetting"
    WHERE "tenantId" = v_tenant_id AND key = 'invoice_doc_print_templates'
    LIMIT 1;

    BEGIN
      IF v_pt_map_raw IS NOT NULL AND btrim(v_pt_map_raw) <> '' THEN
        v_pt_chosen_id := NULLIF(btrim(COALESCE((v_pt_map_raw::jsonb)->>v_doc_id, '')), '');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_pt_chosen_id := NULL;
    END;

    IF v_pt_chosen_id IS NULL THEN
      SELECT value INTO v_pt_default_raw
      FROM public."AppSetting"
      WHERE "tenantId" = v_tenant_id AND key = 'invoice_default_print_template_id'
      LIMIT 1;
      v_pt_chosen_id := NULLIF(btrim(COALESCE(v_pt_default_raw, '')), '');
    END IF;

    IF v_pt_chosen_id IS NOT NULL THEN
      SELECT jsonb_build_object('id', pf.id, 'name', pf.name)
      INTO v_print_template
      FROM public."PrintFormat" pf
      WHERE pf.id = v_pt_chosen_id AND pf."tenantId" = v_tenant_id
      LIMIT 1;
    END IF;
  END IF;

  IF v_party_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', p.id, 'name', p.name, 'nameUr', p."nameUr", 'kind', p.kind,
      'ntn', p.ntn, 'strn', p.strn, 'phone', p.phone, 'address', p.address,
      'registrationType', p."registrationType", 'cnic', p.cnic, 'province', p.province,
      'tariffCategory', p."tariffCategory", 'houseNo', p."houseNo", 'monthlyRent', p."monthlyRent"
    )
    INTO v_party
    FROM public."Party" p
    WHERE p.id = v_party_id AND p."tenantId" = v_tenant_id
    LIMIT 1;
  END IF;

  IF v_location_id IS NOT NULL THEN
    SELECT jsonb_build_object('id', loc.id, 'name', loc.name)
    INTO v_location
    FROM public."Location" loc
    WHERE loc.id = v_location_id AND loc."tenantId" = v_tenant_id
    LIMIT 1;
  END IF;

  IF v_template_id <> 'inv_fbr_tax_standard' THEN
    SELECT to_jsonb(mr.*)
    INTO v_meter
    FROM public."DocumentMeterReading" mr
    WHERE mr."documentId" = v_doc_id
    LIMIT 1;
  END IF;

  -- Document chain (source + children)
  IF v_source_id IS NOT NULL THEN
    SELECT jsonb_build_object('id', d.id, 'type', d.type, 'number', d.number, 'cancelled', COALESCE(d.cancelled, false))
    INTO v_chain_source
    FROM public."Document" d
    WHERE d.id = v_source_id AND d."tenantId" = v_tenant_id
    LIMIT 1;
  END IF;

  SELECT COALESCE(
    jsonb_agg(jsonb_build_object('id', d.id, 'type', d.type, 'number', d.number, 'cancelled', COALESCE(d.cancelled, false))),
    '[]'::jsonb
  )
  INTO v_chain_children
  FROM public."Document" d
  WHERE d."tenantId" = v_tenant_id AND d."sourceId" = v_doc_id;

  -- Email thread (latest 50 messages for this document)
  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_emails
  FROM (
    SELECT
      m."createdAt" AS created_at,
      jsonb_build_object(
        'id', m.id,
        'direction', m.direction,
        'status', m.status,
        'subject', m.subject,
        'fromEmail', m."fromEmail",
        'toEmails', COALESCE(to_jsonb(m."toEmails"), '[]'::jsonb),
        'purpose', m.purpose,
        'createdAt', m."createdAt",
        'sentAt', m."sentAt",
        'errorCode', m."errorCode"
      ) AS row_json
    FROM public."EmailMessage" m
    WHERE m."tenantId" = v_tenant_id
      AND m."domainType" = v_type
      AND m."domainId" = v_doc_id
    ORDER BY m."createdAt" DESC
    LIMIT 50
  ) sub;

  -- Latest fiscalize approval relevant to current user (when requested)
  IF v_load_approval AND v_user_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', fa.id,
      'status', fa.status,
      'requestedBy', fa."requestedBy",
      'assignedTo', fa."assignedTo",
      'note', fa.note,
      'decisionNote', fa."decisionNote",
      'createdAt', fa."createdAt",
      'decidedAt', fa."decidedAt",
      'requesterName', COALESCE(req.name, 'A team member')
    )
    INTO v_approval
    FROM public."FiscalizeApproval" fa
    LEFT JOIN public."AppUser" req ON req.id = fa."requestedBy"
    WHERE fa."tenantId" = v_tenant_id
      AND fa."documentId" = v_doc_id
      AND (
        fa."requestedBy" = v_user_id
        OR (fa."assignedTo" = v_user_id AND fa.status IN ('pending', 'approved'))
      )
    ORDER BY fa."createdAt" DESC
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'doc', v_doc,
    'lines', v_lines,
    'fbrLogs', v_fbr_logs,
    'party', v_party,
    'location', v_location,
    'printTemplate', v_print_template,
    'meterReading', v_meter,
    'chain', jsonb_build_object('source', v_chain_source, 'children', v_chain_children),
    'emailThread', v_emails,
    'approval', v_approval
  );
END;
$$;

-- Permissions: service_role only -------------------------------------------------------------
REVOKE ALL ON FUNCTION public.insert_document_bundle(jsonb, jsonb, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.allocate_next_document_number(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.load_save_document_context(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.commit_save_document_bundle(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.commit_fbr_submission_result(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.load_opened_document_bundle(jsonb) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.insert_document_bundle(jsonb, jsonb, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.allocate_next_document_number(text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.load_save_document_context(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.commit_save_document_bundle(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.commit_fbr_submission_result(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.load_opened_document_bundle(jsonb) TO service_role;
