import { describe, expect, it } from "vitest";
import { billMonthLabel } from "@/lib/document-email/bill-month";

describe("billMonthLabel", () => {
  it("uses the billing period when there is one", () => {
    expect(billMonthLabel("2026-11", "2026-12-05")).toBe("Nov 2026");
    expect(billMonthLabel("2026-01-01", "2026-12-05")).toBe("Jan 2026");
  });

  it("falls back to the document date", () => {
    expect(billMonthLabel(undefined, "2026-12-05")).toBe("Dec 2026");
    expect(billMonthLabel("", "2026-03-31")).toBe("Mar 2026");
  });

  it("ignores values that are not dates", () => {
    expect(billMonthLabel("November", "soon")).toBe("");
    expect(billMonthLabel("2026-13", null)).toBe("");
  });
});
