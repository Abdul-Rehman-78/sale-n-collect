import "server-only";
import { requireViewPermissionForPath } from "@/lib/permissions/request-access";
import { listTenantRecords } from "@/lib/tenant-records";
import { buildInventoryListRows } from "@/lib/inventory-list";

export async function loadInventoryWorkspaceData(pathname = "/add-inventory/view") {
  await requireViewPermissionForPath(pathname);
  const [items, units, locations] = await Promise.all([
    listTenantRecords("Item"),
    listTenantRecords("Uom"),
    listTenantRecords("Location"),
  ]);
  return { rows: buildInventoryListRows(items, units, locations), units, locations };
}

export async function loadInventoryList() {
  const data = await loadInventoryWorkspaceData();
  return data.rows;
}
