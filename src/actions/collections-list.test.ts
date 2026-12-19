import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = {
  where?: { receivableId?: { in?: string[] }; id?: { in?: string[] }; deletedAt?: null };
  select?: string;
  search?: { columns: string[]; term: string; literal?: boolean };
};

const memory = vi.hoisted(() => ({
  exactSearchCount: null as number | null,
  receivableRows: null as Array<Record<string, unknown>> | null,
  invoiceRows: [] as Array<Record<string, unknown>>,
  lineRows: [] as Array<Record<string, unknown>>,
  dispatchRows: [] as Array<Record<string, unknown>>,
  historyRows: [] as Array<Record<string, unknown>>,
  waRows: [] as Array<Record<string, unknown>>,
  emailRows: [] as Array<Record<string, unknown>>,
  fuzzyResult: null as Record<string, unknown> | null,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  calls: {
    receivable: [] as Call[],
    receivableCount: [] as Call[],
    invoice: [] as Call[],
    line: [] as Call[],
    dispatch: [] as Call[],
    payment: [] as Call[],
    history: [] as Call[],
    wa: [] as Call[],
    email: [] as Call[],
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({ user: { id: "admin", name: "Admin", role: "admin" }, permissions: {} }),
  guardPermission: () => undefined,
  isPermissionDenied: () => false,
}));
vi.mock("@/lib/tenant-scope", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tenant-scope")>()),
  requireTenantId: async () => "tenant",
}));
vi.mock("@/lib/db", () => ({
  db: {
    receivable: {
      count: async (opts: Call = {}) => {
        memory.calls.receivableCount.push(opts);
        return opts.search && memory.exactSearchCount !== null ? memory.exactSearchCount : 1;
      },
      findMany: async (opts: Call) => {
        memory.calls.receivable.push(opts);
        if (memory.receivableRows) {
          const ids = opts.where?.id?.in;
          return ids ? memory.receivableRows.filter((row) => ids.includes(String(row.id))) : memory.receivableRows;
        }
        return [{
          id: "r1",
          tenantId: "tenant",
          referenceNo: "RCV-1",
          partyType: "company",
          partyName: "Acme",
          contactName: "",
          description: "",
          projectRef: "",
          tags: "",
          status: "pending",
          amountTotal: 1000,
          amountPaid: 0,
          dueDate: "2026-12-01",
          invoiceDate: "2026-10-01",
          deletedAt: null,
          createdAt: "2026-10-01T00:00:00.000Z",
          assignedTo: "",
        }];
      },
    },
    collectionInvoice: { findMany: async (opts: Call) => { memory.calls.invoice.push(opts); return memory.invoiceRows; } },
    collectionInvoiceLine: { findMany: async (opts: Call) => { memory.calls.line.push(opts); return memory.lineRows; } },
    collectionDispatchLog: { findMany: async (opts: Call) => { memory.calls.dispatch.push(opts); return memory.dispatchRows; } },
    whatsAppBillingMessage: { findMany: async (opts: Call) => { memory.calls.wa.push(opts); return memory.waRows; } },
    emailBillingMessage: { findMany: async (opts: Call) => { memory.calls.email.push(opts); return memory.emailRows; } },
    receivablePayment: {
      // Paginated overview loads ask for a count first; a non-zero count lets the page reads run.
      count: async () => 1,
      findMany: async (opts: Call) => { memory.calls.payment.push(opts); return []; },
    },
    receivableStatusHistory: { findMany: async (opts: Call) => { memory.calls.history.push(opts); return memory.historyRows; } },
    appUser: { findMany: async () => [] },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      memory.rpcCalls.push({ fn, args });
      if (!memory.fuzzyResult) throw new Error("PGRST202 receivable_fuzzy_search schema cache");
      return memory.fuzzyResult;
    },
  },
}));

import { listReceivables } from "./collections";

beforeEach(() => {
  memory.exactSearchCount = null;
  memory.receivableRows = null;
  memory.invoiceRows = [];
  memory.lineRows = [];
  memory.dispatchRows = [];
  memory.historyRows = [];
  memory.waRows = [];
  memory.emailRows = [];
  memory.fuzzyResult = null;
  memory.rpcCalls = [];
  memory.calls.receivable = [];
  memory.calls.receivableCount = [];
  memory.calls.invoice = [];
  memory.calls.line = [];
  memory.calls.dispatch = [];
  memory.calls.payment = [];
  memory.calls.history = [];
  memory.calls.wa = [];
  memory.calls.email = [];
});

function scopedToReceivable(calls: Call[]) {
  return calls.length > 0 && calls.every((call) => call.where?.receivableId?.in?.includes("r1") || call.where?.id?.in);
}

describe("listReceivables query scope", () => {
  it("filters live receivables and scopes invoice and dispatch reads to those ids", async () => {
    const result = await listReceivables();
    expect(result.rows.map((row) => row.id)).toEqual(["r1"]);
    expect(memory.calls.receivable.every((call) => call.where?.deletedAt === null)).toBe(true);
    expect(scopedToReceivable(memory.calls.invoice)).toBe(true);
    expect(scopedToReceivable(memory.calls.line)).toBe(true);
    expect(memory.calls.dispatch.every((call) => call.select === "receivableId,channel,status,sentAt")).toBe(true);
    expect(scopedToReceivable(memory.calls.dispatch)).toBe(true);
    // Sparkline payments are scoped to the visible rows. The list's "collected" total intentionally
    // reads all approved payments so it matches the overview's "Overall collected" figure.
    expect(memory.calls.payment.every((call) => (call.where as { approvalStatus?: string } | undefined)?.approvalStatus === "approved" || call.where?.receivableId?.in?.includes("r1"))).toBe(true);
    // The overview base also reads the newest status history page; only the sparkline read is scoped.
    expect(memory.calls.history.some((call) => call.where?.receivableId?.in?.includes("r1"))).toBe(true);
  });

  it("skips payment and history reads when the board does not need sparklines", async () => {
    const result = await listReceivables({}, { includeSparklines: false });
    expect(result.rows).toHaveLength(1);
    // Sparkline payments are skipped. The one payment read left is the discount total on each card, scoped to the rows.
    expect(memory.calls.payment.every((call) => (call.where as { kind?: string } | undefined)?.kind === "discount" && scopedToReceivable([call]))).toBe(true);
    expect(memory.calls.history).toEqual([]);
    expect(scopedToReceivable(memory.calls.invoice)).toBe(true);
    expect(scopedToReceivable(memory.calls.dispatch)).toBe(true);
  });

  it("pushes search into both the count and row reads using every current search field", async () => {
    const result = await listReceivables({ q: "Acme" });
    const expected = {
      columns: ["referenceNo", "partyName", "contactName", "description", "projectRef", "tags"],
      term: "Acme",
      literal: true,
    };
    expect(result.rows.map((row) => row.partyName)).toEqual(["Acme"]);
    expect(memory.rpcCalls).toEqual([]);
    expect(memory.calls.receivableCount).toEqual([{ where: { deletedAt: null }, search: expected }]);
    expect(memory.calls.receivable).toContainEqual(expect.objectContaining({ search: expected }));
  });

  it("uses tenant-scoped fuzzy candidates only after an exact miss and preserves relevance scores", async () => {
    memory.exactSearchCount = 0;
    memory.receivableRows = [{
      id: "r-close",
      tenantId: "tenant",
      referenceNo: "RCV-2026-001",
      partyType: "company",
      partyName: "Noor Solutions",
      contactName: "",
      contactEmail: "",
      contactPhone: "",
      description: "Tax filing",
      projectRef: "",
      tags: "",
      status: "pending",
      amountTotal: 1000,
      amountPaid: 0,
      dueDate: "2026-12-01",
      invoiceDate: "2026-10-01",
      deletedAt: null,
      createdAt: "2026-10-01T00:00:00.000Z",
      assignedTo: null,
    }];
    memory.fuzzyResult = {
      total: 1,
      suggestion: "Noor Solutions",
      rows: [{ id: "r-close", score: 0.78, suggestion: "Noor Solutions" }],
    };

    const result = await listReceivables({
      q: "Noor Solutons",
      partyType: "company",
      openOnly: true,
      statuses: ["pending"],
    }, { includeSparklines: false });

    expect(memory.rpcCalls).toEqual([expect.objectContaining({
      fn: "receivable_fuzzy_search",
      args: expect.objectContaining({
        p_tenant_id: "tenant",
        p_filters: expect.objectContaining({ q: "Noor Solutons", partyType: "company", openOnly: true, statuses: ["pending"] }),
      }),
    })]);
    expect(result.searchAssist).toEqual({
      originalQuery: "Noor Solutons",
      suggestedQuery: "Noor Solutions",
      matchCount: 1,
    });
    expect(result.rows.map((row) => row.id)).toEqual(["r-close"]);
    expect(result.rows[0]?.searchScore).toBe(0.78);
    expect(memory.calls.invoice.every((call) => call.where?.receivableId?.in?.includes("r-close"))).toBe(true);
  });

  it("does not call fuzzy search for one- or two-character searches", async () => {
    memory.exactSearchCount = 0;

    const result = await listReceivables({ q: "ab" }, { includeSparklines: false });

    expect(memory.rpcCalls).toEqual([]);
    expect(result.rows).toEqual([]);
    expect(result.searchAssist).toBeNull();
  });

  it("keeps an ordinary no-match state when the fuzzy RPC has not been deployed", async () => {
    memory.exactSearchCount = 0;

    const result = await listReceivables({ q: "Missing party" }, { includeSparklines: false });

    expect(memory.rpcCalls.map((call) => call.fn)).toEqual(["receivable_fuzzy_search"]);
    expect(result.rows).toEqual([]);
    expect(result.searchAssist).toBeNull();
  });

  it("computes invoiceSent across channels when includeSentStatus is true, ignoring payment_thanks and draft/void-only invoices", async () => {
    const base = {
      tenantId: "tenant",
      partyType: "company",
      partyName: "Acme",
      contactName: "",
      contactEmail: "",
      contactPhone: "",
      description: "",
      projectRef: "",
      tags: "",
      amountTotal: 1000,
      amountPaid: 0,
      dueDate: "2026-12-01",
      invoiceDate: "2026-10-01",
      deletedAt: null,
      createdAt: "2026-10-01T00:00:00.000Z",
      assignedTo: null,
      source: "manual",
    };
    memory.receivableRows = [
      { ...base, id: "r-sent", referenceNo: "RCV-1", status: "sent" },
      { ...base, id: "r-paid-hist", referenceNo: "RCV-2", status: "paid", amountPaid: 1000 },
      { ...base, id: "r-paid-disp", referenceNo: "RCV-3", status: "paid", amountPaid: 1000 },
      { ...base, id: "r-paid-wa", referenceNo: "RCV-4", status: "paid", amountPaid: 1000 },
      { ...base, id: "r-paid-email", referenceNo: "RCV-5", status: "paid", amountPaid: 1000 },
      { ...base, id: "r-paid-thanks-only", referenceNo: "RCV-6", status: "paid", amountPaid: 1000 },
      { ...base, id: "r-void-only", referenceNo: "RCV-7", status: "paid", amountPaid: 1000 },
    ];
    memory.invoiceRows = [
      { id: "i1", receivableId: "r-sent", invoiceNo: "COL-1", total: 1000, status: "final", createdAt: "2026-10-01", issueDate: "2026-10-01", mergedIntoId: null },
      { id: "i2", receivableId: "r-void-only", invoiceNo: "COL-7", total: 1000, status: "void", createdAt: "2026-10-01", issueDate: "2026-10-01", mergedIntoId: null },
    ];
    memory.historyRows = [{ receivableId: "r-paid-hist", toStatus: "sent" }];
    memory.dispatchRows = [{ receivableId: "r-paid-disp", status: "sent" }];
    memory.waRows = [
      { receivableId: "r-paid-wa", documentKind: "invoice", trigger: "manual" },
      { receivableId: "r-paid-thanks-only", documentKind: "payment_thanks", trigger: "payment_thanks" },
    ];
    memory.emailRows = [{ receivableId: "r-paid-email", status: "sent" }];

    const result = await listReceivables({}, { includeSparklines: false, includeMeta: false, includeSentStatus: true });
    const sentById = Object.fromEntries(result.rows.map((r) => [r.id, r.invoiceSent]));
    expect(sentById).toEqual({
      "r-sent": true,
      "r-paid-hist": true,
      "r-paid-disp": true,
      "r-paid-wa": true,
      "r-paid-email": true,
      "r-paid-thanks-only": false,
      "r-void-only": false,
    });
  });
});
