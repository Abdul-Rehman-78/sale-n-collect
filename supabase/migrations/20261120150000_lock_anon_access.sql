-- Tenant isolation lives in the app layer (service-role client + tenantId scoping), so the public
-- anon / authenticated PostgREST roles must have no access to any public table.
-- Fixes PurchaseDocumentImport, whose policy allowed anon to read/write every company's rows.

DROP POLICY IF EXISTS "purchase_document_import_all" ON public."PurchaseDocumentImport";
ALTER TABLE public."PurchaseDocumentImport" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "purchase_document_import_service_role"
  ON public."PurchaseDocumentImport"
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
