ALTER TABLE public."CollectionInvoice"
  ADD COLUMN IF NOT EXISTS "showQuotationNote" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "quotationNote" text NOT NULL DEFAULT '';

NOTIFY pgrst, 'reload schema';
