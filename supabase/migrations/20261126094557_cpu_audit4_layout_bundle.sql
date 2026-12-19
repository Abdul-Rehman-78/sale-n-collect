-- CPU audit #4 (2026-11-26): fewer round trips on the hot ERP layout path and the notification bell.
--
-- 1. get_erp_layout_bundle: tenant settings, the user's sidebar settings, the WhatsApp connection row, the
--    approvals badge count and (for admins) the storage inputs in one call. The app falls back to the
--    individual reads while this function is missing.
-- 2. get_session_unread_count: validates the session user (active + session version) and counts unread
--    notifications in one call, without loading the whole AppUser row. Returns -1 when the session is invalid.
--
-- Both are service-role only, like the other RPCs in this schema.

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
    'storage', CASE WHEN p_include_storage THEN public.get_company_storage_inputs(p_tenant) ELSE NULL END
  );
$$;

REVOKE ALL ON FUNCTION public.get_erp_layout_bundle(text, text, text[], text[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_erp_layout_bundle(text, text, text[], text[], boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.get_session_unread_count(p_user text, p_session_version integer)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public."AppUser"
      WHERE "id" = p_user AND "active" = true AND COALESCE("sessionVersion", 0) = p_session_version
    )
    THEN (SELECT count(*) FROM public."Notification" WHERE "userId" = p_user AND "readAt" IS NULL)::int
    ELSE -1
  END;
$$;

REVOKE ALL ON FUNCTION public.get_session_unread_count(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_session_unread_count(text, integer) TO service_role;
