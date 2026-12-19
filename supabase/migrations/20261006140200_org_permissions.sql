-- Org access control: permission policies, staff assignments, invitations, sessionVersion.
-- Idempotent: safe to run twice (ON CONFLICT DO NOTHING / IF NOT EXISTS).

-- AppUser.sessionVersion (credential / identity invalidation)
ALTER TABLE "AppUser"
  ADD COLUMN IF NOT EXISTS "sessionVersion" integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "OrgPermissionPolicy" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "permissionKey" text NOT NULL,
  "enabled" boolean NOT NULL DEFAULT false,
  "updatedBy" text,
  "createdAt" text NOT NULL DEFAULT '',
  "updatedAt" text NOT NULL DEFAULT ''
);

CREATE UNIQUE INDEX IF NOT EXISTS "OrgPermissionPolicy_tenant_key"
  ON "OrgPermissionPolicy" ("tenantId", "permissionKey");

CREATE INDEX IF NOT EXISTS "OrgPermissionPolicy_tenantId_idx"
  ON "OrgPermissionPolicy" ("tenantId");

CREATE TABLE IF NOT EXISTS "UserPermissionAssignment" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "userId" text NOT NULL,
  "permissionKey" text NOT NULL,
  "enabled" boolean NOT NULL DEFAULT false,
  "updatedBy" text,
  "createdAt" text NOT NULL DEFAULT '',
  "updatedAt" text NOT NULL DEFAULT ''
);

CREATE UNIQUE INDEX IF NOT EXISTS "UserPermissionAssignment_user_key"
  ON "UserPermissionAssignment" ("userId", "permissionKey");

CREATE INDEX IF NOT EXISTS "UserPermissionAssignment_tenantId_idx"
  ON "UserPermissionAssignment" ("tenantId");

CREATE TABLE IF NOT EXISTS "UserInvitation" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "email" text NOT NULL,
  "role" text NOT NULL,
  "tokenHash" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "expiresAt" text NOT NULL DEFAULT '',
  "invitedBy" text NOT NULL DEFAULT '',
  "acceptedAt" text,
  "createdAt" text NOT NULL DEFAULT '',
  "updatedAt" text NOT NULL DEFAULT ''
);

CREATE UNIQUE INDEX IF NOT EXISTS "UserInvitation_tokenHash_key"
  ON "UserInvitation" ("tokenHash");

CREATE UNIQUE INDEX IF NOT EXISTS "UserInvitation_tenant_email_pending"
  ON "UserInvitation" ("tenantId", "email")
  WHERE "status" = 'pending';

CREATE INDEX IF NOT EXISTS "UserInvitation_tenantId_idx"
  ON "UserInvitation" ("tenantId");

ALTER TABLE "OrgPermissionPolicy" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_permission_policy_all" ON "OrgPermissionPolicy";
CREATE POLICY "org_permission_policy_all"
  ON "OrgPermissionPolicy"
  FOR ALL
  TO anon, authenticated, service_role
  USING (true)
  WITH CHECK (true);

ALTER TABLE "UserPermissionAssignment" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_permission_assignment_all" ON "UserPermissionAssignment";
CREATE POLICY "user_permission_assignment_all"
  ON "UserPermissionAssignment"
  FOR ALL
  TO anon, authenticated, service_role
  USING (true)
  WITH CHECK (true);

ALTER TABLE "UserInvitation" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_invitation_all" ON "UserInvitation";
CREATE POLICY "user_invitation_all"
  ON "UserInvitation"
  FOR ALL
  TO anon, authenticated, service_role
  USING (true)
  WITH CHECK (true);

-- Seed every catalog key disabled for each company tenant (includes demo; excludes platform).
INSERT INTO "OrgPermissionPolicy" (
  "id", "tenantId", "permissionKey", "enabled", "updatedBy", "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  c."tenantId",
  k.key,
  false,
  NULL,
  to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM "Company" c
CROSS JOIN (
  VALUES
    ('main.dashboard.view'),
    ('main.ai.view'),
    ('main.ai.ask'),
    ('settings.profile.view'),
    ('settings.company.view'),
    ('settings.company.update'),
    ('settings.approvals.view'),
    ('settings.approvals.submit'),
    ('settings.users.view'),
    ('settings.users.invite'),
    ('settings.users.update'),
    ('settings.users.reset_password'),
    ('settings.financial_year.view'),
    ('settings.financial_year.update'),
    ('settings.documents.view'),
    ('settings.documents.update'),
    ('settings.print_formats.view'),
    ('settings.print_formats.update'),
    ('settings.fbr.view'),
    ('settings.fbr.update'),
    ('settings.backup.view'),
    ('settings.backup.export'),
    ('maintain.accounts.view'),
    ('maintain.accounts.create'),
    ('maintain.accounts.update'),
    ('maintain.accounts.delete'),
    ('maintain.customers.view'),
    ('maintain.customers.create'),
    ('maintain.customers.update'),
    ('maintain.customers.delete'),
    ('maintain.vendors.view'),
    ('maintain.vendors.create'),
    ('maintain.vendors.update'),
    ('maintain.vendors.delete'),
    ('maintain.banks.view'),
    ('maintain.banks.create'),
    ('maintain.banks.update'),
    ('maintain.banks.delete'),
    ('maintain.items.view'),
    ('maintain.items.create'),
    ('maintain.items.update'),
    ('maintain.items.delete'),
    ('maintain.items.bulk.view'),
    ('maintain.items.bulk_update'),
    ('maintain.locations.view'),
    ('maintain.locations.create'),
    ('maintain.locations.update'),
    ('maintain.locations.delete'),
    ('maintain.employees.view'),
    ('maintain.employees.create'),
    ('maintain.employees.update'),
    ('maintain.employees.delete'),
    ('maintain.regions.view'),
    ('maintain.regions.create'),
    ('maintain.regions.update'),
    ('maintain.regions.delete'),
    ('maintain.jobs.view'),
    ('maintain.jobs.create'),
    ('maintain.jobs.update'),
    ('maintain.jobs.delete'),
    ('maintain.charge_templates.view'),
    ('maintain.charge_templates.create'),
    ('maintain.charge_templates.update'),
    ('maintain.charge_templates.delete'),
    ('maintain.uoms.view'),
    ('maintain.uoms.create'),
    ('maintain.uoms.update'),
    ('maintain.uoms.delete'),
    ('maintain.barcode_labels.view'),
    ('maintain.boms.view'),
    ('maintain.boms.create'),
    ('maintain.boms.update'),
    ('maintain.boms.delete'),
    ('maintain.movement_types.view'),
    ('maintain.movement_types.create'),
    ('maintain.movement_types.update'),
    ('maintain.movement_types.delete'),
    ('maintain.asset_categories.view'),
    ('maintain.asset_categories.create'),
    ('maintain.asset_categories.update'),
    ('maintain.asset_categories.delete'),
    ('purchases.import.view'),
    ('purchases.import.upload'),
    ('purchases.import.create'),
    ('purchases.purchase_order.view'),
    ('purchases.purchase_order.create'),
    ('purchases.purchase_order.update'),
    ('purchases.purchase_order.post'),
    ('purchases.purchase_order.print'),
    ('purchases.purchase_order.export'),
    ('purchases.purchase_order.cancel'),
    ('purchases.purchase_order.convert'),
    ('purchases.goods_receipt.view'),
    ('purchases.goods_receipt.create'),
    ('purchases.goods_receipt.update'),
    ('purchases.goods_receipt.post'),
    ('purchases.goods_receipt.print'),
    ('purchases.goods_receipt.export'),
    ('purchases.goods_receipt.cancel'),
    ('purchases.goods_receipt.convert'),
    ('purchases.purchase_invoice.view'),
    ('purchases.purchase_invoice.create'),
    ('purchases.purchase_invoice.update'),
    ('purchases.purchase_invoice.post'),
    ('purchases.purchase_invoice.print'),
    ('purchases.purchase_invoice.export'),
    ('purchases.purchase_invoice.cancel'),
    ('purchases.purchase_return.view'),
    ('purchases.purchase_return.create'),
    ('purchases.purchase_return.update'),
    ('purchases.purchase_return.post'),
    ('purchases.purchase_return.print'),
    ('purchases.purchase_return.export'),
    ('purchases.purchase_return.cancel'),
    ('purchases.purchase_invoice_nontax.view'),
    ('purchases.purchase_invoice_nontax.create'),
    ('purchases.purchase_invoice_nontax.update'),
    ('purchases.purchase_invoice_nontax.post'),
    ('purchases.purchase_invoice_nontax.print'),
    ('purchases.purchase_invoice_nontax.export'),
    ('purchases.purchase_invoice_nontax.cancel'),
    ('purchases.purchase_return_nontax.view'),
    ('purchases.purchase_return_nontax.create'),
    ('purchases.purchase_return_nontax.update'),
    ('purchases.purchase_return_nontax.post'),
    ('purchases.purchase_return_nontax.print'),
    ('purchases.purchase_return_nontax.export'),
    ('purchases.purchase_return_nontax.cancel'),
    ('purchases.import_purchase.view'),
    ('purchases.import_purchase.create'),
    ('purchases.import_purchase.update'),
    ('purchases.import_purchase.post'),
    ('purchases.import_purchase.print'),
    ('purchases.import_purchase.export'),
    ('purchases.import_purchase.cancel'),
    ('sales.sale_quotation.view'),
    ('sales.sale_quotation.create'),
    ('sales.sale_quotation.update'),
    ('sales.sale_quotation.post'),
    ('sales.sale_quotation.print'),
    ('sales.sale_quotation.export'),
    ('sales.sale_quotation.cancel'),
    ('sales.sale_quotation.convert'),
    ('sales.sale_order.view'),
    ('sales.sale_order.create'),
    ('sales.sale_order.update'),
    ('sales.sale_order.post'),
    ('sales.sale_order.print'),
    ('sales.sale_order.export'),
    ('sales.sale_order.cancel'),
    ('sales.sale_order.convert'),
    ('sales.delivery_challan.view'),
    ('sales.delivery_challan.create'),
    ('sales.delivery_challan.update'),
    ('sales.delivery_challan.post'),
    ('sales.delivery_challan.print'),
    ('sales.delivery_challan.export'),
    ('sales.delivery_challan.cancel'),
    ('sales.delivery_challan.convert'),
    ('sales.sale_invoice.view'),
    ('sales.sale_invoice.create'),
    ('sales.sale_invoice.update'),
    ('sales.sale_invoice.post'),
    ('sales.sale_invoice.print'),
    ('sales.sale_invoice.export'),
    ('sales.sale_invoice.cancel'),
    ('sales.sale_invoice.fiscalize'),
    ('sales.sale_invoice_nontax.view'),
    ('sales.sale_invoice_nontax.create'),
    ('sales.sale_invoice_nontax.update'),
    ('sales.sale_invoice_nontax.post'),
    ('sales.sale_invoice_nontax.print'),
    ('sales.sale_invoice_nontax.export'),
    ('sales.sale_invoice_nontax.cancel'),
    ('sales.sale_invoice_nontax.fiscalize'),
    ('sales.sale_return.view'),
    ('sales.sale_return.create'),
    ('sales.sale_return.update'),
    ('sales.sale_return.post'),
    ('sales.sale_return.print'),
    ('sales.sale_return.export'),
    ('sales.sale_return.cancel'),
    ('sales.sale_return.fiscalize'),
    ('store.purchase_requisition.view'),
    ('store.purchase_requisition.create'),
    ('store.purchase_requisition.update'),
    ('store.purchase_requisition.post'),
    ('store.purchase_requisition.print'),
    ('store.purchase_requisition.export'),
    ('store.purchase_requisition.cancel'),
    ('store.inward_gate_pass.view'),
    ('store.inward_gate_pass.create'),
    ('store.inward_gate_pass.update'),
    ('store.inward_gate_pass.post'),
    ('store.inward_gate_pass.print'),
    ('store.inward_gate_pass.export'),
    ('store.inward_gate_pass.cancel'),
    ('store.outward_gate_pass.view'),
    ('store.outward_gate_pass.create'),
    ('store.outward_gate_pass.update'),
    ('store.outward_gate_pass.post'),
    ('store.outward_gate_pass.print'),
    ('store.outward_gate_pass.export'),
    ('store.outward_gate_pass.cancel'),
    ('store.production_order.view'),
    ('store.production_order.create'),
    ('store.production_order.update'),
    ('store.production_order.post'),
    ('store.production_order.print'),
    ('store.production_order.export'),
    ('store.production_order.cancel'),
    ('store.material_issue.view'),
    ('store.material_issue.create'),
    ('store.material_issue.update'),
    ('store.material_issue.post'),
    ('store.material_issue.print'),
    ('store.material_issue.export'),
    ('store.material_issue.cancel'),
    ('store.production_receipt.view'),
    ('store.production_receipt.create'),
    ('store.production_receipt.update'),
    ('store.production_receipt.post'),
    ('store.production_receipt.print'),
    ('store.production_receipt.export'),
    ('store.production_receipt.cancel'),
    ('store.stock_adjust.view'),
    ('store.stock_adjust.create'),
    ('store.stock_adjust.update'),
    ('store.stock_adjust.post'),
    ('store.stock_adjust.print'),
    ('store.stock_adjust.export'),
    ('store.stock_adjust.cancel'),
    ('store.stock_transfer.view'),
    ('store.stock_transfer.create'),
    ('store.stock_transfer.update'),
    ('store.stock_transfer.post'),
    ('store.stock_transfer.print'),
    ('store.stock_transfer.export'),
    ('store.stock_transfer.cancel'),
    ('maintain.opening_balance.view'),
    ('maintain.opening_balance.create'),
    ('maintain.opening_balance.update'),
    ('maintain.opening_balance.post'),
    ('maintain.opening_balance.print'),
    ('maintain.opening_balance.export'),
    ('maintain.opening_balance.cancel'),
    ('cash.receipts.view'),
    ('cash.receipts.create'),
    ('cash.payments.view'),
    ('cash.payments.create'),
    ('journal.journal.view'),
    ('journal.journal.create'),
    ('journal.cash_book.view'),
    ('hr.staff.view'),
    ('hr.advances.view'),
    ('hr.overtime.view'),
    ('hr.loans.view'),
    ('hr.payroll.view'),
    ('hr.payroll.run'),
    ('hr.settlements.view'),
    ('assets.register.view'),
    ('assets.depreciation.view'),
    ('assets.depreciation.run'),
    ('assets.disposal.view'),
    ('reports.main.view'),
    ('reports.purchase.view'),
    ('reports.sale.view'),
    ('reports.inventory.view'),
    ('reports.financial.view'),
    ('reports.ledger.view'),
    ('reports.salary.view'),
    ('reports.fixed_asset.view'),
    ('reports.job.view'),
    ('reports.production.view')
) AS k(key)
WHERE c."tenantId" <> 'platform'
ON CONFLICT ("tenantId", "permissionKey") DO NOTHING;

-- Disable public self-signup in platform settings (preserve other JSON keys).
UPDATE "AppSetting"
SET "value" = jsonb_set(
  COALESCE("value"::jsonb, '{}'::jsonb),
  '{selfSignupEnabled}',
  'false'::jsonb,
  true
)::text
WHERE "tenantId" = 'platform'
  AND "key" = 'platform_settings';

-- Copy demo print templates onto tenants that have none; remap AppSetting template id references.
DO $$
DECLARE
  target_tenant text;
  demo_row record;
  new_id text;
  id_map jsonb;
  doc_setting record;
  parsed jsonb;
  doc_key text;
  new_parsed jsonb;
  template_id text;
  remapped_id text;
BEGIN
  FOR target_tenant IN
    SELECT c."tenantId"
    FROM "Company" c
    WHERE c."tenantId" NOT IN ('platform', 'demo')
      AND NOT EXISTS (
        SELECT 1 FROM "PrintFormat" pf WHERE pf."tenantId" = c."tenantId"
      )
  LOOP
    id_map := '{}'::jsonb;

    FOR demo_row IN
      SELECT * FROM "PrintFormat" WHERE "tenantId" = 'demo'
    LOOP
      new_id := gen_random_uuid()::text;
      id_map := id_map || jsonb_build_object(demo_row.id, new_id);
      INSERT INTO "PrintFormat" ("id", "tenantId", "name", "body")
      VALUES (new_id, target_tenant, demo_row.name, demo_row.body)
      ON CONFLICT ("id") DO NOTHING;
    END LOOP;

    UPDATE "AppSetting" a
    SET "value" = id_map ->> a."value"
    WHERE a."tenantId" = target_tenant
      AND a."key" = 'invoice_default_print_template_id'
      AND id_map ? a."value";

    SELECT * INTO doc_setting
    FROM "AppSetting"
    WHERE "tenantId" = target_tenant
      AND "key" = 'invoice_doc_print_templates';

    IF FOUND AND doc_setting."value" IS NOT NULL AND doc_setting."value" <> '' THEN
      BEGIN
        parsed := doc_setting."value"::jsonb;
        new_parsed := '{}'::jsonb;
        FOR doc_key IN SELECT jsonb_object_keys(parsed)
        LOOP
          template_id := parsed ->> doc_key;
          remapped_id := COALESCE(id_map ->> template_id, template_id);
          new_parsed := new_parsed || jsonb_build_object(doc_key, remapped_id);
        END LOOP;
        UPDATE "AppSetting"
        SET "value" = new_parsed::text
        WHERE "id" = doc_setting."id";
      EXCEPTION
        WHEN others THEN
          NULL;
      END;
    END IF;
  END LOOP;
END $$;

-- Purchase imports on demo move only when exactly one real company exists.
-- Otherwise demo import rows are unchanged (see real_company_count in block).
DO $$
DECLARE
  real_company_count integer;
  lone_tenant text;
BEGIN
  SELECT COUNT(*)::integer
  INTO real_company_count
  FROM "Company"
  WHERE "tenantId" NOT IN ('platform', 'demo');

  IF real_company_count = 1 THEN
    SELECT "tenantId"
    INTO lone_tenant
    FROM "Company"
    WHERE "tenantId" NOT IN ('platform', 'demo')
    LIMIT 1;

    UPDATE "PurchaseDocumentImport"
    SET "tenantId" = lone_tenant
    WHERE "tenantId" = 'demo';
  END IF;
END $$;
