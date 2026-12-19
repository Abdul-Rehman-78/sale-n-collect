-- Per-staff switch: when true, the member must get an admin's approval before sending a sale
-- invoice to FBR. Admins and the superadmin are never gated. New members default to on.
ALTER TABLE "AppUser" ADD COLUMN IF NOT EXISTS "requiresInvoiceApproval" boolean NOT NULL DEFAULT true;

-- Keep today's behavior: staff who already hold the fiscalize permission send directly, so they
-- start with the switch off. Everyone else (they already needed approval) starts with it on.
UPDATE "AppUser" u
SET "requiresInvoiceApproval" = false
WHERE u."role" = 'staff'
  AND EXISTS (
    SELECT 1 FROM "UserPermissionAssignment" a
    WHERE a."userId" = u."id"
      AND a."permissionKey" = 'sales.sale_invoice.fiscalize'
      AND a."enabled" = true
  );
