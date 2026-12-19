-- Superadmin company list: sales totals use the amount a bill asks for (totalPayable, incl. income
-- tax) for bill templates, matching documentPayableAmount in
-- src/lib/invoice-templates/utility-bill/payable-total.ts. Every other document keeps grandTotal.
-- Purchase totals are unchanged. Only the sales_total expression differs from 20261028120000.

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
          WHEN d.type = 'sale_return' THEN -abs(
            CASE
              WHEN d."invoiceTemplateId" IN ('inv_fbr_utility_bill', 'inv_fbr_rental_bill', 'inv_fbr_backup_generation_bill')
               AND COALESCE(d."totalPayable", 0) > 0 THEN d."totalPayable"
              ELSE COALESCE(d."grandTotal", 0)
            END
          )
          ELSE
            CASE
              WHEN d."invoiceTemplateId" IN ('inv_fbr_utility_bill', 'inv_fbr_rental_bill', 'inv_fbr_backup_generation_bill')
               AND COALESCE(d."totalPayable", 0) > 0 THEN d."totalPayable"
              ELSE COALESCE(d."grandTotal", 0)
            END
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

REVOKE ALL ON FUNCTION public.superadmin_company_document_stats(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.superadmin_company_document_stats(text) TO service_role;
