-- Company financial-year changes are serialized and atomic. The server derives
-- the tenant from its signed session; public API clients cannot call these RPCs.
CREATE OR REPLACE FUNCTION public.save_company_financial_year(
  p_tenant_id text, p_id text, p_name text, p_start_date text, p_end_date text,
  p_make_current boolean DEFAULT false
) RETURNS public."FinancialYear"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  saved public."FinancialYear";
  target_id text := COALESCE(NULLIF(p_id, ''), gen_random_uuid()::text);
BEGIN
  IF p_tenant_id IS NULL OR btrim(p_tenant_id) IN ('', 'platform') THEN
    RAISE EXCEPTION 'Select a company before managing financial years.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('company-financial-year:' || p_tenant_id, 0));
  IF p_name IS NULL OR btrim(p_name) = '' THEN RAISE EXCEPTION 'Enter a financial-year name.'; END IF;
  IF p_start_date IS NULL OR p_end_date IS NULL
     OR p_start_date !~ '^\d{4}-\d{2}-\d{2}$' OR p_end_date !~ '^\d{4}-\d{2}-\d{2}$'
     OR to_char(p_start_date::date, 'YYYY-MM-DD') <> p_start_date
     OR to_char(p_end_date::date, 'YYYY-MM-DD') <> p_end_date
     OR p_start_date::date >= p_end_date::date THEN
    RAISE EXCEPTION 'Enter valid dates with the end after the start.';
  END IF;
  IF NULLIF(p_id, '') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."FinancialYear" WHERE id = target_id AND "tenantId" = p_tenant_id
  ) THEN RAISE EXCEPTION 'Financial year not found in this company.'; END IF;
  IF EXISTS (
    SELECT 1 FROM public."FinancialYear" WHERE "tenantId" = p_tenant_id AND id <> target_id
      AND "startDate" = p_start_date AND "endDate" = p_end_date
  ) THEN RAISE EXCEPTION 'A financial year with these dates already exists.'; END IF;
  IF p_make_current THEN
    UPDATE public."FinancialYear" SET "isCurrent" = false WHERE "tenantId" = p_tenant_id AND "isCurrent";
  END IF;
  IF NULLIF(p_id, '') IS NULL THEN
    INSERT INTO public."FinancialYear" (id, "tenantId", name, "startDate", "endDate", "isCurrent")
      VALUES (target_id, p_tenant_id, btrim(p_name), p_start_date, p_end_date, COALESCE(p_make_current, false)) RETURNING * INTO saved;
  ELSE
    UPDATE public."FinancialYear" SET name = btrim(p_name), "startDate" = p_start_date, "endDate" = p_end_date,
      "isCurrent" = CASE WHEN p_make_current THEN true ELSE "isCurrent" END
      WHERE id = target_id AND "tenantId" = p_tenant_id RETURNING * INTO saved;
  END IF;
  RETURN saved;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_current_company_financial_year(p_tenant_id text, p_id text)
RETURNS public."FinancialYear"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE saved public."FinancialYear";
BEGIN
  IF p_tenant_id IS NULL OR btrim(p_tenant_id) IN ('', 'platform') THEN RAISE EXCEPTION 'Select a company.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('company-financial-year:' || p_tenant_id, 0));
  SELECT * INTO saved FROM public."FinancialYear" WHERE id = p_id AND "tenantId" = p_tenant_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Financial year not found in this company.'; END IF;
  UPDATE public."FinancialYear" SET "isCurrent" = (id = p_id) WHERE "tenantId" = p_tenant_id;
  saved."isCurrent" := true;
  RETURN saved;
END;
$$;

REVOKE ALL ON FUNCTION public.save_company_financial_year(text, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_current_company_financial_year(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_company_financial_year(text, text, text, text, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_current_company_financial_year(text, text) TO service_role;
