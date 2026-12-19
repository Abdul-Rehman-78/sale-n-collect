import { describe, expect, it } from "vitest";
import type { RecurringDeliveryLog } from "@/types/database";
import { groupDeliveries } from "./delivery-groups";

function row(over: Partial<RecurringDeliveryLog>): RecurringDeliveryLog {
  return {
    id: crypto.randomUUID(), tenantId: "t", runId: "run-1", planId: "p", partyName: "Acme", invoiceMode: "collection_receivable",
    billingMonth: "2026-12", documentNo: "COL-1", channel: "email", status: "sent", recipient: "", message: "",
    trigger: "generation", actorName: "A", attempt: null, createdAt: "2026-11-27T01:13:05.100Z", ...over,
  };
}

describe("groupDeliveries", () => {
  it("puts the email and WhatsApp of one send on one line, email first", () => {
    const groups = groupDeliveries([
      row({ channel: "whatsapp", createdAt: "2026-11-27T01:13:07.000Z" }),
      row({ channel: "email", status: "skipped" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.rows.map((r) => r.channel)).toEqual(["email", "whatsapp"]);
    expect(groups[0]!.rows.map((r) => r.status)).toEqual(["skipped", "sent"]);
  });

  it("keeps different invoices, attempts, triggers and minutes apart", () => {
    const groups = groupDeliveries([
      row({}),
      row({ runId: "run-2" }),
      row({ attempt: 2, trigger: "scheduler" }),
      row({ trigger: "manual" }),
      row({ createdAt: "2026-11-28T09:00:00.000Z" }),
    ]);
    expect(groups).toHaveLength(5);
  });

  it("keeps newest-first order of the first row of each group", () => {
    const groups = groupDeliveries([
      row({ runId: "new", createdAt: "2026-12-02T04:00:00.000Z" }),
      row({ runId: "old", createdAt: "2026-12-01T04:00:00.000Z" }),
      row({ runId: "new", channel: "whatsapp", createdAt: "2026-12-02T04:00:02.000Z" }),
    ]);
    expect(groups.map((g) => g.first.runId)).toEqual(["new", "old"]);
    expect(groups[0]!.rows).toHaveLength(2);
  });

  it("a single channel stays a one-row group", () => {
    expect(groupDeliveries([row({})])[0]!.rows).toHaveLength(1);
    expect(groupDeliveries([])).toEqual([]);
  });
});
