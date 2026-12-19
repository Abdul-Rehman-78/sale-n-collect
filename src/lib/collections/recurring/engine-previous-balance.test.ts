import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  receivable: [] as Record<string, unknown>[],
  invoice: [] as Record<string, unknown>[],
  line: [] as Record<string, unknown>[],
  planUpdate: [] as { where: unknown; data: Record<string, unknown> }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/collections/cache-invalidation", () => ({ invalidateCollectionsCaches: vi.fn() }));
vi.mock("@/lib/collections/dispatch", () => ({ dispatchCollectionInvoice: vi.fn() }));
vi.mock("@/lib/collections/numbering", () => ({ nextCollectionInvoiceNo: vi.fn(), nextReceivableReference: vi.fn() }));
vi.mock("@/lib/collections/print-data", () => ({ resolveDefaultCollectionTemplate: vi.fn() }));
vi.mock("@/lib/collections/recurring/whatsapp-template", () => ({
  DEFAULT_RECURRING_WHATSAPP_NOTICE: "Document notice",
  loadRecurringWhatsAppNotice: vi.fn(),
  recurringTemplateChoice: vi.fn(),
  recurringTemplateChoiceForAny: vi.fn(),
}));
vi.mock("@/lib/document-email/send-document-email", () => ({ buildDefaultEmailDraft: vi.fn(), sendDocumentEmailNow: vi.fn() }));
vi.mock("@/lib/whatsapp/party-document-send", () => ({ sendPartyWhatsAppDocuments: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    receivable: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        calls.receivable.push(data);
        return { id: "rec-1", ...data };
      }),
      deleteMany: vi.fn(),
    },
    collectionInvoice: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        calls.invoice.push(data);
        return { id: "inv-1" };
      }),
    },
    collectionInvoiceLine: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        calls.line.push(data);
        return {};
      }),
    },
    receivableStatusHistory: { create: vi.fn(async () => ({})), deleteMany: vi.fn() },
    recurringPlan: {
      update: vi.fn(async (args: { where: unknown; data: Record<string, unknown> }) => {
        calls.planUpdate.push(args);
        return {};
      }),
    },
  },
}));

import { createRecurringCollectionInvoice } from "./engine";

function run(previousBalance: number) {
  return createRecurringCollectionInvoice({
    tenantId: "t1",
    plan: {
      id: "plan-1", monthlyAmount: 100000, previousBalance, serviceNames: ["Retainer"], description: "",
    } as never,
    party: { id: "party-1", name: "Alpha Traders", phone: "", email: "", ntn: "", cnic: "", contactName: "Mr. ABC" } as never,
    todayIso: "2026-12-01",
    dueDate: "2026-12-15",
    billingMonth: "2026-12",
    runId: "run-1",
    actorId: "u1",
    allocReceivableRef: () => "RCV-1",
    allocCollectionInvoiceNo: () => "COL-1",
    defaultTemplate: { titleKey: "standard", type: "standard" },
  });
}

describe("recurring invoice previous balance", () => {
  beforeEach(() => {
    calls.receivable.length = 0;
    calls.invoice.length = 0;
    calls.line.length = 0;
    calls.planUpdate.length = 0;
  });

  it("bills current charges plus the one-time previous balance, then clears it from the plan", async () => {
    const result = await run(40000);
    expect(result.amount).toBe(140000);
    expect(calls.receivable[0]).toMatchObject({ amountTotal: 140000, previousBalance: 40000, contactName: "Mr. ABC" });
    expect(calls.invoice[0]).toMatchObject({ subtotal: 100000, previousBalance: 40000, total: 140000 });
    expect(calls.line[0]).toMatchObject({ rate: 100000, amount: 100000 });
    expect(calls.planUpdate).toHaveLength(1);
    expect(calls.planUpdate[0]!.data).toMatchObject({ previousBalance: 0 });
  });

  it("bills only the rate and leaves the plan alone when there is no previous balance", async () => {
    const result = await run(0);
    expect(result.amount).toBe(100000);
    expect(calls.invoice[0]).toMatchObject({ subtotal: 100000, previousBalance: 0, total: 100000 });
    expect(calls.planUpdate).toHaveLength(0);
  });
});
