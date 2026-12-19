import { z } from "zod";
import type { Item, Uom, Location } from "@/types/database";
import { hasPermission, type ResolvedPermissions } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { normalizeCatalogDescription } from "@/lib/catalog-item-utils";

const nonnegative = z.number().finite().min(0, "Enter zero or a positive number.");
export const itemInputSchema = z.object({
  itemType: z.enum(["product", "service"]).default("product"),
  name: z.string().trim().min(1, "Enter an item name.").max(500),
  nameUr: z.string().trim().max(300).default(""),
  sku: z.string().trim().max(128), barcode: z.string().trim().max(128),
  hsCode: z.string().trim().max(20), uomId: z.string().trim().min(1, "Choose a unit of measure."),
  taxRate: nonnegative.max(100, "Tax percentage must be between 0 and 100."),
  saleRate: nonnegative, purchaseRate: nonnegative, reorderLevel: nonnegative,
  locationId: z.string().nullable(),
  qtyPricingEnabled: z.boolean().default(false),
  qtyPricingQty: nonnegative.default(0),
  qtyPricingRate: nonnegative.default(0),
});
export type ItemInput = z.infer<typeof itemInputSchema>;
export type ItemFields = Partial<Record<keyof ItemInput, string>>;
export type WorkspaceResult<T> = { ok: true; data: T } | { ok: false; message: string; fields?: ItemFields };

export type PendingCatalogItem = {
  id: string; revision: string; itemCode: string; description: string; hsCode: string;
  rate: number; taxRate: number; queuedAt: string; reviewed?: ItemInput;
  processingToken?: string; processingAt?: string;
};
export type ItemsWorkspaceAccess = ReturnType<typeof resolveItemsWorkspaceAccess>;
export type WorkspaceCatalogItem = Item & { nameUr: string };

export type ItemsWorkspaceData = {
  items: WorkspaceCatalogItem[];
  units: Uom[];
  locations: Location[];
  pendingItems: PendingCatalogItem[];
  paused: boolean; access: ItemsWorkspaceAccess;
};
export type WorkspaceTab = "catalog" | "pending" | "locations";
export type CatalogFilters = { query: string; quality: "all" | "missing"; location: string };

export function resolveItemsWorkspaceAccess(resolved: ResolvedPermissions) {
  const can = (key: string) => hasPermission(key as PermissionKey, resolved);
  const catalogView = can("maintain.items.view");
  const bulkUpdate = catalogView && can("maintain.items.bulk_update");
  return {
    catalogView,
    locationsView: catalogView,
    bulkView: bulkUpdate,
    itemCreate: catalogView && can("maintain.items.create"),
    itemUpdate: catalogView && can("maintain.items.update"),
    itemDelete: catalogView && can("maintain.items.delete"),
    bulkUpdate,
    queueUpdate: bulkUpdate,
    locationCreate: catalogView && can("maintain.items.create"),
    locationUpdate: catalogView && can("maintain.items.update"),
  };
}

export function itemInputFromRecord(
  item: Pick<
    Item,
    | "name"
    | "sku"
    | "barcode"
    | "hsCode"
    | "uomId"
    | "taxRate"
    | "saleRate"
    | "purchaseRate"
    | "reorderLevel"
    | "locationId"
    | "qtyPricingEnabled"
    | "qtyPricingQty"
    | "qtyPricingRate"
    | "itemType"
  > & { nameUr?: string },
): ItemInput {
  return {
    itemType: item.itemType ?? "product",
    name: item.name,
    nameUr: item.nameUr ?? "",
    sku: item.sku,
    barcode: item.barcode,
    hsCode: item.hsCode,
    uomId: item.uomId,
    taxRate: item.taxRate,
    saleRate: item.saleRate,
    purchaseRate: item.purchaseRate,
    reorderLevel: item.reorderLevel,
    locationId: item.locationId,
    qtyPricingEnabled: item.qtyPricingEnabled ?? false,
    qtyPricingQty: item.qtyPricingQty ?? 0,
    qtyPricingRate: item.qtyPricingRate ?? 0,
  };
}

export function defaultItemInput(units: Uom[]): ItemInput {
  const pieces = units.find(u => u.code.toLowerCase() === "pcs" || u.name.toLowerCase() === "pieces");
  return {
    itemType: "product", name: "", nameUr: "", sku: "", barcode: "", hsCode: "", uomId: pieces?.id ?? units[0]?.id ?? "", taxRate: 18,
    saleRate: 0, purchaseRate: 0, reorderLevel: 0, locationId: null,
    qtyPricingEnabled: false, qtyPricingQty: 0, qtyPricingRate: 0,
  };
}

export function pendingItemInput(row: PendingCatalogItem, units: Uom[]): ItemInput {
  return row.reviewed ?? { ...defaultItemInput(units), name: normalizeCatalogDescription(row.description, row.itemCode), sku: row.itemCode.trim().toLowerCase() === "misc" ? "" : row.itemCode, hsCode: row.hsCode, saleRate: row.rate, taxRate: row.taxRate };
}

export function validateItemInput(input: unknown): { ok: true; values: ItemInput } | { ok: false; fields: ItemFields } {
  const parsed = itemInputSchema.safeParse(input);
  if (parsed.success) return { ok: true, values: parsed.data };
  const fields: ItemFields = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0] as keyof ItemInput;
    if (!fields[key]) fields[key] = issue.message;
  }
  return { ok: false, fields };
}

export function itemNeedsDetails(item: Pick<Item, "hsCode" | "uomId">, units: Uom[]) {
  return !item.hsCode.trim() || !units.some(unit => unit.id === item.uomId);
}

export function filterCatalogItems(items: WorkspaceCatalogItem[], filters: CatalogFilters, units: Uom[]) {
  const query = filters.query.trim().toLowerCase();
  return items.filter(item =>
    (!query || [item.name, item.sku, item.barcode, item.hsCode].some(value => value.toLowerCase().includes(query))) &&
    (filters.quality !== "missing" || itemNeedsDetails(item, units)) &&
    (filters.location === "all" || (filters.location === "unassigned" ? !item.locationId : item.locationId === filters.location))
  );
}

export function matchPendingItem(input: Pick<ItemInput, "name" | "sku">, items: Item[]): { status: "new" | "existing" | "conflict"; item?: Item } {
  const name = input.name.trim().toLowerCase(); const sku = input.sku.trim().toLowerCase();
  const codeMatch = sku && sku !== "misc" ? items.find(item => item.sku.trim().toLowerCase() === sku) : undefined;
  if (codeMatch) return { status: codeMatch.name.trim().toLowerCase() === name ? "existing" : "conflict", item: codeMatch };
  if (sku && sku !== "misc") return { status: "new" };
  const nameMatch = items.find(item => item.sku.trim().toLowerCase() !== "misc" && item.name.trim().toLowerCase() === name);
  return nameMatch ? { status: "existing", item: nameMatch } : { status: "new" };
}

function csvCell(value: string | number) {
  const text = String(value); const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}
export function catalogCsv(items: Item[], units: Uom[], locations: Location[]) {
  const header = ["Name", "SKU", "Barcode", "HS code", "Unit", "Tax %", "Sale rate", "Purchase rate", "Reorder level", "Location"];
  return "\uFEFF" + [header.map(csvCell).join(","), ...items.map(item => [item.name, item.sku, item.barcode, item.hsCode, units.find(u => u.id === item.uomId)?.name ?? "", item.taxRate, item.saleRate, item.purchaseRate, item.reorderLevel, locations.find(l => l.id === item.locationId)?.name ?? ""].map(csvCell).join(","))].join("\r\n");
}
