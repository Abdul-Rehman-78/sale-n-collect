"use client";

import { AlertTriangle } from "lucide-react";
import { AppLink } from "@/components/loading/app-link";
import { HighlightedText } from "@/components/ui/command-palette/highlighted-text";
import type { InsightsWidgetSize, OperationsInsightData } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

export function OperationsWidget({
  data,
  size,
  searchQuery,
  onInspect,
}: {
  data: OperationsInsightData;
  size: InsightsWidgetSize;
  searchQuery: string;
  onInspect: () => void;
}) {
  const { inventory, approvals, imports } = data;
  const salesPending = imports.salesNeedsReview + imports.salesFailed;
  const purchasePending = imports.purchaseNeedsReview + imports.purchaseFailed;
  const totalImportsPending = salesPending + purchasePending;
  const hasStockAlerts = inventory.enabled && inventory.alerts.length > 0;
  const hasPendingImports = imports.recentPending.length > 0;
  const isWideSplit = size === "wide" && (hasStockAlerts || hasPendingImports);

  const stockMetaParts = [
    inventory.outOfStockCount > 0 ? `${inventory.outOfStockCount} out` : null,
    inventory.lowStockCount > 0 ? `${inventory.lowStockCount} low` : null,
    inventory.missingHsCount > 0 ? `${inventory.missingHsCount} missing HS` : null,
  ].filter(Boolean);

  return (
    <div className={cn("grid items-start gap-3", isWideSplit ? "grid-cols-1 @2xl:grid-cols-12" : "grid-cols-1")}>
      {/* Summary Zone */}
      <div className={cn("flex flex-col gap-2.5", isWideSplit ? "@2xl:col-span-5" : "")}>
        <div className={cn("grid gap-2", isWideSplit ? "grid-cols-1 @xs:grid-cols-3 @2xl:grid-cols-1" : "grid-cols-1 @sm:grid-cols-3")}>
          {inventory.enabled ? (
            <div className="rounded-2xl bg-[var(--color-field)] p-3">
              <span className="text-xs text-muted-foreground">Catalog stock</span>
              <p className="mt-1 text-lg font-bold tabular-nums text-[var(--color-ink)]">
                {inventory.outOfStockCount + inventory.lowStockCount} alerts
              </p>
              {stockMetaParts.length > 0 ? (
                <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                  {stockMetaParts.join(" · ")}
                </p>
              ) : null}
            </div>
          ) : null}

          {approvals.enabled ? (
            <AppLink
              href="/approvals/fiscalize"
              className={cn(
                "rounded-2xl p-3 transition-opacity hover:opacity-90",
                approvals.waitingOnYou > 0 ? "bg-[var(--color-warning-tint)]/75" : "bg-[var(--color-field)]"
              )}
            >
              <span className="text-xs text-muted-foreground">FBR approvals</span>
              <p className="mt-1 text-lg font-bold tabular-nums text-[var(--color-ink)]">
                {approvals.waitingOnYou} waiting
              </p>
              {approvals.yourRequestsOpen > 0 || approvals.approved30 > 0 ? (
                <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                  {[
                    approvals.yourRequestsOpen > 0 ? `${approvals.yourRequestsOpen} open` : null,
                    approvals.approved30 > 0 ? `${approvals.approved30} approved` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}
            </AppLink>
          ) : null}

          {imports.salesEnabled || imports.purchasesEnabled ? (
            <div
              className={cn(
                "rounded-2xl p-3",
                totalImportsPending > 0 ? "bg-amber-500/[0.08]" : "bg-[var(--color-field)]"
              )}
            >
              <span className="text-xs text-muted-foreground">Document imports</span>
              <p className="mt-1 text-lg font-bold tabular-nums text-[var(--color-ink)]">
                {totalImportsPending} to review
              </p>
              {salesPending > 0 || purchasePending > 0 ? (
                <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                  {[
                    imports.salesEnabled && salesPending > 0 ? `${salesPending} sale` : null,
                    imports.purchasesEnabled && purchasePending > 0 ? `${purchasePending} purchase` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* Queues Zone */}
      {hasStockAlerts || hasPendingImports ? (
        <div className={cn("flex flex-col gap-2.5", isWideSplit ? "@2xl:col-span-7" : "")}>
          {hasStockAlerts ? (
            <div className="rounded-2xl border border-[var(--color-border-subtle)] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <AlertTriangle className="size-3.5 text-[var(--color-warning-ink)]" aria-hidden />
                  Low & out-of-stock SKUs
                </span>
                <button type="button" onClick={onInspect} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
                  Inspect all →
                </button>
              </div>
              <ul className="flex flex-col gap-1.5">
                {inventory.alerts.slice(0, size === "compact" ? 3 : 5).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate font-medium text-foreground">
                      <HighlightedText text={item.name} query={searchQuery} />
                      {item.sku ? (
                        <span className="ms-1.5 text-[11px] text-muted-foreground">
                          (<HighlightedText text={item.sku} query={searchQuery} />)
                        </span>
                      ) : null}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                        item.qty <= 0 ? "bg-destructive/12 text-destructive" : "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)]"
                      )}
                    >
                      {item.qty <= 0 ? "Out" : `${item.qty} left`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {hasPendingImports ? (
            <div className="rounded-2xl bg-[var(--color-field)] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">Pending import batches</span>
                <button type="button" onClick={onInspect} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
                  All imports →
                </button>
              </div>
              <ul className="flex flex-col gap-1.5">
                {imports.recentPending.slice(0, size === "compact" ? 2 : 4).map((imp) => (
                  <li key={imp.id} className="flex items-center justify-between gap-2 text-xs">
                    <AppLink href={imp.href} className="min-w-0 truncate font-medium text-foreground hover:underline">
                      <HighlightedText text={imp.fileName} query={searchQuery} />
                    </AppLink>
                    <span className="shrink-0 rounded-full bg-card px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                      {imp.status === "failed" ? "Failed" : "Needs review"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
