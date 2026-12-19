import { describe, expect, it } from "vitest";
import { buildCollectionsOverview, type OverviewReceivable } from "./overview";
import { overviewRange, overviewRangeLabel, parseOverviewPeriod } from "./overview-period";

const row = (id: string, values: Partial<OverviewReceivable> = {}): OverviewReceivable => ({
  id, referenceNo: `RCV-${id}`, partyName: `Party ${id}`, status: "pending", amountTotal: 1000, amountPaid: 0,
  dueDate: "2026-11-20", createdAt: "2026-11-01T10:00:00Z", invoiceDate: "2026-11-01", deletedAt: null, ...values,
});

describe("overview period", () => {
  it("resolves calendar ranges around today", () => {
    expect(overviewRange({ period: "all", from: "", to: "" }, "2026-11-05")).toBeNull();
    expect(overviewRange({ period: "weekly", from: "", to: "" }, "2026-11-05")).toEqual({ from: "2026-11-02", to: "2026-11-08" });
    expect(overviewRange({ period: "monthly", from: "", to: "" }, "2026-11-05")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(overviewRange({ period: "quarterly", from: "", to: "" }, "2026-11-05")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(overviewRange({ period: "yearly", from: "", to: "" }, "2026-11-05")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(overviewRange({ period: "custom", from: "2026-10-01", to: "2026-10-15" }, "2026-11-05")).toEqual({ from: "2026-10-01", to: "2026-10-15" });
  });

  it("falls back to all time for unknown or incomplete input", () => {
    expect(parseOverviewPeriod({}).period).toBe("all");
    expect(parseOverviewPeriod({ period: "bogus" }).period).toBe("all");
    expect(parseOverviewPeriod({ period: "custom", from: "2026-10-01" }).period).toBe("all");
    expect(parseOverviewPeriod({ period: "custom", from: "2026-10-20", to: "2026-10-01" }).period).toBe("all");
    expect(parseOverviewPeriod({ period: "custom", from: "2026-13-40", to: "2026-10-01" }).period).toBe("all");
    expect(parseOverviewPeriod({ period: "weekly", from: "2026-10-01" })).toEqual({ period: "weekly", from: "", to: "" });
  });

  it("labels the selected range", () => {
    const state = { period: "quarterly" as const, from: "", to: "" };
    expect(overviewRangeLabel(state, overviewRange(state, "2026-11-05"))).toBe("Q4 2026");
    expect(overviewRangeLabel({ period: "all", from: "", to: "" }, null)).toBe("All time");
  });

  it("scopes billed, outstanding and collected to the period while keeping overall collected", () => {
    const now = new Date("2026-11-05T10:00:00Z");
    const rows = [
      row("in", { invoiceDate: "2026-11-02", amountPaid: 200 }),
      row("old", { invoiceDate: "2026-09-10", createdAt: "2026-09-10T10:00:00Z" }),
    ];
    const payments = [
      { receivableId: "in", amount: 200, paidOn: "2026-11-03", approvalStatus: "approved" as const },
      { receivableId: "old", amount: 500, paidOn: "2026-09-20", approvalStatus: "approved" as const },
    ];
    const all = buildCollectionsOverview(rows, payments, [], [], now);
    expect(all.billedTotal).toBe(2000);
    expect(all.collectedOverall).toBe(700);
    expect(all.collectedInPeriod).toBe(700);

    const month = buildCollectionsOverview(rows, payments, [], [], now, { from: "2026-11-01", to: "2026-11-30" });
    expect(month.billedTotal).toBe(1000);
    expect(month.totalOutstanding).toBe(800);
    expect(month.openCount).toBe(1);
    expect(month.collectedInPeriod).toBe(200);
    expect(month.collectedOverall).toBe(700);
  });
});
