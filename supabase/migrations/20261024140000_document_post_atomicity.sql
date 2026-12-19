-- One number per company and document type, and one database transaction for post effects.
-- The server calls these as the service role. Public API clients cannot.

CREATE UNIQUE INDEX IF NOT EXISTS "Document_tenant_type_number_uidx"
  ON public."Document" ("tenantId", "type", "number");

CREATE UNIQUE INDEX IF NOT EXISTS "JournalEntry_tenant_number_uidx"
  ON public."JournalEntry" ("tenantId", "number");

CREATE OR REPLACE FUNCTION public.write_document_effects(
  p_id text,
  p_tenant_id text,
  p_number text,
  p_type text,
  p_moves jsonb,
  p_journal jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  move jsonb;
  entry_id text;
  journal_line jsonb;
BEGIN
  DELETE FROM public."StockMove"
  WHERE "documentId" = p_id AND "tenantId" = p_tenant_id;

  DELETE FROM public."JournalLine"
  WHERE "entryId" IN (
    SELECT id FROM public."JournalEntry"
    WHERE "tenantId" = p_tenant_id AND memo = p_number AND source = p_type
  );
  DELETE FROM public."JournalEntry"
  WHERE "tenantId" = p_tenant_id AND memo = p_number AND source = p_type;

  FOR move IN SELECT value FROM jsonb_array_elements(COALESCE(p_moves, '[]'::jsonb))
  LOOP
    INSERT INTO public."StockMove" (id, "tenantId", "itemId", "locationId", qty, "documentId", reason, date)
    VALUES (
      COALESCE(NULLIF(move->>'id', ''), gen_random_uuid()::text),
      p_tenant_id,
      move->>'itemId',
      move->>'locationId',
      COALESCE((move->>'qty')::double precision, 0),
      p_id,
      COALESCE(move->>'reason', p_type),
      COALESCE(move->>'date', '')
    );
  END LOOP;

  IF p_journal IS NULL THEN
    RETURN;
  END IF;

  entry_id := COALESCE(NULLIF(p_journal->>'id', ''), gen_random_uuid()::text);
  INSERT INTO public."JournalEntry" (id, "tenantId", date, number, memo, source, posted)
  VALUES (
    entry_id,
    p_tenant_id,
    COALESCE(p_journal->>'date', ''),
    p_journal->>'number',
    COALESCE(p_journal->>'memo', p_number),
    COALESCE(p_journal->>'source', p_type),
    true
  );

  FOR journal_line IN SELECT value FROM jsonb_array_elements(COALESCE(p_journal->'lines', '[]'::jsonb))
  LOOP
    INSERT INTO public."JournalLine" (id, "entryId", "accountId", debit, credit, memo)
    VALUES (
      COALESCE(NULLIF(journal_line->>'id', ''), gen_random_uuid()::text),
      entry_id,
      journal_line->>'accountId',
      COALESCE((journal_line->>'debit')::double precision, 0),
      COALESCE((journal_line->>'credit')::double precision, 0),
      COALESCE(journal_line->>'memo', '')
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.commit_document_post(
  p_id text,
  p_tenant_id text,
  p_moves jsonb,
  p_journal jsonb,
  p_updated_at text
) RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_status text;
  v_cancelled boolean;
  v_number text;
  v_type text;
  v_tenant text;
BEGIN
  SELECT status, cancelled, number, type, "tenantId"
  INTO v_status, v_cancelled, v_number, v_type, v_tenant
  FROM public."Document"
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND OR v_tenant IS DISTINCT FROM p_tenant_id THEN
    RAISE EXCEPTION 'document_not_found';
  END IF;
  IF v_cancelled OR v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'document_not_draft';
  END IF;

  PERFORM public.write_document_effects(p_id, p_tenant_id, v_number, v_type, p_moves, p_journal);

  UPDATE public."Document"
  SET status = 'posted', "updatedAt" = p_updated_at
  WHERE id = p_id;

  RETURN 'posted';
END;
$$;

CREATE OR REPLACE FUNCTION public.replace_document_post(
  p_id text,
  p_tenant_id text,
  p_moves jsonb,
  p_journal jsonb,
  p_updated_at text
) RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_status text;
  v_cancelled boolean;
  v_number text;
  v_type text;
  v_tenant text;
BEGIN
  SELECT status, cancelled, number, type, "tenantId"
  INTO v_status, v_cancelled, v_number, v_type, v_tenant
  FROM public."Document"
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND OR v_tenant IS DISTINCT FROM p_tenant_id THEN
    RAISE EXCEPTION 'document_not_found';
  END IF;
  IF v_cancelled OR v_status IS DISTINCT FROM 'posted' THEN
    RAISE EXCEPTION 'document_not_posted';
  END IF;

  PERFORM public.write_document_effects(p_id, p_tenant_id, v_number, v_type, p_moves, p_journal);

  UPDATE public."Document"
  SET "updatedAt" = p_updated_at
  WHERE id = p_id;

  RETURN 'posted';
END;
$$;

REVOKE ALL ON FUNCTION public.write_document_effects(text, text, text, text, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.commit_document_post(text, text, jsonb, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.replace_document_post(text, text, jsonb, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.write_document_effects(text, text, text, text, jsonb, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.commit_document_post(text, text, jsonb, jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.replace_document_post(text, text, jsonb, jsonb, text) TO service_role;
