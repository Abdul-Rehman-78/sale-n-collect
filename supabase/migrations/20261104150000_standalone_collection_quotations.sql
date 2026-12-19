ALTER TABLE public."CollectionInvoice"
  ADD COLUMN IF NOT EXISTS "contactName" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "contactEmail" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "contactPhone" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "taxId" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "description" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "projectRef" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "quotationConfig" text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS "CollectionInvoice_quotation"
  ON public."CollectionInvoice" ("tenantId", "type", "createdAt" DESC);

NOTIFY pgrst, 'reload schema';
