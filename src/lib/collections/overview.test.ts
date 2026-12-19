import { describe, expect, it } from "vitest";
import { buildCollectionsOverview, type OverviewReceivable, type OverviewPayment } from "./overview";
import { ageingBucket } from "./status";
import { matchesReceivableFilter, parseReceivableListUrl, receivablesHref } from "./receivable-filters";
import type { Receivable } from "@/types/database";

const now = new Date("2026-10-28T10:00:00Z");
const row = (id: string, values: Partial<OverviewReceivable> = {}): OverviewReceivable => ({
  id, referenceNo: `RCV-${id}`, partyName: `Party ${id}`, status: "pending", amountTotal: 1000, amountPaid: 0,
  dueDate: "2026-10-28", createdAt: "2026-10-01T10:00:00Z", deletedAt: null, ...values,
});
const payment = (id: string, values: Partial<OverviewPayment> = {}): OverviewPayment => ({ receivableId: id, amount: 100, paidOn: "2026-10-28", approvalStatus: "approved", ...values });

describe("collections overview", () => {
  it("reconciles outstanding, ageing, and workflow using remaining balances only", () => {
    const rows = [row("partial", { amountPaid: 200, dueDate: "2026-10-20" }), row("dispute", { status: "disputed", dueDate: null }),
      row("paid", { status: "paid" }), row("off", { status: "written_off" }), row("deleted", { deletedAt: now.toISOString() }),
      row("zero", { amountPaid: 1000 }), row("overpaid", { amountPaid: 1200 })];
    const result = buildCollectionsOverview(rows, [], [], [], now);
    expect(result.totalOutstanding).toBe(1800);
    expect(result.openCount).toBe(2);
    expect(result.overdueAmount).toBe(800);
    expect(result.overdueCount).toBe(1);
    expect(result.overdueShare).toBeCloseTo(800 / 1800 * 100);
    expect(result.ageing.reduce((sum, bucket) => sum + bucket.amount, 0)).toBe(1800);
    // Workflow stages leave out disputed and written-off balances; those are reported separately.
    expect(result.stages.reduce((sum, stage) => sum + stage.amount, 0)).toBe(800);
    expect(result.ageing.find((bucket) => bucket.bucket === "undated")).toMatchObject({ amount: 1000, count: 1 });
    expect(result.stages.map((stage) => stage.status)).toEqual(["pending", "invoiced", "sent", "in_process", "paid"]);
  });

  it("includes today through day six, including across month and year boundaries", () => {
    const clock = new Date("2026-12-31T20:00:00Z"); // Jan 1 in Karachi
    const result = buildCollectionsOverview([row("old", { dueDate: "2026-12-31" }), row("today", { dueDate: "2027-01-01" }),
      row("six", { dueDate: "2027-01-07" }), row("seven", { dueDate: "2027-01-08" }), row("undated", { dueDate: null })], [], [], [], clock);
    expect(result.asOf).toBe("2027-01-01");
    expect(result.upcomingThrough).toBe("2027-01-07");
    expect(result.dueSoonCount).toBe(2);
    expect(result.dueSoonAmount).toBe(2000);
    expect(result.overdueAmount).toBe(1000);
  });

  it("uses the Karachi month boundary, approved payments, and successful sends only", () => {
    const clock = new Date("2026-09-30T20:00:00Z");
    const result = buildCollectionsOverview([], [payment("a", { paidOn: "2026-10-01" }), payment("b", { paidOn: "2026-09-30" }),
      payment("c", { approvalStatus: "rejected", paidOn: "2026-10-01" }), payment("d", { approvalStatus: "pending_approval", paidOn: "2026-10-01" }),
      payment("e", { paidOn: "2026-10-02" })], [
      { status: "sent", sentAt: "2026-09-30T19:01:00Z" }, { status: "delivered", sentAt: "2026-09-30T19:02:00Z" },
      { status: "queued", sentAt: "2026-09-30T19:03:00Z" }, { status: "failed", sentAt: "2026-09-30T19:04:00Z" },
      { status: "sent", sentAt: "2026-09-30T18:59:00Z" }, { status: "sent", sentAt: "2026-09-30T21:00:00Z" },
    ], [], clock);
    expect(result.collectedThisMonth).toBe(100);
    expect(result.sentThisMonth).toBe(2);
  });

  it("preserves a real zero-day average and ignores unapproved or future payments", () => {
    const paid = row("paid", { status: "paid", createdAt: "2026-10-27T20:00:00Z" });
    const result = buildCollectionsOverview([paid], [payment("paid"), payment("paid", { paidOn: "2026-10-29", approvalStatus: "rejected" }),
      payment("paid", { paidOn: "2026-10-30" })], [], [], now);
    expect(result.avgDaysToCollect).toBe(0);
    expect(buildCollectionsOverview([paid], [payment("paid", { approvalStatus: "rejected" })], [], [], now).avgDaysToCollect).toBeNull();
  });

  it("ranks overdue then upcoming then undated, with larger balances breaking ties", () => {
    const result = buildCollectionsOverview([row("undated", { dueDate: null }), row("tomorrow", { dueDate: "2026-10-29" }), row("small", { dueDate: "2026-10-01", amountTotal: 100 }),
      row("large", { dueDate: "2026-10-01", amountTotal: 100_000_000 }), row("today"), row("yesterday", { dueDate: "2026-10-27" })], [], [], [], now);
    expect(result.priorityReceivables.map((item) => item.id)).toEqual(["large", "small", "yesterday", "today", "tomorrow"]);
  });

  it("filters deleted activity and returns the newest visible events", () => {
    const history = Array.from({ length: 8 }, (_, i) => ({ id: `${i}`, receivableId: i === 7 ? "deleted" : "visible", changedAt: `2026-10-${20 + i}T10:00:00Z`, fromStatus: "pending", toStatus: "invoiced", reason: "Invoice COL-001 generated", changedByName: " Admin " }));
    const result = buildCollectionsOverview([row("visible"), row("deleted", { deletedAt: now.toISOString() })], [], [], history, now);
    expect(result.recentActivity.map((event) => event.id)).toEqual(["6", "5", "4", "3", "2", "1", "0"]);
    expect(result.recentActivity[0]).toMatchObject({ receivableId: "visible", actor: "Admin" });
  });

  it("lists at most the recent-activity limit, newest first", () => {
    const history = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, receivableId: "visible", changedAt: `2026-10-${10 + i}T10:00:00Z`, fromStatus: "pending", toStatus: "invoiced", reason: "", changedByName: "A" }));
    const result = buildCollectionsOverview([row("visible")], [], [], history, now);
    expect(result.recentActivity).toHaveLength(8);
    expect(result.recentActivity.map((event) => event.id)).toEqual(["11", "10", "9", "8", "7", "6", "5", "4"]);
  });

  it("returns explicit empty state data without NaN percentages", () => {
    const result = buildCollectionsOverview([], [], [], [], now);
    expect(result).toMatchObject({ totalOutstanding: 0, overdueShare: 0, avgDaysToCollect: null, priorityReceivables: [], recentActivity: [] });
    expect(result.ageing.every((bucket) => bucket.amount === 0)).toBe(true);
  });
});

describe("overview drill-down contracts", () => {
  const rows = [row("today"), row("tomorrow", { dueDate: "2026-10-29", status: "sent" }), row("old", { dueDate: "2026-08-01" }),
    row("undated", { dueDate: null }), row("closed", { status: "paid" }), row("deleted", { deletedAt: now.toISOString() })];

  it("matches the balance behind every ageing bucket, status, and live KPI link", () => {
    const overview = buildCollectionsOverview(rows, [], [], [], now);
    const balanceFor = (params: Record<string, string>) => {
      const url = new URL(receivablesHref(params), "http://localhost");
      const { filter } = parseReceivableListUrl(url.searchParams);
      return rows.filter((item) => matchesReceivableFilter(item as Receivable, filter, now)).reduce((sum, item) => sum + item.amountTotal - item.amountPaid, 0);
    };
    expect(balanceFor({ open: "1" })).toBe(overview.totalOutstanding);
    expect(balanceFor({ overdue: "1" })).toBe(overview.overdueAmount);
    expect(balanceFor({ open: "1", dueFrom: overview.asOf, dueTo: overview.upcomingThrough })).toBe(overview.dueSoonAmount);
    for (const bucket of overview.ageing) expect(balanceFor({ ageing: bucket.bucket })).toBe(bucket.amount);
    for (const stage of overview.stages) expect(balanceFor({ open: "1", status: stage.status })).toBe(stage.amount);
  });

  it("parses persistent search, filters and detail IDs, ignoring invalid values", () => {
    expect(parseReceivableListUrl(new URLSearchParams("q=Party&status=sent&partyType=company&overdue=1&receivableId=rcv-1"))).toMatchObject({
      filter: { q: "Party", statuses: ["sent"], partyType: "company", overdueOnly: true }, receivableId: "rcv-1",
    });
    expect(parseReceivableListUrl(new URLSearchParams("status=invalid&ageing=__proto__&dueFrom=2026-02-30&dueTo=x"))).toMatchObject({
      filter: { statuses: undefined, ageing: undefined, from: undefined, to: undefined }, receivableId: null,
    });
  });

  it("aligns every ageing boundary with Karachi calendar days", () => {
    const clock = new Date("2026-10-27T19:01:00Z");
    for (const [days, expected] of [[0, "current"], [1, "1-30"], [30, "1-30"], [31, "31-60"], [60, "31-60"], [61, "61-90"], [90, "61-90"], [91, "90+"]] as const) {
      const due = new Date(Date.parse("2026-10-28T00:00:00Z") - days * 86_400_000).toISOString().slice(0, 10);
      expect(ageingBucket(due, clock)).toBe(expected);
    }
  });
});
