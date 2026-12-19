-- Link a collection invoice to the statement that superseded it.
-- The source row stays in place so it is not deleted when invoices are merged on send.

ALTER TABLE public."CollectionInvoice"
  ADD COLUMN IF NOT EXISTS "mergedIntoId" text;

CREATE INDEX IF NOT EXISTS "CollectionInvoice_merged_into"
  ON public."CollectionInvoice" ("tenantId", "mergedIntoId");

NOTIFY pgrst, 'reload schema';
