import { describe, expect, it } from "vitest";
import { resolveCollectionPayment, transitionDenial } from "@/lib/collections/transition-policy";

describe("collection board transition policy", () => {
  it("rejects over-outstanding, zero, and non-numeric payments", () => {
    expect(resolveCollectionPayment(1000, 100000).ok).toBe(false);
    expect(resolveCollectionPayment(1000, 0).ok).toBe(false);
    expect(resolveCollectionPayment(1000, -1).ok).toBe(false);
    expect(resolveCollectionPayment(1000, Number.NaN).ok).toBe(false);
    expect(resolveCollectionPayment(0, 10).ok).toBe(false);
    expect(resolveCollectionPayment(1000, 1000.004)).toEqual({ ok: true, amount: 1000 });
    expect(resolveCollectionPayment(1000, 1000.006).ok).toBe(false);
    expect(resolveCollectionPayment(1000, 300)).toEqual({ ok: true, amount: 300 });
  });

  it("requires an admin and a reason to leave disputed or written off", () => {
    expect(transitionDenial({ from: "disputed", to: "pending", isStaff: true, reason: "back", requireReasonOnBackward: true, outstanding: 1000 })?.code).toBe("FORBIDDEN");
    expect(transitionDenial({ from: "written_off", to: "in_process", isStaff: false, reason: " ", requireReasonOnBackward: true, outstanding: 1000 })?.code).toBe("REASON_REQUIRED");
    expect(transitionDenial({ from: "disputed", to: "pending", isStaff: false, reason: "Resolved", requireReasonOnBackward: true, outstanding: 1000 })).toBeNull();
  });

  it("blocks a fully paid demotion and still allows dispute", () => {
    expect(transitionDenial({ from: "paid", to: "pending", isStaff: false, reason: "Oops", requireReasonOnBackward: true, outstanding: 0 })?.code).toBe("FORBIDDEN");
    expect(transitionDenial({ from: "paid", to: "disputed", isStaff: false, reason: "Chargeback", requireReasonOnBackward: true, outstanding: 0 })).toBeNull();
  });
});
