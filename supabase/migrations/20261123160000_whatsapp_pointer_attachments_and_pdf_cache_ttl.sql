BEGIN;

SET LOCAL lock_timeout = '5s';

-- 1. Pointer metadata on WhatsAppInboxAttachment for on-demand ERP/Collections PDFs
ALTER TABLE public."WhatsAppInboxAttachment"
  ADD COLUMN IF NOT EXISTS "sourceKind" text
    CHECK ("sourceKind" IS NULL OR "sourceKind" IN ('collection_invoice', 'collection_tax_return', 'erp_document')),
  ADD COLUMN IF NOT EXISTS "sourceRef" jsonb;

CREATE INDEX IF NOT EXISTS "WhatsAppInboxAttachment_tenant_source_kind_idx"
  ON public."WhatsAppInboxAttachment" ("tenantId", "sourceKind")
  WHERE "sourceKind" IS NOT NULL;

-- 2. Read-only service-role helper to list expired collection-pdf-cache paths for Storage API deletion
CREATE OR REPLACE FUNCTION public.list_expired_collection_pdf_cache_paths(
  p_ttl_days integer DEFAULT 14,
  p_limit integer DEFAULT 500
)
RETURNS TABLE (object_name text, tenant_id text, size_bytes bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    o.name AS object_name,
    pg_catalog.split_part(o.name, '/', 1) AS tenant_id,
    COALESCE((o.metadata->>'size')::bigint, 0)::bigint AS size_bytes
  FROM storage.objects o
  WHERE o.bucket_id = 'collection-pdf-cache'
    AND o.created_at < now() - pg_catalog.make_interval(days => GREATEST(1, COALESCE(p_ttl_days, 14)))
  ORDER BY o.created_at ASC
  LIMIT LEAST(1000, GREATEST(1, COALESCE(p_limit, 500)));
$$;

REVOKE ALL ON FUNCTION public.list_expired_collection_pdf_cache_paths(integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_expired_collection_pdf_cache_paths(integer, integer)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
