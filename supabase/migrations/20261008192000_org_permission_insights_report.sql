-- Backfill business report export permission for existing tenants (catalog key added after initial org_permissions seed).
INSERT INTO "OrgPermissionPolicy" (
  "id",
  "tenantId",
  "permissionKey",
  "enabled",
  "updatedBy",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  c."tenantId",
  'main.ai.report',
  false,
  NULL,
  to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM "Company" c
WHERE NOT EXISTS (
  SELECT 1
  FROM "OrgPermissionPolicy" p
  WHERE p."tenantId" = c."tenantId"
    AND p."permissionKey" = 'main.ai.report'
);
