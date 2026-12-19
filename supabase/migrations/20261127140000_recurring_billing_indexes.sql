-- Performance indexes for RecurringBillingRun lookups (FBR gate and Invoices list)

CREATE INDEX IF NOT EXISTS "RecurringBillingRun_tenant_receivable"
  ON public."RecurringBillingRun" ("tenantId", "receivableId")
  WHERE "receivableId" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "RecurringBillingRun_tenant_document"
  ON public."RecurringBillingRun" ("tenantId", "documentId")
  WHERE "documentId" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "RecurringBillingRun_tenant_status_triggered"
  ON public."RecurringBillingRun" ("tenantId", "status", "triggeredAt" DESC);
