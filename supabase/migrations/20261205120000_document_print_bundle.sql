-- Single-round-trip loader for /docs/[type]/[id]/print.
-- Returns the document, its lines, the party (print columns) and region name, location, line items
-- (id, sku, uomId), UOM codes, the company row, the nine print settings, and the selected PrintFormat row.
-- Additive: nothing existing changes. The app falls back to separate reads when this function is missing.

CREATE INDEX IF NOT EXISTS "Company_tenantId_idx" ON public."Company" ("tenantId");
CREATE INDEX IF NOT EXISTS "Uom_tenantId_idx" ON public."Uom" ("tenantId");
CREATE INDEX IF NOT EXISTS "Location_tenant_default_idx" ON public."Location" ("tenantId", "isDefault");

CREATE OR REPLACE FUNCTION public.load_document_print_bundle(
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
  v_is_uuid boolean := (v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');

  v_doc jsonb := NULL;
  v_doc_id text;
  v_party_id text;
  v_location_id text;
  v_lines jsonb := '[]'::jsonb;
  v_party jsonb := NULL;
  v_region_name text := NULL;
  v_location jsonb := NULL;
  v_items jsonb := '[]'::jsonb;
  v_uoms jsonb := '[]'::jsonb;
  v_company jsonb := NULL;
  v_settings jsonb := '{}'::jsonb;
  v_pt_chosen_id text := NULL;
  v_print_format jsonb := NULL;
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

  SELECT COALESCE(jsonb_agg(to_jsonb(l.*)), '[]'::jsonb)
  INTO v_lines
  FROM public."DocumentLine" l
  WHERE l."documentId" = v_doc_id;

  IF v_party_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', p.id, 'name', p.name, 'nameUr', p."nameUr", 'ntn', p.ntn, 'strn', p.strn, 'cnic', p.cnic,
      'phone', p.phone, 'address', p.address, 'registrationType', p."registrationType",
      'province', p.province, 'regionId', p."regionId"
    )
    INTO v_party
    FROM public."Party" p
    WHERE p.id = v_party_id AND p."tenantId" = v_tenant_id
    LIMIT 1;

    IF v_party IS NOT NULL AND NULLIF(v_party->>'regionId', '') IS NOT NULL THEN
      SELECT r.name INTO v_region_name
      FROM public."Region" r
      WHERE r.id = v_party->>'regionId' AND r."tenantId" = v_tenant_id
      LIMIT 1;
    END IF;
  END IF;

  IF v_location_id IS NOT NULL THEN
    SELECT jsonb_build_object('id', loc.id, 'name', loc.name)
    INTO v_location
    FROM public."Location" loc
    WHERE loc.id = v_location_id AND loc."tenantId" = v_tenant_id
    LIMIT 1;
  ELSE
    SELECT jsonb_build_object('id', loc.id, 'name', loc.name)
    INTO v_location
    FROM public."Location" loc
    WHERE loc."tenantId" = v_tenant_id AND loc."isDefault" = true
    LIMIT 1;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id, 'sku', i.sku, 'uomId', i."uomId")), '[]'::jsonb)
  INTO v_items
  FROM public."Item" i
  WHERE i."tenantId" = v_tenant_id
    AND i.id IN (SELECT DISTINCT dl."itemId" FROM public."DocumentLine" dl WHERE dl."documentId" = v_doc_id);

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id, 'code', u.code)), '[]'::jsonb)
  INTO v_uoms
  FROM public."Uom" u
  WHERE u."tenantId" = v_tenant_id;

  SELECT to_jsonb(c.*) INTO v_company
  FROM public."Company" c
  WHERE c."tenantId" = v_tenant_id
  LIMIT 1;

  SELECT COALESCE(jsonb_object_agg(s.key, s.value), '{}'::jsonb)
  INTO v_settings
  FROM public."AppSetting" s
  WHERE s."tenantId" = v_tenant_id
    AND s.key = ANY (ARRAY[
      'invoice_logo_url', 'invoice_logo_position', 'invoice_logo_size', 'invoice_fbr_placement',
      'invoice_print_options', 'invoice_doc_print_templates', 'invoice_default_print_template_id',
      'invoice_footer', 'company_landline'
    ]);

  -- Selected template: the document's own override, else the company default (same rule as the app).
  BEGIN
    IF NULLIF(btrim(COALESCE(v_settings->>'invoice_doc_print_templates', '')), '') IS NOT NULL THEN
      v_pt_chosen_id := NULLIF(btrim(COALESCE(((v_settings->>'invoice_doc_print_templates')::jsonb)->>v_doc_id, '')), '');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_pt_chosen_id := NULL;
  END;
  IF v_pt_chosen_id IS NULL THEN
    v_pt_chosen_id := NULLIF(btrim(COALESCE(v_settings->>'invoice_default_print_template_id', '')), '');
  END IF;

  IF v_pt_chosen_id IS NOT NULL THEN
    SELECT to_jsonb(pf.*) INTO v_print_format
    FROM public."PrintFormat" pf
    WHERE pf.id = v_pt_chosen_id AND pf."tenantId" = v_tenant_id
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'doc', v_doc,
    'lines', v_lines,
    'party', v_party,
    'regionName', v_region_name,
    'location', v_location,
    'items', v_items,
    'uoms', v_uoms,
    'company', v_company,
    'settings', v_settings,
    'printFormatId', v_pt_chosen_id,
    'printFormat', v_print_format
  );
END;
$$;

REVOKE ALL ON FUNCTION public.load_document_print_bundle(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.load_document_print_bundle(jsonb) TO service_role;
