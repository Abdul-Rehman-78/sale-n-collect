ALTER TABLE public."Receivable"
  ADD COLUMN IF NOT EXISTS "quotationConfig" text NOT NULL DEFAULT '';
