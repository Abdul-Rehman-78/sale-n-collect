import { todayIso } from "@/lib/format";
import type { FinancialYear } from "@/types/database";
import type { FinanceFilters, FinancePeriodKind } from "./types";

export type DateWindow = { from: string; to: string };

function monthStart(ym: string) {
  return `${ym}-01`;
}

function monthEnd(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0));
  return last.toISOString().slice(0, 10);
}

function quarterMonthsInFy(fy: FinancialYear, quarterIndex: 0 | 1 | 2 | 3): DateWindow {
  const start = new Date(`${fy.startDate}T00:00:00Z`);
  const from = new Date(start);
  from.setUTCMonth(from.getUTCMonth() + quarterIndex * 3);
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 3);
  to.setUTCDate(to.getUTCDate() - 1);
  const toIso = to.toISOString().slice(0, 10);
  const cap = todayIso();
  return {
    from: from.toISOString().slice(0, 10),
    to: toIso > cap ? cap : toIso,
  };
}

/**
 * Selected FY, or the year that contains today (July start). The stored `isCurrent` flag is only a
 * last-resort fallback because it goes stale when a new financial year begins.
 */
export function resolveFy(
  years: FinancialYear[],
  fyId: string | null,
  anchor = todayIso()
): FinancialYear | null {
  if (!years.length) return null;
  if (fyId) {
    const found = years.find((y) => y.id === fyId);
    if (found) return found;
  }
  const containing = years.find((y) => y.startDate <= anchor && anchor <= y.endDate);
  if (containing) return containing;
  const current = years.find((y) => y.isCurrent);
  if (current) return current;
  const startedBefore = [...years]
    .filter((y) => y.startDate <= anchor)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  return startedBefore[0] ?? years[0];
}

/** Rolling calendar months for charts (matches home / legacy Insights). */
export function rollingChartMonthKeys(anchor = todayIso(), count = 12): string[] {
  const endYm = anchor.slice(0, 7);
  const d = new Date(`${endYm}-01T00:00:00Z`);
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const m = new Date(d);
    m.setUTCMonth(m.getUTCMonth() - i);
    keys.push(m.toISOString().slice(0, 7));
  }
  return keys;
}

export function resolveFinanceWindow(
  fy: FinancialYear | null,
  filters: Pick<FinanceFilters, "period" | "month" | "from" | "to">
): DateWindow {
  const today = todayIso();
  if (filters.period === "custom" && filters.from && filters.to) {
    return { from: filters.from, to: filters.to > today ? today : filters.to };
  }

  const fyStart = fy?.startDate ?? `${today.slice(0, 4)}-01-01`;
  const fyEnd = fy?.endDate ?? today;

  if (filters.period === "month") {
    const ym = filters.month ?? today.slice(0, 7);
    return { from: monthStart(ym), to: monthEnd(ym) > today ? today : monthEnd(ym) };
  }

  if (filters.period === "quarter" && fy) {
    const monthInFy = monthsBetween(fy.startDate, today);
    const q = Math.min(3, Math.floor(monthInFy / 3)) as 0 | 1 | 2 | 3;
    return quarterMonthsInFy(fy, q);
  }

  if (filters.period === "ytd") {
    return { from: fyStart, to: today > fyEnd ? fyEnd : today };
  }

  return { from: fyStart, to: today > fyEnd ? fyEnd : today };
}

function monthsBetween(from: string, to: string) {
  const a = new Date(`${from}T00:00:00Z`);
  const b = new Date(`${to}T00:00:00Z`);
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
}

/** Twelve month keys (YYYY-MM) within fiscal year, padded with zeros if needed. */
export function fiscalYearMonthKeys(fy: FinancialYear | null, anchor = todayIso()): string[] {
  if (!fy) {
    const end = anchor.slice(0, 7);
    const keys: string[] = [];
    const d = new Date(`${end}-01T00:00:00Z`);
    for (let i = 11; i >= 0; i--) {
      const m = new Date(d);
      m.setUTCMonth(m.getUTCMonth() - i);
      keys.push(m.toISOString().slice(0, 7));
    }
    return keys;
  }

  const keys: string[] = [];
  let cursor = fy.startDate.slice(0, 7);
  const endYm = fy.endDate.slice(0, 7);
  while (keys.length < 12) {
    keys.push(cursor);
    const [y, mo] = cursor.split("-").map(Number);
    const next = new Date(Date.UTC(y, mo - 1, 1));
    next.setUTCMonth(next.getUTCMonth() + 1);
    cursor = next.toISOString().slice(0, 7);
    if (cursor > endYm && keys.length >= 12) break;
    if (keys.length >= 12) break;
  }
  while (keys.length < 12) {
    const last = keys[keys.length - 1];
    const [y, mo] = last.split("-").map(Number);
    const next = new Date(Date.UTC(y, mo - 1, 1));
    next.setUTCMonth(next.getUTCMonth() + 1);
    keys.push(next.toISOString().slice(0, 7));
  }
  return keys.slice(0, 12);
}

export function priorWindow(window: DateWindow, mode: "prior_period" | "prior_year"): DateWindow {
  if (mode === "prior_year") {
    const shift = (iso: string) => {
      const d = new Date(`${iso}T00:00:00Z`);
      d.setUTCFullYear(d.getUTCFullYear() - 1);
      return d.toISOString().slice(0, 10);
    };
    return { from: shift(window.from), to: shift(window.to) };
  }
  const days =
    Math.round(
      (new Date(`${window.to}T00:00:00Z`).getTime() - new Date(`${window.from}T00:00:00Z`).getTime()) /
        (86400000)
    ) + 1;
  const to = new Date(`${window.from}T00:00:00Z`);
  to.setUTCDate(to.getUTCDate() - 1);
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - (days - 1));
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}
