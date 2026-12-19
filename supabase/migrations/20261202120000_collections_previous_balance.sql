-- Previous balance carried onto a collection invoice.
-- Receivable."amountTotal" and CollectionInvoice."total" stay the payable total
-- (current charges + previous balance), so every total in PDFs, WhatsApp, email
-- and the board stays correct. These columns keep the breakdown.
-- RecurringPlan."previousBalance" is one-time: the next generated invoice takes it, then it resets to 0.

ALTER TABLE public."Receivable"
  ADD COLUMN IF NOT EXISTS "previousBalance" numeric NOT NULL DEFAULT 0;
ALTER TABLE public."CollectionInvoice"
  ADD COLUMN IF NOT EXISTS "previousBalance" numeric NOT NULL DEFAULT 0;
ALTER TABLE public."RecurringPlan"
  ADD COLUMN IF NOT EXISTS "previousBalance" numeric(14,2) NOT NULL DEFAULT 0;

DO $$ BEGIN
  ALTER TABLE public."Receivable"
    ADD CONSTRAINT "Receivable_previousBalance_nonneg" CHECK ("previousBalance" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public."CollectionInvoice"
    ADD CONSTRAINT "CollectionInvoice_previousBalance_nonneg" CHECK ("previousBalance" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public."RecurringPlan"
    ADD CONSTRAINT "RecurringPlan_previousBalance_nonneg" CHECK ("previousBalance" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

NOTIFY pgrst, 'reload schema';

-- Rollback:
--   ALTER TABLE public."Receivable" DROP COLUMN IF EXISTS "previousBalance";
--   ALTER TABLE public."CollectionInvoice" DROP COLUMN IF EXISTS "previousBalance";
--   ALTER TABLE public."RecurringPlan" DROP COLUMN IF EXISTS "previousBalance";
