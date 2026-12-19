-- Link Collections quotations and historical unlinked Collections clients to Maintain -> Clients (Party).
-- Keeps Maintain -> Vendors separate (Collections is AR-only) and excludes raw bank_statement narrations
-- and FBR sandbox buyer fixture names.

ALTER TABLE public."CollectionInvoice"
  ADD COLUMN IF NOT EXISTS "partyId" text;

CREATE INDEX IF NOT EXISTS "CollectionInvoice_party"
  ON public."CollectionInvoice" ("tenantId", "partyId")
  WHERE "partyId" IS NOT NULL;

CREATE OR REPLACE FUNCTION pg_temp._jdx_norm_name(raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(regexp_replace(trim(coalesce(raw, '')), '\s+', ' ', 'g'));
$$;

CREATE OR REPLACE FUNCTION pg_temp._jdx_ntn_key(raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN trim(coalesce(raw, '')) = '' THEN ''
    WHEN trim(raw) ~ '[A-Za-z]' THEN upper(regexp_replace(trim(raw), '\s', '', 'g'))
    WHEN length(regexp_replace(trim(raw), '\D', '', 'g')) IN (7, 8) THEN left(regexp_replace(trim(raw), '\D', '', 'g'), 7)
    ELSE regexp_replace(trim(raw), '\s', '', 'g')
  END;
$$;

CREATE OR REPLACE FUNCTION pg_temp._jdx_split_tax_id(
  raw text,
  OUT ntn text,
  OUT cnic text,
  OUT reg text
)
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  trimmed text;
  compact text;
  digits text;
BEGIN
  trimmed := trim(coalesce(raw, ''));
  IF trimmed = '' THEN
    ntn := '';
    cnic := '';
    reg := 'Unregistered';
    RETURN;
  END IF;

  digits := regexp_replace(trimmed, '\D', '', 'g');
  IF trimmed ~ '^[\d\s-]+$' AND length(digits) = 13 THEN
    ntn := '';
    cnic := substr(digits, 1, 5) || '-' || substr(digits, 6, 7) || '-' || substr(digits, 13, 1);
    reg := 'Unregistered';
    RETURN;
  END IF;

  compact := regexp_replace(trimmed, '\s', '', 'g');
  IF trimmed !~ '[A-Za-z]' AND length(digits) IN (7, 8) AND compact ~ '^\d{7}(-?\d)?$' THEN
    ntn := left(digits, 7);
    cnic := '';
    reg := 'Registered';
    RETURN;
  END IF;

  IF trimmed ~ '[A-Za-z]' AND compact ~ '^[A-Za-z0-9-]{3,20}$' THEN
    ntn := compact;
    cnic := '';
    reg := 'Registered';
    RETURN;
  END IF;

  ntn := '';
  cnic := '';
  reg := 'Unregistered';
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp._jdx_norm_phone(raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  compact text;
  digits text;
BEGIN
  compact := regexp_replace(trim(coalesce(raw, '')), '[\s()-]', '', 'g');
  IF compact = '' THEN
    RETURN '';
  END IF;

  IF left(compact, 1) = '+' THEN
    digits := substr(compact, 2);
    IF digits ~ '^\d+$' THEN
      IF left(digits, 2) = '92' THEN
        RETURN CASE WHEN length(digits) = 12 THEN compact ELSE '' END;
      END IF;
      IF digits ~ '^[1-9]\d{7,14}$' THEN
        RETURN compact;
      END IF;
    END IF;
    RETURN '';
  END IF;

  IF compact ~ '^92\d{10}$' THEN
    RETURN '+' || compact;
  END IF;
  IF compact ~ '^03\d{9}$' THEN
    RETURN '+92' || substr(compact, 2);
  END IF;
  IF compact ~ '^3\d{9}$' THEN
    RETURN '+92' || compact;
  END IF;
  IF compact ~ '^05\d{8}$' THEN
    RETURN '+966' || substr(compact, 2);
  END IF;
  IF compact ~ '^0\d{10}$' THEN
    RETURN compact;
  END IF;
  IF compact ~ '^[1-9]\d{7,14}$' THEN
    IF left(compact, 2) = '92' AND length(compact) <> 12 THEN
      RETURN '';
    END IF;
    RETURN '+' || compact;
  END IF;

  RETURN '';
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp._jdx_ensure_customer_party(
  p_tenant_id text,
  p_name text,
  p_tax_id text,
  p_phone text,
  p_email text
)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v_name text;
  v_name_key text;
  v_ntn text;
  v_ntn_key text;
  v_cnic text;
  v_cnic_digits text;
  v_reg text;
  v_phone text;
  v_email text;
  v_cnt integer;
  v_party_id text;
BEGIN
  v_name := trim(coalesce(p_name, ''));
  IF v_name = '' OR v_name LIKE 'FBR Sandbox %' OR v_name = 'FERTILIZER MANUFAC IRS NEW' THEN
    RETURN NULL;
  END IF;

  v_name_key := pg_temp._jdx_norm_name(v_name);
  SELECT t.ntn, t.cnic, t.reg INTO v_ntn, v_cnic, v_reg FROM pg_temp._jdx_split_tax_id(p_tax_id) t;
  v_ntn_key := pg_temp._jdx_ntn_key(v_ntn);
  v_cnic_digits := regexp_replace(v_cnic, '\D', '', 'g');
  v_phone := pg_temp._jdx_norm_phone(p_phone);
  v_email := trim(coalesce(p_email, ''));
  IF v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    v_email := '';
  END IF;
  v_email := left(v_email, 254);

  v_party_id := NULL;

  IF v_ntn_key <> '' THEN
    SELECT p."id" INTO v_party_id
    FROM public."Party" p
    WHERE p."tenantId" = p_tenant_id
      AND p."kind" = 'customer'
      AND pg_temp._jdx_norm_name(p."name") = v_name_key
      AND pg_temp._jdx_ntn_key(p."ntn") = v_ntn_key
    ORDER BY p."id" ASC
    LIMIT 1;

    IF v_party_id IS NULL THEN
      SELECT CASE WHEN count(*) = 1 THEN min(p."id") ELSE NULL END INTO v_party_id
      FROM public."Party" p
      WHERE p."tenantId" = p_tenant_id
        AND p."kind" = 'customer'
        AND pg_temp._jdx_norm_name(p."name") = v_name_key
        AND trim(coalesce(p."ntn", '')) = ''
        AND trim(coalesce(p."cnic", '')) = '';
    END IF;
  ELSIF v_cnic_digits <> '' THEN
    SELECT p."id" INTO v_party_id
    FROM public."Party" p
    WHERE p."tenantId" = p_tenant_id
      AND p."kind" = 'customer'
      AND pg_temp._jdx_norm_name(p."name") = v_name_key
      AND regexp_replace(coalesce(p."cnic", ''), '\D', '', 'g') = v_cnic_digits
    ORDER BY p."id" ASC
    LIMIT 1;

    IF v_party_id IS NULL THEN
      SELECT CASE WHEN count(*) = 1 THEN min(p."id") ELSE NULL END INTO v_party_id
      FROM public."Party" p
      WHERE p."tenantId" = p_tenant_id
        AND p."kind" = 'customer'
        AND pg_temp._jdx_norm_name(p."name") = v_name_key
        AND trim(coalesce(p."ntn", '')) = ''
        AND trim(coalesce(p."cnic", '')) = '';
    END IF;
  ELSE
    SELECT count(*), min(p."id") INTO v_cnt, v_party_id
    FROM public."Party" p
    WHERE p."tenantId" = p_tenant_id
      AND p."kind" = 'customer'
      AND pg_temp._jdx_norm_name(p."name") = v_name_key;

    IF v_cnt > 1 THEN
      v_party_id := NULL;
      IF v_phone <> '' THEN
        SELECT CASE WHEN count(*) = 1 THEN min(p."id") ELSE NULL END INTO v_party_id
        FROM public."Party" p
        WHERE p."tenantId" = p_tenant_id
          AND p."kind" = 'customer'
          AND pg_temp._jdx_norm_name(p."name") = v_name_key
          AND pg_temp._jdx_norm_phone(p."phone") = v_phone;
      END IF;

      IF v_party_id IS NULL THEN
        SELECT CASE WHEN count(*) = 1 THEN min(p."id") ELSE NULL END INTO v_party_id
        FROM public."Party" p
        WHERE p."tenantId" = p_tenant_id
          AND p."kind" = 'customer'
          AND pg_temp._jdx_norm_name(p."name") = v_name_key
          AND trim(coalesce(p."ntn", '')) = ''
          AND trim(coalesce(p."cnic", '')) = '';
      END IF;
    END IF;
  END IF;

  IF v_party_id IS NOT NULL THEN
    UPDATE public."Party" p
    SET
      "phone" = CASE WHEN trim(coalesce(p."phone", '')) = '' AND v_phone <> '' THEN v_phone ELSE p."phone" END,
      "email" = CASE WHEN trim(coalesce(p."email", '')) = '' AND v_email <> '' THEN v_email ELSE p."email" END,
      "ntn" = CASE WHEN trim(coalesce(p."ntn", '')) = '' AND trim(coalesce(p."cnic", '')) = '' AND v_ntn <> '' THEN v_ntn ELSE p."ntn" END,
      "cnic" = CASE WHEN trim(coalesce(p."ntn", '')) = '' AND trim(coalesce(p."cnic", '')) = '' AND v_cnic <> '' THEN v_cnic ELSE p."cnic" END,
      "registrationType" = CASE WHEN trim(coalesce(p."ntn", '')) = '' AND trim(coalesce(p."cnic", '')) = '' AND v_ntn <> '' THEN 'Registered' ELSE p."registrationType" END
    WHERE p."id" = v_party_id;
    RETURN v_party_id;
  END IF;

  v_party_id := gen_random_uuid()::text;
  INSERT INTO public."Party" (
    "id", "tenantId", "kind", "name", "nameUr", "ntn", "cnic", "strn",
    "registrationType", "province", "phone", "email", "address"
  ) VALUES (
    v_party_id, p_tenant_id, 'customer', v_name, '', v_ntn, v_cnic, '',
    v_reg, '', v_phone, v_email, ''
  );

  RETURN v_party_id;
END;
$$;

DO $$
DECLARE
  rec RECORD;
  qrec RECORD;
  v_party_id text;
BEGIN
  -- 1. Backfill unlinked non-bank Receivables into Maintain -> Clients (Party kind='customer')
  FOR rec IN
    SELECT "id", "tenantId", "partyName", "taxId", "contactPhone", "contactEmail"
    FROM public."Receivable"
    WHERE "deletedAt" IS NULL
      AND "partyId" IS NULL
      AND "source" NOT IN ('bank_statement', 'bank_statement_debit')
      AND trim(coalesce("partyName", '')) <> ''
    ORDER BY "createdAt" ASC, "id" ASC
  LOOP
    v_party_id := pg_temp._jdx_ensure_customer_party(
      rec."tenantId",
      rec."partyName",
      rec."taxId",
      rec."contactPhone",
      rec."contactEmail"
    );
    IF v_party_id IS NOT NULL THEN
      UPDATE public."Receivable"
      SET "partyId" = v_party_id
      WHERE "id" = rec."id";
    END IF;
  END LOOP;

  -- 2. Backfill standalone Collection Quotations
  FOR qrec IN
    SELECT "id", "tenantId", "partyName", "taxId", "contactPhone", "contactEmail"
    FROM public."CollectionInvoice"
    WHERE "type" = 'quotation'
      AND "receivableId" IS NULL
      AND "partyId" IS NULL
      AND "status" <> 'void'
      AND trim(coalesce("partyName", '')) <> ''
    ORDER BY "createdAt" ASC, "id" ASC
  LOOP
    v_party_id := pg_temp._jdx_ensure_customer_party(
      qrec."tenantId",
      qrec."partyName",
      qrec."taxId",
      qrec."contactPhone",
      qrec."contactEmail"
    );
    IF v_party_id IS NOT NULL THEN
      UPDATE public."CollectionInvoice"
      SET "partyId" = v_party_id
      WHERE "id" = qrec."id";
    END IF;
  END LOOP;

  -- 3. Propagate Receivable.partyId onto existing CollectionInvoices
  UPDATE public."CollectionInvoice" ci
  SET "partyId" = r."partyId"
  FROM public."Receivable" r
  WHERE ci."receivableId" = r."id"
    AND ci."tenantId" = r."tenantId"
    AND ci."partyId" IS NULL
    AND r."partyId" IS NOT NULL;
END $$;
