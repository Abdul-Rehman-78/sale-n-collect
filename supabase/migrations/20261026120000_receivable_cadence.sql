-- Monthly WhatsApp billing rows. Existing receivables stay one-off.
ALTER TABLE public."Receivable"
  ADD COLUMN IF NOT EXISTS "cadence" text NOT NULL DEFAULT 'once';

ALTER TABLE public."Receivable"
  DROP CONSTRAINT IF EXISTS "Receivable_cadence_check";

ALTER TABLE public."Receivable"
  ADD CONSTRAINT "Receivable_cadence_check" CHECK ("cadence" IN ('once', 'monthly'));
