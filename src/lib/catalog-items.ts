import { db } from "@/lib/db";
import { blankUrdu } from "@/lib/document-line-urdu";
import {
  catalogItemRecordFromRow,
  normalizeCatalogDescription,
  type CatalogItemRecord,
} from "@/lib/catalog-item-utils";
import { resolveHsCodeForItemName } from "@/lib/fbr-hs-lookup";
import { catalogCreateRates, type CatalogLineRateMode } from "@/lib/catalog-line-patch";
import { nextCatalogSku } from "@/lib/catalog-sku";
import { withCatalogWriteLock } from "@/lib/catalog-write-lock";

export {
  catalogItemKey,
  catalogItemRecordFromRow,
  dedupeCatalogItems,
  normalizeCatalogDescription,
} from "@/lib/catalog-item-utils";
export type { CatalogItemRecord } from "@/lib/catalog-item-utils";

/* Every query below is scoped to the signed-in company by the db layer. */

export async function findCatalogItemByName(description: string, itemCode?: string) {
  const candidates = [
    ...new Set([normalizeCatalogDescription(description, itemCode), description.trim()]),
  ].filter(Boolean);
  for (const name of candidates) {
    const existing = await db.item.findFirst({ where: { name, sku: { not: "MISC" } } });
    if (existing) return catalogItemRecordFromRow(existing);
  }
  return null;
}

export async function findCatalogItemBySku(sku: string) {
  const code = sku.trim();
  if (!code || code === "MISC") return null;
  const existing = await db.item.findFirst({ where: { sku: code } });
  return existing ? catalogItemRecordFromRow(existing) : null;
}

export async function resolveExistingCatalogItemId(
  line: { itemCode?: string; description: string },
  miscId: string
) {
  const byName = await findCatalogItemByName(line.description, line.itemCode);
  if (byName) return byName.id;
  const sku = line.itemCode?.trim();
  if (sku) {
    const bySku = await findCatalogItemBySku(sku);
    if (bySku) return bySku.id;
  }
  return miscId;
}

export async function ensureCatalogItem(
  line: {
    itemCode?: string;
    hsCode?: string;
    rate?: number;
    taxRate?: number;
    nameUr?: string;
    rateTarget?: CatalogLineRateMode;
    qtyPricingEnabled?: boolean;
    qtyPricingQty?: number;
  },
  description: string
): Promise<CatalogItemRecord> {
  return withCatalogWriteLock(async checkpoint => {
  const name = normalizeCatalogDescription(description, line.itemCode);
  const callerNameUr = blankUrdu(line.nameUr);
  const existingByName = await findCatalogItemByName(name, line.itemCode);
  if (existingByName) {
    let merged = existingByName;
    if (!existingByName.nameUr.trim() && callerNameUr) {
      await checkpoint();
      await db.item.update({ where: { id: existingByName.id }, data: { nameUr: callerNameUr } });
      merged = { ...existingByName, nameUr: callerNameUr };
    }
    if (!merged.hsCode.trim()) {
      const resolved = await resolveHsCodeForItemName(name);
      if (resolved) {
        await checkpoint();
        await db.item.update({ where: { id: merged.id }, data: { hsCode: resolved } });
        return { ...merged, hsCode: resolved };
      }
    }
    return merged;
  }

  const sku = line.itemCode?.trim();
  if (sku) {
    const existingBySku = await findCatalogItemBySku(sku);
    if (existingBySku) return existingBySku;
  }

  const finalSku = sku || (await nextCatalogSku());
  let hsCode = line.hsCode?.trim() || "";
  if (!hsCode) hsCode = await resolveHsCodeForItemName(name);
  const rates = catalogCreateRates(line.rate, line.rateTarget ?? "sale");
  await checkpoint();
  const created = await db.item.create({
    data: {
      sku: finalSku,
      barcode: finalSku,
      name,
      nameUr: callerNameUr,
      hsCode,
      uomId: (await db.uom.findFirst())?.id || "uom1",
      taxRate: line.taxRate ?? 0,
      saleRate: rates.saleRate,
      purchaseRate: rates.purchaseRate,
      reorderLevel: 0,
      qtyPricingEnabled: line.qtyPricingEnabled ?? false,
      qtyPricingQty: line.qtyPricingEnabled ? line.qtyPricingQty ?? 0 : 0,
    },
  });
  return catalogItemRecordFromRow(created);
  });
}
