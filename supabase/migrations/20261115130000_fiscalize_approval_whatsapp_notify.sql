-- WhatsApp idempotency markers for fiscalize-approval review notifications.
--
-- requestFiscalizeApproval / decideFiscalizeApproval send a best-effort WhatsApp alert
-- alongside the existing in-app Notification row. These timestamps let each action send
-- its WhatsApp message at most once per event, even if the server action runs more than once.

ALTER TABLE "FiscalizeApproval" ADD COLUMN IF NOT EXISTS "requestWhatsappSentAt" timestamptz;
ALTER TABLE "FiscalizeApproval" ADD COLUMN IF NOT EXISTS "decisionWhatsappSentAt" timestamptz;
