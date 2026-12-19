-- WhatsApp billing reminders for Collections receivables.
-- Parties live on Receivable, so opt-out is a column there rather than a Party flag.

ALTER TABLE public."Receivable"
  ADD COLUMN IF NOT EXISTS "doNotMessage" boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public."WhatsAppBillingTemplate" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "name" text NOT NULL,
  "metaTemplateName" text NOT NULL,
  "language" text NOT NULL DEFAULT 'en',
  "body" text NOT NULL,
  "variableKeys" text NOT NULL DEFAULT '[]',
  "paymentInstructions" text NOT NULL DEFAULT '',
  "isDefault" boolean NOT NULL DEFAULT false,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppBillingTemplate_meta"
  ON public."WhatsAppBillingTemplate" ("tenantId", "metaTemplateName");

CREATE TABLE IF NOT EXISTS public."WhatsAppBillingAutomation" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "name" text NOT NULL,
  "frequency" text NOT NULL,
  "weekday" integer,
  "dayOfMonth" integer,
  "timeOfDay" text NOT NULL DEFAULT '09:00',
  "timezone" text NOT NULL DEFAULT 'Asia/Karachi',
  "audience" text NOT NULL DEFAULT 'filters',
  "receivableIds" text NOT NULL DEFAULT '[]',
  "filtersJson" text NOT NULL DEFAULT '{}',
  "templateId" text NOT NULL,
  "isActive" boolean NOT NULL DEFAULT true,
  "lastRunAt" timestamptz,
  "nextRunAt" timestamptz,
  "createdBy" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "WhatsAppBillingAutomation_due"
  ON public."WhatsAppBillingAutomation" ("tenantId", "isActive", "nextRunAt");

CREATE TABLE IF NOT EXISTS public."WhatsAppBillingMessage" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "receivableId" text,
  "phone" text NOT NULL DEFAULT '',
  "templateId" text,
  "automationId" text,
  "providerMessageId" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'queued',
  "error" text NOT NULL DEFAULT '',
  "cycleKey" text NOT NULL DEFAULT '',
  "trigger" text NOT NULL DEFAULT 'manual',
  "triggeredBy" text NOT NULL DEFAULT '',
  "createdBy" text,
  "partyName" text NOT NULL DEFAULT '',
  "invoiceNo" text NOT NULL DEFAULT '',
  "balanceAmount" numeric NOT NULL DEFAULT 0,
  "sentAt" timestamptz,
  "deliveredAt" timestamptz,
  "readAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppBillingMessage_cycle"
  ON public."WhatsAppBillingMessage" ("tenantId", "receivableId", "cycleKey")
  WHERE "receivableId" IS NOT NULL AND "cycleKey" <> '';

CREATE INDEX IF NOT EXISTS "WhatsAppBillingMessage_provider"
  ON public."WhatsAppBillingMessage" ("providerMessageId");

CREATE INDEX IF NOT EXISTS "WhatsAppBillingMessage_tenant_created"
  ON public."WhatsAppBillingMessage" ("tenantId", "createdAt");
