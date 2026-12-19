BEGIN;
-- Allow a transient 'processing' claim so concurrent confirms cannot double-record a payment.
ALTER TABLE public."WhatsAppPaymentReceipt" DROP CONSTRAINT IF EXISTS "WhatsAppPaymentReceipt_status_check";
ALTER TABLE public."WhatsAppPaymentReceipt"
  ADD CONSTRAINT "WhatsAppPaymentReceipt_status_check"
  CHECK (status IN ('pending_review','processing','auto_recorded','confirmed','rejected','duplicate'));
COMMIT;
