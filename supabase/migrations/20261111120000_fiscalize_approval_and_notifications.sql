-- Fiscalize approval for sale invoices and in-app notifications.
--
-- A staff member who posts a sale invoice without fiscalize rights asks a company admin to
-- approve it (FiscalizeApproval). Approved invoices can be sent to FBR by the requester.
-- Notification is the in-app bell feed for approvals, decisions and bulk fiscalize results.

CREATE TABLE IF NOT EXISTS "FiscalizeApproval" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "documentId" text NOT NULL,
  "requestedBy" text NOT NULL,
  "assignedTo" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending'
    CHECK ("status" IN ('pending', 'approved', 'rejected', 'used', 'cancelled')),
  "note" text NOT NULL DEFAULT '',
  "decisionNote" text NOT NULL DEFAULT '',
  "decidedBy" text,
  "decidedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

-- One open request per invoice at a time.
CREATE UNIQUE INDEX IF NOT EXISTS "fiscalize_approval_open_per_document"
  ON "FiscalizeApproval" ("documentId")
  WHERE "status" IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS "fiscalize_approval_tenant_assignee"
  ON "FiscalizeApproval" ("tenantId", "assignedTo", "status");

CREATE TABLE IF NOT EXISTS "Notification" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "userId" text NOT NULL,
  "kind" text NOT NULL,
  "title" text NOT NULL,
  "body" text NOT NULL DEFAULT '',
  "href" text NOT NULL DEFAULT '',
  "readAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "notification_user_unread"
  ON "Notification" ("tenantId", "userId", "readAt");

-- Service-role only, same as the other permission and plan tables.
REVOKE ALL ON TABLE "FiscalizeApproval" FROM anon, authenticated;
REVOKE ALL ON TABLE "Notification" FROM anon, authenticated;
ALTER TABLE "FiscalizeApproval" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fiscalize_approval_service_role" ON "FiscalizeApproval";
CREATE POLICY "fiscalize_approval_service_role"
  ON "FiscalizeApproval" FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "notification_service_role" ON "Notification";
CREATE POLICY "notification_service_role"
  ON "Notification" FOR ALL TO service_role USING (true) WITH CHECK (true);
