import type { Item, Location, Uom } from "@/types/database";
import { itemInputFromRecord, type ItemInput } from "@/lib/items-workspace";

export type InventoryListRow = {
  id: string;
  itemType: "product" | "service";
  name: string;
  sku: string;
  barcode: string;
  hsCode: string;
  taxRate: number;
  saleRate: number;
  purchaseRate: number;
  uomName: string | null;
  locationName: string | null;
  reorderLevel: number;
  availableStock: number | null;
  editInput: ItemInput;
};

export function inventoryAvailableStock(item: Pick<Item, "qtyPricingEnabled" | "qtyPricingQty">): number | null {
  if (!item.qtyPricingEnabled || typeof item.qtyPricingQty !== "number" || !Number.isFinite(item.qtyPricingQty)) {
    return null;
  }
  return item.qtyPricingQty;
}

export function formatInventoryNumber(value: number) {
  return value.toLocaleString("en-US", { maximumFractionDigits: 8 });
}

export function buildInventoryListRows(items: Item[], units: Uom[], locations: Location[]): InventoryListRow[] {
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));
  const locationNames = new Map(locations.map((location) => [location.id, location.name]));
  return items.map((item) => ({
    id: item.id,
    itemType: item.itemType ?? "product",
    name: item.name,
    sku: item.sku,
    barcode: item.barcode,
    hsCode: item.hsCode,
    taxRate: item.taxRate,
    saleRate: item.saleRate,
    purchaseRate: item.purchaseRate,
    uomName: unitNames.get(item.uomId) ?? null,
    locationName: item.locationId ? locationNames.get(item.locationId) ?? null : null,
    reorderLevel: item.reorderLevel,
    availableStock: inventoryAvailableStock(item),
    editInput: itemInputFromRecord(item),
  }));
}
