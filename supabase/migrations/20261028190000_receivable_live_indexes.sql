-- Live receivable lists filter out soft-deletes. These partial indexes match that read.

CREATE INDEX IF NOT EXISTS "Receivable_live_created"
  ON public."Receivable" ("tenantId", "createdAt" DESC)
  WHERE "deletedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "Receivable_live_cadence"
  ON public."Receivable" ("tenantId", "cadence")
  WHERE "deletedAt" IS NULL;
