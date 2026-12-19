-- Link a Receivable to the recurring plan / billing run that produced it.
-- Before this, the only link was RecurringBillingRun."receivableId", so recurring
-- invoices were indistinguishable from one-off receivables in billing lists.

ALTER TABLE public."Receivable"
  ADD COLUMN IF NOT EXISTS "recurringPlanId" text,
  ADD COLUMN IF NOT EXISTS "recurringRunId" text;

CREATE INDEX IF NOT EXISTS "Receivable_tenant_recurring_plan"
  ON public."Receivable" ("tenantId", "recurringPlanId")
  WHERE "recurringPlanId" IS NOT NULL;

-- Backfill from existing runs (latest generated run wins when a receivable is referenced twice).
UPDATE public."Receivable" r
SET "recurringPlanId" = b."planId",
    "recurringRunId" = b."id"
FROM (
  SELECT DISTINCT ON ("receivableId") "receivableId", "planId", "id"
  FROM public."RecurringBillingRun"
  WHERE "receivableId" IS NOT NULL AND "status" = 'generated'
  ORDER BY "receivableId", "triggeredAt" DESC
) b
WHERE b."receivableId" = r."id"
  AND r."recurringPlanId" IS NULL;

-- Receivables created by Generate always carry source = 'recurring'; keep that in sync for any run-linked row.
UPDATE public."Receivable"
SET "source" = 'recurring'
WHERE "recurringPlanId" IS NOT NULL AND "source" <> 'recurring';
