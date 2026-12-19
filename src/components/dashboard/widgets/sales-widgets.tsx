"use client";

import { useId, useMemo } from "react";
import { AlertCircle, ArrowDownLeft, ArrowUpRight, CheckCircle2, ShieldAlert } from "lucide-react";
import { Bar, CartesianGrid, XAxis, YAxis } from "recharts";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { DashboardSalesChartSkeleton } from "@/components/dashboard-skeleton";
import { useI18n } from "@/components/language-provider";
import { AppLink } from "@/components/loading/app-link";
import { KpiSparkline } from "@/components/ui/area-chart-kpi-card";
import {
  ChartBarChart,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { DashboardSalesSliceData } from "@/lib/dashboard/types";
import { pkr } from "@/lib/format";
import { localizeMonthShortLabel } from "@/lib/i18n/calendar";
import { cn } from "@/lib/utils";
import {
  compactPkr,
  DeltaPill,
  INNER_CHIP,
  INNER_PANEL,
  LIST_ROW_SCALE,
  mobileKpiPkr,
  RadialRing,
  useFitCount,
  usePeriodCompareHint,
  WidgetEmptyState,
  type WidgetRenderContext,
} from "./widget-primitives";

const SALES_BAR_GRADIENTS = [
  {
    top: "color-mix(in oklab, var(--color-lime) 92%, var(--card))",
    mid: "color-mix(in oklab, var(--color-chart-sales) 22%, var(--color-lime))",
    bottom: "color-mix(in oklab, var(--color-chart-sales) 42%, var(--color-lime))",
  },
  {
    top: "color-mix(in oklab, var(--color-lime) 76%, var(--color-chart-sales))",
    mid: "color-mix(in oklab, var(--color-chart-sales) 48%, var(--color-lime))",
    bottom: "color-mix(in oklab, var(--color-chart-sales) 68%, var(--color-lime))",
  },
  {
    top: "color-mix(in oklab, var(--color-lime) 56%, var(--color-chart-sales))",
    mid: "color-mix(in oklab, var(--color-chart-sales) 74%, var(--color-lime))",
    bottom: "color-mix(in oklab, var(--color-chart-sales) 88%, var(--color-lime))",
  },
  {
    top: "color-mix(in oklab, var(--color-lime) 38%, var(--color-chart-sales))",
    mid: "color-mix(in oklab, var(--color-chart-sales) 86%, var(--color-lime))",
    bottom: "var(--color-chart-sales)",
  },
] as const;

function salesBarTier(value: number, min: number, max: number) {
  if (max <= 0 || value <= 0) return 0;
  const ratio = max === min ? 1 : (value - min) / (max - min);
  if (ratio < 0.28) return 1;
  if (ratio < 0.58) return 2;
  return 3;
}

export function SalesRevenueKpiWidget({
  data,
  ctx,
}: {
  data: DashboardSalesSliceData;
  ctx: WidgetRenderContext;
}) {
  const hint = usePeriodCompareHint(ctx.period);
  const { t } = useI18n();
  const salesKpi = data.periodData.kpis.find((k) => k.id === "sales");
  const isWide = !ctx.isMobile && ctx.cols >= 6;
  const isMedium = !ctx.isMobile && ctx.cols >= 4 && !isWide;

  if (ctx.isMobile) {
    const is2Up = ctx.tier === "compact";
    return (
      <div className={cn("flex flex-col justify-between gap-2", is2Up && "h-full")}>
        <div className="min-w-0">
          <p
            className={cn(
              "font-semibold leading-tight tracking-[-0.03em] tabular-nums text-[var(--color-ink)]",
              is2Up ? "text-[18px]" : "text-[22px]"
            )}
          >
            {is2Up ? mobileKpiPkr(data.insight.grossSales) : (salesKpi?.value ?? pkr(data.insight.grossSales))}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <DeltaPill delta={salesKpi?.delta ?? data.insight.salesDeltaPct} />
            <span className="truncate text-[11px] text-[var(--color-ink-2)]">{hint}</span>
            {!is2Up ? (
              <span className="ms-auto rounded-full bg-black/[0.07] px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-[var(--color-ink)]">
                {data.insight.invoiceCount} inv · {compactPkr(data.insight.avgInvoice)}
              </span>
            ) : null}
          </div>
        </div>

        {ctx.chartsReady && salesKpi?.series?.length ? (
          <div className="w-full pt-0.5">
            <KpiSparkline
              data={salesKpi.series}
              color="var(--color-forest)"
              gradientId={is2Up ? "dashWidgetSalesRevMob" : "dashWidgetSalesRevMobFull"}
              formatTooltip={(v) => pkr(v)}
              height={is2Up ? 28 : 36}
              isAnimationActive={!ctx.reducedMotion}
            />
          </div>
        ) : null}
      </div>
    );
  }

  if (isWide) {
    return (
      <div className="flex h-full min-h-0 items-stretch gap-4 overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
          <p className="truncate text-[clamp(1.55rem,7cqi,2.15rem)] font-semibold leading-none tracking-[-0.035em] tabular-nums text-[var(--color-ink)]">
            {salesKpi?.value ?? pkr(data.insight.grossSales)}
          </p>
          <div className="flex items-center gap-1.5">
            <DeltaPill delta={salesKpi?.delta ?? data.insight.salesDeltaPct} />
            <span className="truncate text-[11.5px] text-[var(--color-ink-2)]">{hint}</span>
          </div>
        </div>

        <div className="flex w-[48%] shrink-0 flex-col justify-between gap-2 border-s border-black/10 ps-4">
          <div className="grid shrink-0 grid-cols-2 gap-2">
            <div className={cn(INNER_CHIP, "flex flex-col justify-center bg-black/[0.06] px-2.5 py-1.5")}>
              <span className="block truncate text-[10px] leading-tight text-[var(--color-ink-2)]">
                {t("dashboard.invoices")}
              </span>
              <span className="mt-0.5 block truncate text-xs font-semibold leading-tight tabular-nums text-[var(--color-ink)]">
                {data.insight.invoiceCount} posted
              </span>
            </div>
            <div className={cn(INNER_CHIP, "flex flex-col justify-center bg-black/[0.06] px-2.5 py-1.5")}>
              <span className="block truncate text-[10px] leading-tight text-[var(--color-ink-2)]">
                Avg ticket
              </span>
              <span className="mt-0.5 block truncate text-xs font-semibold leading-tight tabular-nums text-[var(--color-ink)]">
                {compactPkr(data.insight.avgInvoice)}
              </span>
            </div>
          </div>

          {ctx.chartsReady && salesKpi?.series?.length ? (
            <div className="min-h-0 flex-1 flex items-end">
              <div className="w-full">
                <KpiSparkline
                  data={salesKpi.series}
                  color="var(--color-forest)"
                  gradientId="dashWidgetSalesRevWide"
                  formatTooltip={(v) => pkr(v)}
                  height={38}
                  isAnimationActive={!ctx.reducedMotion}
                />
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-1.5">
      <div className="min-w-0">
        <p className="truncate text-[clamp(1.3rem,10cqi,1.85rem)] font-semibold leading-none tracking-[-0.035em] tabular-nums text-[var(--color-ink)]">
          {salesKpi?.value ?? pkr(data.insight.grossSales)}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <DeltaPill delta={salesKpi?.delta ?? data.insight.salesDeltaPct} />
          <span className="truncate text-[11px] text-[var(--color-ink-2)]">{hint}</span>
          {isMedium ? (
            <span className="ms-auto rounded-full bg-black/[0.07] px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-[var(--color-ink)]">
              {data.insight.invoiceCount} inv
            </span>
          ) : null}
        </div>
      </div>

      {ctx.chartsReady && salesKpi?.series?.length ? (
        <div className="mt-auto w-full pt-1">
          <KpiSparkline
            data={salesKpi.series}
            color="var(--color-forest)"
            gradientId="dashWidgetSalesRev"
            formatTooltip={(v) => pkr(v)}
            height={34}
            isAnimationActive={!ctx.reducedMotion}
          />
        </div>
      ) : null}
    </div>
  );
}

export function SalesInvoicesKpiWidget({
  data,
  ctx,
}: {
  data: DashboardSalesSliceData;
  ctx: WidgetRenderContext;
}) {
  const hint = usePeriodCompareHint(ctx.period);
  const { t } = useI18n();
  const invKpi = data.periodData.kpis.find((k) => k.id === "invoices");
  const isWide = !ctx.isMobile && ctx.cols >= 6;
  const isMedium = !ctx.isMobile && ctx.cols >= 4 && !isWide;

  if (ctx.isMobile) {
    const is2Up = ctx.tier === "compact";
    return (
      <div className={cn("flex flex-col justify-between gap-2", is2Up && "h-full")}>
        <div className="min-w-0">
          <div className="flex items-baseline justify-between gap-1.5">
            <p
              className={cn(
                "font-semibold leading-tight tracking-[-0.03em] tabular-nums text-[var(--color-ink)]",
                is2Up ? "text-[20px]" : "text-[22px]"
              )}
            >
              {invKpi?.value ?? String(data.insight.invoiceCount)}
            </p>
            <span className="truncate rounded-full bg-[var(--color-field)] px-2 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
              {is2Up
                ? t("dashboard.w.clientsCount", { count: data.customerCount })
                : t("dashboard.w.avgAmount", { amount: compactPkr(data.insight.avgInvoice) })}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <DeltaPill delta={invKpi?.delta ?? 0} />
            <span className="truncate text-[11px] text-muted-foreground">{hint}</span>
          </div>
        </div>

        {!is2Up ? (
          <div className="grid grid-cols-2 gap-2">
            <div className={cn(INNER_CHIP, "bg-[var(--color-field)] px-2.5 py-1.5")}>
              <span className="block text-[10px] text-muted-foreground">{t("dashboard.customers")}</span>
              <span className="mt-0.5 block text-xs font-semibold tabular-nums text-foreground">
                {data.customerCount} total
              </span>
            </div>
            <div className={cn(INNER_CHIP, "bg-[var(--color-field)] px-2.5 py-1.5")}>
              <span className="block text-[10px] text-muted-foreground">Avg invoice</span>
              <span className="mt-0.5 block truncate text-xs font-semibold tabular-nums text-foreground">
                {compactPkr(data.insight.avgInvoice)}
              </span>
            </div>
          </div>
        ) : null}

        {ctx.chartsReady && invKpi?.series?.length ? (
          <div className="w-full pt-0.5">
            <KpiSparkline
              data={invKpi.series}
              color="var(--color-violet-deep)"
              gradientId={is2Up ? "dashWidgetInvoicesMob" : "dashWidgetInvoicesMobFull"}
              height={is2Up ? 28 : 36}
              isAnimationActive={!ctx.reducedMotion}
            />
          </div>
        ) : null}
      </div>
    );
  }

  if (isWide) {
    return (
      <div className="flex h-full min-h-0 items-stretch gap-4 overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
          <div className="flex items-baseline gap-2">
            <p className="text-[clamp(1.55rem,7cqi,2.15rem)] font-semibold leading-none tracking-[-0.035em] tabular-nums text-[var(--color-ink)]">
              {invKpi?.value ?? String(data.insight.invoiceCount)}
            </p>
            <span className="text-xs font-medium text-muted-foreground">{t("dashboard.w.posted")}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <DeltaPill delta={invKpi?.delta ?? 0} />
            <span className="truncate text-[11.5px] text-muted-foreground">{hint}</span>
          </div>
        </div>

        <div className="flex w-[48%] shrink-0 flex-col justify-between gap-2 border-s border-[var(--color-border-subtle)] ps-4">
          <div className="grid shrink-0 grid-cols-2 gap-2">
            <div className={cn(INNER_CHIP, "flex flex-col justify-center bg-[var(--color-field)] px-2.5 py-1.5")}>
              <span className="block truncate text-[10px] leading-tight text-muted-foreground">
                {t("dashboard.customers")}
              </span>
              <span className="mt-0.5 block truncate text-xs font-semibold leading-tight tabular-nums text-foreground">
                {data.customerCount} total
              </span>
            </div>
            <div className={cn(INNER_CHIP, "flex flex-col justify-center bg-[var(--color-field)] px-2.5 py-1.5")}>
              <span className="block truncate text-[10px] leading-tight text-muted-foreground">
                Avg invoice
              </span>
              <span className="mt-0.5 block truncate text-xs font-semibold leading-tight tabular-nums text-foreground">
                {compactPkr(data.insight.avgInvoice)}
              </span>
            </div>
          </div>

          {ctx.chartsReady && invKpi?.series?.length ? (
            <div className="min-h-0 flex-1 flex items-end">
              <div className="w-full">
                <KpiSparkline
                  data={invKpi.series}
                  color="var(--color-violet-deep)"
                  gradientId="dashWidgetInvoicesWide"
                  height={38}
                  isAnimationActive={!ctx.reducedMotion}
                />
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-1.5">
      <div className="min-w-0">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[clamp(1.35rem,10cqi,1.9rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[var(--color-ink)]">
            {invKpi?.value ?? String(data.insight.invoiceCount)}
          </p>
          <span className="truncate rounded-full bg-[var(--color-field)] px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-muted-foreground">
            {isMedium ? t("dashboard.w.avgAmount", { amount: compactPkr(data.insight.avgInvoice) }) : t("dashboard.w.clientsCount", { count: data.customerCount })}
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-1.5">
          <DeltaPill delta={invKpi?.delta ?? 0} />
          <span className="truncate text-[11px] text-muted-foreground">{hint}</span>
        </div>
      </div>

      {ctx.chartsReady && invKpi?.series?.length ? (
        <div className="mt-auto w-full pt-1">
          <KpiSparkline
            data={invKpi.series}
            color="var(--color-violet-deep)"
            gradientId="dashWidgetInvoices"
            height={34}
            isAnimationActive={!ctx.reducedMotion}
          />
        </div>
      ) : null}
    </div>
  );
}

export function SalesFbrComplianceWidget({
  data,
  ctx,
}: {
  data: DashboardSalesSliceData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const extra = data.periodData.extra;
  const rate = extra.fiscalizedRate;
  const pending = extra.postedPendingFbr;
  const failed = extra.failedFbr;
  const showQueue = ctx.rows >= 3;
  const allFailedRows = data.insight.topFailedInvoices;
  const {
    containerRef: queueRef,
    visibleCount: queueVisible,
    slotHeight: queueSlotHeight,
  } = useFitCount({
    totalCount: showQueue ? allFailedRows.length : 0,
    minRowHeight: 34,
    gap: 6,
    fallbackCount: ctx.rows >= 4 ? 4 : 2,
    minCount: 1,
  });
  const failedRows = allFailedRows.slice(0, queueVisible);
  const queueRoomy = queueSlotHeight >= 46;
  const ringColor = failed > 0 ? "#ff8282" : "var(--color-lime-strong)";

  if (ctx.isMobile) {
    const is2Up = ctx.tier === "compact";
    if (is2Up) {
      return (
        <div className="flex h-full flex-col justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-baseline gap-1.5">
                <p className="text-[20px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-white">
                  {pending}
                </p>
                <span className="text-[11px] font-medium text-white/75">{t("dashboard.w.pending")}</span>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums",
                  failed > 0
                    ? "bg-destructive/30 text-[#ffb8b8]"
                    : "bg-[var(--color-lime)]/20 text-[var(--color-lime)]"
                )}
              >
                {Math.round(rate)}%
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
              {failed > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-destructive/30 px-2 py-0.5 font-semibold text-[#ffb8b8]">
                  <ShieldAlert className="size-3 shrink-0" aria-hidden />
                  {failed} failed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-lime)]/18 px-2 py-0.5 font-semibold text-[var(--color-lime)]">
                  <CheckCircle2 className="size-3 shrink-0" aria-hidden />
                  Healthy
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1 border-t border-white/10 pt-2 text-[10.5px] tabular-nums text-white/80">
            <span className="truncate">{extra.fiscalizedCount} accepted</span>
            <AppLink href="/docs/sale_invoice" className="shrink-0 font-semibold text-[var(--color-lime)]">
              View
            </AppLink>
          </div>
        </div>
      );
    }

    const mobileFailed = allFailedRows.slice(0, 4);
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <p className="text-[22px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-white">
                {pending}
              </p>
              <span className="text-xs font-medium text-white/75">{t("dashboard.w.pending")}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
              {failed > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-destructive/30 px-2 py-0.5 font-semibold text-[#ffb8b8]">
                  <ShieldAlert className="size-3 shrink-0" aria-hidden />
                  {failed} failed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-lime)]/18 px-2 py-0.5 font-semibold text-[var(--color-lime)]">
                  <CheckCircle2 className="size-3 shrink-0" aria-hidden />
                  Healthy
                </span>
              )}
              <span className="text-white/70">{extra.fiscalizedCount} accepted</span>
            </div>
          </div>
          <RadialRing
            percent={rate}
            size={48}
            strokeWidth={5}
            color={ringColor}
            trackColor="rgba(255,255,255,0.14)"
            dark
          />
        </div>

        {showQueue ? (
          <div className={cn(INNER_PANEL, "flex flex-col gap-2 bg-white/[0.07] p-2.5")}>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-white/85">{t("dashboard.w.pralQueue")}</span>
              <AppLink href="/docs/sale_invoice" className="shrink-0 font-semibold text-[var(--color-lime)]">
                {t("dashboard.viewInvoices")}
              </AppLink>
            </div>
            {mobileFailed.length > 0 ? (
              <ul className="flex flex-col gap-1.5">
                {mobileFailed.map((inv) => (
                  <li key={inv.id}>
                    <AppLink
                      href={inv.href}
                      className={cn(
                        INNER_CHIP,
                        "flex min-h-[40px] items-center justify-between gap-2 bg-white/[0.06] px-2.5 py-2 text-xs transition-colors active:bg-white/[0.12]"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <AlertCircle className="size-3.5 shrink-0 text-[#ff8a8a]" aria-hidden />
                        <span className="shrink-0 font-semibold text-white">{inv.number}</span>
                        <span className="truncate text-white/70">{inv.partyName}</span>
                      </div>
                      {inv.code && inv.code !== "—" ? (
                        <span className="shrink-0 rounded-full bg-destructive/45 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                          {inv.code}
                        </span>
                      ) : null}
                    </AppLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-2 text-center text-xs text-white/75">{t("dashboard.fbrNoneWaiting")}</p>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px] tabular-nums text-white/80">
            <span className="truncate">{t("dashboard.acceptedPeriod", { count: extra.fiscalizedCount })}</span>
            <AppLink href="/docs/sale_invoice" className="shrink-0 font-semibold text-[var(--color-lime)]">
              {t("dashboard.viewInvoices")}
            </AppLink>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-2.5 overflow-hidden">
      {/* Hero value + SVG ring */}
      <div className="flex shrink-0 items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <p className="text-[clamp(1.4rem,10cqi,2rem)] font-semibold leading-none tracking-[-0.035em] tabular-nums text-white">
              {pending}
            </p>
            <span className="truncate text-xs font-medium text-white/75">{t("dashboard.w.pending")}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
            {failed > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-destructive/30 px-2 py-0.5 font-semibold text-[#ffb8b8]">
                <ShieldAlert className="size-3 shrink-0" aria-hidden />
                {failed} failed
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-lime)]/18 px-2 py-0.5 font-semibold text-[var(--color-lime)]">
                <CheckCircle2 className="size-3 shrink-0" aria-hidden />
                Healthy
              </span>
            )}
            {ctx.cols >= 4 ? (
              <span className="text-white/70">{extra.fiscalizedCount} accepted</span>
            ) : null}
          </div>
        </div>

        <RadialRing
          percent={rate}
          size={showQueue ? 54 : 46}
          strokeWidth={5}
          color={ringColor}
          trackColor="rgba(255,255,255,0.14)"
          dark
        />
      </div>

      {/* Footer / Action strip when compact */}
      {!showQueue ? (
        <div className="flex shrink-0 items-center justify-between border-t border-white/10 pt-2 text-[11px] tabular-nums text-white/80">
          <span className="truncate">{t("dashboard.acceptedPeriod", { count: extra.fiscalizedCount })}</span>
          <AppLink href="/docs/sale_invoice" className="shrink-0 font-semibold text-[var(--color-lime)] hover:underline">
            {t("dashboard.viewInvoices")}
          </AppLink>
        </div>
      ) : (
        <div className={cn(INNER_PANEL, "flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden bg-white/[0.07] p-2.5")}>
          <div className="flex shrink-0 items-center justify-between gap-2 text-[11px]">
            <span className="truncate font-semibold text-white/85">{t("dashboard.w.pralQueue")}</span>
            <AppLink href="/docs/sale_invoice" className="shrink-0 font-semibold text-[var(--color-lime)] hover:underline">
              {t("dashboard.viewInvoices")}
            </AppLink>
          </div>
          {allFailedRows.length > 0 ? (
            <div ref={queueRef} className="min-h-0 flex-1 overflow-hidden">
              <ul className="flex h-full flex-col gap-1.5">
                {failedRows.map((inv) => (
                  <li key={inv.id} className="min-h-0 min-w-0 flex-1">
                    <AppLink
                      href={inv.href}
                      className={cn(
                        INNER_CHIP,
                        "flex h-full items-center justify-between gap-2 bg-white/[0.06] transition-colors hover:bg-white/[0.12]",
                        queueRoomy ? "px-3 text-[13px]" : "px-2.5 text-xs"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <AlertCircle
                          className={cn("shrink-0 text-[#ff8a8a]", queueRoomy ? "size-4" : "size-3.5")}
                          aria-hidden
                        />
                        <span className="shrink-0 font-semibold text-white">{inv.number}</span>
                        <span className="truncate text-white/70">{inv.partyName}</span>
                      </div>
                      {inv.code && inv.code !== "—" ? (
                        <span
                          className={cn(
                            "shrink-0 rounded-full bg-destructive/45 font-semibold tabular-nums text-white",
                            queueRoomy ? "px-2.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-[10px]"
                          )}
                        >
                          {inv.code}
                        </span>
                      ) : null}
                    </AppLink>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-white/75">
              {t("dashboard.fbrNoneWaiting")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const SALES_BAR_RADIUS: [number, number, number, number] = [6, 6, 0, 0];

export function SalesVolumeChartWidget({
  data,
  ctx,
}: {
  data: DashboardSalesSliceData;
  ctx: WidgetRenderContext;
}) {
  const { t, locale } = useI18n();
  const gradientBaseId = useId().replace(/:/g, "");

  const chartData = useMemo(() => {
    const raw = data.periodData.chart;
    const labeled =
      locale !== "ur-ar" || ctx.period !== "monthly"
        ? raw
        : raw.map((pt) => ({ ...pt, label: localizeMonthShortLabel(pt.label, t) }));
    const values = labeled.map((p) => p.value);
    const max = values.length ? Math.max(...values) : 0;
    const min = values.length ? Math.min(...values) : 0;
    // Each bar carries its own gradient fill. <Cell> children are deprecated in Recharts 3 and are
    // rebuilt on every render, which can keep the chart re-rendering.
    return labeled.map((pt) => {
      const gradientTier = salesBarTier(pt.value, min, max);
      return { ...pt, gradientTier, fill: `url(#${gradientBaseId}-t${Math.min(3, Math.max(0, gradientTier))})` };
    });
  }, [data.periodData.chart, locale, ctx.period, t, gradientBaseId]);

  const peak = useMemo(
    () => chartData.reduce((best, pt) => (pt.value > best.value ? pt : best), { label: "", value: 0 }),
    [chartData]
  );

  const hasSales = chartData.some((p) => p.value > 0);
  const config = useMemo(
    () => ({ value: { label: t("dashboard.sales"), color: "var(--color-chart-sales)" } }),
    [t]
  );

  if (!ctx.chartsReady) {
    return <DashboardSalesChartSkeleton compact={ctx.rows <= 3} />;
  }

  if (!hasSales) {
    return (
      <WidgetEmptyState
        title={t("dashboard.w.noPostedPeriod")}
        hint={t("dashboard.postedSalesPeriod")}
        ctaLabel={t("dashboard.viewInvoices")}
        ctaHref="/docs/sale_invoice"
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p
            className={cn(
              "font-semibold leading-none tracking-[-0.03em] tabular-nums text-[var(--color-ink)]",
              ctx.isMobile ? "text-[20px]" : "text-[clamp(1.25rem,4cqi,1.65rem)]"
            )}
          >
            {pkr(data.insight.grossSales)}
          </p>
          <DeltaPill delta={data.insight.salesDeltaPct} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {!ctx.isMobile && ctx.cols >= 10 ? (
            <span className="rounded-full bg-[var(--color-field)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
              {data.insight.invoiceCount} posted · Avg {compactPkr(data.insight.avgInvoice)}
            </span>
          ) : null}
          {peak.value > 0 ? (
            <span className="rounded-full bg-[var(--color-field)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
              Peak {peak.label}: <strong className="text-foreground">{ctx.isMobile ? compactPkr(peak.value) : pkr(peak.value)}</strong>
            </span>
          ) : null}
        </div>
      </div>

      <ChartContainer
        config={config}
        className={cn(
          "ltr-isolate w-full aspect-auto [&_.recharts-cartesian-axis-tick_text]:[font-variant-numeric:tabular-nums]",
          ctx.isMobile ? "h-[195px]" : "min-h-0 flex-1"
        )}
      >
        <ChartBarChart
          data={chartData}
          margin={ctx.isMobile ? { top: 6, right: 4, left: 2, bottom: 0 } : { top: 8, right: 6, left: 0, bottom: 0 }}
        >
          <defs>
            {SALES_BAR_GRADIENTS.map((tier, idx) => (
              <linearGradient
                key={idx}
                id={`${gradientBaseId}-t${idx}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={tier.top} />
                <stop offset="52%" stopColor={tier.mid} />
                <stop offset="100%" stopColor={tier.bottom} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border/50" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={12}
            interval="preserveStartEnd"
            tick={{ fill: "var(--color-ink-3)", fontSize: 11 }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={ctx.isMobile ? 46 : ctx.cols <= 6 ? 42 : 54}
            tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
            tick={{ fill: "var(--color-ink-3)", fontSize: 11 }}
          />
          <ChartTooltip
            cursor={false}
            content={<ChartTooltipContent formatter={(v) => pkr(Number(v))} hideLabel={false} />}
          />
          <Bar
            dataKey="value"
            radius={SALES_BAR_RADIUS}
            maxBarSize={38}
            animationDuration={420}
            isAnimationActive={!ctx.reducedMotion}
          />
        </ChartBarChart>
      </ChartContainer>
    </div>
  );
}

export function SalesTopCustomersWidget({
  data,
  ctx,
}: {
  data: DashboardSalesSliceData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const allRows = data.insight.topCustomers;
  const { containerRef, visibleCount, density } = useFitCount({
    totalCount: allRows.length,
    minRowHeight: 46,
    gap: 6,
    fallbackCount: ctx.rows >= 5 ? 6 : ctx.rows >= 4 ? 5 : 3,
    minCount: 1,
  });

  if (allRows.length === 0) {
    return (
      <WidgetEmptyState
        title={t("dashboard.w.noPostedPeriod")}
        hint={t("dashboard.postedSalesPeriod")}
        ctaLabel={t("dashboard.viewInvoices")}
        ctaHref="/docs/sale_invoice"
      />
    );
  }

  // Single customer: scale the row up to fill the widget
  if (allRows.length === 1) {
    const lead = allRows[0];
    return (
      <div className={cn(INNER_PANEL, "flex h-full min-h-0 flex-1 flex-col justify-between bg-[var(--color-field)]/75 p-4")}>
        <div className="flex items-center gap-3">
          <PartyAvatar name={lead.name} className="size-11 shrink-0" />
          <div className="min-w-0 flex-1">
            <span className="inline-block rounded-full bg-[var(--color-lime)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-ink)]">
              #1 Top customer
            </span>
            <p className="mt-1 truncate text-base font-semibold text-foreground">{lead.name}</p>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
              {pkr(lead.amount)}
            </p>
            <span className="text-xs font-semibold tabular-nums text-[var(--color-forest)]">
              {lead.sharePct}% share
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-card">
            <div className="h-full rounded-full bg-[var(--color-forest)]" style={{ width: "100%" }} />
          </div>
        </div>
      </div>
    );
  }

  const rows = allRows.slice(0, visibleCount);
  const maxVal = Math.max(1, rows[0]?.amount ?? 1);
  const scale = LIST_ROW_SCALE[density];

  if (ctx.isMobile) {
    const mobileRows = allRows.slice(0, 5);
    const mobileMax = Math.max(1, mobileRows[0]?.amount ?? 1);
    return (
      <ul className="flex flex-col gap-2">
        {mobileRows.map((cust, index) => (
          <li
            key={cust.id}
            className="flex min-w-0 items-center gap-2.5 rounded-[12px] bg-[var(--color-field)]/55 px-3 py-2.5"
          >
            <PartyAvatar name={cust.name} className="size-8 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  {index === 0 ? (
                    <span className="size-1.5 shrink-0 rounded-full bg-[var(--color-forest)]" aria-hidden />
                  ) : null}
                  <span className="truncate text-[13px] font-semibold leading-tight text-foreground">
                    {cust.name}
                  </span>
                </div>
                <span className="shrink-0 text-[13px] font-semibold tabular-nums text-foreground">
                  {mobileKpiPkr(cust.amount)}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-card">
                  <div
                    className="h-full rounded-full bg-[var(--color-forest)] transition-[width] duration-300"
                    style={{ width: `${Math.max(6, Math.round((cust.amount / mobileMax) * 100))}%` }}
                  />
                </div>
                <span className="w-8 shrink-0 text-end text-[11px] font-semibold tabular-nums text-muted-foreground">
                  {cust.sharePct}%
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div ref={containerRef} className="min-h-0 flex-1 overflow-hidden">
      <ul className={cn("flex h-full flex-col", scale.listGap)}>
        {rows.map((cust, index) => (
          <li
            key={cust.id}
            className={cn(
              "flex min-h-0 min-w-0 flex-1 items-center gap-3 transition-colors",
              scale.card
            )}
          >
            <PartyAvatar name={cust.name} className={cn("shrink-0", scale.avatar)} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  {index === 0 ? (
                    <span className="size-1.5 shrink-0 rounded-full bg-[var(--color-forest)]" aria-hidden />
                  ) : null}
                  <span className={cn("truncate text-foreground", scale.title)}>
                    {cust.name}
                  </span>
                </div>
                <span className={cn("shrink-0 tabular-nums text-foreground", scale.amount)}>
                  {pkr(cust.amount)}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className={cn("flex-1 overflow-hidden rounded-full", scale.barHeight, scale.barTrack)}>
                  <div
                    className="h-full rounded-full bg-[var(--color-forest)] transition-[width] duration-300"
                    style={{ width: `${Math.max(6, Math.round((cust.amount / maxVal) * 100))}%` }}
                  />
                </div>
                <span className={cn("w-8 shrink-0 text-end font-semibold tabular-nums text-muted-foreground", scale.subtitle)}>
                  {cust.sharePct}%
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SalesRecentActivityWidget({
  data,
  ctx,
}: {
  data: DashboardSalesSliceData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const allRows = data.periodData.recent;
  const { containerRef, visibleCount, density } = useFitCount({
    totalCount: allRows.length,
    minRowHeight: 46,
    gap: 6,
    fallbackCount: ctx.rows >= 5 ? 6 : ctx.rows >= 4 ? 5 : 3,
    minCount: 1,
  });

  if (allRows.length === 0) {
    return (
      <WidgetEmptyState
        title={t("dashboard.noRecentDocs")}
        ctaLabel={t("dashboard.viewInvoices")}
        ctaHref="/docs/sale_invoice"
      />
    );
  }

  if (allRows.length === 1) {
    const txn = allRows[0];
    const positive = txn.direction === "in";
    return (
      <AppLink
        href={txn.href}
        className={cn(
          INNER_PANEL,
          "flex h-full min-h-0 flex-1 flex-col justify-between bg-[var(--color-field)]/75 p-4 transition-colors hover:bg-[var(--color-field)]"
        )}
      >
        <div className="flex items-center gap-3">
          <PartyAvatar name={txn.name} className="size-11 shrink-0" />
          <div className="min-w-0 flex-1">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                positive
                  ? "bg-[var(--color-success-tint)] text-[var(--color-success-ink)]"
                  : "bg-destructive/12 text-destructive"
              )}
            >
              {positive ? <ArrowDownLeft className="size-3" aria-hidden /> : <ArrowUpRight className="size-3" aria-hidden />}
              {positive ? t("dashboard.w.salePosted") : t("dashboard.w.purchaseBill")}
            </span>
            <p className="mt-1 truncate text-base font-semibold text-foreground">{txn.name}</p>
            <p className="text-xs tabular-nums text-muted-foreground">{txn.date}</p>
          </div>
        </div>
        <div className="flex items-baseline justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-3">
          <span className="text-xs text-muted-foreground">{t("dashboard.w.latestDocument")}</span>
          <span
            className={cn(
              "ltr-isolate text-xl font-bold tabular-nums",
              positive ? "text-[var(--color-success-ink)]" : "text-destructive"
            )}
          >
            {positive ? "+" : "−"}
            {pkr(txn.amount)}
          </span>
        </div>
      </AppLink>
    );
  }

  const rows = allRows.slice(0, visibleCount);
  const scale = LIST_ROW_SCALE[density];

  if (ctx.isMobile) {
    const mobileRows = allRows.slice(0, 5);
    return (
      <div className="flex flex-col gap-2">
        {mobileRows.map((txn) => {
          const positive = txn.direction === "in";
          return (
            <AppLink
              key={`${txn.id}-${txn.direction}`}
              href={txn.href}
              className="flex min-h-[48px] min-w-0 items-center gap-2.5 rounded-[12px] bg-[var(--color-field)]/55 px-3 py-2.5 transition-[background-color,transform] active:scale-[0.985]"
            >
              <PartyAvatar name={txn.name} className="size-8 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold leading-tight text-[var(--color-ink)]">{txn.name}</p>
                <p className="mt-0.5 flex items-center gap-1 text-[11px] tabular-nums text-[var(--color-ink-3)]">
                  {positive ? (
                    <ArrowDownLeft className="size-3 shrink-0 text-[var(--color-success-ink)]" aria-hidden />
                  ) : (
                    <ArrowUpRight className="size-3 shrink-0 text-destructive" aria-hidden />
                  )}
                  <span className="truncate">{txn.date}</span>
                </p>
              </div>
              <p
                className={cn(
                  "ltr-isolate shrink-0 text-[13px] font-semibold tabular-nums",
                  positive ? "text-[var(--color-success-ink)]" : "text-destructive"
                )}
              >
                {positive ? "+" : "−"}
                {mobileKpiPkr(txn.amount)}
              </p>
            </AppLink>
          );
        })}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="min-h-0 flex-1 overflow-hidden">
      <div className={cn("flex h-full flex-col", scale.listGap)}>
        {rows.map((txn) => {
          const positive = txn.direction === "in";
          return (
            <AppLink
              key={`${txn.id}-${txn.direction}`}
              href={txn.href}
              className={cn(
                "flex min-h-0 min-w-0 flex-1 items-center gap-3 transition-[background-color,transform] active:scale-[0.985]",
                scale.card
              )}
            >
              <PartyAvatar name={txn.name} className={cn("shrink-0", scale.avatar)} />
              <div className="min-w-0 flex-1">
                <p className={cn("truncate text-[var(--color-ink)]", scale.title)}>{txn.name}</p>
                <p className={cn("mt-0.5 flex items-center gap-1 tabular-nums text-[var(--color-ink-3)]", scale.subtitle)}>
                  {positive ? (
                    <ArrowDownLeft className="size-3 shrink-0 text-[var(--color-success-ink)]" aria-hidden />
                  ) : (
                    <ArrowUpRight className="size-3 shrink-0 text-destructive" aria-hidden />
                  )}
                  <span className="truncate">{txn.date}</span>
                </p>
              </div>
              <p
                className={cn(
                  "ltr-isolate shrink-0 tabular-nums",
                  scale.amount,
                  positive ? "text-[var(--color-success-ink)]" : "text-destructive"
                )}
              >
                {positive ? "+" : "−"}
                {pkr(txn.amount)}
              </p>
            </AppLink>
          );
        })}
      </div>
    </div>
  );
}
