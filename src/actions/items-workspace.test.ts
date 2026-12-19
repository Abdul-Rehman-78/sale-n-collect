import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Item, Location, Uom } from "@/types/database";
const m = vi.hoisted(() => ({ items: [] as Item[], locations: [] as Location[], units: [] as Uom[], keys: new Set<string>(), tenant: "tenant", queue: "[]", update: vi.fn(), create: vi.fn(), updateMany: vi.fn(), reserve: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: async () => m.tenant }));
vi.mock("@/lib/app-settings", () => ({ getAppSetting: async () => m.queue, setAppSetting: vi.fn() }));
vi.mock("@/lib/company-setting-store", () => ({ mutateCompanySetting: async (_key: string, mutation: (raw: string) => { value: string; result: unknown }) => { const next = mutation(m.queue); m.queue = next.value; return next.result; } }));
vi.mock("@/lib/permissions/session-guard", () => ({ requireSessionPermissions: async () => ({ permissions: { keys: m.keys, isSuperadminBypass: false } }), guardPermission: (key: string) => { if (!m.keys.has(key)) throw new Error("Denied"); } }));
vi.mock("@/lib/tenant-records", () => ({ listTenantRecords: async (table: string) => table === "Item" ? m.items : table === "Uom" ? m.units : m.locations }));
vi.mock("@/lib/catalog-sku", () => ({ nextCatalogSku: () => m.reserve() }));
vi.mock("@/lib/catalog-write-lock", () => ({ withCatalogWriteLock: async (write: (checkpoint: () => Promise<void>) => Promise<unknown>) => write(async () => undefined) }));
vi.mock("@/lib/db", () => ({ db: {
  item: { update: (...args: unknown[]) => m.update(...args), create: (...args: unknown[]) => m.create(...args), updateMany: (...args: unknown[]) => m.updateMany(...args) },
  uom: { findUnique: async ({ where }: { where: { id: string } }) => m.units.find(u => u.id === where.id) ?? null },
  location: { findUnique: async ({ where }: { where: { id: string } }) => m.locations.find(l => l.id === where.id) ?? null, update: (...args: unknown[]) => m.update(...args), create: (...args: unknown[]) => m.create(...args) },
} }));
import { saveCatalogItem, saveInventoryLocation, previewBulkTaxUpdate, applyBulkTaxUpdate, addPendingCatalogItems, savePendingCatalogItem } from "./items-workspace";
import { queuePendingInvoiceCatalogItem, getPendingInvoiceCatalogItems } from "@/lib/invoice-catalog-sync";
import { defaultItemInput } from "@/lib/items-workspace";

beforeEach(() => {
  vi.clearAllMocks(); process.env.SESSION_SECRET = "unit-test-session-secret-at-least-32-characters";
  m.tenant = "tenant"; m.queue = "[]";
  m.keys = new Set(["maintain.items.view", "maintain.items.create", "maintain.items.update", "maintain.items.bulk_update"]);
  m.units = [{ id: "pcs", tenantId: "tenant", code: "PCS", name: "Pieces" }];
  m.items = [{ id: "a", tenantId: "tenant", name: "Pipe", sku: "PIPE", barcode: "", hsCode: "", uomId: "pcs", taxRate: 18, saleRate: 390.0675, purchaseRate: 0, reorderLevel: 0, locationId: "warehouse" }];
  m.locations = [{ id: "warehouse", tenantId: "tenant", name: "Warehouse", isDefault: true }];
  m.reserve.mockResolvedValue("ITM-0002"); m.create.mockImplementation(async ({ data }) => ({ ...data, id: "new", tenantId: "tenant" }));
  m.update.mockImplementation(async ({ where, data }) => ({ ...m.items.find(i => i.id === where.id), ...data }));
  m.updateMany.mockResolvedValue(undefined);
});

describe("catalog/location server mutations", () => {
  it("creates an item with generated SKU, decimal rates and zero tax", async () => {
    expect(await saveCatalogItem({ ...defaultItemInput(m.units), name: "Fan", saleRate: 390.0675, taxRate: 0 })).toMatchObject({ ok: true, data: { sku: "ITM-0002", taxRate: 0, saleRate: 390.0675 } });
  });
  it("returns SKU conflicts and invalid references without writing", async () => {
    expect(await saveCatalogItem({ ...defaultItemInput(m.units), name: "Fan", sku: "pipe" })).toMatchObject({ ok: false, fields: { sku: expect.any(String) } });
    expect(await saveCatalogItem({ ...defaultItemInput(m.units), name: "Fan", uomId: "other-company" })).toMatchObject({ ok: false, fields: { uomId: expect.any(String) } });
    expect(await saveCatalogItem({ ...defaultItemInput(m.units), name: "Fan", locationId: "other-company" })).toMatchObject({ ok: false, fields: { locationId: expect.any(String) } });
    expect(m.create).not.toHaveBeenCalled();
  });
  it("rejects updating an item from another company", async () => {
    expect(await saveCatalogItem({ ...defaultItemInput(m.units), name: "Fan" }, "other-company")).toMatchObject({ ok: false }); expect(m.update).not.toHaveBeenCalled();
  });
  it("renames a location without altering its ID or default flag", async () => {
    expect(await saveInventoryLocation({ id: "warehouse", name: " Main warehouse " })).toMatchObject({ ok: true });
    expect(m.update).toHaveBeenCalledWith({ where: { id: "warehouse" }, data: { name: "Main warehouse" } });
  });
  it("enforces server permissions independently of UI visibility", async () => {
    m.keys.clear(); await expect(saveCatalogItem({ ...defaultItemInput(m.units), name: "Fan" })).rejects.toThrow("Denied");
    await expect(saveInventoryLocation({ name: "Other" })).rejects.toThrow("Denied");
  });
});

describe("bulk tax preview and exact application", () => {
  it("applies zero tax only to the selected snapshot even when more items arrive", async () => {
    const preview = await previewBulkTaxUpdate({ scope: "all", taxRate: 0 }); expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    m.items.push({ ...m.items[0], id: "later", sku: "LATER" });
    expect(await applyBulkTaxUpdate(preview.data.token)).toMatchObject({ ok: true, data: { count: 1 } });
    expect(m.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["a"] } }, data: { taxRate: 0 } });
  });
  it("rejects empty selections, foreign IDs and invalid percentages", async () => {
    for (const input of [{ scope: "selected", ids: [], taxRate: 18 }, { scope: "selected", ids: ["foreign"], taxRate: 18 }, { scope: "all", taxRate: -1 }, { scope: "all", taxRate: Infinity }]) expect(await previewBulkTaxUpdate(input)).toMatchObject({ ok: false });
    expect(m.updateMany).not.toHaveBeenCalled();
  });
  it("rejects tampered previews and missing snapshot rows without partial updates", async () => {
    const result = await previewBulkTaxUpdate({ scope: "selected", ids: ["a"], taxRate: 8 }); if (!result.ok) throw new Error("Preview failed");
    expect(await applyBulkTaxUpdate(result.data.token + "tampered")).toMatchObject({ ok: false });
    m.items = []; expect(await applyBulkTaxUpdate(result.data.token)).toMatchObject({ ok: false });
    expect(m.updateMany).not.toHaveBeenCalled();
  });
  it("rejects a valid signed preview after changing companies or after expiry", async () => {
    const result = await previewBulkTaxUpdate({ scope: "all", taxRate: 18 }); if (!result.ok) throw new Error("Preview failed");
    m.tenant = "another-company"; expect(await applyBulkTaxUpdate(result.data.token)).toMatchObject({ ok: false });
    m.tenant = "tenant";
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 31 * 60_000);
    expect(await applyBulkTaxUpdate(result.data.token)).toMatchObject({ ok: false }); now.mockRestore();
    expect(m.updateMany).not.toHaveBeenCalled();
  });
  it("uses bounded batches for a large exact selection and reports partial failures", async () => {
    m.items = Array.from({ length: 251 }, (_, i) => ({ ...m.items[0], id: `item-${i}` }));
    const result = await previewBulkTaxUpdate({ scope: "selected", ids: m.items.map(row => row.id), taxRate: 0 }); if (!result.ok) throw new Error("Preview failed");
    m.updateMany.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Network failed"));
    expect(await applyBulkTaxUpdate(result.data.token)).toMatchObject({ ok: false, message: expect.stringContaining("100 items updated") });
    m.updateMany.mockClear(); m.updateMany.mockResolvedValue(undefined);
    expect(await applyBulkTaxUpdate(result.data.token)).toMatchObject({ ok: true, data: { count: 251 } });
    expect(m.updateMany.mock.calls.map(call => call[0].where.id.in.length)).toEqual([100, 100, 51]);
  });
});

describe("pending selected additions", () => {
  const line = { itemCode: "NEW", description: "New item", hsCode: "manual.hs", rate: 390.0675, taxRate: 0 };
  it("persists reviews and retains failures, unselected entries and concurrent invoice additions", async () => {
    for (const row of [line, { ...line, itemCode: "PIPE", description: "Pipe" }, { ...line, itemCode: "PIPE", description: "Conflicting pipe" }, { ...line, itemCode: "WAIT", description: "Unselected" }]) await queuePendingInvoiceCatalogItem(row);
    const queued = await getPendingInvoiceCatalogItems();
    expect(await savePendingCatalogItem(queued[0].id, queued[0].revision, { ...defaultItemInput(m.units), name: line.description, sku: line.itemCode, hsCode: "manual.hs", saleRate: 390.0675, taxRate: 0 })).toMatchObject({ ok: true, data: { reviewed: { hsCode: "manual.hs", saleRate: 390.0675, taxRate: 0 } } });
    m.create.mockImplementation(async ({ data }) => { await queuePendingInvoiceCatalogItem({ ...line, itemCode: "LATER", description: "Concurrent addition" }); const row = { ...data, id: "new", tenantId: "tenant" }; m.items.push(row); return row; });
    const result = await addPendingCatalogItems(queued.slice(0, 3).map(row => row.id));
    expect(result).toMatchObject({ ok: true, data: { results: [{ status: "added" }, { status: "existing" }, { status: "failed" }], pendingCount: 3 } });
    const remaining = await getPendingInvoiceCatalogItems();
    expect(remaining.map(row => row.description).sort()).toEqual(["Concurrent addition", "Conflicting pipe", "Unselected"]);
    expect(remaining.every(row => !row.processingToken)).toBe(true);
    const conflict = remaining.find(row => row.description === "Conflicting pipe")!;
    await savePendingCatalogItem(conflict.id, conflict.revision, { ...defaultItemInput(m.units), name: conflict.description, sku: "PIPE-B" });
    expect(await addPendingCatalogItems([conflict.id])).toMatchObject({ ok: true, data: { results: [{ status: "added" }] } });
  });
  it("retains a queued item if no valid company unit exists", async () => {
    m.units = []; await queuePendingInvoiceCatalogItem(line);
    const row = (await getPendingInvoiceCatalogItems())[0];
    expect(await addPendingCatalogItems([row.id])).toMatchObject({ ok: true, data: { results: [{ status: "failed" }], pendingCount: 1 } });
    expect(m.create).not.toHaveBeenCalled();
  });
});
