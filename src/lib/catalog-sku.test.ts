import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Item } from "@/types/database";

const state = vi.hoisted(() => ({
  raw: "0",
  items: [] as Item[],
}));

vi.mock("@/lib/company-setting-store", () => ({
  mutateCompanySetting: async (
    _key: string,
    mutation: (raw: string) => { value: string; result: number },
    initial = "0",
  ) => {
    const next = mutation(state.raw || initial);
    state.raw = next.value;
    return next.result;
  },
}));
vi.mock("@/lib/tenant-records", () => ({
  listTenantRecords: async () => state.items,
}));

import { nextCatalogSku } from "./catalog-sku";

function item(sku: string, name = sku): Item {
  return {
    id: sku,
    tenantId: "tenant-a",
    sku,
    barcode: "",
    name,
    hsCode: "",
    uomId: "pcs",
    taxRate: 18,
    saleRate: 0,
    purchaseRate: 0,
    reorderLevel: 0,
    locationId: null,
  };
}

beforeEach(() => {
  state.raw = "0";
  state.items = [];
});

describe("catalog SKU allocation", () => {
  it("AI-DB-001 assigns above both the counter and the highest ITM code", async () => {
    state.raw = "7";
    state.items = [item("ITM-0009"), item("CUSTOM-1")];
    await expect(nextCatalogSku()).resolves.toBe("ITM-0010");
    expect(state.raw).toBe("10");
  });

  it("AI-DB-002 never reuses a counter that is already ahead of the catalog", async () => {
    state.raw = "25";
    state.items = [item("ITM-0008")];
    await expect(nextCatalogSku()).resolves.toBe("ITM-0026");
  });

  it("AI-DB-003 AI-DB-004 AI-DB-005 keeps a four-digit minimum and does not truncate past 9999", async () => {
    await expect(nextCatalogSku()).resolves.toBe("ITM-0001");
    await expect(nextCatalogSku()).resolves.toBe("ITM-0002");
    await expect(nextCatalogSku()).resolves.toBe("ITM-0003");
    state.items = [item("ITM-0999")];
    state.raw = "0";
    await expect(nextCatalogSku()).resolves.toBe("ITM-1000");
    state.items = [item("ITM-9999")];
    state.raw = "0";
    await expect(nextCatalogSku()).resolves.toBe("ITM-10000");
  });

  it("AI-DB-006 ignores custom SKUs and the reserved MISC code", async () => {
    state.items = [item("MISC"), item("VENDOR-99"), item("ITM-0004")];
    state.raw = "4";
    await expect(nextCatalogSku()).resolves.toBe("ITM-0005");
  });

  it("AI-DB-007 AI-DB-013 uses only the tenant catalog handed to the allocator and keeps gaps", async () => {
    state.items = [item("ITM-0002", "Local")];
    state.raw = "2";
    await expect(nextCatalogSku()).resolves.toBe("ITM-0003");
    state.raw = "9";
    await expect(nextCatalogSku()).resolves.toBe("ITM-0010");
  });

  it("reuses preloaded existingItems without querying the catalog again", async () => {
    state.raw = "3";
    state.items = [item("ITM-0099")];
    await expect(nextCatalogSku([item("ITM-0012")])).resolves.toBe("ITM-0013");
  });
});
