import { CollectionQuotationWorkspace } from "@/components/collections/collection-quotation-workspace";
import { listCollectionQuotations } from "@/actions/collections-invoices";
import { resolveCompanyForTenant } from "@/lib/company-context";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export default async function CollectionsQuotationsPage() {
  const { permissions } = await requireSessionPermissions();
  assertViewPermissionOrRedirect("/collections/quotations", permissions);
  const [quotations, company] = await Promise.all([listCollectionQuotations(), resolveCompanyForTenant()]);
  return (
    <CollectionQuotationWorkspace
      initialQuotations={quotations}
      companyName={company?.name ?? ""}
      canManage={hasPermission("collections.manage" as PermissionKey, permissions)}
      canVoid={hasPermission("collections.invoice.generate" as PermissionKey, permissions)}
    />
  );
}
