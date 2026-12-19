-- Collections: a bank statement credit can be split across the client's open electricity and
-- monthly rental bills. One row per (credit, bill). Apply to the dev Supabase project first;
-- do not apply to production until tested.

CREATE TABLE IF NOT EXISTS public."CollectionBankStatementAllocation" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "statementId" text NOT NULL REFERENCES public."CollectionBankStatement" ("id") ON DELETE CASCADE,
  "transactionId" text NOT NULL REFERENCES public."CollectionBankStatementTransaction" ("id") ON DELETE CASCADE,
  "receivableId" text NOT NULL,
  "billKind" text NOT NULL DEFAULT '',
  "referenceNo" text NOT NULL DEFAULT '',
  "amount" numeric NOT NULL DEFAULT 0,
  "paymentId" text,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "CollectionBankStatementAllocation_statement"
  ON public."CollectionBankStatementAllocation" ("statementId");

CREATE INDEX IF NOT EXISTS "CollectionBankStatementAllocation_transaction"
  ON public."CollectionBankStatementAllocation" ("transactionId");

-- Same as the other Collections tables: RLS on with no policies. The app reaches these
-- tables with the service-role key; anon and authenticated clients get no access.
ALTER TABLE public."CollectionBankStatementAllocation" ENABLE ROW LEVEL SECURITY;

-- Rollback:
-- DROP TABLE IF EXISTS public."CollectionBankStatementAllocation";
