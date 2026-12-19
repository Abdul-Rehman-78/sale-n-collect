import "server-only";
import { listTenantRecords } from "@/lib/tenant-records";
import { mutateCompanySetting } from "@/lib/company-setting-store";
/** Reservations serialize generated codes; gaps remain after failed saves. */
export async function nextCatalogSku(existingItems?: Array<{ sku: string }>) {
  const items = existingItems ?? await listTenantRecords("Item");
  const highest = items.reduce((max, item) => /^ITM-\d+$/i.test(item.sku) ? Math.max(max, Number(item.sku.slice(4))) : max, 0);
  const sequence = await mutateCompanySetting("catalog_next_sku", raw => {
    const next = Math.max(Number(raw) || 0, highest) + 1;
    return { value: String(next), result: next };
  }, "0");
  return `ITM-${String(sequence).padStart(4, "0")}`;
}
