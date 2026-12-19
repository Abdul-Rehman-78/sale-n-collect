ALTER TABLE public."CollectionInvoice"
  ADD COLUMN IF NOT EXISTS "quotationFor" boolean NOT NULL DEFAULT false;

NOTIFY pgrst, 'reload schema';
