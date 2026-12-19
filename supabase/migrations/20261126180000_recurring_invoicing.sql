-- Monthly Recurring Invoicing (Collections module)

CREATE TABLE IF NOT EXISTS public."RecurringPlan" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "partyId" text NOT NULL,
  "partyName" text NOT NULL DEFAULT '',
  "invoiceMode" text NOT NULL DEFAULT 'sale_invoice'
    CHECK ("invoiceMode" IN ('sale_invoice', 'collection_receivable')),
  "description" text NOT NULL DEFAULT '',
  "serviceNames" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "subtotal" numeric(14,2) NOT NULL DEFAULT 0,
  "taxAmount" numeric(14,2) NOT NULL DEFAULT 0,
  "monthlyAmount" numeric(14,2) NOT NULL DEFAULT 0,
  "startDate" date NOT NULL,
  "endDate" date,
  "billingDay" smallint NOT NULL DEFAULT 1 CHECK ("billingDay" BETWEEN 1 AND 28),
  "isLastDayOfMonth" boolean NOT NULL DEFAULT false,
  "status" text NOT NULL DEFAULT 'active'
    CHECK ("status" IN ('active', 'paused', 'cancelled')),
  "postingBehavior" text NOT NULL DEFAULT 'draft'
    CHECK ("postingBehavior" IN ('draft', 'post')),
  "submitToFbr" boolean NOT NULL DEFAULT false,
  "sendEmailOnPost" boolean NOT NULL DEFAULT false,
  "sendWhatsAppOnPost" boolean NOT NULL DEFAULT false,
  "createdBy" text,
  "createdByName" text NOT NULL DEFAULT '',
  "updatedBy" text,
  "updatedByName" text NOT NULL DEFAULT '',
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "RecurringPlan_tenant_status"
  ON public."RecurringPlan" ("tenantId", "status");
CREATE INDEX IF NOT EXISTS "RecurringPlan_tenant_party"
  ON public."RecurringPlan" ("tenantId", "partyId");

CREATE TABLE IF NOT EXISTS public."RecurringPlanService" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "planId" text NOT NULL REFERENCES public."RecurringPlan" ("id") ON DELETE CASCADE,
  "itemId" text NOT NULL,
  "itemName" text NOT NULL DEFAULT '',
  "description" text NOT NULL DEFAULT '',
  "hsCode" text NOT NULL DEFAULT '',
  "uomCode" text NOT NULL DEFAULT 'pcs',
  "qty" numeric(12,4) NOT NULL DEFAULT 1,
  "rate" numeric(14,2) NOT NULL DEFAULT 0,
  "taxRate" numeric(6,2) NOT NULL DEFAULT 0,
  "saleType" text NOT NULL DEFAULT 'Services',
  "sortOrder" integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS "RecurringPlanService_plan"
  ON public."RecurringPlanService" ("planId", "sortOrder");
CREATE INDEX IF NOT EXISTS "RecurringPlanService_tenant_item"
  ON public."RecurringPlanService" ("tenantId", "itemId");

CREATE TABLE IF NOT EXISTS public."RecurringBillingRun" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "planId" text NOT NULL REFERENCES public."RecurringPlan" ("id") ON DELETE CASCADE,
  "billingMonth" text NOT NULL,
  "billingDate" date NOT NULL,
  "invoiceMode" text NOT NULL
    CHECK ("invoiceMode" IN ('sale_invoice', 'collection_receivable')),
  "status" text NOT NULL DEFAULT 'generated'
    CHECK ("status" IN ('generating', 'generated', 'failed', 'skipped')),
  "documentId" text,
  "documentNo" text NOT NULL DEFAULT '',
  "receivableId" text,
  "collectionInvoiceId" text,
  "amount" numeric(14,2) NOT NULL DEFAULT 0,
  "fbrOutcome" text NOT NULL DEFAULT 'not_applicable'
    CHECK ("fbrOutcome" IN ('not_applicable', 'pending_submission', 'fiscalized', 'failed')),
  "fbrMessage" text NOT NULL DEFAULT '',
  "emailOutcome" text NOT NULL DEFAULT 'not_applicable'
    CHECK ("emailOutcome" IN ('not_applicable', 'sent', 'failed', 'skipped')),
  "emailMessage" text NOT NULL DEFAULT '',
  "whatsappOutcome" text NOT NULL DEFAULT 'not_applicable'
    CHECK ("whatsappOutcome" IN ('not_applicable', 'sent', 'failed', 'skipped')),
  "whatsappMessage" text NOT NULL DEFAULT '',
  "errorMessage" text NOT NULL DEFAULT '',
  "triggeredBy" text,
  "triggeredByName" text NOT NULL DEFAULT '',
  "triggeredAt" timestamptz NOT NULL DEFAULT now()
);

-- DB-level duplicate prevention: at most one active/completed generation per plan per YYYY-MM
CREATE UNIQUE INDEX IF NOT EXISTS "RecurringBillingRun_plan_month_unique"
  ON public."RecurringBillingRun" ("tenantId", "planId", "billingMonth")
  WHERE "status" IN ('generating', 'generated');

CREATE INDEX IF NOT EXISTS "RecurringBillingRun_plan_month_desc"
  ON public."RecurringBillingRun" ("tenantId", "planId", "billingMonth" DESC);
CREATE INDEX IF NOT EXISTS "RecurringBillingRun_tenant_month"
  ON public."RecurringBillingRun" ("tenantId", "billingMonth");

ALTER TABLE public."RecurringPlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RecurringPlanService" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RecurringBillingRun" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "recurring_plan_service_role" ON public."RecurringPlan";
CREATE POLICY "recurring_plan_service_role" ON public."RecurringPlan"
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "recurring_plan_service_service_role" ON public."RecurringPlanService";
CREATE POLICY "recurring_plan_service_service_role" ON public."RecurringPlanService"
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "recurring_billing_run_service_role" ON public."RecurringBillingRun";
CREATE POLICY "recurring_billing_run_service_role" ON public."RecurringBillingRun"
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public."RecurringPlan" FROM anon, authenticated;
REVOKE ALL ON TABLE public."RecurringPlanService" FROM anon, authenticated;
REVOKE ALL ON TABLE public."RecurringBillingRun" FROM anon, authenticated;
