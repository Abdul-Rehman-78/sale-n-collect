-- Itemized previous balances per month on Receivable, CollectionInvoice, and RecurringPlan.
-- Each array element is { "month": "YYYY-MM", "amount": <number> } where month is strictly
-- earlier than the invoice/billing month. The numeric "previousBalance" column stays as the
-- summed total so existing queries, boards, and totals remain fast and backward compatible.
-- RecurringPlan."previousBalanceItems" is one-time: cleared to '[]' alongside "previousBalance" = 0
-- when the next invoice is generated.

ALTER TABLE public."Receivable"
  ADD COLUMN IF NOT EXISTS "previousBalanceItems" jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public."CollectionInvoice"
  ADD COLUMN IF NOT EXISTS "previousBalanceItems" jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public."RecurringPlan"
  ADD COLUMN IF NOT EXISTS "previousBalanceItems" jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$ BEGIN
  ALTER TABLE public."Receivable"
    ADD CONSTRAINT "Receivable_previousBalanceItems_array" CHECK (jsonb_typeof("previousBalanceItems") = 'array');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public."CollectionInvoice"
    ADD CONSTRAINT "CollectionInvoice_previousBalanceItems_array" CHECK (jsonb_typeof("previousBalanceItems") = 'array');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public."RecurringPlan"
    ADD CONSTRAINT "RecurringPlan_previousBalanceItems_array" CHECK (jsonb_typeof("previousBalanceItems") = 'array');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

NOTIFY pgrst, 'reload schema';

-- Rollback:
--   ALTER TABLE public."Receivable" DROP COLUMN IF EXISTS "previousBalanceItems";
--   ALTER TABLE public."CollectionInvoice" DROP COLUMN IF EXISTS "previousBalanceItems";
--   ALTER TABLE public."RecurringPlan" DROP COLUMN IF EXISTS "previousBalanceItems";
