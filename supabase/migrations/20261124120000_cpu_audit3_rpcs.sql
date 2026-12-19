-- CPU audit #3 (2026-11-23): fewer round trips on the hot ERP layout path.
--
-- 1. get_company_storage_inputs: the three reads behind the admin storage banner
--    (CompanyStorageUsage, active CompanyPlan + Plan, CompanyLimitOverride) in one call.
--    The app falls back to the three reads while this function is missing.
-- 2. count_pending_fiscalize_approvals: the two sidebar badge counts in one call.
--    The app falls back to the two counts while this function is missing.
--
-- Both are service-role only, like the other RPCs in this schema.

CREATE OR REPLACE FUNCTION public.get_company_storage_inputs(p_tenant text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'usage', (
      SELECT to_jsonb(u) - 'id'
      FROM (
        SELECT "tenantId", "fileBytes", "dbBytes", "cacheBytes", "totalBytes", "fileCount", "dbRowCount",
               "breakdown", "computedAt", "updatedAt"
        FROM public."CompanyStorageUsage"
        WHERE "tenantId" = p_tenant
        LIMIT 1
      ) u
    ),
    'plan', (
      SELECT jsonb_build_object('name', p."name", 'storageLimitMb', p."storageLimitMb", 'active', p."active")
      FROM public."CompanyPlan" cp
      JOIN public."Plan" p ON p."id" = cp."planId"
      WHERE cp."tenantId" = p_tenant AND cp."active" = true
      LIMIT 1
    ),
    'override', (
      SELECT jsonb_build_object(
        'storageLimitMode', o."storageLimitMode",
        'storageLimitMb', o."storageLimitMb",
        'storageEnforcement', o."storageEnforcement"
      )
      FROM public."CompanyLimitOverride" o
      WHERE o."tenantId" = p_tenant
      LIMIT 1
    )
  );
$$;

REVOKE ALL ON FUNCTION public.get_company_storage_inputs(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_company_storage_inputs(text) TO service_role;

CREATE OR REPLACE FUNCTION public.count_pending_fiscalize_approvals(p_tenant text, p_user text)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT count(*) FROM public."FiscalizeApproval"
      WHERE "tenantId" = p_tenant AND "assignedTo" = p_user AND "status" = 'pending')::int
    +
    (SELECT count(*) FROM public."Notification"
      WHERE "tenantId" = p_tenant AND "userId" = p_user AND "readAt" IS NULL
        AND "kind" IN ('fiscalize_approved', 'fiscalize_rejected'))::int;
$$;

REVOKE ALL ON FUNCTION public.count_pending_fiscalize_approvals(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.count_pending_fiscalize_approvals(text, text) TO service_role;
