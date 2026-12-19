"use client";

import type { InsightsPermissionSnapshot } from "@/lib/analytics/insights-permissions";
import type { FinanceTrendType } from "@/lib/insights/finance/types";
import { cn } from "@/lib/utils";

type Props = {
  trendType: FinanceTrendType;
  perms: InsightsPermissionSnapshot;
  onChange: (trend: FinanceTrendType) => void;
};

export function FinanceInsightsModuleTabs({ trendType, perms, onChange }: Props) {
  const showSales = perms.canViewSales;
  const showPurchases = perms.canViewPurchases;
  if (!showSales && !showPurchases) return null;
  if (showSales && !showPurchases) return null;
  if (!showSales && showPurchases) return null;

  return (
    <div
      className="inline-flex w-full max-w-sm rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-1 shadow-none max-md:max-w-none"
      role="tablist"
      aria-label="Insights modules"
    >
      {showSales ? (
        <button
          type="button"
          role="tab"
          aria-selected={trendType === "sales"}
          className={cn(
            "flex-1 rounded-[calc(var(--radius-card)-4px)] px-3 py-2.5 text-sm font-medium transition-[color,background-color] max-md:min-h-11",
            trendType === "sales"
              ? "bg-[var(--color-violet-soft)] text-[var(--color-ink)]"
              : "text-[var(--color-ink-3)] hover:text-[var(--color-ink)]"
          )}
          onClick={() => onChange("sales")}
        >
          Sales &amp; FBR
        </button>
      ) : null}
      {showPurchases ? (
        <button
          type="button"
          role="tab"
          aria-selected={trendType === "purchases"}
          className={cn(
            "flex-1 rounded-[calc(var(--radius-card)-4px)] px-3 py-2.5 text-sm font-medium transition-[color,background-color] max-md:min-h-11",
            trendType === "purchases"
              ? "bg-[var(--color-violet-soft)] text-[var(--color-ink)]"
              : "text-[var(--color-ink-3)] hover:text-[var(--color-ink)]"
          )}
          onClick={() => onChange("purchases")}
        >
          Purchases
        </button>
      ) : null}
    </div>
  );
}
