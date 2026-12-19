import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  receivables: [] as Array<{ referenceNo: string }>,
  invoices: [] as Array<{ invoiceNo: string }>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/collections/settings", () => ({
  loadCollectionsPrefixes: async () => ({ referencePrefix: "RCV", invoicePrefix: "COL" }),
}));
vi.mock("@/lib/db", () => ({
  db: {
    receivable: {
      // Like PostgREST: one read returns at most 1,000 rows of the requested range.
      findMany: vi.fn(async ({ range }: { range?: { from: number; to: number } }) =>
        m.receivables.slice(range?.from ?? 0, Math.min((range?.to ?? 999) + 1, (range?.from ?? 0) + 1000)),
      ),
      findFirst: vi.fn(async ({ where }: { where: { referenceNo: string } }) =>
        m.receivables.find((row) => row.referenceNo === where.referenceNo) ?? null,
      ),
    },
    collectionInvoice: {
      findMany: vi.fn(async ({ range }: { range?: { from: number; to: number } }) =>
        m.invoices.slice(range?.from ?? 0, Math.min((range?.to ?? 999) + 1, (range?.from ?? 0) + 1000)),
      ),
      findFirst: vi.fn(async ({ where }: { where: { invoiceNo: string } }) =>
        m.invoices.find((row) => row.invoiceNo === where.invoiceNo) ?? null,
      ),
    },
  },
}));

import { loadCollectionsSequenceMax, nextCollectionInvoiceNo, nextReceivableReference, parseCollectionsSequenceMax } from "./numbering";

describe("collection numbering past 1,000 rows", () => {
  beforeEach(() => {
    m.receivables = [];
    m.invoices = [];
  });

  it("sees the highest receivable reference on the second page", async () => {
    const year = new Date().getFullYear();
    m.receivables = Array.from({ length: 1010 }, (_, i) => ({
      referenceNo: `RCV-${year}-${String(i + 1).padStart(6, "0")}`,
    }));
    expect(await nextReceivableReference()).toBe(`RCV-${year}-001011`);
  });

  it("sees the highest collection invoice number on the second page", async () => {
    m.invoices = Array.from({ length: 1005 }, (_, i) => ({ invoiceNo: `COL-${String(i + 1).padStart(4, "0")}` }));
    expect(await nextCollectionInvoiceNo()).toBe("COL-1006");
  });
});

describe("collections sequence max RPC helper", () => {
  it("reads the expected shape", () => {
    expect(parseCollectionsSequenceMax({ receivable: 1050, invoice: 509, sale: 0 })).toEqual({ receivable: 1050, invoice: 509, sale: 0 });
  });

  it("rejects a wrong shape so callers fall back to the table reads", () => {
    expect(parseCollectionsSequenceMax(null)).toBeNull();
    expect(parseCollectionsSequenceMax({ receivable: "1", invoice: 2, sale: 3 })).toBeNull();
    expect(parseCollectionsSequenceMax({ receivable: 1, invoice: -2, sale: 3 })).toBeNull();
    expect(parseCollectionsSequenceMax({ receivable: 1, invoice: 2 })).toBeNull();
  });

  it("is skipped under Vitest and without a tenant", async () => {
    expect(await loadCollectionsSequenceMax("t1", { receivable: "RCV", invoice: "COL" })).toBeNull();
    expect(await loadCollectionsSequenceMax(null, { receivable: "RCV", invoice: "COL" })).toBeNull();
  });
});
