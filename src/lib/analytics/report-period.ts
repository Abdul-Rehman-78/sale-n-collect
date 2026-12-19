import { addDaysIso, todayIso } from "@/lib/format";
import { periodWindow, type PeriodWindow } from "@/lib/analytics/period-bounds";
import { resolveFy } from "@/lib/insights/finance/fy-window";
import type { FinancialYear } from "@/types/database";

export type ReportPeriodPreset = "daily" | "monthly" | "yearly";

export type ReportPeriodResolved = {
  preset: ReportPeriodPreset;
  from: string;
  to: string;
  previousFrom?: string;
  previousTo?: string;
  label: string;
  fyId?: string;
  fyName?: string;
};

function formatDailyLabel(iso: string) {
  return `Daily · ${iso}`;
}

function formatMonthlyLabel(from: string, to: string) {
  const month = from.slice(0, 7);
  const [y, m] = month.split("-");
  const monthName = new Date(`${month}-01T00:00:00`).toLocaleString("en-PK", {
    month: "short",
    timeZone: "Asia/Karachi",
  });
  return `Monthly · ${monthName} ${y}${from !== to ? ` (${from} – ${to})` : ""}`;
}

function formatYearlyLabel(fy: FinancialYear) {
  return `Yearly · ${fy.name}`;
}

export function pickFinancialYearForReport(
  years: FinancialYear[],
  fyId?: string | null,
  today = todayIso()
): FinancialYear | null {
  if (!years.length) return null;
  if (fyId) {
    return years.find((y) => y.id === fyId) ?? null;
  }
  return resolveFy(years, null, today);
}

function previousFinancialYear(years: FinancialYear[], current: FinancialYear): FinancialYear | null {
  const sorted = [...years].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const idx = sorted.findIndex((y) => y.id === current.id);
  if (idx <= 0) return null;
  return sorted[idx - 1] ?? null;
}

export function resolveReportPeriod(params: {
  preset: ReportPeriodPreset;
  fyId?: string | null;
  financialYears?: FinancialYear[];
  today?: string;
}): ReportPeriodResolved {
  const today = params.today ?? todayIso();
  const preset = params.preset;

  if (preset === "daily" || preset === "monthly") {
    const window: PeriodWindow = periodWindow(preset, today);
    const label =
      preset === "daily"
        ? formatDailyLabel(today)
        : formatMonthlyLabel(window.from, window.to);
    return {
      preset,
      from: window.from,
      to: window.to,
      previousFrom: window.previousFrom,
      previousTo: window.previousTo,
      label,
    };
  }

  const years = params.financialYears ?? [];
  const fy = pickFinancialYearForReport(years, params.fyId, today);
  if (!fy) {
    throw new Error("Financial year is required for yearly reports.");
  }
  const prev = previousFinancialYear(years, fy);
  const to = today <= fy.endDate ? today : fy.endDate;
  const prevTo =
    prev && prev.endDate
      ? today <= prev.endDate
        ? today
        : prev.endDate
      : prev?.endDate;
  return {
    preset: "yearly",
    from: fy.startDate,
    to,
    previousFrom: prev?.startDate,
    previousTo: prevTo,
    label: formatYearlyLabel(fy),
    fyId: fy.id,
    fyName: fy.name,
  };
}

/** Trend bucket key for charts in the report. */
export function reportTrendGranularity(
  preset: ReportPeriodPreset,
  windowDays?: number
): "day" | "week" | "month" {
  if (preset === "daily") return "day";
  if (preset === "monthly") {
    const days = windowDays ?? 31;
    return days <= 35 ? "day" : "week";
  }
  return "month";
}

export function bucketKeyForDate(iso: string, granularity: "day" | "week" | "month"): string {
  if (granularity === "day") return iso;
  if (granularity === "month") return iso.slice(0, 7);
  const d = new Date(`${iso}T00:00:00Z`);
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

export function priorPeriodDays(from: string, to: string) {
  const start = new Date(`${from}T00:00:00`).getTime();
  const end = new Date(`${to}T00:00:00`).getTime();
  return Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1);
}

export function shiftIsoWindow(from: string, to: string, deltaDays: number) {
  return {
    from: addDaysIso(from, deltaDays),
    to: addDaysIso(to, deltaDays),
  };
}
