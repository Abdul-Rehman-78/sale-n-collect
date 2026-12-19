"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { HighlightedText } from "@/components/ui/command-palette/highlighted-text";
import { pkr } from "@/lib/format";
import type { InsightsWidgetSize, PurchasesInsightData } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

export function PurchasesWidget({
  data,
  size,
  searchQuery,
  onInspect,
}: {
  data: PurchasesInsightData;
  size: InsightsWidgetSize;
  searchQuery: string;
  onInspect: () => void;
}) {
  const maxPipeVal = Math.max(1, ...data.pipeline.map((p) => p.value));
  const paidVendors = data.topVendors.filter((v) => v.amount > 0);
  const maxVendorVal = Math.max(1, paidVendors[0]?.amount ?? 1);
  const vendors = paidVendors.slice(0, size === "compact" ? 3 : 5);
  const isWideSplit = size === "wide" && vendors.length > 0;

  return (
    <div className={cn("grid items-start gap-3.5", isWideSplit ? "grid-cols-1 @2xl:grid-cols-12" : "grid-cols-1")}>
      <div className={cn("flex flex-col gap-3", isWideSplit ? "@2xl:col-span-7" : "")}>
        <div className="grid grid-cols-1 gap-3 @xs:grid-cols-2">
          <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
            <span className="text-xs text-muted-foreground">Net PI spend</span>
            <div className="mt-1 flex flex-wrap items-baseline gap-2">
              <span className="text-xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
                {pkr(data.netSpend)}
              </span>
              {data.spendDeltaPct !== null ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                    data.spendDeltaPct <= 0
                      ? "bg-[var(--color-success-tint)] text-[#244A1B] dark:text-emerald-300"
                      : "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)]"
                  )}
                >
                  {data.spendDeltaPct >= 0 ? (
                    <ArrowUpRight className="size-3" aria-hidden />
                  ) : (
                    <ArrowDownRight className="size-3" aria-hidden />
                  )}
                  {data.spendDeltaPct >= 0 ? "+" : ""}
                  {data.spendDeltaPct}%
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {data.piCount} bills{data.openPoCount > 0 ? ` · ${data.openPoCount} open POs` : ""}
            </p>
          </div>

          <div
            className={cn(
              "rounded-2xl p-3.5",
              data.overdueCount > 0 ? "bg-[var(--color-warning-tint)]/60" : "bg-[var(--color-field)]"
            )}
          >
            <span className="text-xs text-muted-foreground">Posted payables</span>
            <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
              {pkr(data.payableAmount)}
            </p>
            {data.overdueCount > 0 ? (
              <p className="mt-1 text-[11px] font-medium text-[var(--color-warning-ink)] tabular-nums">
                {data.overdueCount} bills &gt;30d ({pkr(data.overdueAmount)})
              </p>
            ) : null}
          </div>
        </div>

        {/* PO -> GRN -> PI Pipeline */}
        <div className="rounded-2xl border border-[var(--color-border-subtle)] p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">Purchase pipeline</span>
            {data.openPoValue > 0 ? (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                Open POs {pkr(data.openPoValue)}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {data.pipeline.map((step) => {
              const pct = Math.max(step.value > 0 ? 8 : 0, Math.round((step.value / maxPipeVal) * 100));
              return (
                <div key={step.stage} className="flex flex-col gap-1 rounded-xl bg-[var(--color-field)] p-2.5">
                  <div className="flex items-baseline justify-between gap-1 text-xs">
                    <span className="font-semibold text-foreground">{step.label}</span>
                    <span className="text-[11px] tabular-nums text-muted-foreground">{step.count}</span>
                  </div>
                  <span className="truncate text-xs font-bold tabular-nums text-[var(--color-ink)]">
                    {pkr(step.value)}
                  </span>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-card">
                    <div className="h-full rounded-full bg-[#5B38C8]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Top Vendors */}
      {vendors.length > 0 ? (
        <div className={cn("rounded-2xl bg-[var(--color-field)] p-3.5", isWideSplit ? "@2xl:col-span-5" : "")}>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">Top suppliers</span>
            <button type="button" onClick={onInspect} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
              Supplier table →
            </button>
          </div>
          <ul className="flex flex-col gap-2">
            {vendors.map((v) => (
              <li key={v.id} className="flex flex-col gap-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-foreground">
                    <HighlightedText text={v.name} query={searchQuery} />
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-foreground">
                    {pkr(v.amount)} · {v.sharePct}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-card">
                  <div
                    className="h-full rounded-full bg-[var(--color-violet-deep)]"
                    style={{ width: `${Math.max(4, Math.round((v.amount / maxVendorVal) * 100))}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
