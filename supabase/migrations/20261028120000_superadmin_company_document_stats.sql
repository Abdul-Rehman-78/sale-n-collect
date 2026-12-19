-- Superadmin company list and FBR phase. One grouped read instead of downloading
-- every Document row (notes, QR payload, and the rest) into the app server.
-- Totals match summarizeCompanyDocuments in src/lib/superadmin/company-document-stats.ts
-- and the sale / purchase rules in src/lib/analytics/cohorts.ts.

CREATE OR REPLACE FUNCTION public.superadmin_company_document_stats(p_tenant_id text DEFAULT NULL)
RETURNS TABLE (
  tenant_id text,
  document_count bigint,
  fiscalized_count bigint,
  sales_total double precision,
  purchase_total double precision,
  first_activity text,
  last_activity text,
  fiscalized_scenario_ids text[]
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    d."tenantId" AS tenant_id,
    count(*)::bigint AS document_count,
    count(*) FILTER (WHERE d."fbrStatus" = 'fiscalized')::bigint AS fiscalized_count,
    COALESCE(sum(
      CASE
        WHEN COALESCE(d.cancelled, false) = false
         AND d.status = 'posted'
         AND d.type IN ('sale_invoice', 'sale_invoice_nontax', 'sale_return')
        THEN CASE
          WHEN d.type = 'sale_return' THEN -abs(COALESCE(d."grandTotal", 0))
          ELSE COALESCE(d."grandTotal", 0)
        END
        ELSE 0
      END
    ), 0)::double precision AS sales_total,
    COALESCE(sum(
      CASE
        WHEN COALESCE(d.cancelled, false) = false
         AND d.status = 'posted'
         AND d.type IN ('purchase_invoice', 'purchase_invoice_nontax', 'import_purchase')
        THEN COALESCE(d."grandTotal", 0)
        WHEN COALESCE(d.cancelled, false) = false
         AND d.status = 'posted'
         AND d.type IN ('purchase_return', 'purchase_return_nontax')
        THEN -abs(COALESCE(d."grandTotal", 0))
        ELSE 0
      END
    ), 0)::double precision AS purchase_total,
    min(d."createdAt") AS first_activity,
    max(d."createdAt") AS last_activity,
    COALESCE(
      array_agg(DISTINCT d."scenarioId") FILTER (
        WHERE d.type = 'sale_invoice'
          AND d."fbrStatus" = 'fiscalized'
          AND COALESCE(d."scenarioId", '') <> ''
      ),
      ARRAY[]::text[]
    ) AS fiscalized_scenario_ids
  FROM public."Document" d
  WHERE p_tenant_id IS NULL OR btrim(p_tenant_id) = '' OR d."tenantId" = p_tenant_id
  GROUP BY d."tenantId";
$$;

CREATE OR REPLACE FUNCTION public.superadmin_company_fbr_flags(p_tenant_id text DEFAULT NULL)
RETURNS TABLE (
  tenant_id text,
  environment text,
  use_simulator boolean,
  business_activity text,
  business_sector text,
  assigned_scenarios text,
  statl_check_enabled boolean,
  ref_data_synced_at text,
  updated_at text,
  sandbox_token_saved boolean,
  production_token_saved boolean
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    f."tenantId" AS tenant_id,
    f.environment,
    f."useSimulator" AS use_simulator,
    f."businessActivity" AS business_activity,
    f."businessSector" AS business_sector,
    f."assignedScenarios" AS assigned_scenarios,
    f."statlCheckEnabled" AS statl_check_enabled,
    f."refDataSyncedAt" AS ref_data_synced_at,
    f."updatedAt" AS updated_at,
    (nullif(btrim(COALESCE(f."sandboxToken", '')), '') IS NOT NULL) AS sandbox_token_saved,
    (nullif(btrim(COALESCE(f."productionToken", '')), '') IS NOT NULL) AS production_token_saved
  FROM public."FbrConfig" f
  WHERE p_tenant_id IS NULL OR btrim(p_tenant_id) = '' OR f."tenantId" = p_tenant_id;
$$;

REVOKE ALL ON FUNCTION public.superadmin_company_document_stats(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.superadmin_company_fbr_flags(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.superadmin_company_document_stats(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.superadmin_company_fbr_flags(text) TO service_role;
