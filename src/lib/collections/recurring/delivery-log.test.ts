import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ created: [] as Array<Record<string, unknown>>, fail: false }));

vi.mock("@/lib/db", () => ({
  db: {
    recurringDeliveryLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (h.fail) throw new Error("db down");
        h.created.push(data);
        return data;
      },
    },
  },
}));

import { recordRecurringDeliveries, type DeliveryTrace } from "./delivery-log";

const trace: DeliveryTrace = {
  runId: "run-1", planId: "plan-1", partyName: "Acme", invoiceMode: "collection_receivable", billingMonth: "2026-12",
  documentNo: "COL-9", trigger: "scheduler", actorName: "Recurring scheduler", attempt: 2,
};

beforeEach(() => {
  h.created = [];
  h.fail = false;
});

describe("recordRecurringDeliveries", () => {
  it("writes one row per attempted channel with the run context", async () => {
    await recordRecurringDeliveries("acme", trace, [
      { channel: "email", result: { outcome: "sent", message: "Emailed." }, recipient: " a@b.com " },
      { channel: "whatsapp", result: { outcome: "failed", message: "Could not generate the invoice PDF." }, recipient: "+923001234567" },
    ]);
    expect(h.created).toHaveLength(2);
    expect(h.created[0]).toMatchObject({
      tenantId: "acme", runId: "run-1", channel: "email", status: "sent", recipient: "a@b.com",
      trigger: "scheduler", attempt: 2, documentNo: "COL-9", billingMonth: "2026-12",
    });
    expect(h.created[1]).toMatchObject({ channel: "whatsapp", status: "failed", message: "Could not generate the invoice PDF." });
  });

  it("skips channels that were not tried or are not applicable", async () => {
    await recordRecurringDeliveries("acme", trace, [
      { channel: "email", result: null, recipient: "a@b.com" },
      { channel: "whatsapp", result: { outcome: "not_applicable", message: "" }, recipient: "" },
    ]);
    expect(h.created).toEqual([]);
  });

  it("records a skipped send (for example no email address)", async () => {
    await recordRecurringDeliveries("acme", { ...trace, trigger: "manual", attempt: null }, [
      { channel: "email", result: { outcome: "skipped", message: "Customer has no valid email address." }, recipient: "" },
    ]);
    expect(h.created[0]).toMatchObject({ status: "skipped", trigger: "manual", attempt: null });
  });

  it("caps a long message", async () => {
    await recordRecurringDeliveries("acme", trace, [
      { channel: "email", result: { outcome: "failed", message: "x".repeat(2000) }, recipient: "a@b.com" },
    ]);
    expect((h.created[0]!.message as string).length).toBe(500);
  });

  it("never throws when the log write fails, so a send that went out is not undone", async () => {
    h.fail = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(
      recordRecurringDeliveries("acme", trace, [{ channel: "email", result: { outcome: "sent", message: "ok" }, recipient: "a@b.com" }]),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
