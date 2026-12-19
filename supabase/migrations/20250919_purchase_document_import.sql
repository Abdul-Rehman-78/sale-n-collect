-- Purchase document PDF import records (PO, GRN, purchase invoice)
CREATE TABLE IF NOT EXISTS "PurchaseDocumentImport" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL DEFAULT 'demo',
  "documentType" text NOT NULL,
  "fileName" text NOT NULL,
  "fileSize" integer NOT NULL,
  "mimeType" text NOT NULL DEFAULT 'application/pdf',
  "storagePath" text NOT NULL,
  "fileData" text NOT NULL DEFAULT '',
  "extractedData" jsonb,
  "extractionStatus" text NOT NULL DEFAULT 'pending',
  "extractionError" text NOT NULL DEFAULT '',
  "documentId" text,
  "createdAt" text NOT NULL DEFAULT '',
  "updatedAt" text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS "PurchaseDocumentImport_tenantId_idx"
  ON "PurchaseDocumentImport" ("tenantId");

CREATE INDEX IF NOT EXISTS "PurchaseDocumentImport_documentType_idx"
  ON "PurchaseDocumentImport" ("documentType");

ALTER TABLE "PurchaseDocumentImport" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "purchase_document_import_all" ON "PurchaseDocumentImport";

CREATE POLICY "purchase_document_import_all"
  ON "PurchaseDocumentImport"
  FOR ALL
  TO anon, authenticated, service_role
  USING (true)
  WITH CHECK (true);
