import "server-only";
import { listTenantRecords } from "@/lib/tenant-records";
import { mutateCompanySetting } from "@/lib/company-setting-store";
import type { Item } from "@/types/database";

function highestItmNumber(items: Pick<Item, "sku">[]): number {
  return items.reduce(
    (max, item) => (/^ITM-\d+$/i.test(item.sku) ? Math.max(max, Number(item.sku.slice(4))) : max),
    0,
  );
}

/** Reserve `count` sequential ITM-XXXX codes in one settings update for bulk imports. */
export async function reserveCatalogSkuRange(count: number, existingItems?: Pick<Item, "sku">[]): Promise<string[]> {
  if (count <= 0) return [];
  const items = existingItems ?? (await listTenantRecords("Item"));
  const highest = highestItmNumber(items);
  const end = await mutateCompanySetting(
    "catalog_next_sku",
    (raw) => {
      const start = Math.max(Number(raw) || 0, highest);
      const nextEnd = start + count;
      return { value: String(nextEnd), result: nextEnd };
    },
    "0",
  );
  const first = end - count + 1;
  return Array.from({ length: count }, (_, idx) => `ITM-${String(first + idx).padStart(4, "0")}`);
}
