-- Collections: bank statement uploads (PDF via Firecrawl Markdown, or Excel/CSV).
-- Apply to the dev Supabase project first; do not apply to production until tested.

CREATE TABLE IF NOT EXISTS public."CollectionBankStatement" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "fileName" text NOT NULL DEFAULT '',
  "mimeType" text NOT NULL DEFAULT '',
  "sourceKind" text NOT NULL DEFAULT 'excel',
  "fileData" text NOT NULL DEFAULT '',
  "markdown" text NOT NULL DEFAULT '',
  "bankName" text NOT NULL DEFAULT '',
  "accountLast4" text NOT NULL DEFAULT '',
  "periodFrom" date,
  "periodTo" date,
  "openingBalance" numeric,
  "closingBalance" numeric,
  "totalCredits" numeric NOT NULL DEFAULT 0,
  "totalDebits" numeric NOT NULL DEFAULT 0,
  "rowCount" integer NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'processing',
  "reconciliation" text NOT NULL DEFAULT '{}',
  "error" text NOT NULL DEFAULT '',
  "uploadedBy" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  "appliedAt" timestamptz
);

CREATE INDEX IF NOT EXISTS "CollectionBankStatement_tenant"
  ON public."CollectionBankStatement" ("tenantId", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS public."CollectionBankStatementTransaction" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "statementId" text NOT NULL REFERENCES public."CollectionBankStatement" ("id") ON DELETE CASCADE,
  "rowIndex" integer NOT NULL DEFAULT 0,
  "txnDate" date,
  "description" text NOT NULL DEFAULT '',
  "reference" text NOT NULL DEFAULT '',
  "debit" numeric NOT NULL DEFAULT 0,
  "credit" numeric NOT NULL DEFAULT 0,
  "balance" numeric,
  "dedupeKey" text NOT NULL DEFAULT '',
  "flags" text NOT NULL DEFAULT '',
  "ignored" boolean NOT NULL DEFAULT false,
  "matchedReceivableId" text,
  "matchSource" text NOT NULL DEFAULT '',
  "paymentId" text,
  "applyError" text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS "CollectionBankStatementTransaction_statement"
  ON public."CollectionBankStatementTransaction" ("statementId", "rowIndex");

CREATE INDEX IF NOT EXISTS "CollectionBankStatementTransaction_dedupe"
  ON public."CollectionBankStatementTransaction" ("tenantId", "dedupeKey");

-- Same as the other Collections tables: RLS on with no policies. The app reaches these
-- tables with the service-role key; anon and authenticated clients get no access.
ALTER TABLE public."CollectionBankStatement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CollectionBankStatementTransaction" ENABLE ROW LEVEL SECURITY;

-- Rollback:
-- DROP TABLE IF EXISTS public."CollectionBankStatementTransaction";
-- DROP TABLE IF EXISTS public."CollectionBankStatement";
