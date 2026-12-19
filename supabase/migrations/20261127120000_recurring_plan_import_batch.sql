-- Link bulk-imported recurring plans to CollectionImportBatch for create-only rollback

ALTER TABLE public."RecurringPlan"
  ADD COLUMN IF NOT EXISTS "importBatchId" text;

CREATE INDEX IF NOT EXISTS "RecurringPlan_tenant_importBatch"
  ON public."RecurringPlan" ("tenantId", "importBatchId")
  WHERE "importBatchId" IS NOT NULL;
