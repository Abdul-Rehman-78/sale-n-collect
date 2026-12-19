import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Item, Location, Uom } from "@/types/database";

const m = vi.hoisted(() => ({
  items: [] as Item[],
  locations: [] as Location[],
  units: [] as Uom[],
  keys: new Set<string>(),
  bypass: false,
  tenant: "tenant-a",
  userId: "user-a",
  sessionError: "",
  batchStore: new Map<string, string>(),
  create: vi.fn(),
  update: vi.fn(),
  reserve: vi.fn(),
  revalidate: vi.fn(),
  hs: vi.fn(async (_name: string) => null as string | null),
  hsSuggestions: vi.fn(
    (_name: string, _rows: unknown, _limit?: number) =>
      [] as { hsCode: string; description: string; score: number }[],
  ),
  hsRows: [] as { hsCode: string; description: string }[],
  skuCounter: 1,
}));

vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => m.revalidate(...args) }));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: async () => m.tenant }));
vi.mock("@/lib/app-settings", () => ({
  getAppSetting: async (key: string) => m.batchStore.get(key) ?? null,
  setAppSetting: async (key: string, value: string) => {
    m.batchStore.set(key, value);
  },
}));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => {
    if (m.sessionError) throw new Error(m.sessionError);
    return {
      user: { id: m.userId, role: "staff", tenantId: m.tenant },
      permissions: { keys: m.keys, isSuperadminBypass: m.bypass },
    };
  },
  guardPermission: (key: string, permissions: { keys: Set<string>; isSuperadminBypass?: boolean }) => {
    if (permissions?.isSuperadminBypass) return;
    if (!permissions?.keys?.has(key)) throw new Error("You do not have access to this action.");
  },
}));
vi.mock("@/lib/tenant-records", () => ({
  listTenantRecords: async (table: string) =>
    table === "Item" ? m.items : table === "Uom" ? m.units : m.locations,
  searchTenantItems: async () => m.items,
}));
vi.mock("@/lib/catalog-sku", () => ({ nextCatalogSku: () => m.reserve() }));
vi.mock("@/lib/catalog-write-lock", () => ({
  withCatalogWriteLock: async (write: (checkpoint: () => Promise<void>) => Promise<unknown>) =>
    write(async () => undefined),
}));
vi.mock("@/lib/fbr-hs-lookup", () => ({
  resolveHsCodeForItemName: (name: string) => m.hs(name),
  findHsSuggestions: (name: string, rows: unknown, limit?: number) => m.hsSuggestions(name, rows, limit),
}));
vi.mock("@/lib/fbr-hs-reference", () => ({
  loadFbrHsReferenceRows: async () => m.hsRows,
}));
vi.mock("@/lib/db", () => ({
  db: {
    item: {
      update: (...args: unknown[]) => m.update(...args),
      create: (...args: unknown[]) => m.create(...args),
    },
    uom: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        m.units.find((unit) => unit.id === where.id) ?? null,
    },
    location: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        m.locations.find((location) => location.id === where.id) ?? null,
    },
  },
}));

import { bulkAddInventoryItems, suggestAddInventory } from "./add-inventory";
import { commitItemCsv, previewItemCsv } from "./item-csv";
import { serializeCsv } from "@/lib/csv/tabular-file";
import { ITEM_CSV_HEADERS, LEGACY_ITEM_CSV_HEADERS } from "@/lib/item-csv";
import { defaultItemInput } from "@/lib/items-workspace";

function item(partial: Partial<Item> & Pick<Item, "id" | "name" | "sku">): Item {
  return {
    tenantId: m.tenant,
    barcode: "",
    hsCode: "",
    uomId: "pcs",
    taxRate: 5,
    saleRate: 200,
    purchaseRate: 40,
    reorderLevel: 3,
    locationId: "warehouse",
    qtyPricingEnabled: true,
    qtyPricingQty: 9,
    qtyPricingRate: 99,
    nameUr: "پرانا",
    ...partial,
  };
}

function slim(rows: string[][]) {
  return serializeCsv([...ITEM_CSV_HEADERS], rows);
}

function createdPayload() {
  return m.create.mock.calls.map((call) => (call[0] as { data: Item }).data);
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SESSION_SECRET = "unit-test-session-secret-at-least-32-characters";
  m.batchStore.clear();
  m.tenant = "tenant-a";
  m.userId = "user-a";
  m.sessionError = "";
  m.bypass = false;
  m.skuCounter = 1;
  m.keys = new Set(["inventory.add.view", "inventory.add.create", "inventory.csv_import.view"]);
  m.units = [{ id: "pcs", tenantId: "tenant-a", code: "pcs", name: "Pieces" }];
  m.locations = [{ id: "warehouse", tenantId: "tenant-a", name: "Warehouse", isDefault: true }];
  m.items = [];
  m.hs.mockResolvedValue(null);
  m.hsSuggestions.mockReturnValue([]);
  m.hsRows = [];
  m.reserve.mockImplementation(async () => {
    const sku = `ITM-${String(m.skuCounter).padStart(4, "0")}`;
    m.skuCounter += 1;
    return sku;
  });
  m.create.mockImplementation(async ({ data }: { data: Item }) => {
    const row = { ...data, id: `new-${data.sku}`, tenantId: m.tenant };
    m.items.push(row);
    return row;
  });
  m.update.mockImplementation(async ({ where, data }: { where: { id: string }; data: Partial<Item> }) => ({
    ...m.items.find((row) => row.id === where.id),
    ...data,
  }));
});

describe("add inventory name suggestions", () => {
  it("returns nothing for a one-character query", async () => {
    m.items = [item({ id: "1", name: "Pump", sku: "ITM-0001" })];
    await expect(suggestAddInventory("p")).resolves.toEqual({ catalog: [], hs: [] });
    expect(m.hsSuggestions).not.toHaveBeenCalled();
  });

  it("requires quick entry view access", async () => {
    m.keys = new Set();
    await expect(suggestAddInventory("pump")).rejects.toThrow(/access/i);
  });

  it("ranks catalog hits like document search and keeps sale rate and stock", async () => {
    m.items = [
      item({ id: "contains", name: "Water pump", sku: "CCC", saleRate: 10, qtyPricingEnabled: false, qtyPricingQty: 0 }),
      item({ id: "prefix-name", name: "Pump hose", sku: "BBB", saleRate: 20 }),
      item({ id: "exact-name", name: "pump", sku: "AAA", saleRate: 30, hsCode: "8413.1000" }),
      item({ id: "sku-prefix", name: "Prefix pump sku", sku: "PUMP-9", saleRate: 40, qtyPricingEnabled: true, qtyPricingQty: 6 }),
      item({ id: "exact-sku", name: "Other item", sku: "pump", saleRate: 1500, hsCode: "8413.7010", qtyPricingEnabled: true, qtyPricingQty: 10 }),
    ];
    const result = await suggestAddInventory("pump");
    expect(result.catalog.map((hit) => hit.sku)).toEqual(["pump", "PUMP-9", "AAA", "BBB"]);
    expect(result.catalog[0]).toMatchObject({
      id: "exact-sku",
      name: "Other item",
      saleRate: 1500,
      hsCode: "8413.7010",
      qtyPricingEnabled: true,
      qtyPricingQty: 10,
    });
    expect(m.hsSuggestions).toHaveBeenCalledWith("pump", [], 4);
  });

  it("skips HS lookup until the name has three characters", async () => {
    m.items = [item({ id: "1", name: "Pump", sku: "ITM-0001" })];
    const result = await suggestAddInventory("pu");
    expect(result.catalog).toHaveLength(1);
    expect(result.hs).toEqual([]);
    expect(m.hsSuggestions).not.toHaveBeenCalled();
  });

  it("returns the ranked HS suggestions without scores", async () => {
    m.hsRows = [{ hsCode: "8481.8090", description: "Other valves" }];
    m.hsSuggestions.mockReturnValue([
      { hsCode: "8481.8090", description: "Other valves", score: 9 },
      { hsCode: "8481.8090", description: "Duplicate", score: 4 },
      { hsCode: "8481.4000", description: "Safety valves", score: 6 },
    ]);
    const result = await suggestAddInventory("valve");
    expect(result.hs).toEqual([
      { hsCode: "8481.8090", description: "Other valves" },
      { hsCode: "8481.4000", description: "Safety valves" },
    ]);
  });
});

describe("add inventory quick entry saves", () => {
  it("AI-VAL-001 AI-VAL-032 AI-STK-001 stores zeros and leaves optional fields empty", async () => {
    const result = await bulkAddInventoryItems([{ rowIndex: 0, name: "Pump A" }]);
    expect(result).toMatchObject({ ok: true, created: 1 });
    expect(createdPayload()[0]).toMatchObject({
      name: "Pump A",
      saleRate: 0,
      purchaseRate: 0,
      qtyPricingRate: 0,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      taxRate: 18,
      barcode: "",
      nameUr: "",
      reorderLevel: 0,
      locationId: null,
      sku: "ITM-0001",
      uomId: "pcs",
    });
  });

  it("AI-VAL-002 AI-VAL-028 AI-VAL-031 copies the per-unit sale rate and forces tax 18", async () => {
    const result = await bulkAddInventoryItems([{ rowIndex: 0, name: "Pump B", saleRate: 1500 }]);
    expect(result).toMatchObject({ ok: true, created: 1 });
    expect(createdPayload()[0]).toMatchObject({
      saleRate: 1500,
      purchaseRate: 1500,
      qtyPricingRate: 0,
      taxRate: 18,
      uomId: "pcs",
    });
  });

  it("AI-VAL-003 AI-VAL-020 AI-INT-008 skips an existing name without changing it", async () => {
    const existing = item({ id: "existing", name: "Pump E", sku: "CUSTOM-9", saleRate: 200 });
    m.items = [existing];
    const result = await bulkAddInventoryItems([{ rowIndex: 0, name: "  pump e  ", saleRate: 999 }]);
    expect(result).toMatchObject({
      ok: true,
      created: 0,
      results: [{ status: "skipped", message: "An item with this name already exists in the catalog." }],
    });
    expect(m.create).not.toHaveBeenCalled();
    expect(m.update).not.toHaveBeenCalled();
    expect(m.items[0]).toEqual(existing);
    expect(m.revalidate).not.toHaveBeenCalled();
  });

  it("AI-VAL-004 creates the first duplicate name and skips the second", async () => {
    const result = await bulkAddInventoryItems([
      { rowIndex: 0, name: "Twin" },
      { rowIndex: 2, name: " twin " },
    ]);
    expect(result).toMatchObject({ ok: true, created: 1 });
    if (!result.ok) return;
    expect(result.results.map((row) => row.status)).toEqual(["created", "skipped"]);
    expect(m.create).toHaveBeenCalledTimes(1);
  });

  it("AI-VAL-005 AI-QUI-018 drops a nameless row and does not insert it", async () => {
    const result = await bulkAddInventoryItems([
      { rowIndex: 0, name: "", saleRate: 40, hsCode: "0101.2100" },
      { rowIndex: 1, name: "Named" },
    ]);
    expect(result).toMatchObject({ ok: true, created: 1 });
    if (!result.ok) return;
    expect(result.results).toEqual([
      expect.objectContaining({ rowIndex: 0, status: "failed", message: "Enter an item name." }),
      expect.objectContaining({ status: "created", name: "Named" }),
    ]);
  });

  it("AI-VAL-006 AI-VAL-007 AI-VAL-008 AI-VAL-009 accepts 1 to 500 characters and rejects 501", async () => {
    const short = await bulkAddInventoryItems([{ rowIndex: 0, name: "A" }]);
    const two = await bulkAddInventoryItems([{ rowIndex: 1, name: "BB" }]);
    const boundary = await bulkAddInventoryItems([{ rowIndex: 2, name: "C".repeat(500) }]);
    const over = await bulkAddInventoryItems([{ rowIndex: 3, name: "D".repeat(501) }]);
    expect(short).toMatchObject({ ok: true, created: 1 });
    expect(two).toMatchObject({ ok: true, created: 1 });
    expect(boundary).toMatchObject({ ok: true, created: 1 });
    expect(over).toMatchObject({
      ok: true,
      created: 0,
      results: [{ status: "failed", message: "Invalid row data." }],
    });
    expect(m.hs).not.toHaveBeenCalledWith("A");
    expect(m.hs).not.toHaveBeenCalledWith("BB");
  });

  it("AI-VAL-010 AI-VAL-012 AI-VAL-016 rejects non-finite money and stores a decimal rate", async () => {
    const saved = await bulkAddInventoryItems([{ rowIndex: 0, name: "Decimal", saleRate: 1234.56 }]);
    expect(createdPayload().at(-1)).toMatchObject({ saleRate: 1234.56, purchaseRate: 1234.56 });
    const blank = await bulkAddInventoryItems([{ rowIndex: 1, name: "Zero", saleRate: 0 }]);
    expect(blank).toMatchObject({ ok: true, created: 1 });
    expect(createdPayload().at(-1)?.saleRate).toBe(0);
    for (const saleRate of [Number.POSITIVE_INFINITY, Number.NaN]) {
      const rejected = await bulkAddInventoryItems([{ rowIndex: 2, name: "Bad", saleRate }]);
      expect(rejected).toMatchObject({ ok: true, results: [{ status: "failed" }] });
    }
    expect(saved.ok).toBe(true);
  });

  it("AI-VAL-014 AI-VAL-015 AI-STK-007 AI-STK-008 rejects negative and non-numeric stock or rate", async () => {
    const negative = await bulkAddInventoryItems([{ rowIndex: 0, name: "Neg", saleRate: -100 }]);
    const stock = await bulkAddInventoryItems([
      { rowIndex: 1, name: "Stock", qtyPricingEnabled: true, qtyPricingQty: -1 },
    ]);
    expect(negative).toMatchObject({ results: [{ status: "failed", message: "Invalid row data." }] });
    expect(stock).toMatchObject({ results: [{ status: "failed", message: "Invalid row data." }] });
    expect(m.create).not.toHaveBeenCalled();
  });

  it("AI-VAL-019 AI-VAL-022 AI-VAL-023 AI-VAL-024 stores trimmed text without executing it", async () => {
    const name = "  <script>alert(1)</script> & O'Brien\nپمپ  ";
    const result = await bulkAddInventoryItems([{ rowIndex: 0, name }]);
    expect(result).toMatchObject({ ok: true, created: 1 });
    expect(createdPayload()[0]?.name).toBe(name.trim());
  });

  it("AI-VAL-025 AI-QUI-016 saves the valid row and leaves the invalid row failed", async () => {
    const result = await bulkAddInventoryItems([
      { rowIndex: 0, name: "Good pump", saleRate: 10 },
      { rowIndex: 1, name: "X".repeat(501) },
    ]);
    expect(result).toMatchObject({ ok: true, created: 1 });
    if (!result.ok) return;
    expect(result.results[0]).toMatchObject({ status: "created", sku: "ITM-0001" });
    expect(result.results[1]).toMatchObject({ status: "failed" });
  });

  it("AI-VAL-027 AI-DB-025 fails closed when the company has no unit", async () => {
    m.units = [];
    const result = await bulkAddInventoryItems([{ rowIndex: 0, name: "No unit", saleRate: 10 }]);
    expect(result).toMatchObject({
      ok: true,
      created: 0,
      results: [{ status: "failed", message: "Check item details (unit of measure may be missing for this company)." }],
    });
    expect(m.create).not.toHaveBeenCalled();
  });

  it("AI-VAL-029 AI-VAL-030 uses the first company unit and only a unit from that list", async () => {
    m.units = [
      { id: "kg", tenantId: "tenant-a", code: "kg", name: "Kilogram" },
      { id: "box", tenantId: "tenant-b", code: "box", name: "Box" },
    ];
    expect(defaultItemInput(m.units).uomId).toBe("kg");
    const result = await bulkAddInventoryItems([{ rowIndex: 0, name: "By kilo" }]);
    expect(createdPayload()[0]?.uomId).toBe("kg");
    expect(result.ok).toBe(true);
  });

  it("AI-HS-012 AI-HS-013 AI-HS-017 AI-HS-029 keeps a manual code, including blank", async () => {
    m.hs.mockResolvedValue("7208.1000");
    const result = await bulkAddInventoryItems([
      { rowIndex: 0, name: "Manual steel", hsCode: " 1234.56.78 ", hsManual: true },
      { rowIndex: 1, name: "Cleared steel", hsCode: "   ", hsManual: true },
    ]);
    expect(result).toMatchObject({ ok: true, created: 2 });
    expect(createdPayload()[0]?.hsCode).toBe("1234.56.78");
    expect(createdPayload()[1]?.hsCode).toBe("");
    expect(m.hs).not.toHaveBeenCalled();
  });

  it("AI-HS-016 AI-HS-018 replaces a non-manual suggestion with the save-time lookup", async () => {
    m.hs.mockImplementation(async (name: string) => (name === "Steel rod" ? "7208.1000" : null));
    const result = await bulkAddInventoryItems([
      { rowIndex: 0, name: "Steel rod", hsCode: "1111.1111", hsManual: false },
      { rowIndex: 1, name: "Unknown thing" },
    ]);
    expect(createdPayload()[0]?.hsCode).toBe("7208.1000");
    expect(createdPayload()[1]?.hsCode).toBe("");
    expect(result).toMatchObject({ created: 2 });
  });

  it("AI-HS-019 AI-HS-020 accepts 20 HS characters and rejects 21", async () => {
    const ok = await bulkAddInventoryItems([{ rowIndex: 0, name: "Boundary", hsCode: "1".repeat(20), hsManual: true }]);
    const over = await bulkAddInventoryItems([{ rowIndex: 1, name: "Too long", hsCode: "2".repeat(21), hsManual: true }]);
    expect(ok).toMatchObject({ created: 1 });
    expect(createdPayload()[0]?.hsCode).toBe("1".repeat(20));
    expect(over).toMatchObject({
      results: [{ status: "failed", message: "Check item details (unit of measure may be missing for this company)." }],
    });
    expect(m.create).toHaveBeenCalledTimes(1);
  });

  it("AI-STK-003 AI-STK-004 AI-STK-005 AI-STK-006 AI-STK-009 AI-STK-010 stores opening qty only when stock is on", async () => {
    const blank = await bulkAddInventoryItems([{ rowIndex: 0, name: "Blank qty", qtyPricingEnabled: true }]);
    const zero = await bulkAddInventoryItems([{ rowIndex: 1, name: "Zero qty", qtyPricingEnabled: true, qtyPricingQty: 0 }]);
    const saved = await bulkAddInventoryItems([
      { rowIndex: 2, name: "Tracked", qtyPricingEnabled: true, qtyPricingQty: 10.5 },
      { rowIndex: 3, name: "Off", qtyPricingEnabled: false, qtyPricingQty: 8 },
    ]);
    expect(blank).toMatchObject({ results: [{ status: "failed", message: "Enter a stock quantity." }] });
    expect(zero).toMatchObject({ results: [{ status: "failed", message: "Enter a stock quantity." }] });
    expect(saved).toMatchObject({ created: 2 });
    expect(createdPayload()[0]).toMatchObject({ qtyPricingEnabled: true, qtyPricingQty: 10.5, qtyPricingRate: 0 });
    expect(createdPayload()[1]).toMatchObject({ qtyPricingEnabled: false, qtyPricingQty: 0, qtyPricingRate: 0 });
  });

  it("AI-DB-011 AI-DB-019 a raced name is not inserted a second time", async () => {
    m.items = [item({ id: "raced", name: "Raced", sku: "ITM-0009", saleRate: 10, purchaseRate: 10, qtyPricingEnabled: false, qtyPricingQty: 0, qtyPricingRate: 0, taxRate: 18, nameUr: "" })];
    const result = await bulkAddInventoryItems([{ rowIndex: 0, name: "Raced", saleRate: 80 }]);
    expect(result).toMatchObject({ created: 0, results: [{ status: "skipped" }] });
    expect(m.items).toHaveLength(1);
    expect(m.items[0]?.saleRate).toBe(10);
  });

  it("AI-DB-017 AI-DB-021 AI-DB-022 AI-INT-001 revalidates only after a row is written", async () => {
    const saved = await bulkAddInventoryItems([{ rowIndex: 0, name: "Fresh" }]);
    expect(saved).toMatchObject({ created: 1 });
    expect(m.revalidate).toHaveBeenCalledWith("/maintain/items");
    expect(m.revalidate).toHaveBeenCalledWith("/add-inventory");
    m.revalidate.mockClear();
    const skipped = await bulkAddInventoryItems([{ rowIndex: 1, name: "Fresh" }]);
    expect(skipped).toMatchObject({ created: 0 });
    expect(m.revalidate).not.toHaveBeenCalled();
  });

  it("AI-ACL-003 AI-ACL-006 AI-ACL-008 AI-SEC-001 AI-SEC-018 view without create cannot write", async () => {
    m.keys = new Set(["inventory.add.view"]);
    await expect(bulkAddInventoryItems([{ rowIndex: 0, name: "Blocked" }])).rejects.toThrow(
      "You do not have access to this action.",
    );
    expect(m.create).not.toHaveBeenCalled();
  });

  it("AI-ACL-007 AI-ACL-009 AI-ACL-010 AI-SEC-002 scopes the write to the signed-in company", async () => {
    const result = await bulkAddInventoryItems([
      { rowIndex: 0, name: "Shared name", saleRate: 15, tenantId: "tenant-b" } as never,
    ]);
    expect(result).toMatchObject({ created: 1 });
    expect(createdPayload()[0]?.name).toBe("Shared name");
    expect(JSON.stringify(createdPayload()[0])).not.toContain("tenant-b");
    m.tenant = "tenant-b";
    m.items = [];
    const other = await bulkAddInventoryItems([{ rowIndex: 0, name: "Shared name" }]);
    expect(other).toMatchObject({ created: 1 });
  });

  it("AI-ACL-012 AI-ACL-014 AI-ACL-015 a revoked or missing session does not write", async () => {
    m.keys = new Set(["inventory.add.view"]);
    await expect(bulkAddInventoryItems([{ rowIndex: 0, name: "Late" }])).rejects.toThrow(/access/i);
    m.keys = new Set(["inventory.add.view", "inventory.add.create"]);
    m.sessionError = "Unauthorized";
    await expect(bulkAddInventoryItems([{ rowIndex: 0, name: "Signed out" }])).rejects.toThrow("Unauthorized");
    expect(m.create).not.toHaveBeenCalled();
  });

  it("AI-ACL-016 AI-SEC-004 superadmin bypass creates, and a malformed row does not", async () => {
    m.bypass = true;
    m.keys = new Set();
    const saved = await bulkAddInventoryItems([{ rowIndex: 0, name: "Platform item" }]);
    expect(saved).toMatchObject({ created: 1 });
    const malformed = await bulkAddInventoryItems([null as never]);
    expect(malformed).toMatchObject({ results: [expect.objectContaining({ status: "failed" })] });
  });

  it("AI-INT-016 AI-DB-014 a persistence failure stays on that row and the next row still saves", async () => {
    m.create.mockRejectedValueOnce(new Error("database unavailable"));
    const result = await bulkAddInventoryItems([
      { rowIndex: 0, name: "Will fail" },
      { rowIndex: 1, name: "Will save" },
    ]);
    expect(result).toMatchObject({
      ok: true,
      created: 1,
      results: [
        { status: "failed", message: "database unavailable" },
        { status: "created", name: "Will save" },
      ],
    });
    expect(m.update).not.toHaveBeenCalled();
  });
});

describe("add inventory CSV create-only import", () => {
  it("AI-CSV-001 AI-CSV-014 preview writes nothing", async () => {
    const preview = await previewItemCsv(slim([["", "Preview only", ""]]), { source: "inventory" });
    expect(preview.ok).toBe(true);
    expect(m.create).not.toHaveBeenCalled();
    expect(m.items).toHaveLength(0);
  });

  it("AI-CSV-002 AI-CSV-004 AI-CSV-008 AI-CSV-015 AI-CSV-019 creates rates, tax, and a generated SKU", async () => {
    const preview = await previewItemCsv(
      slim([
        ["", "Blank rate", ""],
        ["", "Second", "2500"],
      ]),
      { source: "inventory" },
    );
    if (!preview.ok) throw new Error(preview.message);
    expect(preview.data.createCount).toBe(2);
    expect(preview.data.updateCount).toBe(0);
    const commit = await commitItemCsv(preview.data.token);
    expect(commit).toMatchObject({ ok: true, data: { created: 2, updated: 0 } });
    expect(createdPayload()[0]).toMatchObject({
      sku: "ITM-0001",
      saleRate: 0,
      purchaseRate: 0,
      taxRate: 18,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      uomId: "pcs",
    });
    expect(createdPayload()[1]).toMatchObject({ sku: "ITM-0002", saleRate: 2500, purchaseRate: 2500 });
  });

  it("AI-CSV-003 AI-CSV-009 AI-CSV-028 keeps a typed SKU and parses thousands", async () => {
    const preview = await previewItemCsv(
      slim([
        ["VENDOR-ABC-12", "Vendor item", "2,500"],
        ["", "Zero", "0"],
      ]),
      { source: "inventory" },
    );
    if (!preview.ok) throw new Error(preview.message);
    const commit = await commitItemCsv(preview.data.token);
    expect(commit).toMatchObject({ ok: true, data: { created: 2 } });
    expect(createdPayload()[0]).toMatchObject({ sku: "VENDOR-ABC-12", saleRate: 2500, purchaseRate: 2500 });
    expect(createdPayload()[1]).toMatchObject({ saleRate: 0, purchaseRate: 0 });
  });

  it("AI-CSV-005 AI-CSV-006 AI-CSV-012 AI-DB-020 AI-INT-007 skips existing name or SKU without an update", async () => {
    const existingName = item({ id: "name-1", name: "Existing A", sku: "KEEP-A", saleRate: 200, purchaseRate: 200 });
    const existingSku = item({ id: "sku-1", name: "Existing SKU", sku: "CUSTOM-1", saleRate: 200, purchaseRate: 200 });
    m.items = [existingName, existingSku];
    const before = structuredClone(m.items);
    const preview = await previewItemCsv(
      slim([
        ["", "Existing A", "999"],
        ["CUSTOM-1", "Renamed", "999"],
        ["", "Novel row", "40"],
      ]),
      { source: "inventory" },
    );
    if (!preview.ok) throw new Error(preview.message);
    expect(preview.data.skipCount).toBe(2);
    expect(preview.data.createCount).toBe(1);
    expect(preview.data.updateCount).toBe(0);
    const commit = await commitItemCsv(preview.data.token);
    expect(commit).toMatchObject({ ok: true, data: { created: 1, updated: 0 } });
    expect(m.update).not.toHaveBeenCalled();
    expect(m.items.find((row) => row.id === "name-1")).toEqual(before[0]);
    expect(m.items.find((row) => row.id === "sku-1")).toEqual(before[1]);
    expect(createdPayload()[0]?.name).toBe("Novel row");
  });

  it("AI-CSV-007 AI-CSV-029 AI-CSV-010 rejects MISC and an in-file duplicate SKU before any write", async () => {
    const misc = await previewItemCsv(slim([["misc", "Reserved", "10"]]), { source: "inventory" });
    if (!misc.ok) throw new Error(misc.message);
    expect(misc.data.createCount).toBe(0);
    expect(misc.data.rows[0]).toMatchObject({ status: "skipped", reason: "misc_sku" });
    const duplicate = await previewItemCsv(
      slim([
        ["SAME", "One", "1"],
        ["same", "Two", "2"],
      ]),
      { source: "inventory" },
    );
    expect(duplicate).toMatchObject({ ok: false, message: "Duplicate SKU in this file." });
    expect(m.create).not.toHaveBeenCalled();
  });

  it("rejects two blank-SKU rows that share a name", async () => {
    const preview = await previewItemCsv(
      slim([
        ["", "Same name", "1"],
        ["SKU-B", "Same name", "2"],
      ]),
      { source: "inventory" },
    );
    expect(preview.ok).toBe(true);
    const blank = await previewItemCsv(
      slim([
        ["", "Same name", "1"],
        ["", "Same name", "2"],
      ]),
      { source: "inventory" },
    );
    expect(blank).toMatchObject({ ok: false, message: "Duplicate item name in this file." });
  });

  it("AI-CSV-016 AI-CSV-017 AI-CSV-018 AI-CSV-058 ignores legacy columns and looks up HS", async () => {
    m.hs.mockResolvedValue("7208.1000");
    const preview = await previewItemCsv(
      serializeCsv([...LEGACY_ITEM_CSV_HEADERS], [[
        "Legacy pump",
        "",
        "BAR-1",
        "9999.9999",
        "Box",
        "5",
        "80",
        "10",
        "4",
        "Warehouse",
      ]]),
      { source: "inventory" },
    );
    if (!preview.ok) throw new Error(preview.message);
    const commit = await commitItemCsv(preview.data.token);
    expect(commit).toMatchObject({ ok: true, data: { created: 1 } });
    expect(createdPayload()[0]).toMatchObject({
      name: "Legacy pump",
      barcode: "",
      hsCode: "7208.1000",
      taxRate: 18,
      saleRate: 80,
      purchaseRate: 80,
      reorderLevel: 0,
      locationId: null,
      nameUr: "",
    });
  });

  it("AI-CSV-020 AI-CSV-021 falls back to the first unit and skips a company with none", async () => {
    m.units = [{ id: "kg", tenantId: "tenant-a", code: "kg", name: "Kilogram" }];
    const fallback = await previewItemCsv(slim([["", "Kilo item", "5"]]), { source: "inventory" });
    if (!fallback.ok) throw new Error(fallback.message);
    await commitItemCsv(fallback.data.token);
    expect(createdPayload()[0]?.uomId).toBe("kg");

    m.units = [];
    m.create.mockClear();
    const missing = await previewItemCsv(slim([["", "No unit", "5"]]), { source: "inventory" });
    if (!missing.ok) throw new Error(missing.message);
    expect(missing.data.rows[0]).toMatchObject({ status: "skipped", reason: "missing_unit" });
    expect(missing.data.createCount).toBe(0);
    expect(m.create).not.toHaveBeenCalled();
  });

  it("AI-CSV-023 AI-CSV-024 AI-CSV-025 validates names the same way as quick entry", async () => {
    const preview = await previewItemCsv(
      slim([
        ["", "", "10"],
        ["", "Y".repeat(500), "1"],
        ["", "Z".repeat(501), "1"],
      ]),
      { source: "inventory" },
    );
    if (!preview.ok) throw new Error(preview.message);
    expect(preview.data.rows[0]).toMatchObject({ status: "skipped", reason: "missing_name" });
    expect(preview.data.rows[1]).toMatchObject({ status: "ready", action: "create" });
    const commit = await commitItemCsv(preview.data.token);
    expect(commit).toMatchObject({ ok: true, data: { created: 1 } });
    expect(createdPayload().some((row) => row.name.length === 501)).toBe(false);
    expect(createdPayload().some((row) => row.name.length === 500)).toBe(true);
  });

  it("AI-CSV-026 AI-CSV-027 AI-CSV-038 blank rows and bad rates do not become items", async () => {
    const preview = await previewItemCsv(
      "SKU,Item details,Rate\n,Good,10\n,,\n,Words,one thousand\n,Negative,-10\n",
      { source: "inventory" },
    );
    if (!preview.ok) throw new Error(preview.message);
    expect(preview.data.rows.find((row) => row.name === "Words")).toMatchObject({ reason: "invalid_sale_rate" });
    const commit = await commitItemCsv(preview.data.token);
    expect(commit).toMatchObject({ ok: true, data: { created: 1, updated: 0 } });
    expect(createdPayload().some((row) => row.name === "Negative")).toBe(false);
    expect(createdPayload()).toHaveLength(1);
    expect(createdPayload()[0]?.name).toBe("Good");
  });

  it("AI-CSV-032 AI-CSV-033 AI-CSV-034 AI-CSV-036 AI-CSV-037 keeps quoted commas and either newline", async () => {
    const quoted = await previewItemCsv('SKU,Item details,Rate\nCODE-1,"Pump, large",12\n', { source: "inventory" });
    if (!quoted.ok) throw new Error(quoted.message);
    expect(quoted.data.rows[0]).toMatchObject({ name: "Pump, large", status: "ready" });
    const urdu = await previewItemCsv("\uFEFFSKU,Item details,Rate\r\n,پمپ,15\n", { source: "inventory" });
    if (!urdu.ok) throw new Error(urdu.message);
    expect(urdu.data.rows[0]).toMatchObject({ name: "پمپ", status: "ready" });
  });

  it("AI-CSV-040 AI-CSV-042 AI-CSV-044 AI-CSV-045 AI-CSV-046 rejects a bad file before a write", async () => {
    expect(await previewItemCsv("Rate,Notes\n1,x", { source: "inventory" })).toMatchObject({
      ok: false,
      message: expect.stringContaining("CSV header row does not match"),
    });
    const reordered = await previewItemCsv("Rate,SKU,Item details\n15,ABC,Widget", { source: "inventory" });
    if (!reordered.ok) throw new Error(reordered.message);
    expect(reordered.data.rows[0]).toMatchObject({ name: "Widget" });
    expect(await previewItemCsv("Item details;Rate\nWidget;15", { source: "inventory" })).toMatchObject({ ok: false });
    expect(await previewItemCsv('SKU,Item details,Rate\n,"unterminated,1', { source: "inventory" })).toMatchObject({
      ok: false,
    });
    expect(await previewItemCsv("", { source: "inventory" })).toMatchObject({ ok: false });
    expect(m.create).not.toHaveBeenCalled();
  });

  it("AI-CSV-048 AI-CSV-050 AI-CSV-051 rechecks the catalog at commit", async () => {
    const oversized = await previewItemCsv(`SKU,Item details,Rate\n${"x".repeat(2_000_001)}`, { source: "inventory" });
    expect(oversized.ok).toBe(false);

    const preview = await previewItemCsv(slim([["", "Race name", "10"], ["RACE-SKU", "Other", "10"]]), {
      source: "inventory",
    });
    if (!preview.ok) throw new Error(preview.message);
    m.items.push(
      item({ id: "raced-name", name: "Race name", sku: "ITM-0099" }),
      item({ id: "raced-sku", name: "Already", sku: "RACE-SKU" }),
    );
    const commit = await commitItemCsv(preview.data.token);
    expect(commit.ok).toBe(true);
    if (!commit.ok) return;
    expect(commit.data.created).toBe(0);
    expect(m.create).not.toHaveBeenCalled();
    expect(m.update).not.toHaveBeenCalled();
    expect(m.items.find((row) => row.id === "raced-name")?.saleRate).toBe(200);
  });

  it("AI-CSV-052 AI-CSV-055 AI-ACL-004 AI-ACL-005 replay and missing create do not write", async () => {
    m.keys = new Set(["inventory.csv_import.view"]);
    const denied = await previewItemCsv(slim([["", "Nope", "1"]]), { source: "inventory" });
    expect(denied).toMatchObject({ ok: false, message: "You do not have access to this action." });

    m.keys = new Set(["inventory.csv_import.view", "inventory.add.create"]);
    const preview = await previewItemCsv(slim([["", "Once", "1"]]), { source: "inventory" });
    if (!preview.ok) throw new Error(preview.message);
    const first = await commitItemCsv(preview.data.token);
    m.create.mockClear();
    const second = await commitItemCsv(preview.data.token);
    expect(second).toEqual(first);
    expect(m.create).not.toHaveBeenCalled();
  });

  it("AI-CSV-053 AI-CSV-056 AI-ACL-013 AI-ACL-018 a foreign token cannot write the other company", async () => {
    const preview = await previewItemCsv(slim([["", "Company A", "8"]]), { source: "inventory" });
    if (!preview.ok) throw new Error(preview.message);
    m.tenant = "tenant-b";
    const wrongTenant = await commitItemCsv(preview.data.token);
    expect(wrongTenant).toMatchObject({ ok: false, message: "Invalid preview. Import the file again." });
    m.tenant = "tenant-a";
    m.userId = "user-b";
    const wrongUser = await commitItemCsv(preview.data.token);
    expect(wrongUser).toMatchObject({ ok: false });
    m.userId = "user-a";
    m.keys = new Set(["inventory.csv_import.view"]);
    const revoked = await commitItemCsv(preview.data.token);
    expect(revoked).toMatchObject({ ok: false, message: "You do not have access to this action." });
    expect(m.create).not.toHaveBeenCalled();
  });

  it("AI-SEC-003 AI-SEC-005 AI-SEC-010 an update token and a SQL-like SKU do not clobber rows", async () => {
    m.items = [item({ id: "keep", name: "Keep me", sku: "KEEP", saleRate: 25, purchaseRate: 25 })];
    const preview = await previewItemCsv(slim([["KEEP", "Hacked', drop table", "900"]]), { source: "inventory" });
    if (!preview.ok) throw new Error(preview.message);
    expect(preview.data.updateCount).toBe(0);
    expect(preview.data.skipCount).toBe(1);
    const body = preview.data.token.split(".")[0]!;
    const forged = `${body.slice(0, -2)}aa.${preview.data.token.split(".")[1]}`;
    const tampered = await commitItemCsv(forged);
    expect(tampered).toMatchObject({ ok: false });
    expect(m.update).not.toHaveBeenCalled();
    expect(m.items[0]?.saleRate).toBe(25);
  });

  it("AI-DB-009 AI-DB-018 AI-DB-023 AI-INT-002 commit fields match quick entry and skip does not revalidate", async () => {
    const skipped = await previewItemCsv(slim([["MISC", "Nope", "1"]]), { source: "inventory" });
    if (!skipped.ok) throw new Error(skipped.message);
    expect(skipped.data.createCount).toBe(0);
    m.revalidate.mockClear();
    const preview = await previewItemCsv(slim([["", "Csv item", "60"]]), { source: "inventory" });
    if (!preview.ok) throw new Error(preview.message);
    await commitItemCsv(preview.data.token);
    expect(createdPayload()[0]).toMatchObject({
      saleRate: 60,
      purchaseRate: 60,
      qtyPricingRate: 0,
      qtyPricingEnabled: false,
      taxRate: 18,
      sku: "ITM-0001",
    });
    expect(m.revalidate).toHaveBeenCalledWith("/maintain/items");
    expect(m.revalidate).toHaveBeenCalledWith("/add-inventory");
  });

  it("AI-PERF-015 the settings wizard can still update while Add Inventory cannot", async () => {
    m.items = [item({ id: "pipe", name: "Pipe", sku: "PIPE", saleRate: 25, purchaseRate: 25 })];
    const inventory = await previewItemCsv(slim([["PIPE", "Pipe", "900"]]), { source: "inventory" });
    if (!inventory.ok) throw new Error(inventory.message);
    expect(inventory.data.updateCount).toBe(0);
    m.keys = new Set(["maintain.items.view", "maintain.items.create", "maintain.items.update"]);
    const settings = await previewItemCsv(slim([["PIPE", "Pipe", "900"]]));
    if (!settings.ok) throw new Error(settings.message);
    expect(settings.data.updateCount).toBe(1);
    const commit = await commitItemCsv(settings.data.token);
    expect(commit).toMatchObject({ ok: true, data: { updated: 1 } });
    expect(m.update).toHaveBeenCalled();
  });
});
