-- SMTP send mailboxes: each company SMTP mailbox is its own send route (connection key smtp_send:<instanceId>)
-- with its own encrypted credentials. Routes and their state live in EmailConnectionState as before.
CREATE TABLE IF NOT EXISTS public."CompanyEmailSmtpMailbox" (
  "tenantId" text NOT NULL,
  "instanceId" text NOT NULL,
  "encryptedCredentials" text NOT NULL,
  "keyVersion" integer NOT NULL DEFAULT 1,
  "credentialFingerprint" text NOT NULL DEFAULT '',
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("tenantId", "instanceId")
);

ALTER TABLE public."CompanyEmailSmtpMailbox" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."CompanyEmailSmtpMailbox" FROM anon, authenticated;

COMMENT ON TABLE public."CompanyEmailSmtpMailbox" IS
  'Company SMTP send mailboxes, one row per smtp_send:<instanceId> route. Credentials are AES-256-GCM ciphertext.';
