-- Merge Add/Edit Inventory into the Maintain module:
-- 1. Enable inventory.add.view, inventory.add.create, and inventory.csv_import.view
--    for every company that already has maintain.items.view enabled (fixes companies
--    like MAB where Maintain was turned on while Inventory was off).
-- 2. Replace legacy 'inventory' with 'maintain' in Plan.moduleIds and UserInvitation.moduleIds.
-- Applied to dev first. Do not apply to production until dev is verified.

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
  p."tenantId",
  k.key,
  true,
  'migration',
  to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM "OrgPermissionPolicy" p
CROSS JOIN (
  VALUES
    ('inventory.add.view'),
    ('inventory.add.create'),
    ('inventory.csv_import.view')
) AS k(key)
WHERE p."permissionKey" = 'maintain.items.view'
  AND p."enabled" = true
  AND p."tenantId" <> 'platform'
ON CONFLICT ("tenantId", "permissionKey")
DO UPDATE SET
  "enabled" = true,
  "updatedBy" = 'migration',
  "updatedAt" = EXCLUDED."updatedAt"
WHERE "OrgPermissionPolicy"."enabled" = false;

UPDATE "Plan"
SET
  "moduleIds" = CASE
    WHEN 'maintain' = ANY("moduleIds")
      THEN array_remove("moduleIds", 'inventory')
    ELSE array_append(array_remove("moduleIds", 'inventory'), 'maintain')
  END,
  "updatedAt" = now()
WHERE 'inventory' = ANY("moduleIds");

UPDATE "UserInvitation"
SET
  "moduleIds" = CASE
    WHEN 'maintain' = ANY("moduleIds")
      THEN array_remove("moduleIds", 'inventory')
    ELSE array_append(array_remove("moduleIds", 'inventory'), 'maintain')
  END,
  "updatedAt" = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
WHERE 'inventory' = ANY("moduleIds");
