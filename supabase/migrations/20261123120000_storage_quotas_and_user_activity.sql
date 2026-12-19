-- Per-company storage metering, plan/override storage limits, and daily user active time.
-- Applied to dev first. Do not apply to production until dev is verified.

-- 1. Plan & CompanyLimitOverride extensions.
ALTER TABLE public."Plan"
  ADD COLUMN IF NOT EXISTS "storageLimitMb" integer
  CHECK ("storageLimitMb" IS NULL OR "storageLimitMb" >= 1);

ALTER TABLE public."CompanyLimitOverride"
  ADD COLUMN IF NOT EXISTS "teamMemberLimitMode" text;

UPDATE public."CompanyLimitOverride"
SET "teamMemberLimitMode" = CASE
  WHEN "teamMemberLimit" IS NULL THEN 'unlimited'
  ELSE 'custom'
END
WHERE "teamMemberLimitMode" IS NULL;

ALTER TABLE public."CompanyLimitOverride"
  ALTER COLUMN "teamMemberLimitMode" SET DEFAULT 'plan',
  ALTER COLUMN "teamMemberLimitMode" SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'CompanyLimitOverride_teamMemberLimitMode_check'
  ) THEN
    ALTER TABLE public."CompanyLimitOverride"
      ADD CONSTRAINT "CompanyLimitOverride_teamMemberLimitMode_check"
      CHECK ("teamMemberLimitMode" IN ('plan', 'unlimited', 'custom'));
  END IF;
END $$;

ALTER TABLE public."CompanyLimitOverride"
  ADD COLUMN IF NOT EXISTS "storageLimitMode" text NOT NULL DEFAULT 'plan'
    CHECK ("storageLimitMode" IN ('plan', 'unlimited', 'custom')),
  ADD COLUMN IF NOT EXISTS "storageLimitMb" integer
    CHECK ("storageLimitMb" IS NULL OR "storageLimitMb" >= 1),
  ADD COLUMN IF NOT EXISTS "storageEnforcement" text NOT NULL DEFAULT 'block_uploads'
    CHECK ("storageEnforcement" IN ('block_uploads', 'warn_only'));

-- 2. Cached per-company storage snapshot (1 row per company).
CREATE TABLE IF NOT EXISTS public."CompanyStorageUsage" (
  "tenantId" text PRIMARY KEY,
  "fileBytes" bigint NOT NULL DEFAULT 0 CHECK ("fileBytes" >= 0),
  "dbBytes" bigint NOT NULL DEFAULT 0 CHECK ("dbBytes" >= 0),
  "cacheBytes" bigint NOT NULL DEFAULT 0 CHECK ("cacheBytes" >= 0),
  "totalBytes" bigint NOT NULL DEFAULT 0 CHECK ("totalBytes" >= 0),
  "fileCount" integer NOT NULL DEFAULT 0 CHECK ("fileCount" >= 0),
  "dbRowCount" bigint NOT NULL DEFAULT 0 CHECK ("dbRowCount" >= 0),
  "breakdown" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "computedAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

-- 3. Per-user daily active time (1 row per active user per Asia/Karachi calendar day).
CREATE TABLE IF NOT EXISTS public."UserDailyActivity" (
  "tenantId" text NOT NULL,
  "userId" text NOT NULL,
  "dayKey" date NOT NULL,
  "activeSeconds" integer NOT NULL DEFAULT 0 CHECK ("activeSeconds" >= 0 AND "activeSeconds" <= 86400),
  "sessionCount" integer NOT NULL DEFAULT 1 CHECK ("sessionCount" >= 1),
  "firstSeenAt" timestamptz NOT NULL DEFAULT now(),
  "lastSeenAt" timestamptz NOT NULL DEFAULT now(),
  "lastFlushedAt" timestamptz NOT NULL DEFAULT now(),
  "flushCount" integer NOT NULL DEFAULT 1 CHECK ("flushCount" >= 1),
  PRIMARY KEY ("tenantId", "dayKey", "userId")
);

CREATE INDEX IF NOT EXISTS "UserDailyActivity_day_tenant_idx"
  ON public."UserDailyActivity" ("dayKey" DESC, "tenantId");

CREATE INDEX IF NOT EXISTS "UserDailyActivity_user_day_idx"
  ON public."UserDailyActivity" ("userId", "dayKey" DESC);

-- Service-role only lockdown matching the rest of the ERP schema.
REVOKE ALL ON TABLE public."CompanyStorageUsage" FROM anon, authenticated;
REVOKE ALL ON TABLE public."UserDailyActivity" FROM anon, authenticated;

ALTER TABLE public."CompanyStorageUsage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."UserDailyActivity" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'CompanyStorageUsage' AND policyname = 'company_storage_usage_service_role'
  ) THEN
    CREATE POLICY "company_storage_usage_service_role"
      ON public."CompanyStorageUsage"
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'UserDailyActivity' AND policyname = 'user_daily_activity_service_role'
  ) THEN
    CREATE POLICY "user_daily_activity_service_role"
      ON public."UserDailyActivity"
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- 4. Full SQL storage rollup across Supabase Storage buckets, inline file columns,
--    all tenant-scoped tables, and all tenant-owned child tables.
CREATE OR REPLACE FUNCTION public.recompute_company_storage_usage(p_tenant_id text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_scope text := nullif(pg_catalog.btrim(COALESCE(p_tenant_id, '')), '');
  v_tbl record;
  v_updated integer := 0;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS pg_temp._stg_file_cat (
    tenant_id text NOT NULL,
    category text NOT NULL,
    bytes bigint NOT NULL DEFAULT 0,
    file_count integer NOT NULL DEFAULT 0
  ) ON COMMIT DELETE ROWS;

  CREATE TEMP TABLE IF NOT EXISTS pg_temp._stg_inline_raw (
    tenant_id text NOT NULL,
    table_name text NOT NULL,
    raw_bytes bigint NOT NULL DEFAULT 0
  ) ON COMMIT DELETE ROWS;

  CREATE TEMP TABLE IF NOT EXISTS pg_temp._stg_db_tbl (
    tenant_id text NOT NULL,
    table_name text NOT NULL,
    row_count bigint NOT NULL DEFAULT 0,
    bytes bigint NOT NULL DEFAULT 0
  ) ON COMMIT DELETE ROWS;

  -- A. Supabase Storage buckets (direct SQL read of storage.objects metadata)
  IF pg_catalog.to_regclass('storage.objects') IS NOT NULL THEN
    INSERT INTO pg_temp._stg_file_cat (tenant_id, category, bytes, file_count)
    SELECT
      pg_catalog.split_part(o.name, '/', 1) AS tenant_id,
      CASE o.bucket_id
        WHEN 'whatsapp-inbox' THEN 'whatsappMediaBytes'
        WHEN 'company-whatsapp-knowledge' THEN 'knowledgeBaseBytes'
        WHEN 'collection-pdf-cache' THEN 'pdfCacheBytes'
      END AS category,
      COALESCE(pg_catalog.sum(COALESCE((o.metadata->>'size')::bigint, 0)), 0)::bigint AS bytes,
      pg_catalog.count(*)::integer AS file_count
    FROM storage.objects o
    WHERE o.bucket_id IN ('whatsapp-inbox', 'company-whatsapp-knowledge', 'collection-pdf-cache')
      AND pg_catalog.split_part(o.name, '/', 1) <> ''
      AND (v_scope IS NULL OR pg_catalog.split_part(o.name, '/', 1) = v_scope)
    GROUP BY 1, 2;

    IF pg_catalog.to_regclass('public."MailboxAccount"') IS NOT NULL THEN
      INSERT INTO pg_temp._stg_file_cat (tenant_id, category, bytes, file_count)
      SELECT
        ma."tenantId" AS tenant_id,
        'mailboxFilesBytes' AS category,
        COALESCE(pg_catalog.sum(COALESCE((o.metadata->>'size')::bigint, 0)), 0)::bigint AS bytes,
        pg_catalog.count(*)::integer AS file_count
      FROM storage.objects o
      JOIN public."MailboxAccount" ma
        ON ma.id::text = pg_catalog.split_part(o.name, '/', 1)
      WHERE o.bucket_id = 'mailbox-files'
        AND (v_scope IS NULL OR ma."tenantId" = v_scope)
      GROUP BY ma."tenantId";
    END IF;
  END IF;

  -- B. Inline file stores in Postgres (counted as fileBytes, subtracted from dbBytes)
  IF pg_catalog.to_regclass('public."PurchaseDocumentImport"') IS NOT NULL THEN
    INSERT INTO pg_temp._stg_file_cat (tenant_id, category, bytes, file_count)
    SELECT
      p."tenantId",
      'documentUploadsBytes',
      COALESCE(pg_catalog.sum(
        COALESCE(NULLIF(p."fileSize", 0)::bigint, (pg_catalog.octet_length(p."fileData")::bigint * 3) / 4)
      ), 0)::bigint,
      pg_catalog.count(*)::integer
    FROM public."PurchaseDocumentImport" p
    WHERE pg_catalog.octet_length(COALESCE(p."fileData", '')) > 0
      AND (v_scope IS NULL OR p."tenantId" = v_scope)
    GROUP BY p."tenantId";

    INSERT INTO pg_temp._stg_inline_raw (tenant_id, table_name, raw_bytes)
    SELECT
      p."tenantId",
      'PurchaseDocumentImport',
      COALESCE(pg_catalog.sum(pg_catalog.octet_length(COALESCE(p."fileData", ''))::bigint), 0)::bigint
    FROM public."PurchaseDocumentImport" p
    WHERE pg_catalog.octet_length(COALESCE(p."fileData", '')) > 0
      AND (v_scope IS NULL OR p."tenantId" = v_scope)
    GROUP BY p."tenantId";
  END IF;

  IF pg_catalog.to_regclass('public."CollectionBankStatement"') IS NOT NULL THEN
    INSERT INTO pg_temp._stg_file_cat (tenant_id, category, bytes, file_count)
    SELECT
      b."tenantId",
      'documentUploadsBytes',
      COALESCE(pg_catalog.sum((pg_catalog.octet_length(b."fileData")::bigint * 3) / 4), 0)::bigint,
      pg_catalog.count(*)::integer
    FROM public."CollectionBankStatement" b
    WHERE pg_catalog.octet_length(COALESCE(b."fileData", '')) > 0
      AND (v_scope IS NULL OR b."tenantId" = v_scope)
    GROUP BY b."tenantId";

    INSERT INTO pg_temp._stg_inline_raw (tenant_id, table_name, raw_bytes)
    SELECT
      b."tenantId",
      'CollectionBankStatement',
      COALESCE(pg_catalog.sum(pg_catalog.octet_length(COALESCE(b."fileData", ''))::bigint), 0)::bigint
    FROM public."CollectionBankStatement" b
    WHERE pg_catalog.octet_length(COALESCE(b."fileData", '')) > 0
      AND (v_scope IS NULL OR b."tenantId" = v_scope)
    GROUP BY b."tenantId";
  END IF;

  IF pg_catalog.to_regclass('public."CollectionTaxReturn"') IS NOT NULL THEN
    INSERT INTO pg_temp._stg_file_cat (tenant_id, category, bytes, file_count)
    SELECT
      t."tenantId",
      'documentUploadsBytes',
      COALESCE(pg_catalog.sum(
        COALESCE(NULLIF(t."fileSize", 0)::bigint, (pg_catalog.octet_length(t."fileData")::bigint * 3) / 4)
      ), 0)::bigint,
      pg_catalog.count(*)::integer
    FROM public."CollectionTaxReturn" t
    WHERE pg_catalog.octet_length(COALESCE(t."fileData", '')) > 0
      AND (v_scope IS NULL OR t."tenantId" = v_scope)
    GROUP BY t."tenantId";

    INSERT INTO pg_temp._stg_inline_raw (tenant_id, table_name, raw_bytes)
    SELECT
      t."tenantId",
      'CollectionTaxReturn',
      COALESCE(pg_catalog.sum(pg_catalog.octet_length(COALESCE(t."fileData", ''))::bigint), 0)::bigint
    FROM public."CollectionTaxReturn" t
    WHERE pg_catalog.octet_length(COALESCE(t."fileData", '')) > 0
      AND (v_scope IS NULL OR t."tenantId" = v_scope)
    GROUP BY t."tenantId";
  END IF;

  IF pg_catalog.to_regclass('public."AppSetting"') IS NOT NULL THEN
    INSERT INTO pg_temp._stg_file_cat (tenant_id, category, bytes, file_count)
    SELECT
      a."tenantId",
      'brandingLogoBytes',
      COALESCE(pg_catalog.sum(
        (pg_catalog.octet_length(pg_catalog.split_part(a.value, ',', 2))::bigint * 3) / 4
      ), 0)::bigint,
      pg_catalog.count(*)::integer
    FROM public."AppSetting" a
    WHERE a.key IN ('invoice_logo_url', 'company_sidebar_logo_url')
      AND a.value LIKE 'data:image/%'
      AND (v_scope IS NULL OR a."tenantId" = v_scope)
    GROUP BY a."tenantId";

    INSERT INTO pg_temp._stg_inline_raw (tenant_id, table_name, raw_bytes)
    SELECT
      a."tenantId",
      'AppSetting',
      COALESCE(pg_catalog.sum(pg_catalog.octet_length(a.value)::bigint), 0)::bigint
    FROM public."AppSetting" a
    WHERE a.key IN ('invoice_logo_url', 'company_sidebar_logo_url')
      AND a.value LIKE 'data:image/%'
      AND (v_scope IS NULL OR a."tenantId" = v_scope)
    GROUP BY a."tenantId";
  END IF;

  IF pg_catalog.to_regclass('public."PrintFormat"') IS NOT NULL THEN
    INSERT INTO pg_temp._stg_file_cat (tenant_id, category, bytes, file_count)
    SELECT
      pf."tenantId",
      'brandingLogoBytes',
      COALESCE(pg_catalog.sum(
        (pg_catalog.octet_length(pg_catalog.split_part(m.logo_url, ',', 2))::bigint * 3) / 4
      ), 0)::bigint,
      pg_catalog.count(*)::integer
    FROM (
      SELECT
        "tenantId",
        pg_catalog.substring(body, '"logoData"[[:space:]]*:[[:space:]]*"(data:image/[^"]+)"') AS logo_url
      FROM public."PrintFormat"
      WHERE body LIKE '%data:image/%'
        AND (v_scope IS NULL OR "tenantId" = v_scope)
    ) pf
    CROSS JOIN LATERAL (SELECT pf.logo_url) m
    WHERE COALESCE(m.logo_url, '') <> ''
    GROUP BY pf."tenantId";

    INSERT INTO pg_temp._stg_inline_raw (tenant_id, table_name, raw_bytes)
    SELECT
      pf."tenantId",
      'PrintFormat',
      COALESCE(pg_catalog.sum(pg_catalog.octet_length(pf.logo_url)::bigint), 0)::bigint
    FROM (
      SELECT
        "tenantId",
        pg_catalog.substring(body, '"logoData"[[:space:]]*:[[:space:]]*"(data:image/[^"]+)"') AS logo_url
      FROM public."PrintFormat"
      WHERE body LIKE '%data:image/%'
        AND (v_scope IS NULL OR "tenantId" = v_scope)
    ) pf
    WHERE COALESCE(pf.logo_url, '') <> ''
    GROUP BY pf."tenantId";
  END IF;

  -- C. Dynamic scan across all tenant-scoped tables in public
  FOR v_tbl IN
    SELECT c.relname AS tbl_name
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relispartition
      AND a.attname = 'tenantId'
      AND NOT a.attisdropped
      AND c.relname NOT IN ('CompanyStorageUsage', 'UserDailyActivity', 'CpuMeterSample')
    ORDER BY c.relname
  LOOP
    EXECUTE pg_catalog.format(
      'INSERT INTO pg_temp._stg_db_tbl (tenant_id, table_name, row_count, bytes)
       SELECT t."tenantId", %L, pg_catalog.count(*)::bigint, COALESCE(pg_catalog.sum(pg_catalog.pg_column_size(t.*)::bigint + 24), 0)::bigint
       FROM public.%I t
       WHERE ($1 IS NULL OR t."tenantId" = $1)
       GROUP BY t."tenantId"',
      v_tbl.tbl_name,
      v_tbl.tbl_name
    ) USING v_scope;
  END LOOP;

  -- D. Tenant-owned child tables (joined via verified parent foreign keys)
  IF pg_catalog.to_regclass('public."DocumentLine"') IS NOT NULL AND pg_catalog.to_regclass('public."Document"') IS NOT NULL THEN
    INSERT INTO pg_temp._stg_db_tbl (tenant_id, table_name, row_count, bytes)
    SELECT p."tenantId", 'DocumentLine', pg_catalog.count(*)::bigint, COALESCE(pg_catalog.sum(pg_catalog.pg_column_size(c.*)::bigint + 24), 0)::bigint
    FROM public."DocumentLine" c
    JOIN public."Document" p ON p.id = c."documentId"
    WHERE v_scope IS NULL OR p."tenantId" = v_scope
    GROUP BY p."tenantId";
  END IF;

  IF pg_catalog.to_regclass('public."FbrSubmissionLog"') IS NOT NULL AND pg_catalog.to_regclass('public."Document"') IS NOT NULL THEN
    INSERT INTO pg_temp._stg_db_tbl (tenant_id, table_name, row_count, bytes)
    SELECT p."tenantId", 'FbrSubmissionLog', pg_catalog.count(*)::bigint, COALESCE(pg_catalog.sum(pg_catalog.pg_column_size(c.*)::bigint + 24), 0)::bigint
    FROM public."FbrSubmissionLog" c
    JOIN public."Document" p ON p.id = c."invoiceId"
    WHERE v_scope IS NULL OR p."tenantId" = v_scope
    GROUP BY p."tenantId";
  END IF;

  IF pg_catalog.to_regclass('public."JournalLine"') IS NOT NULL AND pg_catalog.to_regclass('public."JournalEntry"') IS NOT NULL THEN
    INSERT INTO pg_temp._stg_db_tbl (tenant_id, table_name, row_count, bytes)
    SELECT p."tenantId", 'JournalLine', pg_catalog.count(*)::bigint, COALESCE(pg_catalog.sum(pg_catalog.pg_column_size(c.*)::bigint + 24), 0)::bigint
    FROM public."JournalLine" c
    JOIN public."JournalEntry" p ON p.id = c."entryId"
    WHERE v_scope IS NULL OR p."tenantId" = v_scope
    GROUP BY p."tenantId";
  END IF;

  IF pg_catalog.to_regclass('public."BomLine"') IS NOT NULL AND pg_catalog.to_regclass('public."Bom"') IS NOT NULL THEN
    INSERT INTO pg_temp._stg_db_tbl (tenant_id, table_name, row_count, bytes)
    SELECT p."tenantId", 'BomLine', pg_catalog.count(*)::bigint, COALESCE(pg_catalog.sum(pg_catalog.pg_column_size(c.*)::bigint + 24), 0)::bigint
    FROM public."BomLine" c
    JOIN public."Bom" p ON p.id = c."bomId"
    WHERE v_scope IS NULL OR p."tenantId" = v_scope
    GROUP BY p."tenantId";
  END IF;

  IF pg_catalog.to_regclass('public."CollectionInvoiceLine"') IS NOT NULL AND pg_catalog.to_regclass('public."CollectionInvoice"') IS NOT NULL THEN
    INSERT INTO pg_temp._stg_db_tbl (tenant_id, table_name, row_count, bytes)
    SELECT p."tenantId", 'CollectionInvoiceLine', pg_catalog.count(*)::bigint, COALESCE(pg_catalog.sum(pg_catalog.pg_column_size(c.*)::bigint + 24), 0)::bigint
    FROM public."CollectionInvoiceLine" c
    JOIN public."CollectionInvoice" p ON p.id = c."invoiceId"
    WHERE v_scope IS NULL OR p."tenantId" = v_scope
    GROUP BY p."tenantId";
  END IF;

  IF pg_catalog.to_regclass('public."MailboxAccount"') IS NOT NULL THEN
    FOR v_tbl IN
      SELECT unnest(ARRAY[
        'MailboxMember',
        'MailboxFolder',
        'MailboxContent',
        'MailboxDraft',
        'MailboxOutbox',
        'MailboxNote',
        'MailboxAttachment'
      ]) AS tbl_name
    LOOP
      IF pg_catalog.to_regclass(pg_catalog.format('public.%I', v_tbl.tbl_name)) IS NOT NULL THEN
        EXECUTE pg_catalog.format(
          'INSERT INTO pg_temp._stg_db_tbl (tenant_id, table_name, row_count, bytes)
           SELECT p."tenantId", %L, pg_catalog.count(*)::bigint, COALESCE(pg_catalog.sum(pg_catalog.pg_column_size(c.*)::bigint + 24), 0)::bigint
           FROM public.%I c
           JOIN public."MailboxAccount" p ON p.id = c."mailboxId"
           WHERE ($1 IS NULL OR p."tenantId" = $1)
           GROUP BY p."tenantId"',
          v_tbl.tbl_name,
          v_tbl.tbl_name
        ) USING v_scope;
      END IF;
    END LOOP;
  END IF;

  -- Subtract inline raw file bytes from the corresponding table totals to avoid double counting
  UPDATE pg_temp._stg_db_tbl dt
  SET bytes = GREATEST(0::bigint, dt.bytes - ir.raw_bytes)
  FROM (
    SELECT tenant_id, table_name, pg_catalog.sum(raw_bytes)::bigint AS raw_bytes
    FROM pg_temp._stg_inline_raw
    GROUP BY tenant_id, table_name
  ) ir
  WHERE dt.tenant_id = ir.tenant_id AND dt.table_name = ir.table_name;

  -- E. Upsert final per-company snapshots
  WITH companies AS (
    SELECT c."tenantId"
    FROM public."Company" c
    WHERE v_scope IS NULL OR c."tenantId" = v_scope
  ),
  file_agg AS (
    SELECT
      tenant_id,
      COALESCE(pg_catalog.sum(bytes) FILTER (WHERE category = 'whatsappMediaBytes'), 0)::bigint AS whatsapp_media_bytes,
      COALESCE(pg_catalog.sum(bytes) FILTER (WHERE category = 'knowledgeBaseBytes'), 0)::bigint AS knowledge_base_bytes,
      COALESCE(pg_catalog.sum(bytes) FILTER (WHERE category = 'mailboxFilesBytes'), 0)::bigint AS mailbox_files_bytes,
      COALESCE(pg_catalog.sum(bytes) FILTER (WHERE category = 'documentUploadsBytes'), 0)::bigint AS document_uploads_bytes,
      COALESCE(pg_catalog.sum(bytes) FILTER (WHERE category = 'brandingLogoBytes'), 0)::bigint AS branding_logo_bytes,
      COALESCE(pg_catalog.sum(bytes) FILTER (WHERE category = 'pdfCacheBytes'), 0)::bigint AS pdf_cache_bytes,
      COALESCE(pg_catalog.sum(file_count) FILTER (WHERE category <> 'pdfCacheBytes'), 0)::integer AS file_count
    FROM pg_temp._stg_file_cat
    GROUP BY tenant_id
  ),
  db_agg AS (
    SELECT
      tenant_id,
      COALESCE(pg_catalog.sum(bytes), 0)::bigint AS db_bytes,
      COALESCE(pg_catalog.sum(row_count), 0)::bigint AS db_row_count
    FROM pg_temp._stg_db_tbl
    GROUP BY tenant_id
  ),
  ranked_tables AS (
    SELECT
      tenant_id,
      table_name,
      pg_catalog.sum(bytes)::bigint AS bytes,
      pg_catalog.sum(row_count)::bigint AS rows,
      pg_catalog.row_number() OVER (
        PARTITION BY tenant_id
        ORDER BY pg_catalog.sum(bytes) DESC, table_name ASC
      ) AS rn
    FROM pg_temp._stg_db_tbl
    GROUP BY tenant_id, table_name
    HAVING pg_catalog.sum(bytes) > 0
  ),
  top_tables_agg AS (
    SELECT
      tenant_id,
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('table', table_name, 'bytes', bytes, 'rows', rows)
        ORDER BY rn
      ) AS top_tables
    FROM ranked_tables
    WHERE rn <= 10
    GROUP BY tenant_id
  ),
  upserted AS (
    INSERT INTO public."CompanyStorageUsage" (
      "tenantId", "fileBytes", "dbBytes", "cacheBytes", "totalBytes",
      "fileCount", "dbRowCount", "breakdown", "computedAt", "updatedAt"
    )
    SELECT
      comp."tenantId",
      (COALESCE(fa.whatsapp_media_bytes, 0)
        + COALESCE(fa.knowledge_base_bytes, 0)
        + COALESCE(fa.mailbox_files_bytes, 0)
        + COALESCE(fa.document_uploads_bytes, 0)
        + COALESCE(fa.branding_logo_bytes, 0))::bigint AS file_bytes,
      COALESCE(da.db_bytes, 0)::bigint AS db_bytes,
      COALESCE(fa.pdf_cache_bytes, 0)::bigint AS cache_bytes,
      (COALESCE(fa.whatsapp_media_bytes, 0)
        + COALESCE(fa.knowledge_base_bytes, 0)
        + COALESCE(fa.mailbox_files_bytes, 0)
        + COALESCE(fa.document_uploads_bytes, 0)
        + COALESCE(fa.branding_logo_bytes, 0)
        + COALESCE(da.db_bytes, 0))::bigint AS total_bytes,
      COALESCE(fa.file_count, 0)::integer AS file_count,
      COALESCE(da.db_row_count, 0)::bigint AS db_row_count,
      pg_catalog.jsonb_build_object(
        'whatsappMediaBytes', COALESCE(fa.whatsapp_media_bytes, 0),
        'knowledgeBaseBytes', COALESCE(fa.knowledge_base_bytes, 0),
        'mailboxFilesBytes', COALESCE(fa.mailbox_files_bytes, 0),
        'documentUploadsBytes', COALESCE(fa.document_uploads_bytes, 0),
        'brandingLogoBytes', COALESCE(fa.branding_logo_bytes, 0),
        'databaseRecordsBytes', COALESCE(da.db_bytes, 0),
        'pdfCacheBytes', COALESCE(fa.pdf_cache_bytes, 0),
        'topTables', COALESCE(tt.top_tables, '[]'::jsonb)
      ) AS breakdown,
      now(),
      now()
    FROM companies comp
    LEFT JOIN file_agg fa ON fa.tenant_id = comp."tenantId"
    LEFT JOIN db_agg da ON da.tenant_id = comp."tenantId"
    LEFT JOIN top_tables_agg tt ON tt.tenant_id = comp."tenantId"
    ON CONFLICT ("tenantId") DO UPDATE
    SET
      "fileBytes" = EXCLUDED."fileBytes",
      "dbBytes" = EXCLUDED."dbBytes",
      "cacheBytes" = EXCLUDED."cacheBytes",
      "totalBytes" = EXCLUDED."totalBytes",
      "fileCount" = EXCLUDED."fileCount",
      "dbRowCount" = EXCLUDED."dbRowCount",
      "breakdown" = EXCLUDED."breakdown",
      "computedAt" = EXCLUDED."computedAt",
      "updatedAt" = EXCLUDED."updatedAt"
    RETURNING 1
  )
  SELECT pg_catalog.count(*)::integer INTO v_updated FROM upserted;

  RETURN v_updated;
END;
$$;

-- 5. Fast incremental file-delta updater called after uploads & deletes.
CREATE OR REPLACE FUNCTION public.adjust_company_file_storage_bytes(
  p_tenant_id text,
  p_category text,
  p_delta_bytes bigint,
  p_delta_files integer DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tenant text := nullif(pg_catalog.btrim(COALESCE(p_tenant_id, '')), '');
BEGIN
  IF v_tenant IS NULL THEN
    RETURN;
  END IF;
  IF p_category NOT IN (
    'whatsappMediaBytes',
    'knowledgeBaseBytes',
    'mailboxFilesBytes',
    'documentUploadsBytes',
    'brandingLogoBytes',
    'pdfCacheBytes'
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public."CompanyStorageUsage" ("tenantId")
  VALUES (v_tenant)
  ON CONFLICT ("tenantId") DO NOTHING;

  IF p_category = 'pdfCacheBytes' THEN
    UPDATE public."CompanyStorageUsage" u
    SET
      "cacheBytes" = GREATEST(0::bigint, u."cacheBytes" + p_delta_bytes),
      "breakdown" = pg_catalog.jsonb_set(
        COALESCE(u."breakdown", '{}'::jsonb),
        ARRAY['pdfCacheBytes'],
        pg_catalog.to_jsonb(GREATEST(0::bigint, COALESCE((u."breakdown"->>'pdfCacheBytes')::bigint, 0) + p_delta_bytes)),
        true
      ),
      "updatedAt" = now()
    WHERE u."tenantId" = v_tenant;
    RETURN;
  END IF;

  UPDATE public."CompanyStorageUsage" u
  SET
    "fileBytes" = GREATEST(0::bigint, u."fileBytes" + p_delta_bytes),
    "totalBytes" = GREATEST(0::bigint, u."fileBytes" + p_delta_bytes) + u."dbBytes",
    "fileCount" = GREATEST(0, u."fileCount" + p_delta_files),
    "breakdown" = pg_catalog.jsonb_set(
      COALESCE(u."breakdown", '{}'::jsonb),
      ARRAY[p_category],
      pg_catalog.to_jsonb(GREATEST(0::bigint, COALESCE((u."breakdown"->>p_category)::bigint, 0) + p_delta_bytes)),
      true
    ),
    "updatedAt" = now()
  WHERE u."tenantId" = v_tenant;
END;
$$;

-- 6. Single-round-trip user daily active time upsert with session & anti-inflation checks.
CREATE OR REPLACE FUNCTION public.record_user_activity_pulse(
  p_user_id text,
  p_session_version integer,
  p_day_key date,
  p_delta_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tenant_id text;
  v_role text;
  v_active boolean;
  v_sv integer;
  v_pkt_today date;
BEGIN
  IF COALESCE(pg_catalog.btrim(p_user_id), '') = '' THEN
    RETURN false;
  END IF;
  IF p_delta_seconds IS NULL OR p_delta_seconds < 1 OR p_delta_seconds > 900 THEN
    RETURN false;
  END IF;

  v_pkt_today := (pg_catalog.timezone('Asia/Karachi', now()))::date;
  IF p_day_key IS NULL OR p_day_key < (v_pkt_today - 1) OR p_day_key > (v_pkt_today + 1) THEN
    RETURN false;
  END IF;

  SELECT u."tenantId", u.role, u.active, COALESCE(u."sessionVersion", 0)
  INTO v_tenant_id, v_role, v_active, v_sv
  FROM public."AppUser" u
  WHERE u.id = p_user_id;

  IF NOT FOUND
     OR NOT COALESCE(v_active, false)
     OR v_sv <> COALESCE(p_session_version, 0)
     OR v_role = 'superadmin'
     OR COALESCE(pg_catalog.btrim(v_tenant_id), '') = '' THEN
    RETURN false;
  END IF;

  INSERT INTO public."UserDailyActivity" (
    "tenantId", "userId", "dayKey", "activeSeconds", "sessionCount",
    "firstSeenAt", "lastSeenAt", "lastFlushedAt", "flushCount"
  )
  VALUES (
    v_tenant_id,
    p_user_id,
    p_day_key,
    LEAST(86400, p_delta_seconds),
    1,
    now(),
    now(),
    now(),
    1
  )
  ON CONFLICT ("tenantId", "dayKey", "userId") DO UPDATE
  SET
    -- Credit is bounded by the wall-clock time that has actually passed since the last accepted
    -- pulse for this row (no flat grace): a client spamming this RPC gets ~0 extra credit per call
    -- instead of a free +15s each time, because lastFlushedAt is reset to now() on every call.
    "activeSeconds" = LEAST(
      86400,
      public."UserDailyActivity"."activeSeconds" + LEAST(
        p_delta_seconds,
        GREATEST(0, pg_catalog.floor(EXTRACT(EPOCH FROM (now() - public."UserDailyActivity"."lastFlushedAt")))::integer)
      )
    ),
    "sessionCount" = public."UserDailyActivity"."sessionCount" + CASE
      WHEN now() - public."UserDailyActivity"."lastSeenAt" > interval '30 minutes' THEN 1
      ELSE 0
    END,
    "lastSeenAt" = now(),
    "lastFlushedAt" = now(),
    "flushCount" = public."UserDailyActivity"."flushCount" + 1;

  RETURN true;
END;
$$;

-- 7. Grouped superadmin read RPCs.
CREATE OR REPLACE FUNCTION public.superadmin_storage_overview()
RETURNS TABLE (
  tenant_id text,
  company_name text,
  company_active boolean,
  plan_id text,
  plan_name text,
  plan_storage_limit_mb integer,
  override_mode text,
  override_limit_mb integer,
  storage_enforcement text,
  file_bytes bigint,
  db_bytes bigint,
  cache_bytes bigint,
  total_bytes bigint,
  file_count integer,
  db_row_count bigint,
  computed_at timestamptz,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    c."tenantId" AS tenant_id,
    c.name AS company_name,
    COALESCE(c.active, true) AS company_active,
    p.id AS plan_id,
    p.name AS plan_name,
    p."storageLimitMb" AS plan_storage_limit_mb,
    COALESCE(o."storageLimitMode", 'plan') AS override_mode,
    o."storageLimitMb" AS override_limit_mb,
    COALESCE(o."storageEnforcement", 'block_uploads') AS storage_enforcement,
    COALESCE(u."fileBytes", 0)::bigint AS file_bytes,
    COALESCE(u."dbBytes", 0)::bigint AS db_bytes,
    COALESCE(u."cacheBytes", 0)::bigint AS cache_bytes,
    COALESCE(u."totalBytes", 0)::bigint AS total_bytes,
    COALESCE(u."fileCount", 0)::integer AS file_count,
    COALESCE(u."dbRowCount", 0)::bigint AS db_row_count,
    u."computedAt" AS computed_at,
    u."updatedAt" AS updated_at
  FROM public."Company" c
  LEFT JOIN public."CompanyStorageUsage" u ON u."tenantId" = c."tenantId"
  LEFT JOIN public."CompanyPlan" cp ON cp."tenantId" = c."tenantId" AND cp.active = true
  LEFT JOIN public."Plan" p ON p.id = cp."planId"
  LEFT JOIN public."CompanyLimitOverride" o ON o."tenantId" = c."tenantId"
  ORDER BY COALESCE(u."totalBytes", 0) DESC, c.name ASC;
$$;

CREATE OR REPLACE FUNCTION public.superadmin_activity_summary(
  p_from_day date,
  p_to_day date,
  p_tenant_id text DEFAULT NULL
)
RETURNS TABLE (
  tenant_id text,
  company_name text,
  user_id text,
  user_name text,
  user_email text,
  user_role text,
  day_key date,
  active_seconds integer,
  session_count integer,
  first_seen_at timestamptz,
  last_seen_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    a."tenantId" AS tenant_id,
    COALESCE(c.name, a."tenantId") AS company_name,
    a."userId" AS user_id,
    COALESCE(u.name, 'Deleted user') AS user_name,
    COALESCE(u.email, '') AS user_email,
    COALESCE(u.role, 'staff') AS user_role,
    a."dayKey" AS day_key,
    a."activeSeconds" AS active_seconds,
    a."sessionCount" AS session_count,
    a."firstSeenAt" AS first_seen_at,
    a."lastSeenAt" AS last_seen_at
  FROM public."UserDailyActivity" a
  LEFT JOIN public."AppUser" u ON u.id = a."userId"
  LEFT JOIN public."Company" c ON c."tenantId" = a."tenantId"
  WHERE a."dayKey" BETWEEN p_from_day AND p_to_day
    AND (p_tenant_id IS NULL OR pg_catalog.btrim(p_tenant_id) = '' OR a."tenantId" = p_tenant_id)
  ORDER BY a."dayKey" DESC, a."activeSeconds" DESC, company_name ASC, user_name ASC;
$$;

-- Lock function execution strictly to service_role.
REVOKE ALL ON FUNCTION public.recompute_company_storage_usage(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.adjust_company_file_storage_bytes(text, text, bigint, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_user_activity_pulse(text, integer, date, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.superadmin_storage_overview() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.superadmin_activity_summary(date, date, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.recompute_company_storage_usage(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.adjust_company_file_storage_bytes(text, text, bigint, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_user_activity_pulse(text, integer, date, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.superadmin_storage_overview() TO service_role;
GRANT EXECUTE ON FUNCTION public.superadmin_activity_summary(date, date, text) TO service_role;

-- 8. Nightly Postgres-only rollup at 03:00 Asia/Karachi (22:00 UTC) + initial backfill.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule(
      'company-storage-nightly-rollup',
      '0 22 * * *',
      'SELECT public.recompute_company_storage_usage(NULL);'
    );
  END IF;
END $$;

SELECT public.recompute_company_storage_usage(NULL);
