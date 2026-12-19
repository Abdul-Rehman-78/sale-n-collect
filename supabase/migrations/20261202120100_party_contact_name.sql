-- Contact person (attention) for a customer or vendor: the individual, a company's chief
-- executive, or a partnership's managing partner. Printed as "Attention: ..." on collection invoices.

ALTER TABLE public."Party"
  ADD COLUMN IF NOT EXISTS "contactName" text NOT NULL DEFAULT '';

NOTIFY pgrst, 'reload schema';

-- Rollback:
--   ALTER TABLE public."Party" DROP COLUMN IF EXISTS "contactName";
