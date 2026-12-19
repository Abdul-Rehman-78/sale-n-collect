"use client";

import { PeriodPillToggle } from "@/components/period-pill-toggle";
import { todayIso } from "@/lib/format";
import type { FinancePeriodKind } from "@/lib/insights/finance/types";
import { PERIOD_OPTIONS, buildPeriodPatch } from "./finance-insights-filter-bar";
import { useFinanceFilters } from "./use-finance-filters";

/** Insights period pill rendered in the app header (desktop), beside the breadcrumb. */
export function InsightsPeriodHeaderToggle({ className }: { className?: string }) {
  const { filters, setFilters } = useFinanceFilters();

  return (
    <PeriodPillToggle<FinancePeriodKind>
      options={PERIOD_OPTIONS}
      value={filters.period}
      onChange={(period) => setFilters(buildPeriodPatch(period, filters, todayIso()))}
      ariaLabel="Insights period"
      className={className}
    />
  );
}
