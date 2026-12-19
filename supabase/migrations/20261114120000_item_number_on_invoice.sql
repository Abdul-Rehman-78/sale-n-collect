-- Item number on sales invoices: an optional per-item flag (set in the quick-add dialog)
-- and a per-line copy saved with each sales document, so the invoice can show an "Item no." column.
-- Apply to dev first, then production. Additive only.

ALTER TABLE "Item" ADD COLUMN IF NOT EXISTS "showItemNumberOnInvoice" boolean NOT NULL DEFAULT false;
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "showItemNumber" boolean NOT NULL DEFAULT false;
