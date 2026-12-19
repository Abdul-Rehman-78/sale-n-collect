-- Document email automation (log + queue)

ALTER TABLE public."Party"
  ADD COLUMN IF NOT EXISTS "email" text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public."DocumentEmailLog" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL DEFAULT 'demo',
  "documentType" text NOT NULL,
  "documentId" text NOT NULL,
  "eventKey" text NOT NULL,
  "recipientTo" text NOT NULL DEFAULT '',
  "recipientCc" text NOT NULL DEFAULT '',
  "recipientBcc" text NOT NULL DEFAULT '',
  "fromEmail" text NOT NULL DEFAULT '',
  "subject" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'queued',
  "errorMessage" text NOT NULL DEFAULT '',
  "attempts" integer NOT NULL DEFAULT 0,
  "maxAttempts" integer NOT NULL DEFAULT 5,
  "providerMessageId" text NOT NULL DEFAULT '',
  "sentByUserId" text,
  "sentByLabel" text NOT NULL DEFAULT 'automation',
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  "sentAt" timestamptz,
  "nextAttemptAt" timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS "DocumentEmailLog_idempotency"
  ON public."DocumentEmailLog" ("tenantId", "documentType", "documentId", "eventKey");

CREATE INDEX IF NOT EXISTS "DocumentEmailLog_document"
  ON public."DocumentEmailLog" ("tenantId", "documentType", "documentId");

CREATE INDEX IF NOT EXISTS "DocumentEmailLog_status"
  ON public."DocumentEmailLog" ("tenantId", "status", "nextAttemptAt");

-- Rollback:
-- DROP INDEX IF EXISTS public."DocumentEmailLog_status";
-- DROP INDEX IF EXISTS public."DocumentEmailLog_document";
-- DROP INDEX IF EXISTS public."DocumentEmailLog_idempotency";
-- DROP TABLE IF EXISTS public."DocumentEmailLog";
-- ALTER TABLE public."Party" DROP COLUMN IF EXISTS "email";
