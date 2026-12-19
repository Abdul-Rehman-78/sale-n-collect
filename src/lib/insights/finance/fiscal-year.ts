import { todayIso } from "@/lib/format";
import type { FinancialYear } from "@/types/database";

/**
 * Pakistan financial year runs 1 July to 30 June. The "current" year is derived from today's date,
 * never from the stored `isCurrent` flag (which goes stale once the year rolls over).
 */
export const DERIVED_FY_ID_PREFIX = "derived-fy-";

export function fiscalYearStartYear(iso: string): number {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  return month >= 7 ? year : year - 1;
}

export function fiscalYearBounds(startYear: number) {
  return {
    name: `FY ${startYear}-${String(startYear + 1).slice(-2)}`,
    startDate: `${startYear}-07-01`,
    endDate: `${startYear + 1}-06-30`,
  };
}

export function isDerivedFiscalYearId(id: string | null | undefined) {
  return Boolean(id && id.startsWith(DERIVED_FY_ID_PREFIX));
}

function containsDate(year: Pick<FinancialYear, "startDate" | "endDate">, iso: string) {
  return year.startDate <= iso && iso <= year.endDate;
}

/**
 * Financial years offered on Insights: the saved rows plus, when missing, the July-start year
 * that contains today and the year before it. Derived rows get a `derived-fy-*` id so URLs stay stable;
 * they are not written to the database.
 */
export function buildInsightsFiscalYears(years: FinancialYear[], today = todayIso()): FinancialYear[] {
  const tenantId = years[0]?.tenantId ?? "";
  const byStart = new Map<string, FinancialYear>();
  for (const year of years) {
    if (!byStart.has(year.startDate)) byStart.set(year.startDate, year);
  }

  const currentStart = fiscalYearStartYear(today);
  const coveredByRow = years.some((year) => containsDate(year, today));
  const candidates = coveredByRow ? [currentStart - 1] : [currentStart, currentStart - 1];

  for (const startYear of candidates) {
    const bounds = fiscalYearBounds(startYear);
    if (byStart.has(bounds.startDate)) continue;
    byStart.set(bounds.startDate, {
      id: `${DERIVED_FY_ID_PREFIX}${startYear}`,
      tenantId,
      name: bounds.name,
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      isCurrent: startYear === currentStart,
    });
  }

  return [...byStart.values()].sort((a, b) => b.startDate.localeCompare(a.startDate));
}

/** Year that contains `today` (date-driven default). Falls back to the saved flag only when no date matches. */
export function fiscalYearForToday<T extends Pick<FinancialYear, "startDate" | "endDate" | "isCurrent">>(
  years: T[],
  today = todayIso()
): T | null {
  if (!years.length) return null;
  return years.find((year) => containsDate(year, today)) ?? years.find((year) => year.isCurrent) ?? years[0];
}
