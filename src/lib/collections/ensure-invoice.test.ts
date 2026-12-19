import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mem = vi.hoisted(() => ({
  receivables: [] as Record<string, unknown>[],
  invoices: [] as Record<string, unknown>[],
  lines: [] as Record<string, unknown>[],
  history: [] as Record<string, unknown>[],
  seq: 0,
}));

vi.mock("@/lib/db", () => ({
  db: {
    receivable: {
      findFirst: async ({ where }: { where: { id: string } }) => mem.receivables.find((r) => r.id === where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = mem.receivables.find((r) => r.id === where.id);
        if (row) Object.assign(row, data);
        return row;
      },
    },
    receivableStatusHistory: { create: async ({ data }: { data: Record<string, unknown> }) => { mem.history.push(data); return data; } },
    collectionInvoice: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `inv-${++mem.seq}`, ...data };
        mem.invoices.push(row);
        return row;
      },
    },
    collectionInvoiceLine: { create: async ({ data }: { data: Record<string, unknown> }) => { mem.lines.push(data); return data; } },
    collectionTemplate: { findFirst: async () => null },
    document: { findFirst: async () => null },
  },
}));
vi.mock("@/lib/app-settings", () => ({ getAppSetting: async () => null }));
vi.mock("@/lib/collections/settings", () => ({ loadCollectionsSettings: async () => ({ defaultDueDays: 7 }) }));
vi.mock("@/lib/collections/numbering", () => ({ nextCollectionInvoiceNo: async () => `CI-${String(mem.invoices.length + 1).padStart(4, "0")}` }));
vi.mock("@/lib/collections/active-invoice", () => ({
  activeInvoiceIdsForReceivable: async (id: string) =>
    mem.invoices.filter((i) => i.receivableId === id && i.status === "final").map((i) => String(i.id)),
}));

import { ensureCollectionInvoices } from "./ensure-invoice";

const actor = { id: "u1", name: "Tester" };
const bill = (id: string, extra: Record<string, unknown> = {}) => ({
  id, tenantId: "t", partyName: `Party ${id}`, partyId: null, referenceNo: `R-${id}`, description: "Service",
  status: "pending", amountTotal: 1000, amountPaid: 0, previousBalance: 0,
  previousBalanceItems: [], dueDate: "2026-12-30", deletedAt: null, ...extra,
});

beforeEach(() => {
  mem.receivables = [];
  mem.invoices = [];
  mem.lines = [];
  mem.history = [];
  mem.seq = 0;
});

describe("ensureCollectionInvoices (generate inside send)", () => {
  it("creates an invoice for a bill without one and advances it to invoiced", async () => {
    mem.receivables = [bill("a")];
    const res = await ensureCollectionInvoices({ actor, receivableIds: ["a"] });
    expect(res.createdCount).toBe(1);
    expect(res.invoiceByReceivable.get("a")).toBe("inv-1");
    expect(res.failures.size).toBe(0);
    expect(mem.receivables[0]!.status).toBe("invoiced");
    expect(mem.history).toHaveLength(1);
  });

  it("reuses an existing active invoice and never duplicates on a second call", async () => {
    mem.receivables = [bill("a")];
    mem.invoices = [{ id: "existing", receivableId: "a", status: "final" }];
    const first = await ensureCollectionInvoices({ actor, receivableIds: ["a"] });
    const second = await ensureCollectionInvoices({ actor, receivableIds: ["a"] });
    expect(first.createdCount).toBe(0);
    expect(second.invoiceByReceivable.get("a")).toBe("existing");
    expect(mem.invoices).toHaveLength(1);
  });

  it("is idempotent: calling twice for a new bill creates exactly one invoice", async () => {
    mem.receivables = [bill("a")];
    await ensureCollectionInvoices({ actor, receivableIds: ["a", "a"] });
    await ensureCollectionInvoices({ actor, receivableIds: ["a"] });
    expect(mem.invoices).toHaveLength(1);
  });

  it("handles a mixed batch: reuses one, creates one, reports a missing bill and a settled bill", async () => {
    mem.receivables = [bill("a"), bill("b"), bill("settled", { amountPaid: 1000 })];
    mem.invoices = [{ id: "existing", receivableId: "a", status: "final" }];
    const res = await ensureCollectionInvoices({ actor, receivableIds: ["a", "b", "ghost", "settled"] });
    expect(res.invoiceByReceivable.get("a")).toBe("existing");
    expect(res.invoiceByReceivable.has("b")).toBe(true);
    expect(res.createdCount).toBe(1);
    expect(res.failures.get("ghost")).toBe("Receivable not found.");
    expect(res.failures.get("settled")).toMatch(/nothing outstanding/i);
  });

  it("does not cover a deleted receivable", async () => {
    mem.receivables = [bill("gone", { deletedAt: "2026-12-01" })];
    const res = await ensureCollectionInvoices({ actor, receivableIds: ["gone"] });
    expect(res.createdCount).toBe(0);
    expect(res.failures.has("gone")).toBe(true);
  });

  it("a void invoice does not count, so a new one is generated", async () => {
    mem.receivables = [bill("a")];
    mem.invoices = [{ id: "old", receivableId: "a", status: "void" }];
    const res = await ensureCollectionInvoices({ actor, receivableIds: ["a"] });
    expect(res.createdCount).toBe(1);
    expect(res.invoiceByReceivable.get("a")).not.toBe("old");
  });
});
