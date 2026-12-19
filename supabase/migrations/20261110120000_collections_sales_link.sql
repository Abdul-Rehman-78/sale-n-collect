-- Link posted sales invoices to Collections. One receivable per sales document.
-- The link is written when a document is posted while the company's Collections feed is on.
-- Existing receivables keep null links; no sales table is changed.

ALTER TABLE public."Receivable"
  ADD COLUMN IF NOT EXISTS "sourceDocumentId" text,
  ADD COLUMN IF NOT EXISTS "sourceDocumentNo" text NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS "Receivable_sourceDocument"
  ON public."Receivable" ("tenantId", "sourceDocumentId")
  WHERE "sourceDocumentId" IS NOT NULL;
