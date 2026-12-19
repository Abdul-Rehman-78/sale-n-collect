import { CollectionsTemplatesWorkspace } from "@/components/collections/collections-templates-workspace";
import { loadReceivableSettings } from "@/actions/collection-receivable-settings";
import { listCollectionTemplates, loadBillTypeTemplateDefaults, loadCollectionTemplateCustomizations } from "@/actions/collections-invoices";
import { isTemplateGrantedForTenant } from "@/lib/templates/service";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import { receivableBillColumns } from "@/lib/collections/receivable-party-groups";
import { getAppSetting } from "@/lib/app-settings";
import { REMOVED_TEMPLATES_KEY, parseRemovedTemplates } from "@/lib/collections/bill-type-templates";
import { resolveCompanyForSession } from "@/lib/company-context";
import { collectionFlyerDocument } from "@/lib/collections/flyer-sheet";
import { getCollectionFlyerGrant } from "@/lib/superadmin/collection-flyer-grants";
import { currentTenantId, PLATFORM_TENANT } from "@/lib/tenant-scope";
import { loadCompanyBankDetails } from "@/lib/company-bank-details-store";
import { collectionCompanyBankDetails } from "@/lib/collections/company-bank-details";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export default async function CollectionsTemplatesPage() {
  const { user, permissions } = await requireSessionPermissions();
  assertViewPermissionOrRedirect("/collections/templates", permissions);
  const tenantId = await currentTenantId();
  const hasCompanyTenant = Boolean(tenantId && tenantId !== PLATFORM_TENANT);
  const [standardGranted, billGranted, rentalGranted, backupGranted] = await Promise.all([
    hasCompanyTenant ? isTemplateGrantedForTenant(tenantId!, STANDARD_INVOICE_TEMPLATE_ID) : Promise.resolve(false),
    // The retired electricity bill has no column here.
    Promise.resolve(false),
    hasCompanyTenant ? isTemplateGrantedForTenant(tenantId!, RENTAL_BILL_TEMPLATE_ID) : Promise.resolve(false),
    hasCompanyTenant ? isTemplateGrantedForTenant(tenantId!, BACKUP_BILL_TEMPLATE_ID) : Promise.resolve(false),
  ]);
  const billTypes = receivableBillColumns({ standardGranted, billGranted, rentalGranted, backupGranted });
  const [templates, savedCustomizations, company, flyerId, savedBankDetails, receivableSettings, billTypeDefaults, removedRaw] = await Promise.all([
    listCollectionTemplates(),
    loadCollectionTemplateCustomizations(),
    resolveCompanyForSession(),
    tenantId && tenantId !== PLATFORM_TENANT ? getCollectionFlyerGrant(tenantId) : Promise.resolve(null),
    tenantId && tenantId !== PLATFORM_TENANT ? loadCompanyBankDetails(tenantId) : Promise.resolve(""),
    loadReceivableSettings(),
    loadBillTypeTemplateDefaults(),
    getAppSetting(REMOVED_TEMPLATES_KEY),
  ]);

  return (
    <CollectionsTemplatesWorkspace
      initialTemplates={templates}
      savedCustomizations={savedCustomizations}
      receivableSettings={receivableSettings}
      billTypes={billTypes}
      billTypeDefaults={billTypeDefaults}
      removedCount={parseRemovedTemplates(removedRaw).length}
      company={{
        name: company?.name ?? "",
        address: company?.address ?? "",
        phone: company?.phone ?? "",
        bankDetails: collectionCompanyBankDetails(savedBankDetails),
      }}
      canManage={hasPermission("collections.templates.manage" as PermissionKey, permissions) && user.role !== "staff"}
      flyerHtml={flyerId ? collectionFlyerDocument(flyerId) : null}
    />
  );
}
