import { describe, expect, it } from "vitest";
import {
  buildDailyAndCumulativeSeries,
  clampSelectableMonth,
  computeDeltaPct,
  computeMonthProjection,
  listSelectableMonths,
  monthBoundsZoned,
} from "./projection";

describe("whatsapp pricing projection", () => {
  it("computes mid-month run rate and end-of-month projection in Asia/Karachi", () => {
    // 2026-11-15 12:00 PKT = 07:00 UTC -> 14.5 days elapsed in a 30-day month
    const now = new Date("2026-11-15T07:00:00.000Z");
    const proj = computeMonthProjection({ costToDate: 29, month: "2026-11", now });

    expect(proj.isCurrentMonth).toBe(true);
    expect(proj.totalDaysInMonth).toBe(30);
    expect(proj.dayOfMonth).toBe(15);
    expect(proj.elapsedDays).toBe(14.5);
    expect(proj.dailyRunRate).toBe(2);
    expect(proj.projectedMonthTotal).toBe(60);
    expect(proj.projectedRemaining).toBe(31);
    expect(proj.earlyMonthEstimate).toBe(false);
  });

  it("clamps elapsedDays to at least 1.0 on Day 1 morning and flags earlyMonthEstimate", () => {
    // 2026-11-01 06:00 PKT = 01:00 UTC -> 6h elapsed, clamped to 1 day
    const now = new Date("2026-11-01T01:00:00.000Z");
    const proj = computeMonthProjection({ costToDate: 5, month: "2026-11", now });

    expect(proj.elapsedDays).toBe(1);
    expect(proj.dailyRunRate).toBe(5);
    expect(proj.projectedMonthTotal).toBe(150);
    expect(proj.earlyMonthEstimate).toBe(true);
  });

  it("handles completed past months without future projection", () => {
    const now = new Date("2026-11-20T12:00:00.000Z");
    const proj = computeMonthProjection({ costToDate: 31, month: "2026-10", now });

    expect(proj.isCurrentMonth).toBe(false);
    expect(proj.totalDaysInMonth).toBe(31);
    expect(proj.projectedMonthTotal).toBe(31);
    expect(proj.projectedRemaining).toBe(0);
    expect(proj.dailyRunRate).toBe(1);
    expect(proj.earlyMonthEstimate).toBe(false);
  });

  it("handles leap year February bounds and selectable months", () => {
    expect(monthBoundsZoned("2028-02").totalDays).toBe(29);
    expect(monthBoundsZoned("2026-02").totalDays).toBe(28);

    const now = new Date("2026-11-23T15:00:00.000Z");
    const months = listSelectableMonths(now, 12);
    expect(months).toHaveLength(12);
    expect(months[0]?.value).toBe("2026-11");
    expect(months[11]?.value).toBe("2025-12");

    expect(clampSelectableMonth("2026-12", now)).toBe("2026-11");
    expect(clampSelectableMonth("2026-05", now)).toBe("2026-05");
  });

  it("builds continuous daily and cumulative chart series connected at today", () => {
    const actualByDay = new Map([
      [1, { cost: 2, billableCount: 100, freeCount: 0, failedCount: 0 }],
      [2, { cost: 4, billableCount: 200, freeCount: 5, failedCount: 1 }],
    ]);
    const series = buildDailyAndCumulativeSeries({
      month: "2026-11",
      totalDays: 4,
      dayOfMonth: 2,
      isCurrentMonth: true,
      actualByDay,
      dailyRunRate: 3,
    });

    expect(series).toEqual([
      expect.objectContaining({ day: 1, actualCost: 2, projectedCost: null, cumulativeActual: 2, cumulativeProjected: null, isToday: false }),
      expect.objectContaining({ day: 2, actualCost: 4, projectedCost: null, cumulativeActual: 6, cumulativeProjected: 6, isToday: true }),
      expect.objectContaining({ day: 3, actualCost: null, projectedCost: 3, cumulativeActual: null, cumulativeProjected: 9, isProjected: true }),
      expect.objectContaining({ day: 4, actualCost: null, projectedCost: 3, cumulativeActual: null, cumulativeProjected: 12, isProjected: true }),
    ]);
    expect(computeDeltaPct(60, 50)).toBe(20);
    expect(computeDeltaPct(60, 0)).toBeNull();
  });
});
