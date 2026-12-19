BEGIN;

-- Store Meta Cloud API status webhook pricing metadata (PMP model) for accurate local estimation.
ALTER TABLE public."WhatsAppBillingMessage"
  ADD COLUMN IF NOT EXISTS "pricingBillable" boolean,
  ADD COLUMN IF NOT EXISTS "pricingCategory" text,
  ADD COLUMN IF NOT EXISTS "pricingModel" text;

ALTER TABLE public."WhatsAppInboxReceipt"
  ADD COLUMN IF NOT EXISTS "pricingBillable" boolean,
  ADD COLUMN IF NOT EXISTS "pricingCategory" text,
  ADD COLUMN IF NOT EXISTS "pricingModel" text;

-- Partial composite index for tenant-scoped monthly outbound message aggregation.
CREATE INDEX IF NOT EXISTS "WhatsAppInboxMessage_tenant_outbound_created_idx"
  ON public."WhatsAppInboxMessage" ("tenantId", "createdAt" DESC)
  WHERE direction = 'outbound';

-- Append-only event log capturing organization outbound WhatsApp sends across non-billing senders
-- (document sends, invites, welcome alerts, handoff alerts, fiscalize notifications).
CREATE TABLE IF NOT EXISTS public."WhatsAppApiUsageEvent" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" text NOT NULL,
  "providerMessageId" text NOT NULL DEFAULT '',
  "accountSource" text NOT NULL DEFAULT 'platform',
  "phoneNumberId" text NOT NULL DEFAULT '',
  recipient text NOT NULL DEFAULT '',
  "templateName" text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'utility',
  status text NOT NULL DEFAULT 'sent',
  "pricingBillable" boolean,
  "pricingCategory" text,
  "pricingModel" text,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "WhatsAppApiUsageEvent_tenant_created_idx"
  ON public."WhatsAppApiUsageEvent" ("tenantId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "WhatsAppApiUsageEvent_provider_idx"
  ON public."WhatsAppApiUsageEvent" ("providerMessageId")
  WHERE "providerMessageId" <> '';

ALTER TABLE public."WhatsAppApiUsageEvent" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."WhatsAppApiUsageEvent" FROM anon, authenticated;
GRANT ALL ON public."WhatsAppApiUsageEvent" TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
