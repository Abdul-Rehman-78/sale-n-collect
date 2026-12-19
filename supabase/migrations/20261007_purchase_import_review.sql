-- Purchase import human review (dev only — apply on jadeedx-erp-dev first)

ALTER TABLE "PurchaseDocumentImport"
  ADD COLUMN IF NOT EXISTS "reviewedData" jsonb;

-- Backfill status values from legacy "completed"
UPDATE "PurchaseDocumentImport"
SET "extractionStatus" = 'linked'
WHERE "extractionStatus" = 'completed'
  AND "documentId" IS NOT NULL;

UPDATE "PurchaseDocumentImport"
SET "extractionStatus" = 'needs_review'
WHERE "extractionStatus" = 'completed'
  AND "documentId" IS NULL;
