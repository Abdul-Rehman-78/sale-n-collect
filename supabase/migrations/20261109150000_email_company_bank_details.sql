-- Bank details for document and billing emails move into the company email control center.
-- One-time copy from the legacy document email settings (AppSetting "document_email_settings_v1")
-- for companies whose control center row has no bank details yet.

ALTER TABLE public."CompanyEmailSettings"
  ADD COLUMN IF NOT EXISTS "bankDetails" text NOT NULL DEFAULT '';

UPDATE public."CompanyEmailSettings" c
SET "bankDetails" = (a.value::jsonb ->> 'bankDetails')
FROM public."AppSetting" a
WHERE a."tenantId" = c."tenantId"
  AND a.key = 'document_email_settings_v1'
  AND c."bankDetails" = ''
  AND a.value ~ '^\s*\{'
  AND (a.value::jsonb ->> 'bankDetails') IS NOT NULL
  AND btrim(a.value::jsonb ->> 'bankDetails') <> '';
