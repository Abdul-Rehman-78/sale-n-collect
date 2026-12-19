import { getPurchaseImportSetupStatus, listPurchaseImports } from "@/actions/purchase-imports";
import { DocumentImportWorkspace } from "@/components/import/document-import-workspace";
import { hasPermission, type PermissionKey } from "@/lib/permissions";
import { requireViewPermissionForPath } from "@/lib/permissions/request-access";
import { isPurchaseImportType, type PurchaseImportType } from "@/lib/purchase-import/constants";

export default async function PurchaseImportPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [permissions, query] = await Promise.all([
    requireViewPermissionForPath("/purchases/import"),
    searchParams,
  ]);
  const canUpload = hasPermission("purchases.import.upload" as PermissionKey, permissions);
  const setup = await getPurchaseImportSetupStatus();
  const rows = setup.ready ? await listPurchaseImports() : [];

  const rawTab = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  const initialTab: PurchaseImportType =
    rawTab && isPurchaseImportType(rawTab) ? rawTab : "purchase_invoice";

  return (
    <DocumentImportWorkspace
      module="purchase"
      initialTab={initialTab}
      rows={rows}
      setup={setup}
      canUpload={canUpload}
    />
  );
}
