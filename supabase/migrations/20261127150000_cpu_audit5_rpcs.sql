-- CPU audit #5 (2026-11-27): fewer database round trips on three hot paths. All functions are additive and
-- service-role only; the app falls back to its previous reads while a function is missing.
--
-- 1. get_erp_layout_bundle gains an `unread` key (the signed-in user's unread notification count), so the bell
--    does not call the server when the page loads.
-- 2. apply_whatsapp_webhook_status does the five delivery-status writes of one WhatsApp webhook status
--    (inbox receipt, receipt pricing, usage event, billing message) in one call.
-- 3. get_receivable_list_details returns the invoices, invoice lines, dispatch log, payments and status history
--    of a list of receivables in one call (the list used to read each table in chunks of 150 ids).

CREATE OR REPLACE FUNCTION public.get_erp_layout_bundle(
  p_tenant text,
  p_user text,
  p_setting_keys text[],
  p_account_keys text[],
  p_include_storage boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'settings', COALESCE((
      SELECT jsonb_object_agg(s."key", s."value")
      FROM public."AppSetting" s
      WHERE s."tenantId" = p_tenant AND s."key" = ANY (p_setting_keys)
    ), '{}'::jsonb),
    'account', COALESCE((
      SELECT jsonb_object_agg(a."key", a."value")
      FROM (
        SELECT DISTINCT ON ("key") "key", "value"
        FROM public."AppSetting"
        WHERE "key" = ANY (p_account_keys)
        ORDER BY "key", "id"
      ) a
    ), '{}'::jsonb),
    'whatsapp', (
      SELECT to_jsonb(w)
      FROM (
        SELECT "tenantId", "managementMode", "accountSource", "wabaId", "phoneNumberId", "displayPhoneNumber",
               "accessTokenEncrypted", "keyVersion", "credentialFingerprint", "health", "failureCode",
               "failureMessage", "lastVerifiedAt", "connectedByUserId", "updatedBy", "createdAt", "updatedAt"
        FROM public."CompanyWhatsAppConnection"
        WHERE "tenantId" = p_tenant
        LIMIT 1
      ) w
    ),
    'approvals', public.count_pending_fiscalize_approvals(p_tenant, p_user),
    'storage', CASE WHEN p_include_storage THEN public.get_company_storage_inputs(p_tenant) ELSE NULL END,
    'unread', (SELECT count(*) FROM public."Notification" WHERE "userId" = p_user AND "readAt" IS NULL)::int
  );
$$;

REVOKE ALL ON FUNCTION public.get_erp_layout_bundle(text, text, text[], text[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_erp_layout_bundle(text, text, text[], text[], boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.apply_whatsapp_webhook_status(
  p_tenant text,
  p_phone text,
  p_wamid text,
  p_status text,
  p_pricing jsonb DEFAULT NULL,
  p_error text DEFAULT NULL,
  p_at timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id text := btrim(COALESCE(p_wamid, ''));
  v_has_b boolean := COALESCE(p_pricing ? 'billable', false);
  v_has_c boolean := COALESCE(p_pricing ? 'category', false);
  v_has_m boolean := COALESCE(p_pricing ? 'model', false);
  v_b boolean := CASE WHEN v_has_b THEN (p_pricing ->> 'billable')::boolean END;
  v_c text := CASE WHEN v_has_c THEN p_pricing ->> 'category' END;
  v_m text := CASE WHEN v_has_m THEN p_pricing ->> 'model' END;
  v_matches integer;
  v_msg public."WhatsAppBillingMessage"%ROWTYPE;
  v_current integer;
  v_next integer;
BEGIN
  IF v_id = '' OR p_status NOT IN ('sent', 'delivered', 'read', 'failed') THEN
    RETURN jsonb_build_object('billingMatches', -1);
  END IF;

  PERFORM public.receipt_whatsapp_inbox(p_tenant, p_phone, p_wamid, p_status);

  IF v_has_b OR v_has_c OR v_has_m THEN
    UPDATE public."WhatsAppInboxReceipt"
    SET "pricingBillable" = CASE WHEN v_has_b THEN v_b ELSE "pricingBillable" END,
        "pricingCategory" = CASE WHEN v_has_c THEN v_c ELSE "pricingCategory" END,
        "pricingModel" = CASE WHEN v_has_m THEN v_m ELSE "pricingModel" END
    WHERE "tenantId" = p_tenant AND "phoneNumberId" = p_phone AND "providerMessageId" = v_id;
  END IF;

  UPDATE public."WhatsAppApiUsageEvent"
  SET "status" = p_status,
      "pricingBillable" = CASE WHEN v_has_b THEN v_b ELSE "pricingBillable" END,
      "pricingCategory" = CASE WHEN v_has_c THEN v_c ELSE "pricingCategory" END,
      "pricingModel" = CASE WHEN v_has_m THEN v_m ELSE "pricingModel" END
  WHERE "providerMessageId" = v_id AND "tenantId" = p_tenant;

  SELECT count(*) INTO v_matches
  FROM public."WhatsAppBillingMessage"
  WHERE "providerMessageId" = v_id AND "tenantId" = p_tenant;

  IF v_matches <> 1 THEN
    RETURN jsonb_build_object('billingMatches', v_matches);
  END IF;

  SELECT * INTO v_msg
  FROM public."WhatsAppBillingMessage"
  WHERE "providerMessageId" = v_id AND "tenantId" = p_tenant
  FOR UPDATE;

  v_current := CASE v_msg."status" WHEN 'failed' THEN 1 WHEN 'queued' THEN 2 WHEN 'sent' THEN 3 WHEN 'delivered' THEN 4 WHEN 'read' THEN 5 ELSE 0 END;
  v_next := CASE p_status WHEN 'failed' THEN 1 WHEN 'sent' THEN 3 WHEN 'delivered' THEN 4 WHEN 'read' THEN 5 ELSE 0 END;
  IF p_status <> 'failed' AND v_next < v_current THEN
    RETURN jsonb_build_object('billingMatches', 1, 'billingApplied', false);
  END IF;
  IF p_status = 'failed' AND v_current >= 4 THEN
    RETURN jsonb_build_object('billingMatches', 1, 'billingApplied', false);
  END IF;

  UPDATE public."WhatsAppBillingMessage"
  SET "status" = p_status,
      "error" = CASE WHEN p_status = 'failed' THEN COALESCE(NULLIF(p_error, ''), 'Delivery failed.') ELSE '' END,
      "sentAt" = COALESCE("sentAt", CASE WHEN p_status IN ('sent', 'delivered', 'read') THEN p_at END),
      "deliveredAt" = CASE WHEN p_status IN ('delivered', 'read') THEN COALESCE("deliveredAt", p_at) ELSE "deliveredAt" END,
      "readAt" = CASE WHEN p_status = 'read' THEN p_at ELSE "readAt" END,
      "pricingBillable" = CASE WHEN v_has_b THEN v_b ELSE "pricingBillable" END,
      "pricingCategory" = CASE WHEN v_has_c THEN v_c ELSE "pricingCategory" END,
      "pricingModel" = CASE WHEN v_has_m THEN v_m ELSE "pricingModel" END
  WHERE "id" = v_msg."id";

  RETURN jsonb_build_object('billingMatches', 1, 'billingApplied', true);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_whatsapp_webhook_status(text, text, text, text, jsonb, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_whatsapp_webhook_status(text, text, text, text, jsonb, text, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.get_receivable_list_details(
  p_tenant text,
  p_ids text[],
  p_include_dispatches boolean DEFAULT true,
  p_include_payments_history boolean DEFAULT true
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
    SELECT DISTINCT ON (i."id")
      i."id", i."receivableId", i."invoiceNo", i."total", i."status", i."createdAt", i."issueDate", i."mergedIntoId"
    FROM public."CollectionInvoice" i
    WHERE i."tenantId" = p_tenant
      AND (i."receivableId" = ANY (p_ids) OR i."id" IN (SELECT "invoiceId" FROM lines))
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
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
$$;

REVOKE ALL ON FUNCTION public.get_receivable_list_details(text, text[], boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_receivable_list_details(text, text[], boolean, boolean) TO service_role;
