-- Company AI access: whether the company's own admins and staff may change AI settings.
--
-- Superadmin → Companies → Users → Admin access sets this per company. No row means the
-- default (company admins may manage AI), so existing companies keep today's behaviour.
-- Email access lives on CompanyEmailSettings and WhatsApp access on CompanyWhatsAppConnection;
-- those tables already hold their management mode.

CREATE TABLE IF NOT EXISTS "CompanyAdminAiAccess" (
  "tenantId" text PRIMARY KEY,
  "allowAdminManagement" boolean NOT NULL DEFAULT true,
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  "updatedBy" text
);

-- Service-role only, same as the other permission and plan tables.
REVOKE ALL ON TABLE "CompanyAdminAiAccess" FROM anon, authenticated;
ALTER TABLE "CompanyAdminAiAccess" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "company_admin_ai_access_service_role" ON "CompanyAdminAiAccess";
CREATE POLICY "company_admin_ai_access_service_role"
  ON "CompanyAdminAiAccess"
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
