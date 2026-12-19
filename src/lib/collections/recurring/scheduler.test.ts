import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  due: [] as unknown[],
  plan: null as Record<string, unknown> | null,
  run: null as Record<string, unknown> | null,
  doc: null as Record<string, unknown> | null,
  party: null as Record<string, unknown> | null,
  claimRows: [{ id: "run-1" }] as unknown[],
  awaitingFbr: null as unknown,
  seenTenants: [] as Array<string | null>,
  calls: [] as string[],
  metered: [] as Array<{ label: string; meta: Record<string, unknown> }>,
}));

vi.mock("@/lib/cpu-meter", () => ({
  meterCpu: async (label: string, run: (handle: { meta: Record<string, unknown>; addChildCpuMs: () => void }) => Promise<unknown>) => {
    const handle = { meta: {} as Record<string, unknown>, addChildCpuMs: () => undefined };
    try {
      return await run(handle);
    } finally {
      h.metered.push({ label, meta: handle.meta });
    }
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({ rpc: async () => ({ data: h.due, error: null }) }),
}));
vi.mock("@/lib/db", () => ({
  db: {
    recurringPlan: { findFirst: async () => h.plan },
    recurringBillingRun: {
      findFirst: async () => h.run,
      create: async () => { h.calls.push("run.create"); return {}; },
      update: async () => { h.calls.push("run.update"); return {}; },
      updateManyReturning: async (opts: { where: Record<string, unknown> }) => {
        h.calls.push(`claim:${String(opts.where.sendAttempts)}`);
        return h.claimRows;
      },
    },
    recurringDeliveryLog: { create: async () => { h.calls.push("delivery-log.create"); return {}; } },
    party: { findFirst: async () => h.party },
    document: { findFirst: async () => h.doc },
  },
}));
vi.mock("@/lib/posting", () => ({ audit: async (_e: string, _i: string, action: string) => { h.calls.push(`audit:${action}`); } }));
vi.mock("@/lib/collections/print-data", () => ({ resolveDefaultCollectionTemplate: async () => ({ titleKey: "t", type: "invoice" }) }));
vi.mock("@/lib/collections/recurring/fbr-gate", () => ({ documentAwaitingFbr: async () => h.awaitingFbr }));
vi.mock("@/lib/collections/recurring/engine", async () => {
  const { currentSystemActor } = await import("@/lib/system-context");
  const seen = () => { h.seenTenants.push(currentSystemActor()?.tenantId ?? null); };
  return {
    normalizePlan: (p: unknown) => p,
    normalizeRun: (r: unknown) => r,
    revalidateRecurringPaths: () => { h.calls.push("revalidate"); },
    acquireBillingRunLock: async () => ({ acquired: true, runId: "run-new" }),
    createRecurringCollectionInvoice: async () => {
      seen(); h.calls.push("create-collection-invoice");
      return { receivableId: "rcv-1", collectionInvoiceId: "ci-1", invoiceNo: "COL-9", amount: 100 };
    },
    sendRecurringCollectionChannel: async (a: { channel: string; lane?: string }) => {
      seen(); h.calls.push(`send-collection:${a.channel}:${a.lane ?? "manual"}`);
      return { outcome: "sent", message: "ok" };
    },
    sendRecurringSaleEmail: async (a: { scheduled?: { eventKey: string } }) => {
      seen(); h.calls.push(`send-sale-email:${a.scheduled?.eventKey}`);
      return { outcome: "sent", message: "ok" };
    },
    sendRecurringSaleWhatsApp: async () => { seen(); h.calls.push("send-sale-wa"); return { outcome: "sent", message: "ok" }; },
  };
});

import { runRecurringSchedulerTick } from "@/lib/collections/recurring/scheduler";

const NOW = new Date("2026-12-05T04:00:00Z"); // 09:00 Karachi

function salePlan(over: Record<string, unknown> = {}) {
  return {
    id: "plan-1", tenantId: "acme", partyId: "party-1", partyName: "Buyer", status: "active", invoiceMode: "sale_invoice",
    postingBehavior: "post", submitToFbr: true, sendEmailOnPost: true, sendWhatsAppOnPost: false,
    startDate: "2026-01-01", endDate: null, billingDay: 5, isLastDayOfMonth: false, monthlyAmount: 100, serviceNames: ["x"],
    ...over,
  };
}
function saleRun(over: Record<string, unknown> = {}) {
  return {
    id: "run-1", tenantId: "acme", planId: "plan-1", status: "generated", invoiceMode: "sale_invoice", billingMonth: "2026-12",
    billingDate: "2026-12-05", documentId: "doc-1", documentNo: "SI-1", emailOutcome: "not_applicable", whatsappOutcome: "not_applicable",
    sendAttempts: 0, lastAttemptAt: null, ...over,
  };
}
const sendItem = { kind: "send", tenant_id: "acme", plan_id: "plan-1", run_id: "run-1", billing_month: "2026-12", billing_date: "2026-12-05" };
const genItem = { kind: "generate", tenant_id: "acme", plan_id: "plan-1", run_id: null, billing_month: "2026-12", billing_date: "2026-12-05" };

beforeEach(() => {
  Object.assign(h, {
    due: [], plan: salePlan(), run: saleRun(), doc: { id: "doc-1", status: "posted", cancelled: false, fbrStatus: "fiscalized" },
    party: { id: "party-1", name: "Buyer", email: "b@example.com", phone: "" }, claimRows: [{ id: "run-1" }], awaitingFbr: null,
    seenTenants: [], calls: [], metered: [],
  });
});

describe("scheduler tick", () => {
  it("a dry run reports candidates and does nothing", async () => {
    h.due = [sendItem];
    const res = await runRecurringSchedulerTick({ dryRun: true, now: NOW });
    expect(res).toMatchObject({ dryRun: true, candidates: 1 });
    expect(h.calls).toEqual([]);
  });

  it("sends a fiscalized sale invoice on the automation path, once per attempt key", async () => {
    h.due = [sendItem];
    const res = await runRecurringSchedulerTick({ now: NOW });
    expect(res.sent).toBe(1);
    expect(h.calls).toContain("claim:0");
    expect(h.calls).toContain("send-sale-email:scheduler:run-1:1");
    expect(h.calls).toContain("audit:invoice_sent");
    expect(h.seenTenants).toEqual(["acme"]);
  });

  it("holds a sale invoice FBR has not accepted: no claim, no send", async () => {
    h.due = [sendItem];
    h.doc = { id: "doc-1", status: "posted", cancelled: false, fbrStatus: "pending" };
    const res = await runRecurringSchedulerTick({ now: NOW });
    expect(res.skipped).toBe(1);
    expect(h.calls.some((c) => c.startsWith("claim") || c.startsWith("send"))).toBe(false);
  });

  it("does not send a cancelled or unposted sale invoice", async () => {
    h.due = [sendItem];
    h.doc = { id: "doc-1", status: "draft", cancelled: false, fbrStatus: "draft" };
    expect((await runRecurringSchedulerTick({ now: NOW })).skipped).toBe(1);
    h.doc = { id: "doc-1", status: "posted", cancelled: true, fbrStatus: "fiscalized" };
    expect((await runRecurringSchedulerTick({ now: NOW })).skipped).toBe(1);
    expect(h.calls.some((c) => c.startsWith("send"))).toBe(false);
  });

  it("stops after three attempts", async () => {
    h.due = [sendItem];
    h.run = saleRun({ sendAttempts: 3 });
    expect((await runRecurringSchedulerTick({ now: NOW })).skipped).toBe(1);
    expect(h.calls.some((c) => c.startsWith("send"))).toBe(false);
  });

  it("skips when another tick already claimed the attempt", async () => {
    h.due = [sendItem];
    h.claimRows = [];
    const res = await runRecurringSchedulerTick({ now: NOW });
    expect(res.skipped).toBe(1);
    expect(h.calls.some((c) => c.startsWith("send"))).toBe(false);
  });

  it("skips a paused plan", async () => {
    h.due = [sendItem];
    h.plan = salePlan({ status: "paused" });
    expect((await runRecurringSchedulerTick({ now: NOW })).skipped).toBe(1);
  });

  it("never generates a sale invoice, even if the database lists the plan", async () => {
    h.due = [genItem];
    const res = await runRecurringSchedulerTick({ now: NOW });
    expect(res.skipped).toBe(1);
    expect(h.calls).toEqual([]);
  });

  it("generates and sends a collection plan on the automation lane", async () => {
    h.due = [genItem];
    h.plan = salePlan({ invoiceMode: "collection_receivable", sendEmailOnPost: true, sendWhatsAppOnPost: true });
    const res = await runRecurringSchedulerTick({ now: NOW });
    expect(res.generated).toBe(1);
    expect(h.calls).toEqual(expect.arrayContaining([
      "create-collection-invoice", "send-collection:email:automation", "send-collection:whatsapp:manual", "audit:generated", "revalidate",
    ]));
    expect(h.seenTenants.every((t) => t === "acme")).toBe(true);
  });

  it("does not generate before the billing day", async () => {
    h.due = [genItem];
    h.plan = salePlan({ invoiceMode: "collection_receivable", billingDay: 20 });
    expect((await runRecurringSchedulerTick({ now: NOW })).skipped).toBe(1);
    expect(h.calls).toEqual([]);
  });

  it("records a skipped run row when the customer is missing, so it stops waking the app", async () => {
    h.due = [genItem];
    h.plan = salePlan({ invoiceMode: "collection_receivable" });
    h.party = null;
    const res = await runRecurringSchedulerTick({ now: NOW });
    expect(res.skipped).toBe(1);
    expect(h.calls).toEqual(expect.arrayContaining(["run.create", "audit:skipped"]));
    expect(h.calls).not.toContain("create-collection-invoice");
  });

  it("defers what it cannot finish before the deadline", async () => {
    h.due = [sendItem];
    const res = await runRecurringSchedulerTick({ now: NOW, deadlineMs: -1 });
    expect(res.deferred).toBe(1);
    expect(h.calls).toEqual([]);
  });

  it("keeps companies apart", async () => {
    h.due = [sendItem, { ...sendItem, tenant_id: "globex" }];
    await runRecurringSchedulerTick({ now: NOW });
    expect(h.seenTenants).toEqual(["acme", "globex"]);
  });

  describe("CPU metering (labels the CPU audit reads)", () => {
    const labels = () => h.metered.map((m) => m.label);
    const meta = (label: string) => h.metered.find((m) => m.label === label)?.meta;

    it("meters the tick, the due read, and a send item with its delivery step", async () => {
      h.due = [sendItem];
      await runRecurringSchedulerTick({ now: NOW });
      expect(labels()).toEqual(expect.arrayContaining([
        "recurring:tick", "recurring:tick.due", "recurring:tick.send", "recurring:tick.deliver", "recurring:delivery-log",
      ]));
      expect(meta("recurring:delivery-log")).toMatchObject({ rows: 1, trigger: "scheduler" });
      expect(meta("recurring:tick.send")).toMatchObject({ status: "sent", tenant: "acme" });
      expect(meta("recurring:tick.deliver")).toMatchObject({ email: true, whatsapp: false });
      expect(meta("recurring:tick")).toMatchObject({ candidates: 1, sent: 1, generated: 0, failed: 0, dryRun: false });
      expect(meta("recurring:tick.due")).toMatchObject({ rows: 1 });
    });

    it("meters a generate item", async () => {
      h.due = [genItem];
      h.plan = salePlan({ invoiceMode: "collection_receivable", sendEmailOnPost: true });
      await runRecurringSchedulerTick({ now: NOW });
      expect(labels()).toEqual(expect.arrayContaining(["recurring:tick.generate", "recurring:tick.deliver"]));
      expect(meta("recurring:tick.generate")).toMatchObject({ status: "generated" });
      expect(meta("recurring:tick")).toMatchObject({ generated: 1 });
    });

    it("a dry run is metered but runs no item", async () => {
      h.due = [sendItem];
      await runRecurringSchedulerTick({ dryRun: true, now: NOW });
      expect(labels()).toEqual(["recurring:tick.due", "recurring:tick"]);
      expect(meta("recurring:tick")).toMatchObject({ dryRun: true, candidates: 1 });
    });

    it("records only counts, outcomes and a tenant id, never customer names, contacts or messages", async () => {
      h.due = [sendItem, genItem];
      h.plan = salePlan({ partyName: "Secret Customer Ltd" });
      h.party = { id: "party-1", name: "Secret Customer Ltd", email: "private@example.com", phone: "03001234567" };
      await runRecurringSchedulerTick({ now: NOW });
      const text = JSON.stringify(h.metered);
      expect(text).not.toMatch(/Secret Customer|private@example|03001234567|COL-|SI-1/);
      for (const m of h.metered) {
        for (const v of Object.values(m.meta)) expect(["string", "number", "boolean"]).toContain(typeof v);
      }
    });
  });
});
