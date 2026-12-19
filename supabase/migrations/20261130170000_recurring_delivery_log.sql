-- Recurring invoicing: one row per delivery attempt (email or WhatsApp) of a recurring invoice.
-- Powers the "Delivery history" tab. Written by the shared send code (manual sends, generation sends and the
-- daily scheduler), so sale-invoice WhatsApp sends, which leave no other per-send record, are covered too.
--
-- Backfill: one row per channel outcome already stored on a generated run, stamped with the run time.

CREATE TABLE IF NOT EXISTS public."RecurringDeliveryLog" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "runId" text NOT NULL REFERENCES public."RecurringBillingRun" ("id") ON DELETE CASCADE,
  "planId" text NOT NULL,
  "partyName" text NOT NULL DEFAULT '',
  "invoiceMode" text NOT NULL
    CHECK ("invoiceMode" IN ('sale_invoice', 'collection_receivable')),
  "billingMonth" text NOT NULL,
  "documentNo" text NOT NULL DEFAULT '',
  "channel" text NOT NULL CHECK ("channel" IN ('email', 'whatsapp')),
  "status" text NOT NULL CHECK ("status" IN ('sent', 'failed', 'skipped')),
  "recipient" text NOT NULL DEFAULT '',
  "message" text NOT NULL DEFAULT '',
  "trigger" text NOT NULL DEFAULT 'manual'
    CHECK ("trigger" IN ('manual', 'generation', 'scheduler')),
  "actorName" text NOT NULL DEFAULT '',
  "attempt" integer,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "RecurringDeliveryLog_tenant_created"
  ON public."RecurringDeliveryLog" ("tenantId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "RecurringDeliveryLog_tenant_run"
  ON public."RecurringDeliveryLog" ("tenantId", "runId");

ALTER TABLE public."RecurringDeliveryLog" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "recurring_delivery_log_service_role" ON public."RecurringDeliveryLog";
CREATE POLICY "recurring_delivery_log_service_role" ON public."RecurringDeliveryLog"
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public."RecurringDeliveryLog" FROM anon, authenticated;

-- Backfill from stored run outcomes (idempotent: only when the log is still empty).
INSERT INTO public."RecurringDeliveryLog"
  ("id", "tenantId", "runId", "planId", "partyName", "invoiceMode", "billingMonth", "documentNo",
   "channel", "status", "recipient", "message", "trigger", "actorName", "createdAt")
SELECT gen_random_uuid()::text, r."tenantId", r."id", r."planId", coalesce(p."partyName", ''), r."invoiceMode",
       r."billingMonth", r."documentNo", c.channel, c.outcome, '', c.message, 'generation',
       coalesce(nullif(r."triggeredByName", ''), ''), r."triggeredAt"
FROM public."RecurringBillingRun" r
LEFT JOIN public."RecurringPlan" p ON p."id" = r."planId"
CROSS JOIN LATERAL (VALUES
  ('email', r."emailOutcome", r."emailMessage"),
  ('whatsapp', r."whatsappOutcome", r."whatsappMessage")
) AS c(channel, outcome, message)
WHERE r."status" = 'generated'
  AND c.outcome IN ('sent', 'failed', 'skipped')
  AND NOT EXISTS (SELECT 1 FROM public."RecurringDeliveryLog");
