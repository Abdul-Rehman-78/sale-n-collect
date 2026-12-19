import { resolveActivityRange, shiftDayKey } from "@/lib/activity/format";
import { parseOverviewPeriod, type OverviewPeriodState } from "@/lib/collections/overview-period";
import { addDaysIso } from "@/lib/format";
import { fiscalYearBounds, fiscalYearStartYear } from "@/lib/insights/finance/fiscal-year";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";
import { INSIGHTS_RANGE_PRESETS, type InsightsRangeBounds, type InsightsRangePreset } from "../types";

function karachiTodayIso(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
}

function daysBetweenInclusive(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 1;
  return Math.round((b - a) / 86_400_000) + 1;
}

export function parseInsightsRangePreset(raw: string | null | undefined): InsightsRangePreset {
  if (raw && (INSIGHTS_RANGE_PRESETS as readonly string[]).includes(raw)) {
    return raw as InsightsRangePreset;
  }
  return "30d";
}

export function resolveInsightsRange(
  preset: InsightsRangePreset,
  now: Date = new Date()
): InsightsRangeBounds & { collectionsPeriod: OverviewPeriodState; dashboardPeriod: DashboardPeriod } {
  const today = karachiTodayIso(now);

  let from: string;
  let to: string = today;
  let prevFrom: string;
  let prevTo: string;
  let label: string;
  let compareLabel: string;
  let dashboardPeriod: DashboardPeriod;

  if (preset === "7d") {
    from = shiftDayKey(today, -6);
    prevTo = shiftDayKey(from, -1);
    prevFrom = shiftDayKey(prevTo, -6);
    label = "Last 7 days";
    compareLabel = "previous 7 days";
    dashboardPeriod = "weekly";
  } else if (preset === "quarter") {
    const year = Number(today.slice(0, 4));
    const month = Number(today.slice(5, 7));
    const qStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
    from = `${year}-${String(qStartMonth).padStart(2, "0")}-01`;
    const span = daysBetweenInclusive(from, today);
    prevTo = shiftDayKey(from, -1);
    prevFrom = shiftDayKey(prevTo, -(span - 1));
    label = `Q${Math.floor((month - 1) / 3) + 1} ${year}`;
    compareLabel = "prior quarter";
    dashboardPeriod = "monthly";
  } else if (preset === "fy") {
    const startYear = fiscalYearStartYear(today);
    const bounds = fiscalYearBounds(startYear);
    from = bounds.startDate;
    to = today < bounds.endDate ? today : bounds.endDate;
    const prevBounds = fiscalYearBounds(startYear - 1);
    prevFrom = prevBounds.startDate;
    prevTo = addDaysIso(to, -365);
    label = bounds.name;
    compareLabel = "prior FY";
    dashboardPeriod = "monthly";
  } else {
    // 30d default
    from = shiftDayKey(today, -29);
    prevTo = shiftDayKey(from, -1);
    prevFrom = shiftDayKey(prevTo, -29);
    label = "Last 30 days";
    compareLabel = "previous 30 days";
    dashboardPeriod = "monthly";
  }

  const clampedActivity = resolveActivityRange("custom", from, to, now);
  const actLen = daysBetweenInclusive(clampedActivity.fromDay, clampedActivity.toDay);
  const activityPrevTo = shiftDayKey(clampedActivity.fromDay, -1);
  const activityPrevFrom = shiftDayKey(activityPrevTo, -(actLen - 1));

  return {
    preset,
    label,
    compareLabel,
    from,
    to,
    prevFrom,
    prevTo,
    today,
    activityFrom: clampedActivity.fromDay,
    activityTo: clampedActivity.toDay,
    activityPrevFrom,
    activityPrevTo,
    collectionsPeriod: parseOverviewPeriod({ period: "custom", from, to }),
    dashboardPeriod,
  };
}
