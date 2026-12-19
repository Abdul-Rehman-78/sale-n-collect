-- Allow the ERP app (anon/service role via PostgREST) to use PurchaseDocumentImport.
-- Matches the open demo-tenant pattern used by other ERP tables.

ALTER TABLE "PurchaseDocumentImport" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "purchase_document_import_all" ON "PurchaseDocumentImport";

CREATE POLICY "purchase_document_import_all"
  ON "PurchaseDocumentImport"
  FOR ALL
  TO anon, authenticated, service_role
  USING (true)
  WITH CHECK (true);
