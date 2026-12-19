-- Backup generation bill: outlet number and the advance / unit figures printed on the bill.
-- Existing documents get the empty defaults; other bill templates ignore these columns.

ALTER TABLE public."Document"
  ADD COLUMN IF NOT EXISTS "outletNo" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "advanceBroughtForward" numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "advanceCarriedForward" numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "unitsBroughtForward" numeric NOT NULL DEFAULT 0;
