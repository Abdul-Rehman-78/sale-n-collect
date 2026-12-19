-- Manual receivables: invoice date plus optional CNIC or NTN (one tax id).
-- Existing rows keep a null invoice date until edited. taxId stays blank.

ALTER TABLE public."Receivable"
  ADD COLUMN IF NOT EXISTS "invoiceDate" date,
  ADD COLUMN IF NOT EXISTS "taxId" text NOT NULL DEFAULT '';
