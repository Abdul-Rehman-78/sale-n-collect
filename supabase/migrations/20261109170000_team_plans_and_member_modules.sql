-- Plans, per-company plan assignment, seat-limit overrides, forced password change,
-- and module-level access stored on invitations.
-- Mirrors the salesflow plan model (seat cap + modules) adapted to ERP tables.
-- Applied to dev first. Do not apply to production until dev is verified.

CREATE TABLE IF NOT EXISTS "Plan" (
  "id" text PRIMARY KEY,
  "key" text NOT NULL,
  "name" text NOT NULL,
  "description" text,
  /** NULL = unlimited team members. */
  "maxTeamMembers" integer CHECK ("maxTeamMembers" IS NULL OR "maxTeamMembers" >= 1),
  /** Permission group ids the plan enables, e.g. sales, purchases, collections, insights. */
  "moduleIds" text[] NOT NULL DEFAULT '{}',
  "active" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "Plan_key_key" ON "Plan" ("key");

CREATE TABLE IF NOT EXISTS "CompanyPlan" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "planId" text NOT NULL REFERENCES "Plan" ("id") ON DELETE RESTRICT,
  "assignedAt" timestamptz NOT NULL DEFAULT now(),
  "assignedBy" text,
  "notes" text,
  "active" boolean NOT NULL DEFAULT true
);

-- One active plan per company.
CREATE UNIQUE INDEX IF NOT EXISTS "CompanyPlan_active_tenant"
  ON "CompanyPlan" ("tenantId") WHERE "active";

CREATE TABLE IF NOT EXISTS "CompanyLimitOverride" (
  "tenantId" text PRIMARY KEY,
  /** NULL = unlimited override; a number = custom cap; row absent = use the plan. */
  "teamMemberLimit" integer CHECK ("teamMemberLimit" IS NULL OR "teamMemberLimit" >= 1),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  "updatedBy" text
);

ALTER TABLE "AppUser" ADD COLUMN IF NOT EXISTS "mustChangePassword" boolean NOT NULL DEFAULT false;

ALTER TABLE "UserInvitation" ADD COLUMN IF NOT EXISTS "moduleIds" text[] NOT NULL DEFAULT '{}';

-- Service-role only, same as the other permission tables.
REVOKE ALL ON TABLE "Plan" FROM anon, authenticated;
REVOKE ALL ON TABLE "CompanyPlan" FROM anon, authenticated;
REVOKE ALL ON TABLE "CompanyLimitOverride" FROM anon, authenticated;

ALTER TABLE "Plan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CompanyPlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CompanyLimitOverride" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plan_service_role" ON "Plan" FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "company_plan_service_role" ON "CompanyPlan" FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "company_limit_override_service_role" ON "CompanyLimitOverride" FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Legacy plan: no seat cap and every current module, so existing companies keep access.
INSERT INTO "Plan" ("id", "key", "name", "description", "maxTeamMembers", "moduleIds", "active")
VALUES (
  'plan_legacy',
  'legacy',
  'Legacy',
  'Existing companies before plans were introduced. No seat cap.',
  NULL,
  ARRAY['sales', 'purchases', 'store', 'maintain', 'inventory', 'settings', 'email', 'whatsapp', 'collections', 'cash', 'journal', 'salary', 'assets', 'reports', 'insights'],
  true
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "CompanyPlan" ("id", "tenantId", "planId", "assignedBy", "notes", "active")
SELECT
  'cp_legacy_' || md5(c."tenantId"),
  c."tenantId",
  'plan_legacy',
  'migration',
  'Backfilled to Legacy plan on rollout.',
  true
FROM "Company" c
WHERE NOT EXISTS (
  SELECT 1 FROM "CompanyPlan" cp WHERE cp."tenantId" = c."tenantId" AND cp."active"
);
