-- Invoice template chosen on a collections recurring plan (e.g. "description", "minimal").
-- Empty string means "use the company's default collection template", which is what
-- existing plans keep. Sale-invoice plans never set it.

ALTER TABLE public."RecurringPlan"
  ADD COLUMN IF NOT EXISTS "templateId" text NOT NULL DEFAULT '';

DO $$ BEGIN
  ALTER TABLE public."RecurringPlan"
    ADD CONSTRAINT "RecurringPlan_templateId_length" CHECK (char_length("templateId") <= 80);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

NOTIFY pgrst, 'reload schema';

-- Rollback:
--   ALTER TABLE public."RecurringPlan" DROP CONSTRAINT IF EXISTS "RecurringPlan_templateId_length";
--   ALTER TABLE public."RecurringPlan" DROP COLUMN IF EXISTS "templateId";
