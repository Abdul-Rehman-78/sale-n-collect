/** Pure catalog helpers shared by client components and server data access. */

import { blankUrdu } from "@/lib/document-line-urdu";

export type CatalogItemRecord = {
  id: string;
  name: string;
  nameUr: string;
  sku: string;
  barcode: string;
  hsCode: string;
  taxRate: number;
  saleRate: number;
  purchaseRate: number;
  qtyPricingEnabled: boolean;
  qtyPricingQty: number;
  qtyPricingRate: number;
  /** Sales invoices only: print the item number as its own column when this item is used. */
  showItemNumberOnInvoice: boolean;
};

export function normalizeCatalogDescription(description: string, itemCode?: string) {
  const trimmed = description.trim();
  const code = itemCode?.trim();
  if (code) {
    const prefix = `${code} · `;
    if (trimmed.toLowerCase().startsWith(prefix.toLowerCase())) {
      return trimmed.slice(prefix.length).trim();
    }
  }
  if (trimmed.includes(" · ")) {
    const [maybeCode, ...rest] = trimmed.split(" · ");
    if (maybeCode.trim() && rest.length) return rest.join(" · ").trim();
  }
  return trimmed;
}

export function catalogItemKey(item: { sku: string; name: string }) {
  return `${item.sku.trim().toLowerCase()}::${item.name.trim().toLowerCase()}`;
}

export function dedupeCatalogItems<T extends { id: string; sku: string; name: string }>(items: T[]) {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = catalogItemKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

/** Map a stored catalog row without loading HS reference data. */
export function catalogItemRecordFromRow(item: {
  id: string;
  name: string;
  nameUr?: string;
  sku: string;
  barcode: string;
  hsCode: string;
  taxRate: number;
  saleRate: number;
  purchaseRate: number;
  qtyPricingEnabled?: boolean;
  qtyPricingQty?: number;
  qtyPricingRate?: number;
  showItemNumberOnInvoice?: boolean;
}): CatalogItemRecord {
  return {
    id: item.id,
    name: item.name,
    nameUr: blankUrdu(item.nameUr),
    sku: item.sku,
    barcode: item.barcode,
    hsCode: item.hsCode,
    taxRate: item.taxRate,
    saleRate: item.saleRate,
    purchaseRate: item.purchaseRate,
    qtyPricingEnabled: Boolean(item.qtyPricingEnabled),
    qtyPricingQty: item.qtyPricingQty ?? 0,
    qtyPricingRate: item.qtyPricingRate ?? 0,
    showItemNumberOnInvoice: Boolean(item.showItemNumberOnInvoice),
  };
}

/** Keep items the user just added when a later catalog payload arrives. */
export function mergeCatalogPreservingLocal<T extends { id: string; sku: string; name: string }>(
  local: T[],
  incoming: T[],
): T[] {
  const rows = dedupeCatalogItems(incoming);
  const ids = new Set(rows.map((row) => row.id));
  const keys = new Set(rows.map((row) => catalogItemKey(row)));
  for (const item of local) {
    if (ids.has(item.id) || keys.has(catalogItemKey(item))) continue;
    rows.push(item);
  }
  return rows;
}
