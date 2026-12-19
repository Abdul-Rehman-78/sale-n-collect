import { zonedLocalToUtc, zonedParts } from "@/lib/collections/whatsapp-billing/schedule";
import type { WhatsAppDailyCostPoint } from "./types";

export const WHATSAPP_PRICING_TIME_ZONE = "Asia/Karachi" as const;

const MONTH_KEY_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isValidMonthKey(value: string | null | undefined): value is string {
  return Boolean(value && MONTH_KEY_RE.test(value.trim()));
}

export function currentMonthKey(
  now = new Date(),
  timeZone = WHATSAPP_PRICING_TIME_ZONE,
): string {
  const parts = zonedParts(now, timeZone);
  return `${parts.y}-${String(parts.m).padStart(2, "0")}`;
}

export function previousMonthKey(month: string): string {
  const match = MONTH_KEY_RE.exec(month.trim());
  if (!match) return month;
  const year = Number(match[1]);
  const m = Number(match[2]);
  if (m === 1) return `${year - 1}-12`;
  return `${year}-${String(m - 1).padStart(2, "0")}`;
}

export function formatMonthLabel(month: string): string {
  const match = MONTH_KEY_RE.exec(month.trim());
  if (!match) return month;
  const year = Number(match[1]);
  const m = Number(match[2]);
  return new Date(Date.UTC(year, m - 1, 15)).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function listSelectableMonths(
  now = new Date(),
  count = 12,
  timeZone = WHATSAPP_PRICING_TIME_ZONE,
): Array<{ value: string; label: string; isCurrent: boolean }> {
  const current = currentMonthKey(now, timeZone);
  const out: Array<{ value: string; label: string; isCurrent: boolean }> = [];
  let cursor = current;
  for (let i = 0; i < count; i += 1) {
    out.push({
      value: cursor,
      label: formatMonthLabel(cursor),
      isCurrent: i === 0,
    });
    cursor = previousMonthKey(cursor);
  }
  return out;
}

export function clampSelectableMonth(
  requested: string | null | undefined,
  now = new Date(),
  count = 12,
  timeZone = WHATSAPP_PRICING_TIME_ZONE,
): string {
  const options = listSelectableMonths(now, count, timeZone);
  const trimmed = requested?.trim() ?? "";
  if (options.some((opt) => opt.value === trimmed)) return trimmed;
  return options[0]?.value ?? currentMonthKey(now, timeZone);
}

export function monthBoundsZoned(
  month: string,
  timeZone = WHATSAPP_PRICING_TIME_ZONE,
): {
  month: string;
  year: number;
  monthNum: number;
  totalDays: number;
  startMs: number;
  endMs: number;
  startUtcIso: string;
  endUtcIso: string;
  startUnix: number;
  endUnix: number;
  monthLabel: string;
} {
  const match = MONTH_KEY_RE.exec(month.trim());
  const year = match ? Number(match[1]) : 2026;
  const monthNum = match ? Number(match[2]) : 1;
  const totalDays = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const nextYear = monthNum === 12 ? year + 1 : year;
  const nextMonth = monthNum === 12 ? 1 : monthNum + 1;
  const start = zonedLocalToUtc(year, monthNum, 1, 0, 0, timeZone);
  const end = zonedLocalToUtc(nextYear, nextMonth, 1, 0, 0, timeZone);
  return {
    month: `${year}-${String(monthNum).padStart(2, "0")}`,
    year,
    monthNum,
    totalDays,
    startMs: start.getTime(),
    endMs: end.getTime(),
    startUtcIso: start.toISOString(),
    endUtcIso: end.toISOString(),
    startUnix: Math.floor(start.getTime() / 1000),
    endUnix: Math.floor(end.getTime() / 1000),
    monthLabel: formatMonthLabel(`${year}-${String(monthNum).padStart(2, "0")}`),
  };
}

export function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000;
}

export function computeMonthProjection(args: {
  costToDate: number;
  month: string;
  now?: Date;
  timeZone?: "Asia/Karachi";
}): {
  isCurrentMonth: boolean;
  totalDaysInMonth: number;
  dayOfMonth: number;
  elapsedDays: number;
  remainingDays: number;
  dailyRunRate: number;
  projectedMonthTotal: number;
  projectedRemaining: number;
  earlyMonthEstimate: boolean;
} {
  const now = args.now ?? new Date();
  const timeZone = args.timeZone ?? WHATSAPP_PRICING_TIME_ZONE;
  const bounds = monthBoundsZoned(args.month, timeZone);
  const activeKey = currentMonthKey(now, timeZone);
  const safeCost = Math.max(0, Number.isFinite(args.costToDate) ? args.costToDate : 0);

  if (bounds.month !== activeKey) {
    return {
      isCurrentMonth: false,
      totalDaysInMonth: bounds.totalDays,
      dayOfMonth: bounds.totalDays,
      elapsedDays: bounds.totalDays,
      remainingDays: 0,
      dailyRunRate: round4(safeCost / bounds.totalDays),
      projectedMonthTotal: round4(safeCost),
      projectedRemaining: 0,
      earlyMonthEstimate: false,
    };
  }

  const nowParts = zonedParts(now, timeZone);
  const dayOfMonth = Math.min(bounds.totalDays, Math.max(1, nowParts.d));
  const rawElapsed = (now.getTime() - bounds.startMs) / 86_400_000;
  // Clamp elapsed days to >= 1.0 so Day 1 morning bursts never blow up projections.
  const elapsedDays = Math.min(bounds.totalDays, Math.max(1, rawElapsed));
  const remainingDays = Math.max(0, bounds.totalDays - elapsedDays);
  const dailyRunRate = safeCost / elapsedDays;
  const projectedMonthTotal = safeCost + dailyRunRate * remainingDays;
  const projectedRemaining = Math.max(0, projectedMonthTotal - safeCost);

  return {
    isCurrentMonth: true,
    totalDaysInMonth: bounds.totalDays,
    dayOfMonth,
    elapsedDays: Math.round(elapsedDays * 100) / 100,
    remainingDays: Math.round(remainingDays * 100) / 100,
    dailyRunRate: round4(dailyRunRate),
    projectedMonthTotal: round4(projectedMonthTotal),
    projectedRemaining: round4(projectedRemaining),
    earlyMonthEstimate: elapsedDays < 3,
  };
}

export type DayBucket = {
  cost: number;
  billableCount: number;
  freeCount: number;
  failedCount: number;
};

export function buildDailyAndCumulativeSeries(args: {
  month: string;
  totalDays: number;
  dayOfMonth: number;
  isCurrentMonth: boolean;
  actualByDay: ReadonlyMap<number, DayBucket>;
  dailyRunRate: number;
}): WhatsAppDailyCostPoint[] {
  const [yearStr, monthStr] = args.month.split("-");
  const year = Number(yearStr);
  const monthNum = Number(monthStr);
  const shortMonth = new Date(Date.UTC(year, monthNum - 1, 15)).toLocaleString("en-US", {
    month: "short",
    timeZone: "UTC",
  });

  const points: WhatsAppDailyCostPoint[] = [];
  let runningActual = 0;
  let runningProjected = 0;

  for (let day = 1; day <= args.totalDays; day += 1) {
    const date = `${yearStr}-${monthStr}-${String(day).padStart(2, "0")}`;
    const label = `${shortMonth} ${day}`;
    const isToday = args.isCurrentMonth && day === args.dayOfMonth;
    const isFutureDay = args.isCurrentMonth && day > args.dayOfMonth;
    const bucket = args.actualByDay.get(day);

    if (!isFutureDay) {
      const dayCost = round4(bucket?.cost ?? 0);
      runningActual = round4(runningActual + dayCost);
      if (isToday) {
        runningProjected = runningActual;
      }
      points.push({
        day,
        date,
        label,
        actualCost: dayCost,
        projectedCost: null,
        cumulativeActual: runningActual,
        // Connect the projected cumulative line cleanly from today's actual total.
        cumulativeProjected: isToday ? runningActual : null,
        billableCount: bucket?.billableCount ?? 0,
        freeCount: bucket?.freeCount ?? 0,
        failedCount: bucket?.failedCount ?? 0,
        isProjected: false,
        isToday,
      });
    } else {
      const projDay = round4(args.dailyRunRate);
      runningProjected = round4(runningProjected + projDay);
      points.push({
        day,
        date,
        label,
        actualCost: null,
        projectedCost: projDay,
        cumulativeActual: null,
        cumulativeProjected: runningProjected,
        billableCount: 0,
        freeCount: 0,
        failedCount: 0,
        isProjected: true,
        isToday: false,
      });
    }
  }

  return points;
}

export function computeDeltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0.0001) return null;
  return Math.round(((current - previous) / previous) * 100);
}
