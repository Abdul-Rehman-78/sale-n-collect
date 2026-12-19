CREATE INDEX IF NOT EXISTS "Receivable_tenant_open_due_idx"
  ON public."Receivable" ("tenantId", "dueDate")
  WHERE "deletedAt" IS NULL AND "status" NOT IN ('paid', 'written_off');

CREATE INDEX IF NOT EXISTS "WhatsAppBillingMessage_tenant_receivable_created_idx"
  ON public."WhatsAppBillingMessage" ("tenantId", "receivableId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "WhatsAppBillingMessage_tenant_status_created_idx"
  ON public."WhatsAppBillingMessage" ("tenantId", "status", "createdAt" DESC);
