import { describe, expect, it } from "vitest";
import { partitionRecurringQueues, pendingDeliveryChannels } from "./delivery";
import type { RecurringPlanRow } from "./types";

const plan = {
  status: "active",
  invoiceMode: "collection_receivable",
  postingBehavior: "post",
  sendEmailOnPost: true,
  sendWhatsAppOnPost: true,
} as const;
const run = (over = {}) =>
  ({
    status: "generated",
    billingDate: "2026-11-28",
    emailOutcome: "not_applicable",
    whatsappOutcome: "not_applicable",
    ...over,
  }) as never;

const planRow = (over: Partial<RecurringPlanRow> = {}): RecurringPlanRow =>
  ({
    id: "plan-1",
    partyName: "Acme Corp",
    status: "active",
    isDueNow: false,
    dueDate: null,
    nextBillingDate: null,
    daysUntilNext: null,
    dueWithin7Days: false,
    pendingRun: null,
    ...over,
  }) as RecurringPlanRow;

describe("pendingDeliveryChannels", () => {
  it("needs both channels until each one is sent", () => {
    expect(pendingDeliveryChannels(plan, run(), "2026-11-27")).toEqual({ email: true, whatsapp: true });
    expect(pendingDeliveryChannels(plan, run({ emailOutcome: "sent" }), "2026-11-27")).toEqual({ email: false, whatsapp: true });
    expect(pendingDeliveryChannels(plan, run({ emailOutcome: "sent", whatsappOutcome: "sent" }), "2026-11-27")).toEqual({ email: false, whatsapp: false });
  });
  it("keeps failed or skipped sends pending", () => {
    expect(pendingDeliveryChannels(plan, run({ emailOutcome: "failed", whatsappOutcome: "skipped" }), "2026-11-27")).toEqual({ email: true, whatsapp: true });
  });
  it("ignores channels the plan does not use, drafts, and old runs", () => {
    expect(pendingDeliveryChannels({ ...plan, sendWhatsAppOnPost: false }, run(), "2026-11-27")).toEqual({ email: true, whatsapp: false });
    expect(pendingDeliveryChannels({ ...plan, invoiceMode: "sale_invoice", postingBehavior: "draft" }, run(), "2026-11-27")).toEqual({ email: false, whatsapp: false });
    expect(pendingDeliveryChannels(plan, run({ billingDate: "2026-09-01" }), "2026-11-27")).toEqual({ email: false, whatsapp: false });
    expect(pendingDeliveryChannels(plan, null, "2026-11-27")).toEqual({ email: false, whatsapp: false });
  });
  it("returns no pending channels for paused or cancelled plans", () => {
    expect(pendingDeliveryChannels({ ...plan, status: "paused" }, run(), "2026-11-27")).toEqual({ email: false, whatsapp: false });
    expect(pendingDeliveryChannels({ ...plan, status: "cancelled" }, run(), "2026-11-27")).toEqual({ email: false, whatsapp: false });
  });
});

describe("partitionRecurringQueues", () => {
  it("excludes paused and cancelled plans from dueQueue and upcoming even with pending runs", () => {
    const today = "2026-12-03";
    const rows: RecurringPlanRow[] = [
      planRow({ id: "active-due", partyName: "Active Due", status: "active", isDueNow: true, dueDate: "2026-12-01" }),
      planRow({
        id: "active-pending-due",
        partyName: "Active Pending Due",
        status: "active",
        pendingRun: run({ billingDate: "2026-12-01" }),
      }),
      planRow({
        id: "active-upcoming",
        partyName: "Active Upcoming",
        status: "active",
        dueWithin7Days: true,
        nextBillingDate: "2026-12-06",
      }),
      planRow({
        id: "active-pending-upcoming",
        partyName: "Active Pending Upcoming",
        status: "active",
        pendingRun: run({ billingDate: "2026-12-05" }),
      }),
      planRow({
        id: "paused-pending-due",
        partyName: "Paused Pending Due",
        status: "paused",
        pendingRun: run({ billingDate: "2026-12-01" }),
      }),
      planRow({
        id: "paused-due",
        partyName: "Paused Due",
        status: "paused",
        isDueNow: true,
        dueDate: "2026-12-01",
      }),
      planRow({
        id: "cancelled-pending-upcoming",
        partyName: "Cancelled Pending Upcoming",
        status: "cancelled",
        pendingRun: run({ billingDate: "2026-12-05" }),
      }),
    ];

    const { dueQueue, upcoming } = partitionRecurringQueues(rows, today);
    expect(dueQueue.map((r) => r.id)).toEqual(["active-due", "active-pending-due"]);
    expect(upcoming.map((r) => r.id)).toEqual(["active-pending-upcoming", "active-upcoming"]);
    expect(dueQueue.find((r) => r.id === "active-pending-due")?.dueDate).toBe("2026-12-01");
    expect(upcoming.find((r) => r.id === "active-pending-upcoming")?.daysUntilNext).toBe(2);
  });
});
