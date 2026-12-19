import "server-only";
import { db } from "@/lib/db";
import { blankUrdu } from "@/lib/document-line-urdu";
import { listTenantRecords } from "@/lib/tenant-records";
import { nextCatalogSku } from "@/lib/catalog-sku";
import { withCatalogWriteLock } from "@/lib/catalog-write-lock";
import { validateItemInput, type WorkspaceResult, type ItemInput } from "@/lib/items-workspace";
import type { Item } from "@/types/database";

function nameUrFromInput(input: unknown): { present: boolean; value: string } {
  if (!input || typeof input !== "object" || !("nameUr" in input)) {
    return { present: false, value: "" };
  }
  return { present: true, value: blankUrdu((input as { nameUr?: string }).nameUr) };
}

export type PersistCatalogItemOptions = {
  /** Blank-SKU creates fail when this company already has the same trimmed name. */
  rejectDuplicateName?: boolean;
};

/** Internal persistence, called only by permission-checked actions. */
export async function persistCatalogItem(
  input: ItemInput,
  id?: string,
  beforeWrite?: () => Promise<void>,
  options?: PersistCatalogItemOptions,
): Promise<WorkspaceResult<Item>> {
  const parsed = validateItemInput(input);
  if (!parsed.ok) return { ok: false, message: "Check the highlighted fields.", fields: parsed.fields };
  const nameUrField = nameUrFromInput(input);
  return withCatalogWriteLock(async checkpoint => {
  const values = parsed.values; const items = await listTenantRecords("Item");
  if (id && !items.some(row => row.id === id)) return { ok: false, message: "Item not found in this company." };
  if (
    !id &&
    options?.rejectDuplicateName &&
    !values.sku.trim() &&
    items.some((row) => row.sku.trim().toLowerCase() !== "misc" && row.name.trim().toLowerCase() === values.name.trim().toLowerCase())
  ) {
    return { ok: false, message: "An item with this name already exists in the catalog." };
  }
  if (values.sku && items.some(row => row.id !== id && row.sku.trim().toLowerCase() === values.sku.toLowerCase())) return { ok: false, message: "This SKU is already in use.", fields: { sku: "Choose a different SKU or leave it blank to generate one." } };
  const [uomRow, locationRow] = await Promise.all([
    db.uom.findUnique({ where: { id: values.uomId } }),
    values.locationId ? db.location.findUnique({ where: { id: values.locationId } }) : Promise.resolve(true),
  ]);
  if (!uomRow) return { ok: false, message: "Choose a unit from this company.", fields: { uomId: "Choose an available unit of measure." } };
  if (values.locationId && !locationRow) return { ok: false, message: "Choose a location from this company.", fields: { locationId: "Choose an available location." } };
  const sku = values.sku || (id ? items.find(row => row.id === id)!.sku : await nextCatalogSku(items));
  const data = {
    ...values,
    // Services are billed, not counted, so they never carry stock tracking.
    ...(values.itemType === "service" ? { qtyPricingEnabled: false, qtyPricingQty: 0, qtyPricingRate: 0 } : {}),
    sku,
    ...(id
      ? nameUrField.present
        ? { nameUr: nameUrField.value }
        : {}
      : { nameUr: nameUrField.present ? nameUrField.value : "" }),
  };
  await beforeWrite?.();
  await checkpoint();
  const item = id ? await db.item.update({ where: { id }, data }) : await db.item.create({ data });
  return { ok: true, data: item };
  });
}
