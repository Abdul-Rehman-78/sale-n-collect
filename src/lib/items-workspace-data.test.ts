import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ keys: new Set<string>(), bypass: false, read: vi.fn(), queue: vi.fn(), paused: vi.fn() }));
vi.mock("@/lib/permissions/session-guard", () => ({ requireSessionPermissions: async () => ({ permissions: { keys: state.keys, isSuperadminBypass: state.bypass } }) }));
vi.mock("@/lib/tenant-records", () => ({ listTenantRecords: (table: string) => state.read(table) }));
vi.mock("@/lib/invoice-catalog-sync", () => ({ getPendingInvoiceCatalogItems: () => state.queue(), isInvoiceCatalogSyncPaused: () => state.paused() }));
import { loadItemsWorkspace } from "./items-workspace-data";
beforeEach(() => { vi.clearAllMocks(); state.keys = new Set(); state.bypass = false; state.read.mockResolvedValue([]); state.queue.mockResolvedValue([]); state.paused.mockResolvedValue(true); });
describe("permission-scoped workspace loading", () => {
  it("denies workspace entry for bulk_update without maintain.items.view", async () => {
    state.keys = new Set(["maintain.items.bulk_update"]);
    await expect(loadItemsWorkspace()).rejects.toThrow(/access/i);
    expect(state.read).not.toHaveBeenCalled(); expect(state.queue).not.toHaveBeenCalled();
  });
  it("grants bulk update when maintain.items.view and maintain.items.bulk_update are both enabled", async () => {
    state.keys = new Set(["maintain.items.view", "maintain.items.bulk_update"]);
    expect(await loadItemsWorkspace()).toMatchObject({ access: { catalogView: true, locationsView: true, bulkView: true, bulkUpdate: true, queueUpdate: true } });
  });
  it("retains the existing auto-add setting and keeps catalog viewers read-only", async () => {
    state.keys.add("maintain.items.view");
    expect(await loadItemsWorkspace()).toMatchObject({ paused: true, access: { itemCreate: false, itemUpdate: false, queueUpdate: false, locationsView: true, locationCreate: false, locationUpdate: false } });
    expect(state.read.mock.calls.map(call => call[0]).sort()).toEqual(["Item", "Location", "Uom"]);
  });
  it("allows acting superadmins and denies workspace entry without a view permission", async () => {
    await expect(loadItemsWorkspace()).rejects.toThrow(/access/i);
    state.bypass = true; expect(await loadItemsWorkspace()).toMatchObject({ access: { catalogView: true, bulkView: true, locationsView: true, itemUpdate: true } });
  });
});
