import { describe, expect, it } from "vitest";
import { businessDateIso, daysOverdue, isBackwardMove, isOverdue, outstandingOf } from "@/lib/collections/status";

describe("collections status", () => {
  it("detects overdue excluding paid", () => {
    expect(isOverdue({ dueDate: "2020-01-01", status: "sent" })).toBe(true);
    expect(isOverdue({ dueDate: "2020-01-01", status: "paid" })).toBe(false);
    expect(isOverdue({ dueDate: "2020-01-01", status: "written_off" })).toBe(false);
  });

  it("CB-BUG-006 keeps a due-today receivable out of overdue, including across the Karachi date line", () => {
    const morning = new Date("2026-10-25T04:00:00Z");
    const today = businessDateIso(morning);
    expect(today).toBe("2026-10-25");
    expect(isOverdue({ dueDate: today, status: "sent" }, morning)).toBe(false);
    expect(daysOverdue(today, morning)).toBe(0);
    expect(isOverdue({ dueDate: "2026-10-24", status: "sent" }, morning)).toBe(true);
    expect(daysOverdue("2026-10-24", morning)).toBe(1);
    const justAfterMidnightKarachi = new Date("2026-10-24T19:30:00Z");
    expect(businessDateIso(justAfterMidnightKarachi)).toBe("2026-10-25");
    expect(daysOverdue("2026-10-24", justAfterMidnightKarachi)).toBe(1);
  });

  it("computes outstanding", () => {
    expect(outstandingOf({ amountTotal: 1000, amountPaid: 250 })).toBe(750);
  });

  it("backward move within forward pipeline", () => {
    expect(isBackwardMove("sent", "pending")).toBe(true);
    expect(isBackwardMove("pending", "invoiced")).toBe(false);
  });
});
