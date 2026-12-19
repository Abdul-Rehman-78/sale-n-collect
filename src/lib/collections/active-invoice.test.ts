import { beforeEach, describe, expect, it, vi } from "vitest";

const memory = vi.hoisted(() => ({
  invoices: [] as Record<string, unknown>[],
  lines: [] as { invoiceId: string; receivableId: string }[],
}));

vi.mock("@/lib/db", () => ({
  db: {
    collectionInvoice: {
      findMany: async (opts?: { where?: { receivableId?: string; id?: { in?: string[] } } }) => memory.invoices.filter((invoice) => {
        const where = opts?.where;
        if (where?.receivableId && invoice.receivableId !== where.receivableId) return false;
        if (where?.id?.in && !where.id.in.includes(String(invoice.id))) return false;
        return true;
      }),
    },
    collectionInvoiceLine: { findMany: async () => memory.lines },
  },
}));

import { activeInvoiceIdsForReceivable } from "./active-invoice";

beforeEach(() => {
  memory.invoices = [];
  memory.lines = [];
});

describe("active collection invoice coverage", () => {
  it("CB-BUG-008 counts a statement that covers the receivable only on a line", async () => {
    memory.invoices = [{ id: "stmt", receivableId: "other", status: "final", mergedIntoId: null }];
    memory.lines = [{ invoiceId: "stmt", receivableId: "r" }];
    expect(await activeInvoiceIdsForReceivable("r")).toEqual(["stmt"]);
  });

  it("CB-BUG-011 treats one final invoice as already present and allows another after void", async () => {
    memory.invoices = [{ id: "inv", receivableId: "r", status: "final", mergedIntoId: null }];
    expect(await activeInvoiceIdsForReceivable("r")).toEqual(["inv"]);
    memory.invoices = [{ id: "inv", receivableId: "r", status: "void", mergedIntoId: null }];
    expect(await activeInvoiceIdsForReceivable("r")).toEqual([]);
  });

  it("ignores a merged source invoice", async () => {
    memory.invoices = [{ id: "src", receivableId: "r", status: "final", mergedIntoId: "stmt" }];
    expect(await activeInvoiceIdsForReceivable("r")).toEqual([]);
  });
});
