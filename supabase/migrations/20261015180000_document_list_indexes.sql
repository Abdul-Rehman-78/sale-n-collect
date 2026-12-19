CREATE INDEX IF NOT EXISTS "Document_tenant_type_created_idx"
  ON public."Document" ("tenantId", "type", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "Document_tenant_type_number_idx"
  ON public."Document" ("tenantId", "type", "number");
CREATE INDEX IF NOT EXISTS "Document_tenant_date_idx"
  ON public."Document" ("tenantId", "date" DESC);
CREATE INDEX IF NOT EXISTS "DocumentLine_documentId_idx"
  ON public."DocumentLine" ("documentId");
CREATE INDEX IF NOT EXISTS "FbrSubmissionLog_invoice_submitted_idx"
  ON public."FbrSubmissionLog" ("invoiceId", "submittedAt" DESC);
CREATE INDEX IF NOT EXISTS "Party_tenant_kind_idx"
  ON public."Party" ("tenantId", "kind");
CREATE INDEX IF NOT EXISTS "Item_tenant_idx"
  ON public."Item" ("tenantId");
