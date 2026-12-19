import { addDaysIso, todayIso } from "@/lib/format";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";

function parseDate(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function monthKey(iso: string) {
  return iso.slice(0, 7);
}

function startOfWeek(iso: string) {
  const d = parseDate(iso);
  if (!d) return iso;
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function previousMonthBounds(today: string) {
  const monthStart = `${today.slice(0, 7)}-01`;
  const prevMonthDate = new Date(`${today}T00:00:00`);
  prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);
  const prevMonthStart = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, "0")}-01`;
  return { monthStart, prevMonthStart, prevMonthEnd: addDaysIso(monthStart, -1) };
}

export type PeriodWindow = {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
};

export function periodWindow(period: DashboardPeriod, today = todayIso()): PeriodWindow {
  const yesterday = addDaysIso(today, -1);
  const weekStart = startOfWeek(today);
  const weekEnd = addDaysIso(weekStart, 6);
  const prevWeekStart = addDaysIso(weekStart, -7);
  const prevWeekEnd = addDaysIso(weekStart, -1);
  const { monthStart, prevMonthStart, prevMonthEnd } = previousMonthBounds(today);

  if (period === "daily") {
    return { from: today, to: today, previousFrom: yesterday, previousTo: yesterday };
  }
  if (period === "weekly") {
    return { from: weekStart, to: weekEnd, previousFrom: prevWeekStart, previousTo: prevWeekEnd };
  }
  return { from: monthStart, to: today, previousFrom: prevMonthStart, previousTo: prevMonthEnd };
}

export function inDateRange(date: string, from: string, to: string) {
  return date >= from && date <= to;
}

export function docsInWindow<T extends { date: string }>(docs: T[], from: string, to: string) {
  return docs.filter((d) => inDateRange(d.date, from, to));
}

/** Chart / loader lookback: prior calendar year Jan 1 through today. */
export function insightsLookbackSince(today = todayIso()) {
  const year = Number(today.slice(0, 4)) - 1;
  return `${year}-01-01`;
}

export function monthKeyFromIso(iso: string) {
  return monthKey(iso);
}
