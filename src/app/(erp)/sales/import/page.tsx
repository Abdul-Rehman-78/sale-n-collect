import { getPurchaseImportSetupStatus, listSaleImports } from "@/actions/purchase-imports";
import { DocumentImportWorkspace } from "@/components/import/document-import-workspace";
import { hasPermission, type PermissionKey } from "@/lib/permissions";
import { requireViewPermissionForPath } from "@/lib/permissions/request-access";
import { isSaleImportType, type SaleImportType } from "@/lib/purchase-import/constants";

export default async function SaleImportPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [permissions, query] = await Promise.all([
    requireViewPermissionForPath("/sales/import"),
    searchParams,
  ]);
  const canUpload = hasPermission("sales.import.upload" as PermissionKey, permissions);
  const setup = await getPurchaseImportSetupStatus("sale");
  const rows = setup.ready ? await listSaleImports() : [];

  const rawTab = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  const initialTab: SaleImportType =
    rawTab && isSaleImportType(rawTab) ? rawTab : "sale_invoice";

  return (
    <DocumentImportWorkspace
      module="sale"
      initialTab={initialTab}
      rows={rows}
      setup={setup}
      canUpload={canUpload}
    />
  );
}
