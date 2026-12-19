"use client";

import { useI18n } from "@/components/language-provider";
import {
  AlertTriangle,
  Banknote,
  FilePlus2,
  FileSpreadsheet,
  Package,
  ShieldCheck,
  ShoppingCart,
} from "lucide-react";
import { AppLink } from "@/components/loading/app-link";
import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import type { OperationsInsightData } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";
import { INNER_CHIP, INNER_PANEL, useFitCount, type WidgetRenderContext } from "./widget-primitives";

export function OpsActionQueueWidget({
  data,
  capabilities,
  ctx,
}: {
  data: OperationsInsightData;
  capabilities: InsightsHubCapabilities;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const { inventory, approvals, imports } = data;
  const stockAlerts = inventory.outOfStockCount + inventory.lowStockCount;
  const importReviews =
    imports.salesNeedsReview + imports.salesFailed + imports.purchaseNeedsReview + imports.purchaseFailed;
  const compact = ctx.rows <= 2;

  const quickActions = [
    capabilities.canViewSales
      ? { label: t("dashboard.w.newInvoice"), href: "/docs/sale_invoice/new", icon: FilePlus2 }
      : null,
    capabilities.canViewCollections
      ? { label: t("dashboard.w.receivables"), href: "/collections/receivables?open=1", icon: Banknote }
      : null,
    capabilities.canViewPurchases
      ? { label: t("dashboard.w.newPo"), href: "/docs/purchase_order/new", icon: ShoppingCart }
      : null,
  ].filter(Boolean) as Array<{ label: string; href: string; icon: typeof FilePlus2 }>;

  const hasStockPreview = inventory.alerts.length > 0;
  const rawPreviewCount = hasStockPreview ? inventory.alerts.length : imports.recentPending.length;
  const showMiddlePreview = !compact && rawPreviewCount > 0;

  const {
    containerRef: previewRef,
    visibleCount: previewLimit,
    slotHeight: previewSlotHeight,
  } = useFitCount({
    totalCount: showMiddlePreview ? rawPreviewCount : 0,
    minRowHeight: 28,
    gap: 6,
    fallbackCount: ctx.rows >= 4 ? 3 : 1,
    minCount: 1,
  });
  const previewRoomy = previewSlotHeight >= 38;

  const previewStock = hasStockPreview ? inventory.alerts.slice(0, previewLimit) : [];
  const previewImports = !hasStockPreview ? imports.recentPending.slice(0, previewLimit) : [];

  if (ctx.isMobile) {
    const mobileStock = hasStockPreview ? inventory.alerts.slice(0, 3) : [];
    const mobileImports = !hasStockPreview ? imports.recentPending.slice(0, 3) : [];
    const mobileHasPreview = mobileStock.length > 0 || mobileImports.length > 0;
    const enabledCount =
      (inventory.enabled ? 1 : 0) +
      (approvals.enabled ? 1 : 0) +
      (imports.salesEnabled || imports.purchasesEnabled ? 1 : 0);

    return (
      <div className="flex flex-col gap-2.5">
        {enabledCount > 0 ? (
          <div
            className={cn(
              "grid gap-2",
              enabledCount === 1 ? "grid-cols-1" : enabledCount === 2 ? "grid-cols-2" : "grid-cols-3"
            )}
          >
            {inventory.enabled ? (
              <AppLink
                href="/add-inventory"
                className={cn(
                  INNER_PANEL,
                  "flex flex-col justify-between px-3 py-2.5 transition-[background-color,transform] active:scale-[0.97]",
                  stockAlerts > 0 ? "bg-[var(--color-warning-tint)]/80" : "bg-[var(--color-field)]"
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <Package className="size-3.5 text-muted-foreground" aria-hidden />
                  {stockAlerts > 0 ? (
                    <AlertTriangle className="size-3 text-[var(--color-warning-ink)]" aria-hidden />
                  ) : null}
                </div>
                <p className="mt-1.5 text-base font-bold leading-tight tabular-nums text-[var(--color-ink)]">
                  {stockAlerts}
                </p>
                <span className="block truncate text-[11px] text-muted-foreground">{t("dashboard.w.stock")}</span>
              </AppLink>
            ) : null}

            {approvals.enabled ? (
              <AppLink
                href="/approvals/fiscalize"
                className={cn(
                  INNER_PANEL,
                  "flex flex-col justify-between px-3 py-2.5 transition-[background-color,transform] active:scale-[0.97]",
                  approvals.waitingOnYou > 0 ? "bg-[var(--color-warning-tint)]/80" : "bg-[var(--color-field)]"
                )}
              >
                <ShieldCheck className="size-3.5 text-muted-foreground" aria-hidden />
                <p className="mt-1.5 text-base font-bold leading-tight tabular-nums text-[var(--color-ink)]">
                  {approvals.waitingOnYou}
                </p>
                <span className="block truncate text-[11px] text-muted-foreground">{t("dashboard.w.approvals")}</span>
              </AppLink>
            ) : null}

            {imports.salesEnabled || imports.purchasesEnabled ? (
              <AppLink
                href={imports.salesEnabled ? "/sales/import" : "/purchases/import"}
                className={cn(
                  INNER_PANEL,
                  "flex flex-col justify-between px-3 py-2.5 transition-[background-color,transform] active:scale-[0.97]",
                  importReviews > 0 ? "bg-[var(--color-warning-tint)]/75" : "bg-[var(--color-field)]"
                )}
              >
                <FileSpreadsheet className="size-3.5 text-muted-foreground" aria-hidden />
                <p className="mt-1.5 text-base font-bold leading-tight tabular-nums text-[var(--color-ink)]">
                  {importReviews}
                </p>
                <span className="block truncate text-[11px] text-muted-foreground">{t("dashboard.w.imports")}</span>
              </AppLink>
            ) : null}
          </div>
        ) : null}

        {mobileHasPreview ? (
          <div className={cn(INNER_PANEL, "border border-[var(--color-border-subtle)] p-2")}>
            <ul className="flex flex-col gap-1.5">
              {mobileStock.length > 0
                ? mobileStock.map((item) => (
                    <li
                      key={item.id}
                      className={cn(
                        INNER_CHIP,
                        "flex min-h-[38px] items-center justify-between gap-2 bg-[var(--color-field)]/55 px-2.5 py-2 text-xs"
                      )}
                    >
                      <span className="truncate font-medium text-foreground">{item.name}</span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums",
                          item.qty <= 0
                            ? "bg-destructive/12 text-destructive"
                            : "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)]"
                        )}
                      >
                        {item.qty <= 0 ? t("dashboard.w.out") : t("dashboard.w.left", { count: item.qty })}
                      </span>
                    </li>
                  ))
                : mobileImports.map((imp) => (
                    <li key={imp.id}>
                      <AppLink
                        href={imp.href}
                        className={cn(
                          INNER_CHIP,
                          "flex min-h-[38px] items-center justify-between gap-2 bg-[var(--color-field)]/55 px-2.5 py-2 text-xs"
                        )}
                      >
                        <span className="truncate font-medium text-foreground">{imp.fileName}</span>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
                            imp.status === "failed"
                              ? "bg-destructive/12 text-destructive"
                              : "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)]"
                          )}
                        >
                          {imp.status === "failed" ? t("dashboard.w.failed") : t("dashboard.w.review")}
                        </span>
                      </AppLink>
                    </li>
                  ))}
            </ul>
          </div>
        ) : null}

        {quickActions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {quickActions.map((act) => {
              const Icon = act.icon;
              return (
                <AppLink
                  key={act.href}
                  href={act.href}
                  className={cn(
                    INNER_CHIP,
                    "inline-flex min-h-[40px] flex-1 basis-[calc(50%-0.25rem)] items-center justify-center gap-1.5 whitespace-nowrap border border-[var(--color-border-subtle)] bg-[var(--color-field)] px-3 text-xs font-semibold text-foreground transition-[background-color,transform] active:scale-[0.96]"
                  )}
                >
                  <Icon className="size-3.5 shrink-0 text-[var(--color-forest)] dark:text-[var(--color-lime)]" aria-hidden />
                  <span>{act.label}</span>
                </AppLink>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-2 overflow-hidden">
      {/* Live Queue Counters — horizontal compact chips at h=2 so buttons never clip */}
      <div className="grid shrink-0 grid-cols-3 gap-2">
        {inventory.enabled ? (
          <AppLink
            href="/add-inventory"
            className={cn(
              compact ? INNER_CHIP : INNER_PANEL,
              "transition-[background-color,transform] active:scale-[0.97]",
              compact ? "flex items-center justify-between gap-1.5 px-2.5 py-2" : "px-3 py-2.5",
              stockAlerts > 0 ? "bg-[var(--color-warning-tint)]/80" : "bg-[var(--color-field)] hover:bg-muted"
            )}
          >
            {compact ? (
              <>
                <span className="truncate text-[11px] font-medium text-muted-foreground">{t("dashboard.w.stock")}</span>
                <span className="shrink-0 text-sm font-bold tabular-nums text-[var(--color-ink)]">
                  {stockAlerts}
                </span>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-1">
                  <Package className="size-3.5 text-muted-foreground" aria-hidden />
                  {stockAlerts > 0 ? (
                    <AlertTriangle className="size-3 text-[var(--color-warning-ink)]" aria-hidden />
                  ) : null}
                </div>
                <p className="mt-1 text-base font-bold leading-tight tabular-nums text-[var(--color-ink)]">
                  {stockAlerts}
                </p>
                <span className="block truncate text-[10.5px] text-muted-foreground">{t("dashboard.w.stock")}</span>
              </>
            )}
          </AppLink>
        ) : null}

        {approvals.enabled ? (
          <AppLink
            href="/approvals/fiscalize"
            className={cn(
              compact ? INNER_CHIP : INNER_PANEL,
              "transition-[background-color,transform] active:scale-[0.97]",
              compact ? "flex items-center justify-between gap-1.5 px-2.5 py-2" : "px-3 py-2.5",
              approvals.waitingOnYou > 0
                ? "bg-[var(--color-warning-tint)]/80"
                : "bg-[var(--color-field)] hover:bg-muted"
            )}
          >
            {compact ? (
              <>
                <span className="truncate text-[11px] font-medium text-muted-foreground">{t("dashboard.w.approvals")}</span>
                <span className="shrink-0 text-sm font-bold tabular-nums text-[var(--color-ink)]">
                  {approvals.waitingOnYou}
                </span>
              </>
            ) : (
              <>
                <ShieldCheck className="size-3.5 text-muted-foreground" aria-hidden />
                <p className="mt-1 text-base font-bold leading-tight tabular-nums text-[var(--color-ink)]">
                  {approvals.waitingOnYou}
                </p>
                <span className="block truncate text-[10.5px] text-muted-foreground">{t("dashboard.w.approvals")}</span>
              </>
            )}
          </AppLink>
        ) : null}

        {imports.salesEnabled || imports.purchasesEnabled ? (
          <AppLink
            href={imports.salesEnabled ? "/sales/import" : "/purchases/import"}
            className={cn(
              compact ? INNER_CHIP : INNER_PANEL,
              "transition-[background-color,transform] active:scale-[0.97]",
              compact ? "flex items-center justify-between gap-1.5 px-2.5 py-2" : "px-3 py-2.5",
              importReviews > 0 ? "bg-[var(--color-warning-tint)]/75" : "bg-[var(--color-field)] hover:bg-muted"
            )}
          >
            {compact ? (
              <>
                <span className="truncate text-[11px] font-medium text-muted-foreground">{t("dashboard.w.imports")}</span>
                <span className="shrink-0 text-sm font-bold tabular-nums text-[var(--color-ink)]">
                  {importReviews}
                </span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="size-3.5 text-muted-foreground" aria-hidden />
                <p className="mt-1 text-base font-bold leading-tight tabular-nums text-[var(--color-ink)]">
                  {importReviews}
                </p>
                <span className="block truncate text-[10.5px] text-muted-foreground">{t("dashboard.w.imports")}</span>
              </>
            )}
          </AppLink>
        ) : null}
      </div>

      {/* Live preview strip; ResizeObserver fits whole rows */}
      {showMiddlePreview ? (
        <div
          ref={previewRef}
          className={cn(
            INNER_PANEL,
            "min-h-0 flex-1 overflow-hidden border border-[var(--color-border-subtle)] p-2"
          )}
        >
          <ul className="flex h-full flex-col gap-1.5">
            {previewStock.length > 0
              ? previewStock.map((item) => (
                  <li
                    key={item.id}
                    className={cn(
                      "flex min-h-0 flex-1 items-center justify-between gap-2",
                      previewRoomy
                        ? cn(INNER_CHIP, "bg-[var(--color-field)]/55 px-2.5 text-[12.5px]")
                        : "px-1 text-xs"
                    )}
                  >
                    <span className="truncate font-medium text-foreground">{item.name}</span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full font-semibold tabular-nums",
                        previewRoomy ? "px-2.5 py-0.5 text-[10.5px]" : "px-2 py-0.5 text-[10px]",
                        item.qty <= 0
                          ? "bg-destructive/12 text-destructive"
                          : "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)]"
                      )}
                    >
                      {item.qty <= 0 ? t("dashboard.w.out") : t("dashboard.w.left", { count: item.qty })}
                    </span>
                  </li>
                ))
              : previewImports.map((imp) => (
                  <li key={imp.id} className="min-h-0 min-w-0 flex-1">
                    <AppLink
                      href={imp.href}
                      className={cn(
                        "flex h-full items-center justify-between gap-2 transition-colors",
                        previewRoomy
                          ? cn(INNER_CHIP, "bg-[var(--color-field)]/55 px-2.5 text-[12.5px] hover:bg-[var(--color-field)]")
                          : "px-1 text-xs hover:underline"
                      )}
                    >
                      <span className="truncate font-medium text-foreground">{imp.fileName}</span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full font-semibold",
                          previewRoomy ? "px-2.5 py-0.5 text-[10.5px]" : "px-2 py-0.5 text-[10px]",
                          imp.status === "failed"
                            ? "bg-destructive/12 text-destructive"
                            : "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)]"
                        )}
                      >
                        {imp.status === "failed" ? t("dashboard.w.failed") : t("dashboard.w.review")}
                      </span>
                    </AppLink>
                  </li>
                ))}
          </ul>
        </div>
      ) : !compact ? (
        <div
          className={cn(
            INNER_PANEL,
            "flex min-h-0 flex-1 items-center justify-center bg-[var(--color-field)]/55 px-3 text-xs text-muted-foreground"
          )}
        >
          All stock, approvals, and imports are clear
        </div>
      ) : null}

      {/* Quick actions, filtered by permission */}
      {quickActions.length > 0 ? (
        <div className="flex shrink-0 items-center gap-1.5">
          {quickActions.map((act) => {
            const Icon = act.icon;
            return (
              <AppLink
                key={act.href}
                href={act.href}
                className={cn(
                  INNER_CHIP,
                  "inline-flex h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap border border-[var(--color-border-subtle)] bg-[var(--color-field)] px-2 text-[11.5px] font-semibold text-foreground transition-[background-color,transform] hover:bg-muted active:scale-[0.96]"
                )}
              >
                <Icon className="size-3.5 shrink-0 text-[var(--color-forest)] dark:text-[var(--color-lime)]" aria-hidden />
                <span className="truncate">{act.label}</span>
              </AppLink>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
