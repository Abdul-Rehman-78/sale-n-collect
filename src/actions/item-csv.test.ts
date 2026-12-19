import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Item, Location, Uom } from "@/types/database";

const m = vi.hoisted(() => ({
  items: [] as Item[],
  locations: [] as Location[],
  units: [] as Uom[],
  keys: new Set<string>(),
  tenant: "tenant",
  userId: "user-1",
  batchStore: new Map<string, string>(),
  create: vi.fn(),
  update: vi.fn(),
  reserve: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: async () => m.tenant }));
vi.mock("@/lib/app-settings", () => ({
  getAppSetting: async (key: string) => m.batchStore.get(key) ?? null,
  setAppSetting: async (key: string, value: string) => {
    m.batchStore.set(key, value);
  },
}));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({
    user: { id: m.userId, role: "admin", tenantId: m.tenant },
    permissions: { keys: m.keys, isSuperadminBypass: false },
  }),
  guardPermission: (key: string) => {
    if (!m.keys.has(key)) throw new Error("Denied");
  },
}));
vi.mock("@/lib/tenant-records", () => ({
  listTenantRecords: async (table: string) =>
    table === "Item" ? m.items : table === "Uom" ? m.units : m.locations,
}));
vi.mock("@/lib/catalog-sku", () => ({ nextCatalogSku: () => m.reserve() }));
vi.mock("@/lib/catalog-write-lock", () => ({
  withCatalogWriteLock: async (write: (checkpoint: () => Promise<void>) => Promise<unknown>) =>
    write(async () => undefined),
}));
vi.mock("@/lib/fbr-hs-lookup", () => ({
  resolveHsCodeForItemName: vi.fn(async (name: string) =>
    name.toLowerCase().includes("steel") ? "7208.1000" : null,
  ),
}));
vi.mock("@/lib/db", () => ({
  db: {
    item: {
      update: (...args: unknown[]) => m.update(...args),
      create: (...args: unknown[]) => m.create(...args),
    },
    uom: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        m.units.find((u) => u.id === where.id) ?? null,
    },
    location: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        m.locations.find((l) => l.id === where.id) ?? null,
    },
  },
}));

import { commitItemCsv, previewItemCsv } from "./item-csv";
import { serializeCsv } from "@/lib/csv/tabular-file";
import { ITEM_CSV_HEADERS } from "@/lib/item-csv";

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SESSION_SECRET = "unit-test-session-secret-at-least-32-characters";
  m.batchStore.clear();
  m.tenant = "tenant";
  m.userId = "user-1";
  m.keys = new Set(["maintain.items.view", "maintain.items.create", "maintain.items.update"]);
  m.units = [{ id: "pcs", tenantId: "tenant", code: "PCS", name: "Pieces" }];
  m.locations = [{ id: "warehouse", tenantId: "tenant", name: "Warehouse", isDefault: true }];
  m.items = [
    {
      id: "a",
      tenantId: "tenant",
      name: "Pipe",
      sku: "PIPE",
      barcode: "",
      hsCode: "",
      uomId: "pcs",
      taxRate: 18,
      saleRate: 390.0675,
      purchaseRate: 0,
      reorderLevel: 0,
      locationId: "warehouse",
    },
  ];
  m.reserve.mockResolvedValue("ITM-0002");
  m.create.mockImplementation(async ({ data }) => ({ ...data, id: "new", tenantId: "tenant" }));
  m.update.mockImplementation(async ({ where, data }) => ({ ...m.items.find((i) => i.id === where.id), ...data }));
});

describe("item CSV server actions", () => {
  it("persists parsed sale rate on commit", async () => {
    const csv = serializeCsv([...ITEM_CSV_HEADERS], [["PIPE", "Pipe", "1,234.50"]]);
    const preview = await previewItemCsv(csv);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    const commit = await commitItemCsv(preview.data.token);
    expect(commit.ok).toBe(true);
    if (!commit.ok) return;
    expect(commit.data.updated).toBe(1);
    expect(m.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ saleRate: 1234.5 }) }),
    );
  });

  it("creates blank SKU rows with the next ITM code", async () => {
    const csv = serializeCsv([...ITEM_CSV_HEADERS], [["", "Fresh item", "0"]]);
    const preview = await previewItemCsv(csv);
    if (!preview.ok) throw new Error("preview failed");
    const commit = await commitItemCsv(preview.data.token);
    expect(commit).toMatchObject({ ok: true, data: { created: 1 } });
    expect(m.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sku: "ITM-0002" }) }),
    );
  });

  it("writes nothing when duplicate SKU makes preview fatal", async () => {
    const csv = serializeCsv([...ITEM_CSV_HEADERS], [
      ["dup", "One", ""],
      ["DUP", "Two", ""],
    ]);
    const preview = await previewItemCsv(csv);
    expect(preview).toMatchObject({ ok: false, message: "Duplicate SKU in this file." });
    expect(m.create).not.toHaveBeenCalled();
    expect(m.update).not.toHaveBeenCalled();
  });

  it("uses inventory permissions and create-only preview", async () => {
    m.keys = new Set(["inventory.csv_import.view", "inventory.add.create"]);
    const csv = serializeCsv([...ITEM_CSV_HEADERS], [["PIPE", "Pipe", "500"]]);
    const preview = await previewItemCsv(csv, { source: "inventory" });
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.data.updateCount).toBe(0);
    expect(preview.data.skipCount).toBe(1);
    expect(m.update).not.toHaveBeenCalled();
  });

  it("fills HS and purchase rate on inventory create commit", async () => {
    m.keys = new Set(["inventory.csv_import.view", "inventory.add.create"]);
    m.items = [];
    const csv = serializeCsv([...ITEM_CSV_HEADERS], [["", "Steel rod", "120"]]);
    const preview = await previewItemCsv(csv, { source: "inventory" });
    if (!preview.ok) throw new Error("preview failed");
    expect(preview.data.createCount).toBe(1);
    const commit = await commitItemCsv(preview.data.token);
    expect(commit.ok).toBe(true);
    expect(m.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          saleRate: 120,
          purchaseRate: 120,
          hsCode: "7208.1000",
        }),
      }),
    );
  });

  it("denies inventory preview without maintain keys when inventory keys missing", async () => {
    m.keys = new Set(["inventory.csv_import.view"]);
    const csv = serializeCsv([...ITEM_CSV_HEADERS], [["", "Only view", "1"]]);
    const preview = await previewItemCsv(csv, { source: "inventory" });
    expect(preview).toMatchObject({ ok: false });
  });

  it("replays commit from batch storage without a second write", async () => {
    const csv = serializeCsv([...ITEM_CSV_HEADERS], [["PIPE", "Pipe", "500"]]);
    const preview = await previewItemCsv(csv);
    if (!preview.ok) throw new Error("preview failed");
    const first = await commitItemCsv(preview.data.token);
    expect(first.ok).toBe(true);
    m.update.mockClear();
    const second = await commitItemCsv(preview.data.token);
    expect(second).toEqual(first);
    expect(m.update).not.toHaveBeenCalled();
  });
});
