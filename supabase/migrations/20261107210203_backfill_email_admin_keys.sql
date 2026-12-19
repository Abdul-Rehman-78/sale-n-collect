-- Backfill: email permission keys for companies that already have org permission policy rows.
-- Keys: settings.email.view, settings.email.send, settings.email.settings, email.inbox.view.
-- Mirrors ADMIN_EMAIL_PERMISSION_KEYS in src/lib/email-center/lifecycle/admin-email-keys.ts.
-- Inserts only missing rows. Existing rows, including an explicit disabled row, are left unchanged.
-- Idempotent: ON CONFLICT on the unique (tenantId, permissionKey) index.
-- Rollback: delete from "OrgPermissionPolicy" where "updatedBy" = 'migration:20261107131250'.

INSERT INTO "OrgPermissionPolicy" ("id", "tenantId", "permissionKey", "enabled", "updatedBy", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."tenantId",
  k.permission_key,
  true,
  'migration:20261107131250',
  to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM (
  SELECT DISTINCT "tenantId"
  FROM "Company"
  WHERE "tenantId" <> 'platform'
) AS c
CROSS JOIN (
  VALUES
    ('settings.email.view'),
    ('settings.email.send'),
    ('settings.email.settings'),
    ('email.inbox.view')
) AS k(permission_key)
WHERE EXISTS (
  SELECT 1
  FROM "OrgPermissionPolicy" AS p
  WHERE p."tenantId" = c."tenantId"
)
ON CONFLICT ("tenantId", "permissionKey") DO NOTHING;
