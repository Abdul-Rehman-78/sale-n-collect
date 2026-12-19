-- Email billing reminders for Collections receivables (mirrors WhatsApp Billing).
-- Uses Receivable.contactEmail and Receivable.doNotMessage; recipients are editable per send.

CREATE TABLE IF NOT EXISTS public."EmailBillingTemplate" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "name" text NOT NULL,
  "subject" text NOT NULL,
  "body" text NOT NULL,
  "isDefault" boolean NOT NULL DEFAULT false,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "EmailBillingTemplate_tenant_name"
  ON public."EmailBillingTemplate" ("tenantId", "name");

CREATE TABLE IF NOT EXISTS public."EmailBillingAutomation" (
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

CREATE INDEX IF NOT EXISTS "EmailBillingAutomation_due"
  ON public."EmailBillingAutomation" ("tenantId", "isActive", "nextRunAt");

CREATE TABLE IF NOT EXISTS public."EmailBillingMessage" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "receivableId" text,
  "email" text NOT NULL DEFAULT '',
  "cc" text NOT NULL DEFAULT '',
  "subject" text NOT NULL DEFAULT '',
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
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "EmailBillingMessage_cycle"
  ON public."EmailBillingMessage" ("tenantId", "receivableId", "cycleKey")
  WHERE "receivableId" IS NOT NULL AND "cycleKey" <> '';

CREATE INDEX IF NOT EXISTS "EmailBillingMessage_tenant_created"
  ON public."EmailBillingMessage" ("tenantId", "createdAt");
