import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ raw: "[]" }));
vi.mock("@/lib/app-settings", () => ({ getAppSetting: async () => state.raw, setAppSetting: vi.fn() }));
vi.mock("@/lib/company-setting-store", () => ({ mutateCompanySetting: async (_key: string, mutation: (raw: string) => { value: string; result: unknown }) => { const next = mutation(state.raw); state.raw = next.value; return next.result; } }));
import { getPendingInvoiceCatalogItems, queuePendingInvoiceCatalogItem, updatePendingCatalogItem, claimPendingCatalogItems, finishPendingCatalogItems } from "./invoice-catalog-sync";
import { defaultItemInput } from "./items-workspace";
beforeEach(() => { state.raw = "[]"; });
const line = { itemCode: "PIPE", description: "Pipe", hsCode: "", rate: 390.0675, taxRate: 0 };

describe("pending catalog review persistence", () => {
  it("gives legacy queue entries stable identities without changing rates or zero tax", async () => {
    state.raw = JSON.stringify([{ ...line, queuedAt: "2026-10-11" }]);
    const first = await getPendingInvoiceCatalogItems(); const second = await getPendingInvoiceCatalogItems();
    expect(first[0].id).toMatch(/^legacy-[a-f0-9]+$/); expect(first[0].revision).toMatch(/^[a-f0-9]+$/);
    expect(first[0].id).toBe(second[0].id); expect(first[0].revision).toBe(second[0].revision);
    expect(first[0]).toMatchObject({ rate: 390.0675, taxRate: 0 });
  });
  it("preserves reviewed edits when the same invoice description is queued again", async () => {
    await queuePendingInvoiceCatalogItem(line);
    const row = (await getPendingInvoiceCatalogItems())[0];
    await updatePendingCatalogItem(row.id, row.revision, { ...defaultItemInput([]), name: "Reviewed pipe", uomId: "pcs", saleRate: 390.0675, taxRate: 0 });
    await queuePendingInvoiceCatalogItem(line);
    expect(await getPendingInvoiceCatalogItems()).toHaveLength(1);
    expect((await getPendingInvoiceCatalogItems())[0].reviewed?.name).toBe("Reviewed pipe");
    await expect(updatePendingCatalogItem(row.id, row.revision, defaultItemInput([]))).rejects.toThrow(/changed/i);
  });
  it("prevents duplicate processing and removes only successful claimed items", async () => {
    await queuePendingInvoiceCatalogItem(line); await queuePendingInvoiceCatalogItem({ ...line, itemCode: "FAN", description: "Fan" });
    const [a, b] = await getPendingInvoiceCatalogItems();
    const claim = await claimPendingCatalogItems([a.id, b.id], "worker1");
    expect(claim.claimed).toHaveLength(2);
    expect((await claimPendingCatalogItems([a.id], "worker2")).claimed).toHaveLength(0);
    await queuePendingInvoiceCatalogItem({ ...line, itemCode: "NEW", description: "New" });
    await finishPendingCatalogItems("worker1", [a.id]);
    const left = await getPendingInvoiceCatalogItems();
    expect(left.map(row => row.itemCode).sort()).toEqual(["FAN", "NEW"]);
    expect(left.find(row => row.id === b.id)?.processingToken).toBeUndefined();
  });
  it("does not erase a malformed queue during a mutation", async () => {
    state.raw = "broken legacy JSON";
    await expect(queuePendingInvoiceCatalogItem(line)).rejects.toThrow(/read/i);
    expect(state.raw).toBe("broken legacy JSON");
  });
  it("does not duplicate queue rows when only Urdu differs", async () => {
    await queuePendingInvoiceCatalogItem({ ...line, nameUr: "پائپ" });
    await queuePendingInvoiceCatalogItem({ ...line, nameUr: "نل" });
    const rows = await getPendingInvoiceCatalogItems();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ description: "Pipe", itemCode: "PIPE" });
  });
});
