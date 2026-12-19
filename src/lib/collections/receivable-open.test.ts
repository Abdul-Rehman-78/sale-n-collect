import { describe, expect, it } from "vitest";
import { receivablePageMode, shouldReuseSeededReceivable } from "./receivable-open";

describe("open receivable from WhatsApp billing", () => {
  it("loads that receivable before the pending cash ledger", () => {
    expect(receivablePageMode("fb3bdfd6-820c-4498-b9ff-977dc3fc94dc")).toBe("dialog");
    expect(receivablePageMode("  ")).toBe("ledger");
    expect(receivablePageMode(null)).toBe("ledger");
    expect(receivablePageMode(undefined)).toBe("ledger");
  });

  it("does not fetch the receivable again when the page already has it", () => {
    expect(shouldReuseSeededReceivable("r1", "r1")).toBe(true);
    expect(shouldReuseSeededReceivable("r1", "r2")).toBe(false);
    expect(shouldReuseSeededReceivable("r1", null)).toBe(false);
    expect(shouldReuseSeededReceivable(null, "r1")).toBe(false);
  });
});
