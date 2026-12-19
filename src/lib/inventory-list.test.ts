import { describe, expect, it } from "vitest";
import { buildInventoryListRows, formatInventoryNumber, inventoryAvailableStock } from "@/lib/inventory-list";
import type { Item } from "@/types/database";

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: "item-1", tenantId: "tenant-a", name: "Widget", nameUr: "", sku: "W-1", barcode: "B-1",
    hsCode: "1234", uomId: "uom-1", taxRate: 18, saleRate: 500, purchaseRate: 400,
    reorderLevel: 2, locationId: "loc-1", qtyPricingEnabled: true, qtyPricingQty: 12,
    qtyPricingRate: 0, ...overrides,
  };
}

describe("inventory list records", () => {
  it.each([
    ["positive quantity", item({ qtyPricingQty: 12 }), 12],
    ["fractional quantity", item({ qtyPricingQty: 1.25 }), 1.25],
    ["recorded zero", item({ qtyPricingQty: 0 }), 0],
    ["tracking disabled", item({ qtyPricingEnabled: false, qtyPricingQty: 12 }), null],
    ["quantity missing", item({ qtyPricingQty: undefined }), null],
    ["quantity invalid", item({ qtyPricingQty: Number.NaN }), null],
    ["infinite quantity", item({ qtyPricingQty: Number.POSITIVE_INFINITY }), null],
  ])("uses %s stock correctly", (_label, row, expected) => {
    expect(inventoryAvailableStock(row as Item)).toBe(expected);
  });

  it("maps unit and location names and retains all rows beyond the Data API page limit", () => {
    const items = Array.from({ length: 1_005 }, (_, index) => item({
      id: `item-${index}`, name: `Item ${index}`, sku: `SKU-${index}`, qtyPricingQty: index,
    }));
    const rows = buildInventoryListRows(items, [{ id: "uom-1", tenantId: "tenant-a", code: "EA", name: "Each" }], [{
      id: "loc-1", tenantId: "tenant-a", name: "Main", isDefault: true,
    }]);
    expect(rows).toHaveLength(1_005);
    expect(rows[0]).toMatchObject({ uomName: "Each", locationName: "Main", availableStock: 0 });
    expect(rows[1_004]?.availableStock).toBe(1_004);
  });

  it("retains distinct database records even when name and SKU match", () => {
    const rows = buildInventoryListRows([
      item(), item({ id: "duplicate-id" }), item({ id: "other", sku: "W-2", name: "Other" }),
    ], [], []);
    expect(rows.map((row) => row.id)).toEqual(["item-1", "duplicate-id", "other"]);
  });

  it("keeps long and special-character names intact and formats large numbers without truncation", () => {
    const name = `${"Long item ".repeat(40)}<script>alert(1)</script>`;
    const rows = buildInventoryListRows([item({ name })], [], []);
    expect(rows[0]?.name).toBe(name);
    expect(formatInventoryNumber(1_234_567_890.125)).toBe("1,234,567,890.125");
  });
});
