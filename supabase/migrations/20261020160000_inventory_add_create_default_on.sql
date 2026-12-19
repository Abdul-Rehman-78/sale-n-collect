-- Quick entry save was seeded off while the view stayed on, so Save to catalog stayed disabled.
-- Flip only untouched seed rows. A superadmin who set updatedBy keeps their choice.
UPDATE "OrgPermissionPolicy"
SET
  enabled = true,
  "updatedAt" = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
WHERE "permissionKey" = 'inventory.add.create'
  AND enabled = false
  AND "updatedBy" IS NULL;
