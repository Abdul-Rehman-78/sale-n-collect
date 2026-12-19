BEGIN;

-- Manual document WhatsApp sends (sale invoice, quotation, order…) are logged in delivery history next to billing
-- reminders: trigger = 'document', documentKind = the document type, documentId = the ERP document. documentId lets
-- a failed send be retried from the history screen.
ALTER TABLE public."WhatsAppBillingMessage"
  ADD COLUMN IF NOT EXISTS "documentId" text NOT NULL DEFAULT '';

NOTIFY pgrst, 'reload schema';

COMMIT;
