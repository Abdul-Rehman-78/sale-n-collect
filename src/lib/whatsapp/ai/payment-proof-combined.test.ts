import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const mem = vi.hoisted(() => ({
  receipts: [] as Row[],
  conversations: [] as Row[],
  messages: [] as Row[],
  receivables: [] as Row[],
  payments: [] as Row[],
  history: [] as Row[],
  failPaymentFor: "" as string,
  thanks: [] as Array<{ receivableId: string; paymentId: string; amount: number }>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/tenant-scope", () => ({ runUnscoped: <T,>(fn: () => T) => fn() }));
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Acme Co" }) }));
vi.mock("@/lib/collections/whatsapp-billing/service", () => ({ clearBillingQueueCache: () => undefined }));
vi.mock("@/lib/collections/payment-thanks", () => ({
  detectConversationLanguage: async () => "en",
  paymentThanksCycleKey: (id: string) => `payment-thanks:${id}`,
  PAYMENT_THANKS_TRIGGER: "payment_thanks",
  sendPaymentThanks: async (args: { receivableId: string; paymentId: string; amount: number }) => {
    mem.thanks.push({ receivableId: args.receivableId, paymentId: args.paymentId, amount: args.amount });
    return { status: "sent" };
  },
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  loadCompanyWhatsAppConnection: async () => null,
  resolveCompanyWhatsAppSendingAccountFromRow: () => ({ status: "missing" }),
}));
vi.mock("@/lib/whatsapp/platform-account", () => ({ WHATSAPP_GRAPH_API_BASE: "https://graph.test" }));

vi.mock("@/lib/db", () => ({
  db: {
    receivable: {
      findFirst: async ({ where }: { where: { id: string } }) => {
        const r = mem.receivables.find((x) => x.id === where.id);
        return r ? { ...r } : null;
      },
      updateManyReturning: async ({ where, data }: { where: Row; data: Row }) => {
        const r = mem.receivables.find((x) => x.id === where.id);
        if (!r) return [];
        if (where.status !== undefined && r.status !== where.status) return [];
        if (where.amountPaid !== undefined && Number(r.amountPaid) !== Number(where.amountPaid)) return [];
        Object.assign(r, data);
        return [{ ...r }];
      },
    },
    receivablePayment: {
      create: async ({ data }: { data: Row }) => {
        if (mem.failPaymentFor && data.receivableId === mem.failPaymentFor) throw new Error("db down");
        const row = { id: `pay-${mem.payments.length + 1}`, ...data };
        mem.payments.push(row);
        return row;
      },
      deleteMany: async ({ where }: { where: { id: string } }) => {
        mem.payments = mem.payments.filter((p) => p.id !== where.id);
      },
    },
    receivableStatusHistory: {
      create: async ({ data }: { data: Row }) => {
        mem.history.push(data);
        return data;
      },
    },
    collectionInvoice: { findMany: async () => [] },
  },
}));

function table(name: string): Row[] {
  if (name === "WhatsAppPaymentReceipt") return mem.receipts;
  if (name === "WhatsAppConversation") return mem.conversations;
  if (name === "WhatsAppInboxMessage") return mem.messages;
  return [];
}

function builder(name: string) {
  const state = { op: "select" as "select" | "update", payload: {} as Row, filters: [] as Array<(r: Row) => boolean> };
  const run = async (mode: "many" | "one") => {
    const rows = table(name).filter((r) => state.filters.every((f) => f(r)));
    if (state.op === "update") rows.forEach((r) => Object.assign(r, state.payload));
    const clone = (r: Row) => JSON.parse(JSON.stringify(r)) as Row;
    return { data: mode === "many" ? rows.map(clone) : rows[0] ? clone(rows[0]) : null, error: null };
  };
  const api = {
    select: () => api,
    update: (payload: Row) => {
      state.op = "update";
      state.payload = payload;
      return api;
    },
    eq: (k: string, v: unknown) => (state.filters.push((r) => r[k] === v), api),
    neq: (k: string, v: unknown) => (state.filters.push((r) => r[k] !== v), api),
    in: (k: string, vs: unknown[]) => (state.filters.push((r) => vs.includes(r[k])), api),
    ilike: (k: string, v: string) =>
      (state.filters.push((r) => String(r[k] ?? "").toLowerCase() === v.toLowerCase()), api),
    // Only the receipt claim uses `or`: claimable states.
    or: () => (state.filters.push((r) => ["pending_review", "duplicate", "rejected", "processing"].includes(String(r.status))), api),
    limit: () => api,
    maybeSingle: () => run("one"),
    single: () => run("one"),
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => run("many").then(resolve, reject),
  };
  return api;
}

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({
    from: (name: string) => builder(name),
    rpc: async (fn: string) => {
      if (fn !== "find_open_receivables_by_phone") return { data: null, error: { message: "unknown rpc" } };
      return {
        data: mem.receivables.filter(
          (r) => r.status !== "paid" && Number(r.amountTotal) - Number(r.amountPaid) > 0.005,
        ),
        error: null,
      };
    },
  }),
}));

import { confirmWhatsAppCombinedPayment } from "./payment-proof";

function invoice(n: number, overrides: Row = {}): Row {
  return {
    id: `rcv-${n}`,
    tenantId: "t1",
    referenceNo: `COL-000${n}`,
    latestInvoiceNo: `INV-000${n}`,
    partyId: "party-1",
    partyName: "Ali Traders",
    contactPhone: "+923001234567",
    amountTotal: 2_000,
    amountPaid: 0,
    dueDate: `2026-11-0${n}`,
    invoiceDate: "2026-11-01",
    status: "sent",
    deletedAt: null,
    ...overrides,
  };
}

const base = { tenantId: "t1", conversationId: "conv-1", receiptId: "rec-1", actorUserId: "u1", actorName: "Staff" };
const allThree = [
  { receivableId: "rcv-1", amount: 2_000 },
  { receivableId: "rcv-2", amount: 2_000 },
  { receivableId: "rcv-3", amount: 2_000 },
];

beforeEach(() => {
  mem.receivables = [invoice(1), invoice(2), invoice(3)];
  mem.payments = [];
  mem.history = [];
  mem.thanks = [];
  mem.failPaymentFor = "";
  mem.conversations = [
    { id: "conv-1", tenantId: "t1", phoneNumberId: "pn1", recipient: "923001234567", profileName: "Ali", lastInboundAt: null, partyId: "party-1" },
  ];
  mem.messages = [{ id: "msg-1", tenantId: "t1", payload: { type: "image" } }];
  mem.receipts = [
    {
      id: "rec-1",
      tenantId: "t1",
      conversationId: "conv-1",
      messageId: "msg-1",
      status: "pending_review",
      amount: 6_000,
      currency: "PKR",
      bankName: "Meezan Bank",
      transactionRef: "TID-1",
      transactionDate: "2026-11-20",
      transactionStatus: "completed",
      confidence: 0.96,
      suggestedAllocations: [],
      allocations: [],
    },
  ];
});

describe("confirmWhatsAppCombinedPayment", () => {
  it("records one payment per invoice and sends one thank-you each", async () => {
    const res = await confirmWhatsAppCombinedPayment({ ...base, allocations: allThree });
    expect(res.ok).toBe(true);
    expect(mem.payments.map((p) => [p.receivableId, p.amount, p.reference])).toEqual([
      ["rcv-1", 2_000, "TID-1"],
      ["rcv-2", 2_000, "TID-1"],
      ["rcv-3", 2_000, "TID-1"],
    ]);
    expect(mem.receivables.every((r) => r.status === "paid" && r.amountPaid === 2_000)).toBe(true);
    expect(mem.thanks.map((t) => t.receivableId)).toEqual(["rcv-1", "rcv-2", "rcv-3"]);
    expect(new Set(mem.thanks.map((t) => t.paymentId)).size).toBe(3);
    const receipt = mem.receipts[0]!;
    expect(receipt.status).toBe("confirmed");
    expect((receipt.allocations as unknown[]).length).toBe(3);
    // No CollectionInvoice rows in this fixture, so the reference number is the invoice label.
    expect(receipt.matchedInvoiceNo).toBe("COL-0001, COL-0002, COL-0003");
  });

  it("books a partial share on the last invoice and keeps it open", async () => {
    const res = await confirmWhatsAppCombinedPayment({
      ...base,
      allocations: [
        { receivableId: "rcv-1", amount: 2_000 },
        { receivableId: "rcv-2", amount: 2_000 },
        { receivableId: "rcv-3", amount: 1_000 },
      ],
    });
    expect(res.ok).toBe(true);
    const third = mem.receivables.find((r) => r.id === "rcv-3")!;
    expect(third.status).toBe("in_process");
    expect(third.amountPaid).toBe(1_000);
  });

  it("stops at a failing invoice, keeps the earlier payment, and a retry never books it twice", async () => {
    mem.failPaymentFor = "rcv-2";
    const first = await confirmWhatsAppCombinedPayment({ ...base, allocations: allThree });
    expect(first.ok).toBe(false);
    expect(mem.payments.map((p) => p.receivableId)).toEqual(["rcv-1"]);
    expect(mem.receivables.find((r) => r.id === "rcv-2")!.amountPaid).toBe(0);
    expect(mem.receipts[0]!.status).toBe("pending_review");
    expect((mem.receipts[0]!.allocations as Array<{ receivableId: string }>).map((a) => a.receivableId)).toEqual(["rcv-1"]);
    // The customer is thanked for the invoice that was credited, right away.
    expect(mem.thanks.map((t) => t.receivableId)).toEqual(["rcv-1"]);

    mem.failPaymentFor = "";
    const retry = await confirmWhatsAppCombinedPayment({ ...base, allocations: allThree });
    expect(retry.ok).toBe(true);
    expect(mem.payments.map((p) => p.receivableId)).toEqual(["rcv-1", "rcv-2", "rcv-3"]);
    expect(mem.thanks.map((t) => t.receivableId)).toEqual(["rcv-1", "rcv-2", "rcv-3"]);
    expect(mem.receipts[0]!.status).toBe("confirmed");
  });

  it("rejects an invoice that does not belong to this customer and records nothing", async () => {
    const res = await confirmWhatsAppCombinedPayment({
      ...base,
      allocations: [
        { receivableId: "rcv-1", amount: 2_000 },
        { receivableId: "someone-else", amount: 500 },
      ],
    });
    expect(res.ok).toBe(false);
    expect(mem.payments).toEqual([]);
    expect(mem.receipts[0]!.status).toBe("pending_review");
  });

  it("rejects more than an invoice still owes and a repeated invoice", async () => {
    const over = await confirmWhatsAppCombinedPayment({
      ...base,
      allocations: [{ receivableId: "rcv-1", amount: 2_500 }],
    });
    expect(over.ok).toBe(false);
    const repeated = await confirmWhatsAppCombinedPayment({
      ...base,
      allocations: [
        { receivableId: "rcv-1", amount: 1_000 },
        { receivableId: "rcv-1", amount: 1_000 },
      ],
    });
    expect(repeated.ok).toBe(false);
    expect(mem.payments).toEqual([]);
  });

  it("refuses when the same bank reference was already recorded on another receipt", async () => {
    mem.receipts.push({
      id: "rec-0",
      tenantId: "t1",
      conversationId: "conv-1",
      messageId: "msg-0",
      status: "confirmed",
      transactionRef: "TID-1",
      allocations: [],
    });
    const res = await confirmWhatsAppCombinedPayment({ ...base, allocations: allThree });
    expect(res.ok).toBe(false);
    expect(mem.payments).toEqual([]);
  });

  it("refuses to confirm a receipt that is already recorded", async () => {
    mem.receipts[0]!.status = "confirmed";
    const res = await confirmWhatsAppCombinedPayment({ ...base, allocations: allThree });
    expect(res.ok).toBe(false);
    expect(mem.payments).toEqual([]);
  });
});
