-- Combined payments: one customer receipt can pay several open invoices.
-- suggestedAllocations: oldest-first split the matcher proposed (review only, never auto-recorded).
-- allocations: what was actually booked, one entry per ReceivablePayment created from the receipt.
BEGIN;

ALTER TABLE public."WhatsAppPaymentReceipt"
  ADD COLUMN IF NOT EXISTS "suggestedAllocations" jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "allocations" jsonb NOT NULL DEFAULT '[]'::jsonb;

NOTIFY pgrst, 'reload schema';

COMMIT;
