import "server-only";
import { listTenantRecords } from "@/lib/tenant-records";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { dedupeCatalogItems } from "@/lib/catalog-item-utils";
import { resolveItemsWorkspaceAccess, type ItemsWorkspaceData } from "@/lib/items-workspace";
import { getPendingInvoiceCatalogItems, isInvoiceCatalogSyncPaused } from "@/lib/invoice-catalog-sync";
export async function loadItemsWorkspace(): Promise<ItemsWorkspaceData> {
  const { permissions } = await requireSessionPermissions(); const access = resolveItemsWorkspaceAccess(permissions);
  if (!access.catalogView && !access.locationsView && !access.bulkView) throw new Error("You do not have access to Items/Products.");
  const [items, units, locations, pendingItems, paused] = await Promise.all([
    access.catalogView ? listTenantRecords("Item") : Promise.resolve([]),
    access.catalogView ? listTenantRecords("Uom") : Promise.resolve([]),
    access.catalogView || access.locationsView ? listTenantRecords("Location") : Promise.resolve([]),
    access.catalogView ? getPendingInvoiceCatalogItems() : Promise.resolve([]),
    access.catalogView ? isInvoiceCatalogSyncPaused() : Promise.resolve(false),
  ]);
  return {
    items: dedupeCatalogItems(items).map((row) => ({ ...row, nameUr: row.nameUr ?? "" })),
    units,
    locations,
    pendingItems,
    paused,
    access,
  };
}
