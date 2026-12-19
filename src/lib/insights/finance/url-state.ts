import { todayIso } from "@/lib/format";
import type { FinanceCompareMode, FinanceDetailTab, FinanceFilters, FinancePeriodKind, FinanceTrendType } from "./types";

const DEFAULT_PURCHASE_TAB: FinanceDetailTab = "pos";

export function parseFinanceSearchParams(
  raw: Record<string, string | string[] | undefined>
): FinanceFilters {
  const one = (key: string) => {
    const v = raw[key];
    return typeof v === "string" ? v : undefined;
  };

  const today = todayIso();
  const period = (one("period") as FinancePeriodKind) || "month";
  const compare = (one("compare") as FinanceCompareMode) || "prior_period";
  const trendType: FinanceTrendType = one("trend") === "purchases" ? "purchases" : "sales";
  const periodKind = ["month", "quarter", "ytd", "custom"].includes(period) ? period : "month";
  const detailTabRaw = one("tab") as FinanceDetailTab | undefined;
  const detailTab: FinanceDetailTab =
    detailTabRaw && ["pos", "invoices", "payments"].includes(detailTabRaw)
      ? detailTabRaw
      : trendType === "sales"
        ? "invoices"
        : DEFAULT_PURCHASE_TAB;

  return {
    vendorId: one("vendor") || null,
    fyId: one("fy") || null,
    period: periodKind,
    month: one("month") || (periodKind === "month" ? today.slice(0, 7) : null),
    from: one("from") || null,
    to: one("to") || null,
    compare: compare === "prior_year" ? "prior_year" : "prior_period",
    trendType: trendType === "sales" ? "sales" : "purchases",
    selectedMonth: one("selMonth") || null,
    agingBucket: one("aging") || null,
    detailTab,
  };
}

export function financeFiltersToSearchParams(filters: FinanceFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (filters.vendorId) p.set("vendor", filters.vendorId);
  if (filters.fyId) p.set("fy", filters.fyId);
  if (filters.period !== "month") p.set("period", filters.period);
  const todayMonth = todayIso().slice(0, 7);
  if (filters.month && filters.month !== todayMonth) p.set("month", filters.month);
  if (filters.from) p.set("from", filters.from);
  if (filters.to) p.set("to", filters.to);
  if (filters.compare !== "prior_period") p.set("compare", filters.compare);
  if (filters.trendType !== "sales") p.set("trend", filters.trendType);
  if (filters.selectedMonth) p.set("selMonth", filters.selectedMonth);
  if (filters.agingBucket) p.set("aging", filters.agingBucket);
  const defaultTab = filters.trendType === "sales" ? "invoices" : DEFAULT_PURCHASE_TAB;
  if (filters.detailTab !== defaultTab) p.set("tab", filters.detailTab);
  return p;
}

export function financeFiltersQueryString(filters: FinanceFilters): string {
  const p = financeFiltersToSearchParams(filters);
  const s = p.toString();
  return s ? `?${s}` : "";
}
