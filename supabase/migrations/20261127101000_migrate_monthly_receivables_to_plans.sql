-- One-time: fold legacy Receivable.cadence = 'monthly' rows into Recurring Invoicing.
-- The Monthly tabs in WhatsApp / Email Billing and the board's Monthly lane are retired.
--
-- For every tenant + party with monthly receivables this creates ONE paused collection-mode
-- RecurringPlan (paused so nothing auto-bills until reviewed), records each existing receivable
-- as that month's generated run (so Generate cannot duplicate it), then resets the receivable to
-- cadence = 'once' and links it to the plan.
--
-- Idempotent: only touches rows still marked monthly; plan ids are deterministic.
-- Reverse: plans have description 'Migrated from monthly billing'; runs are ids 'rec-mig-run-<receivableId>'.

CREATE TEMP TABLE _legacy_monthly ON COMMIT DROP AS
SELECT
  r."id" AS receivable_id,
  r."tenantId",
  r."partyId",
  r."partyName",
  r."description",
  r."amountTotal",
  r."taxAmount",
  r."dueDate",
  coalesce(r."invoiceDate", r."dueDate", r."createdAt"::date) AS bill_date,
  'rec-mig-' || md5(r."tenantId" || ':' || r."partyId") AS plan_id
FROM public."Receivable" r
WHERE r."cadence" = 'monthly'
  AND r."deletedAt" IS NULL
  AND r."partyId" IS NOT NULL;

INSERT INTO public."RecurringPlan" (
  "id", "tenantId", "partyId", "partyName", "invoiceMode", "description", "serviceNames",
  "subtotal", "taxAmount", "monthlyAmount", "startDate", "billingDay", "isLastDayOfMonth",
  "status", "postingBehavior", "submitToFbr", "sendEmailOnPost", "sendWhatsAppOnPost",
  "createdByName", "updatedByName"
)
SELECT
  plan_id, "tenantId", "partyId", "partyName", 'collection_receivable',
  'Migrated from monthly billing',
  jsonb_build_array(coalesce(nullif(btrim("description"), ''), 'Monthly billing')),
  greatest("amountTotal" - "taxAmount", 0), "taxAmount", "amountTotal",
  date_trunc('month', bill_date)::date,
  least(greatest(extract(day FROM coalesce("dueDate", bill_date))::int, 1), 28),
  false,
  'paused', 'draft', false, false, false,
  'Migration', 'Migration'
FROM (
  SELECT DISTINCT ON (plan_id) *
  FROM _legacy_monthly
  ORDER BY plan_id, bill_date DESC, receivable_id
) latest
ON CONFLICT ("id") DO NOTHING;

INSERT INTO public."RecurringBillingRun" (
  "id", "tenantId", "planId", "billingMonth", "billingDate", "invoiceMode", "status",
  "documentNo", "receivableId", "collectionInvoiceId", "amount", "triggeredByName"
)
SELECT
  'rec-mig-run-' || rs.receivable_id, rs."tenantId", rs.plan_id, to_char(rs.bill_date, 'YYYY-MM'), rs.bill_date,
  'collection_receivable', 'generated',
  coalesce(ci."invoiceNo", ''), rs.receivable_id, ci."id", rs."amountTotal", 'Migration'
FROM (
  SELECT DISTINCT ON (plan_id, to_char(bill_date, 'YYYY-MM')) *
  FROM _legacy_monthly
  ORDER BY plan_id, to_char(bill_date, 'YYYY-MM'), receivable_id
) rs
LEFT JOIN LATERAL (
  SELECT c."id", c."invoiceNo"
  FROM public."CollectionInvoice" c
  WHERE c."receivableId" = rs.receivable_id AND c."status" <> 'void' AND c."mergedIntoId" IS NULL
  ORDER BY c."createdAt" DESC
  LIMIT 1
) ci ON true
ON CONFLICT DO NOTHING;

UPDATE public."Receivable" r
SET "cadence" = 'once',
    "boardStage" = CASE WHEN r."status" IN ('paid', 'written_off') OR r."boardStage" IS NOT NULL THEN r."boardStage" ELSE 'recurring' END,
    "recurringPlanId" = l.plan_id,
    "recurringRunId" = (SELECT b."id" FROM public."RecurringBillingRun" b WHERE b."receivableId" = r."id" LIMIT 1),
    "updatedAt" = now()
FROM _legacy_monthly l
WHERE l.receivable_id = r."id";
