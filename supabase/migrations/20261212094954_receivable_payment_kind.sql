-- Discounts and waivers are recorded as ReceivablePayment rows alongside cash payments.
-- Existing rows are cash payments.
ALTER TABLE public."ReceivablePayment" ADD COLUMN IF NOT EXISTS "kind" text NOT NULL DEFAULT 'payment';

DO $$
BEGIN
  ALTER TABLE public."ReceivablePayment"
    ADD CONSTRAINT "ReceivablePayment_kind_check" CHECK ("kind" IN ('payment', 'discount', 'waiver'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
