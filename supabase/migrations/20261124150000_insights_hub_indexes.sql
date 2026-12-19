-- Insights hub reads.
-- 1. Bank transactions are read per company from the start of the lookback window (txnDate >= since).
-- 2. The operations widget reads the most recent imports that still need review or failed.
-- Both are IF NOT EXISTS and small, so this runs in one transaction on the dev project.

CREATE INDEX IF NOT EXISTS "CollectionBankStatementTransaction_tenant_txnDate_idx"
  ON public."CollectionBankStatementTransaction" ("tenantId", "txnDate");

CREATE INDEX IF NOT EXISTS "PurchaseDocumentImport_tenant_review_created_idx"
  ON public."PurchaseDocumentImport" ("tenantId", "createdAt" DESC)
  WHERE "extractionStatus" IN ('needs_review', 'failed');
