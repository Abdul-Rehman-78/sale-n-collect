import { describe, expect, it } from "vitest";
import {
  effectiveBillingDateForMonth,
  effectiveInvoiceBreakdown,
  evaluatePlanSchedule,
  formatBillingPeriodLabel,
  formatScheduleLabel,
  isWithinEarlyWindow,
  resolveBillingDateForMonth,
  servicePeriodText,
  type SchedulePlanLike,
} from "./schedule";
import { computeSalePlanTotals, detectPlanHealthIssues } from "./validation";

function makePlan(overrides: Partial<SchedulePlanLike> = {}): SchedulePlanLike {
  return {
    startDate: "2026-01-01",
    endDate: null,
    billingDay: 1,
    isLastDayOfMonth: false,
    status: "active",
    ...overrides,
  };
}

describe("recurring schedule resolution", () => {
  it("resolves shorter months and leap years for Last day of month", () => {
    expect(resolveBillingDateForMonth(2026, 2, 1, true)).toBe("2026-02-28");
    expect(resolveBillingDateForMonth(2024, 2, 1, true)).toBe("2024-02-29");
    expect(resolveBillingDateForMonth(2026, 4, 1, true)).toBe("2026-04-30");
    expect(resolveBillingDateForMonth(2026, 12, 1, true)).toBe("2026-12-31");
  });

  it("handles mid-month start dates cleanly", () => {
    const plan = makePlan({ startDate: "2026-11-18", billingDay: 5 });
    expect(effectiveBillingDateForMonth(plan, "2026-10")).toBeNull();
    expect(effectiveBillingDateForMonth(plan, "2026-11")).toBe("2026-11-18");
    expect(effectiveBillingDateForMonth(plan, "2026-12")).toBe("2026-12-05");

    const laterDay = makePlan({ startDate: "2026-11-10", billingDay: 20 });
    expect(effectiveBillingDateForMonth(laterDay, "2026-11")).toBe("2026-11-20");
  });

  it("respects endDate cutoffs", () => {
    const plan = makePlan({ startDate: "2026-01-01", endDate: "2026-11-10", billingDay: 15 });
    expect(effectiveBillingDateForMonth(plan, "2026-10")).toBe("2026-10-15");
    expect(effectiveBillingDateForMonth(plan, "2026-11")).toBeNull();

    const exactEnd = makePlan({ startDate: "2026-01-01", endDate: "2026-11-15", billingDay: 15 });
    expect(effectiveBillingDateForMonth(exactEnd, "2026-11")).toBe("2026-11-15");
  });

  it("keeps delayed plans in the due queue until processed, then caps at 1 per month", () => {
    const plan = makePlan({ billingDay: 5 });
    const due = evaluatePlanSchedule(plan, new Set(), "2026-11-26");
    expect(due.isDueNow).toBe(true);
    expect(due.dueMonth).toBe("2026-11");
    expect(due.dueDate).toBe("2026-11-05");

    const afterGen = evaluatePlanSchedule(plan, new Set(["2026-11"]), "2026-11-26");
    expect(afterGen.isDueNow).toBe(false);
    expect(afterGen.nextBillingDate).toBe("2026-12-05");
    expect(afterGen.daysUntilNext).toBe(9);
    expect(afterGen.dueWithin30Days).toBe(true);
  });

  it("excludes paused and cancelled plans and restores when resumed", () => {
    const paused = evaluatePlanSchedule(makePlan({ status: "paused", billingDay: 5 }), new Set(), "2026-11-26");
    expect(paused.isDueNow).toBe(false);
    expect(paused.nextBillingDate).toBeNull();

    const cancelled = evaluatePlanSchedule(makePlan({ status: "cancelled", billingDay: 5 }), new Set(), "2026-11-26");
    expect(cancelled.isDueNow).toBe(false);

    const resumed = evaluatePlanSchedule(makePlan({ status: "active", billingDay: 5 }), new Set(), "2026-11-26");
    expect(resumed.isDueNow).toBe(true);
  });

  it("evaluates dueWithin30Days across year boundaries", () => {
    const plan = makePlan({ startDate: "2026-12-10", billingDay: 10 });
    const evalEarly = evaluatePlanSchedule(plan, new Set(), "2026-11-26");
    expect(evalEarly.isDueNow).toBe(false);
    expect(evalEarly.nextBillingDate).toBe("2026-12-10");
    expect(evalEarly.daysUntilNext).toBe(14);
    expect(evalEarly.dueWithin30Days).toBe(true);

    const janPlan = makePlan({ startDate: "2027-01-15", billingDay: 15 });
    const evalFar = evaluatePlanSchedule(janPlan, new Set(), "2026-11-26");
    expect(evalFar.dueWithin30Days).toBe(false);
    expect(evalFar.daysUntilNext).toBe(50);
  });

  it("flags plans billing within the next 7 days (not due yet) for early generation", () => {
    const plan = makePlan({ billingDay: 3 });
    // today 28 Nov, November already generated -> next is 3 Dec (5 days, crosses month)
    const rollover = evaluatePlanSchedule(plan, new Set(["2026-11"]), "2026-11-28");
    expect(rollover.nextBillingDate).toBe("2026-12-03");
    expect(rollover.daysUntilNext).toBe(5);
    expect(rollover.dueWithin7Days).toBe(true);

    const day7 = evaluatePlanSchedule(makePlan({ billingDay: 5 }), new Set(["2026-11"]), "2026-11-28");
    expect(day7.daysUntilNext).toBe(7);
    expect(day7.dueWithin7Days).toBe(true);

    const day8 = evaluatePlanSchedule(makePlan({ billingDay: 6 }), new Set(["2026-11"]), "2026-11-28");
    expect(day8.daysUntilNext).toBe(8);
    expect(day8.dueWithin7Days).toBe(false);

    const lastDay = evaluatePlanSchedule(makePlan({ isLastDayOfMonth: true }), new Set(), "2026-11-26");
    expect(lastDay.nextBillingDate).toBe("2026-11-30");
    expect(lastDay.dueWithin7Days).toBe(true);
  });

  it("does not flag due-now, paused, or already generated plans as upcoming", () => {
    const dueNow = evaluatePlanSchedule(makePlan({ billingDay: 5 }), new Set(), "2026-11-26");
    expect(dueNow.isDueNow).toBe(true);
    expect(dueNow.dueWithin7Days).toBe(false);

    const paused = evaluatePlanSchedule(makePlan({ status: "paused", billingDay: 28 }), new Set(), "2026-11-26");
    expect(paused.dueWithin7Days).toBe(false);

    // Month already generated early: the current month never shows up again.
    const generatedEarly = evaluatePlanSchedule(makePlan({ billingDay: 28 }), new Set(["2026-11"]), "2026-11-26");
    expect(generatedEarly.nextBillingDate).toBe("2026-12-28");
    expect(generatedEarly.dueWithin7Days).toBe(false);
  });

  it("isWithinEarlyWindow allows today through day 7 only", () => {
    expect(isWithinEarlyWindow("2026-11-26", "2026-11-26")).toBe(true);
    expect(isWithinEarlyWindow("2026-11-20", "2026-11-26")).toBe(true);
    expect(isWithinEarlyWindow("2026-12-03", "2026-11-26")).toBe(true);
    expect(isWithinEarlyWindow("2026-12-04", "2026-11-26")).toBe(false);
  });

  it("formats labels and service period text", () => {
    expect(formatBillingPeriodLabel("2026-11")).toBe("November 2026");
    expect(servicePeriodText("2026-11")).toBe("Service period: November 2026");
    expect(formatScheduleLabel(1, false)).toBe("1st of month");
    expect(formatScheduleLabel(2, false)).toBe("2nd of month");
    expect(formatScheduleLabel(11, false)).toBe("11th of month");
    expect(formatScheduleLabel(22, false)).toBe("22nd of month");
    expect(formatScheduleLabel(1, true)).toBe("Last day of month");
  });
});

describe("recurring pricing & health validation", () => {
  it("computes subtotal, tax, and monthly total accurately", () => {
    expect(
      computeSalePlanTotals([
        { qty: 1, rate: 50000, taxRate: 18 },
        { qty: 2, rate: 10000, taxRate: 0 },
      ]),
    ).toEqual({
      subtotal: 70000,
      taxAmount: 9000,
      monthlyAmount: 79000,
    });
  });

  it("flags deleted customer or catalog service items", () => {
    const issues = detectPlanHealthIssues({
      plan: { partyId: "p-missing", invoiceMode: "sale_invoice" },
      services: [
        { itemId: "s-ok", itemName: "Hosting" },
        { itemId: "s-gone", itemName: "Support Retainer" },
      ],
      existingPartyIds: new Set(["p-1"]),
      existingServiceItemIds: new Set(["s-ok"]),
    });
    expect(issues).toHaveLength(2);
    expect(issues[0]).toContain("Customer");
    expect(issues[1]).toContain("Support Retainer");
  });
});

describe("effectiveInvoiceBreakdown", () => {
  it("adds pending previous balance to collection plans before generation", () => {
    expect(
      effectiveInvoiceBreakdown({
        invoiceMode: "collection_receivable",
        monthlyAmount: 5000,
        previousBalance: 10000,
      }),
    ).toEqual({ monthly: 5000, previous: 10000, total: 15000 });
  });

  it("ignores previous balance on sale-invoice plans", () => {
    expect(
      effectiveInvoiceBreakdown({
        invoiceMode: "sale_invoice",
        monthlyAmount: 5000,
        previousBalance: 10000,
      }),
    ).toEqual({ monthly: 5000, previous: 0, total: 5000 });
  });

  it("uses the generated run amount after previousBalance has been cleared on the plan", () => {
    expect(
      effectiveInvoiceBreakdown(
        {
          invoiceMode: "collection_receivable",
          monthlyAmount: 5000,
          previousBalance: 0,
        },
        { amount: 15000 },
      ),
    ).toEqual({ monthly: 5000, previous: 10000, total: 15000 });
  });
});
