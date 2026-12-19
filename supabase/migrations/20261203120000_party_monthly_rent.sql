-- Default monthly rent for clients of organizations with the Monthly Rental Bill template enabled.
-- Nullable so non-rental organizations store NULL (zero tuple overhead) and unset clients remain blank.

ALTER TABLE public."Party"
  ADD COLUMN IF NOT EXISTS "monthlyRent" numeric(14,2) DEFAULT NULL;

DO $$ BEGIN
  ALTER TABLE public."Party"
    ADD CONSTRAINT "Party_monthlyRent_nonneg" CHECK ("monthlyRent" IS NULL OR "monthlyRent" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

NOTIFY pgrst, 'reload schema';

-- Rollback:
--   ALTER TABLE public."Party" DROP CONSTRAINT IF EXISTS "Party_monthlyRent_nonneg";
--   ALTER TABLE public."Party" DROP COLUMN IF EXISTS "monthlyRent";
