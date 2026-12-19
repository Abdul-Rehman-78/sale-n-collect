import { describe, expect, it } from "vitest";
import { buildApprovalThread, type ApprovalThreadSource, type AuditEventRow } from "@/lib/fiscalize-thread";

const base: ApprovalThreadSource = {
  id: "approval",
  requestedBy: "staff",
  decidedBy: null,
  decidedAt: null,
  createdAt: "2026-11-01T09:00:00Z",
  updatedAt: "2026-11-01T09:00:00Z",
  note: "",
  decisionNote: "",
  status: "pending",
};

function audit(id: string, action: string, payload: Record<string, unknown>, createdAt: string): AuditEventRow {
  return { id, action, payload: JSON.stringify(payload), createdAt };
}

describe("buildApprovalThread", () => {
  it("groups the audit trail into rounds, with each message's note and actor", () => {
    const events = buildApprovalThread(
      { ...base, requestedBy: "staff", decidedBy: "admin", status: "pending" },
      [
        audit("a1", "requested", { note: "Please check qty", actorId: "staff" }, "2026-11-01T09:00:00Z"),
        audit("a2", "rejected", { decisionNote: "update qty", actorId: "admin" }, "2026-11-01T09:30:00Z"),
        audit("a3", "resubmitted", { note: "Qty updated", actorId: "staff" }, "2026-11-01T10:00:00Z"),
        audit("a4", "approved", { decisionNote: "", actorId: "admin" }, "2026-11-01T10:20:00Z"),
      ],
    );

    expect(events.map((event) => [event.kind, event.round, event.actorId, event.note])).toEqual([
      ["requested", 1, "staff", "Please check qty"],
      ["rejected", 1, "admin", "update qty"],
      ["resubmitted", 2, "staff", "Qty updated"],
      ["approved", 2, "admin", ""],
    ]);
  });

  it("sorts events by time even when the audit rows come back out of order", () => {
    const events = buildApprovalThread(base, [
      audit("late", "rejected", { decisionNote: "no", actorId: "admin" }, "2026-11-01T12:00:00Z"),
      audit("early", "requested", { note: "first", actorId: "staff" }, "2026-11-01T09:00:00Z"),
    ]);
    expect(events.map((event) => event.id)).toEqual(["early", "late"]);
  });

  it("ignores unknown actions and malformed payloads", () => {
    const events = buildApprovalThread(base, [
      audit("x", "used", {}, "2026-11-01T09:00:00Z"),
      { id: "bad", action: "requested", payload: "{not json", createdAt: "2026-11-01T09:05:00Z" },
    ]);
    expect(events).toEqual([
      expect.objectContaining({ id: "bad", kind: "requested", round: 1, actorId: "staff", note: "" }),
    ]);
  });

  it("rebuilds the latest request and its decision from the row when there is no audit trail", () => {
    const events = buildApprovalThread(
      { ...base, note: "Please approve", status: "rejected", decidedBy: "admin", decidedAt: "2026-11-01T11:00:00Z", decisionNote: "make the qty 6" },
      [],
    );
    expect(events).toEqual([
      expect.objectContaining({ kind: "requested", actorId: "staff", note: "Please approve", at: "2026-11-01T09:00:00Z" }),
      expect.objectContaining({ kind: "rejected", actorId: "admin", note: "make the qty 6", at: "2026-11-01T11:00:00Z" }),
    ]);
  });

  it("restores the original request ahead of a decision logged before requests were recorded", () => {
    const events = buildApprovalThread(
      { ...base, note: "Please check qty before approving.", status: "rejected", decidedBy: "admin", decidedAt: "2026-11-01T09:30:00Z", decisionNote: "update qty" },
      [audit("old-decision", "rejected", { decisionNote: "update qty" }, "2026-11-01T09:30:00Z")],
    );
    expect(events.map((event) => [event.kind, event.round, event.actorId, event.note])).toEqual([
      ["requested", 1, "staff", "Please check qty before approving."],
      ["rejected", 1, "admin", "update qty"],
    ]);
  });

  it("shows a withdrawal from the row when a cancelled request has no audit trail", () => {
    const events = buildApprovalThread({ ...base, status: "cancelled", updatedAt: "2026-11-01T13:00:00Z" }, []);
    expect(events.at(-1)).toMatchObject({ kind: "withdrawn", actorId: "staff", at: "2026-11-01T13:00:00Z" });
  });
});
