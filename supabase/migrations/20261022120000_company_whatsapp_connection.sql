-- Per-company WhatsApp Cloud API account.
-- No row means the company uses the platform Meta account.
-- Access tokens are AES-256-GCM ciphertext. RLS with no policies: server service role only.

CREATE TABLE IF NOT EXISTS public."CompanyWhatsAppConnection" (
  "tenantId" text PRIMARY KEY,
  "managementMode" text NOT NULL DEFAULT 'admin_managed',
  "accountSource" text NOT NULL DEFAULT 'platform',
  "wabaId" text NOT NULL DEFAULT '',
  "phoneNumberId" text NOT NULL DEFAULT '',
  "displayPhoneNumber" text NOT NULL DEFAULT '',
  "accessTokenEncrypted" text NOT NULL DEFAULT '',
  "keyVersion" integer NOT NULL DEFAULT 1,
  "credentialFingerprint" text NOT NULL DEFAULT '',
  "health" text NOT NULL DEFAULT 'unknown',
  "failureCode" text NOT NULL DEFAULT '',
  "failureMessage" text NOT NULL DEFAULT '',
  "lastVerifiedAt" text NOT NULL DEFAULT '',
  "connectedByUserId" text,
  "updatedBy" text,
  "createdAt" text NOT NULL DEFAULT '',
  "updatedAt" text NOT NULL DEFAULT '',
  CONSTRAINT company_whatsapp_management_mode_check
    CHECK ("managementMode" IN ('admin_managed', 'superadmin_managed')),
  CONSTRAINT company_whatsapp_account_source_check
    CHECK ("accountSource" IN ('platform', 'own')),
  CONSTRAINT company_whatsapp_health_check
    CHECK ("health" IN ('unknown', 'ready', 'failing'))
);

ALTER TABLE public."CompanyWhatsAppConnection" ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public."CompanyWhatsAppConnection" IS
  'Per-company WhatsApp Cloud API account. Access token is AES-256-GCM ciphertext. No row means the platform account.';
