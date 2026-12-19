-- Outlook SMTP gets its own company provider record, so removing Outlook never clears the
-- SMTP login that Custom SMTP (Hostinger and other presets) uses.

ALTER TABLE public."CompanyEmailProvider"
  DROP CONSTRAINT IF EXISTS company_email_provider_check;

ALTER TABLE public."CompanyEmailProvider"
  ADD CONSTRAINT company_email_provider_check
  CHECK (provider IN ('resend', 'smtp', 'smtp_outlook', 'resend_receiving'));
