ALTER TABLE public."Document"
  ADD COLUMN IF NOT EXISTS "quotationConfig" text NOT NULL DEFAULT '';
