-- Descriptive user metadata. Existing RLS/service-role grants remain in effect.
ALTER TABLE "AppUser"
  ADD COLUMN IF NOT EXISTS "department" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "roleTags" text[] NOT NULL DEFAULT '{}';
ALTER TABLE "UserInvitation"
  ADD COLUMN IF NOT EXISTS "department" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "roleTags" text[] NOT NULL DEFAULT '{}';

ALTER TABLE "AppUser"
  ADD CONSTRAINT "AppUser_department_length" CHECK (char_length("department") <= 100),
  ADD CONSTRAINT "AppUser_roleTags_count" CHECK (cardinality("roleTags") <= 10);
ALTER TABLE "UserInvitation"
  ADD CONSTRAINT "UserInvitation_department_length" CHECK (char_length("department") <= 100),
  ADD CONSTRAINT "UserInvitation_roleTags_count" CHECK (cardinality("roleTags") <= 10);

-- Company availability follows bank statements; preparation is opt-in for staff.
INSERT INTO "OrgPermissionPolicy" ("id", "tenantId", "permissionKey", "enabled", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, t."tenantId", 'collections.bank_statement.prepare',
  COALESCE(p."enabled", true), now()::text, now()::text
FROM (SELECT DISTINCT "tenantId" FROM "AppUser" WHERE "tenantId" <> 'platform') t
LEFT JOIN "OrgPermissionPolicy" p ON p."tenantId" = t."tenantId" AND p."permissionKey" = 'collections.bank_statement.view'
ON CONFLICT ("tenantId", "permissionKey") DO NOTHING;

-- Preserve the existing Approve setting. Never translate requiresInvoiceApproval into a grant.
-- Normalize the prerequisites for existing reviewers, including deny-list company admins.
INSERT INTO "UserPermissionAssignment"
  ("id", "tenantId", "userId", "permissionKey", "enabled", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, u."tenantId", u."id", prerequisite.key, true, now()::text, now()::text
FROM "AppUser" u
LEFT JOIN "UserPermissionAssignment" a ON a."userId" = u."id" AND a."tenantId" = u."tenantId"
  AND a."permissionKey" = 'sales.sale_invoice.approve_fiscalize'
CROSS JOIN (VALUES ('sales.sale_invoice.view'), ('sales.sale_invoice.post'), ('sales.sale_invoice.fiscalize')) AS prerequisite(key)
WHERE (u."role" = 'admin' AND COALESCE(a."enabled", true)) OR (u."role" = 'staff' AND a."enabled" = true)
ON CONFLICT ("userId", "permissionKey") DO UPDATE SET "enabled" = true, "updatedAt" = EXCLUDED."updatedAt";

-- The old requiresInvoiceApproval column is intentionally left unused for rollout compatibility.
NOTIFY pgrst, 'reload schema';
