import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ requireView: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/permissions/request-access", () => ({ requireViewPermissionForPath: state.requireView }));
vi.mock("@/lib/tenant-records", () => ({ listTenantRecords: state.list }));

import { loadInventoryList } from "@/lib/inventory-list-data";

beforeEach(() => {
  vi.clearAllMocks();
  state.requireView.mockResolvedValue({});
  state.list.mockImplementation(async (table: string) => {
    if (table === "Item") return [{
      id: "item-a", tenantId: "tenant-a", name: "Current item", nameUr: "", sku: "A-1", barcode: "",
      hsCode: "", uomId: "uom-a", taxRate: 0, saleRate: 10, purchaseRate: 8, reorderLevel: 0,
      locationId: null, qtyPricingEnabled: true, qtyPricingQty: 3, qtyPricingRate: 0,
    }];
    return [];
  });
});

describe("loadInventoryList", () => {
  it("requires the shared Add Inventory view permission and loads tenant-scoped tables", async () => {
    const rows = await loadInventoryList();
    expect(state.requireView).toHaveBeenCalledWith("/add-inventory/view");
    expect(state.list.mock.calls.map((call) => call[0]).sort()).toEqual(["Item", "Location", "Uom"]);
    expect(rows).toMatchObject([{ id: "item-a", availableStock: 3 }]);
  });

  it("reads the catalog again on every request", async () => {
    await loadInventoryList();
    await loadInventoryList();
    expect(state.list).toHaveBeenCalledTimes(6);
  });
});
