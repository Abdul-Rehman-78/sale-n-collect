-- Follow-up to 20261203150000_fast_document_posting.sql:
-- 1. commit_save_document_bundle deletes replaced DocumentLine / DocumentMeterReading rows in the same transaction.
-- 2. It also rejects pending, cancelled and non-draft targets itself, not only in application code.
-- 3. allocate_next_document_number ignores suffixes over 15 digits so a huge custom number cannot overflow bigint.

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
      WHEN number ~ ('^' || v_escaped || '-[0-9]{1,15}$')
      THEN substring(number FROM '^' || v_escaped || '-([0-9]{1,15})$')::bigint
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
    IF v_post_mode <> 'cancel' THEN
      IF v_existing_fbr_status = 'pending' THEN
        RAISE EXCEPTION 'document_pending';
      END IF;
      IF v_existing_cancelled THEN
        RAISE EXCEPTION 'document_cancelled';
      END IF;
      IF v_post_mode = 'draft' AND v_existing_status IS DISTINCT FROM 'draft' THEN
        RAISE EXCEPTION 'document_not_draft';
      END IF;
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

    DELETE FROM public."DocumentLine"
    WHERE "documentId" = v_doc_id
      AND id IN (SELECT jsonb_array_elements_text(v_old_line_ids));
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

    IF NOT v_is_new AND jsonb_array_length(v_old_meter_ids) > 0 THEN
      DELETE FROM public."DocumentMeterReading"
      WHERE id::text IN (SELECT jsonb_array_elements_text(v_old_meter_ids));
    END IF;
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

REVOKE ALL ON FUNCTION public.allocate_next_document_number(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.commit_save_document_bundle(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_next_document_number(text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.commit_save_document_bundle(jsonb) TO service_role;
