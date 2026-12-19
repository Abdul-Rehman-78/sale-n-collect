"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { useEffect, useId, useMemo, useState, type ComponentProps } from "react";
import { Bar, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { ChevronRight, FileText, ShoppingCart, TrendingUp, Users, Wallet } from "lucide-react";
import { useReducedMotion } from "framer-motion";
import type {
  DashboardPeriod,
  DashboardPeriodData,
  DashboardRecentTxn,
} from "@/lib/dashboard-metrics";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartBarChart,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  useIsMobileChartViewport,
} from "@/components/ui/chart";
import { KpiCard } from "@/components/ui/kpi-card";
import { KpiSparkline } from "@/components/ui/area-chart-kpi-card";
import { buttonVariants } from "@/components/ui/button";
import { DashboardPeriodToggle, useDashboardPeriod } from "@/components/dashboard-period";
import { DashboardSkeleton, DashboardSalesChartSkeleton } from "@/components/dashboard-skeleton";
import { useI18n } from "@/components/language-provider";
import { localizeMonthShortLabel } from "@/lib/i18n/calendar";
import type { TFunction } from "@/lib/i18n/types";
import { DASHBOARD_PERIOD_LOADING_MS } from "@/lib/dashboard-period-transition";

function kpiTitle(id: string, fallback: string, t: TFunction) {
  if (id === "sales") return t("dashboard.sales");
  if (id === "invoices") return t("dashboard.invoices");
  if (id === "customers") return t("dashboard.customers");
  if (id === "pending") return t("dashboard.pendingFbr");
  return fallback;
}

function periodHint(period: DashboardPeriod, t: TFunction) {
  if (period === "daily") return t("period.vsYesterday");
  if (period === "weekly") return t("period.vsLastWeek");
  return t("period.vsLastMonth");
}

function fbrAlertCopy(extra: DashboardPeriodData["extra"], t: TFunction) {
  const title =
    extra.postedPendingFbr > 0
      ? extra.postedPendingFbr === 1
        ? t("dashboard.fbrPendingTitle", { count: extra.postedPendingFbr })
        : t("dashboard.fbrPendingTitlePlural", { count: extra.postedPendingFbr })
      : t("dashboard.allFiscalized");
  const body =
    extra.failedFbr > 0
      ? t("dashboard.fbrFailedBody", { count: extra.failedFbr })
      : extra.postedPendingFbr > 0
        ? t("dashboard.fbrRequiredBody")
        : t("dashboard.fbrNoneWaiting");
  return { title, body };
}

function RecentRow({ txn }: { txn: DashboardRecentTxn }) {
  const positive = txn.direction === "in";

  return (
    <Link
      href={txn.href}
      className="flex items-center gap-3 rounded-2xl px-1 py-2 transition-colors hover:bg-[var(--color-field)] max-md:min-h-11 max-md:px-2 max-md:transition-[transform,background-color] max-md:active:scale-[0.96]"
    >
      <PartyAvatar name={txn.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-[var(--color-ink)]">{txn.name}</p>
        <p className="text-xs text-[var(--color-ink-3)]">{txn.date}</p>
      </div>
      <p
        className={cn(
          "ltr-isolate shrink-0 text-sm font-medium tabular-nums",
          positive ? "text-[var(--color-success-ink)]" : "text-destructive"
        )}
      >
        {positive ? "+" : "−"}
        {pkr(txn.amount)}
      </p>
    </Link>
  );
}

type SalesChartConfig = ComponentProps<typeof ChartContainer>["config"];

type SalesChartPoint = DashboardPeriodData["chart"][number] & {
  /** 0–3 soft gradient tier (lime → forest), same hue family as dashboard KPIs */
  gradientTier?: number;
};

function salesBarGradientTier(value: number, min: number, max: number) {
  if (max <= 0 || value <= 0) return 0;
  const t = max === min ? 1 : (value - min) / (max - min);
  if (t < 0.28) return 1;
  if (t < 0.58) return 2;
  return 3;
}

const SALES_BAR_GRADIENT_TIERS = [
  {
    top: "color-mix(in oklab, var(--color-lime) 92%, var(--card))",
    mid: "color-mix(in oklab, var(--color-chart-sales) 22%, var(--color-lime))",
    bottom: "color-mix(in oklab, var(--color-chart-sales) 40%, var(--color-lime))",
  },
  {
    top: "color-mix(in oklab, var(--color-lime) 78%, var(--color-chart-sales))",
    mid: "color-mix(in oklab, var(--color-chart-sales) 48%, var(--color-lime))",
    bottom: "color-mix(in oklab, var(--color-chart-sales) 68%, var(--color-lime))",
  },
  {
    top: "color-mix(in oklab, var(--color-lime) 58%, var(--color-chart-sales))",
    mid: "color-mix(in oklab, var(--color-chart-sales) 72%, var(--color-lime))",
    bottom: "color-mix(in oklab, var(--color-chart-sales) 88%, var(--color-lime))",
  },
  {
    top: "color-mix(in oklab, var(--color-lime) 42%, var(--color-chart-sales))",
    mid: "color-mix(in oklab, var(--color-chart-sales) 86%, var(--color-lime))",
    bottom: "var(--color-chart-sales)",
  },
] as const;

function SalesVolumeChart({
  chart,
  config,
  compact = false,
}: {
  chart: SalesChartPoint[];
  config: SalesChartConfig;
  compact?: boolean;
}) {
  const gradientBaseId = useId().replace(/:/g, "");
  const reducedMotion = useReducedMotion();

  return (
    <ChartContainer
      config={config}
      className={
        compact
          ? "ltr-isolate aspect-auto h-[190px] w-full [&_.recharts-cartesian-axis-tick_text]:[font-variant-numeric:tabular-nums]"
          : "ltr-isolate aspect-[16/8.92] min-h-[200px] w-full sm:min-h-[220px] xl:aspect-auto xl:min-h-0 xl:flex-1 [&_.recharts-cartesian-axis-tick_text]:[font-variant-numeric:tabular-nums]"
      }
    >
      <ChartBarChart
        data={chart}
        margin={compact ? { top: 8, right: 4, left: 0, bottom: 0 } : { top: 8, right: 8, left: 0, bottom: 0 }}
      >
        <defs>
          {SALES_BAR_GRADIENT_TIERS.map((tier, tierIndex) => (
            <linearGradient
              key={tierIndex}
              id={`${gradientBaseId}-t${tierIndex}`}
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
          tickMargin={compact ? 6 : 10}
          minTickGap={12}
          interval="preserveStartEnd"
          tick={{ fill: "var(--color-ink-3)", fontSize: 12 }}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={compact ? 40 : 64}
          tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
          tick={{ fill: "var(--color-ink-3)", fontSize: 12 }}
        />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent formatter={(value) => pkr(Number(value))} hideLabel={false} />}
        />
        <Bar
          dataKey="value"
          radius={[6, 6, 0, 0]}
          maxBarSize={40}
          animationDuration={450}
          isAnimationActive={!reducedMotion}
        >
          {chart.map((point, index) => {
            const tier = Math.min(3, Math.max(0, point.gradientTier ?? 0));
            const fill = `url(#${gradientBaseId}-t${tier})`;
            return <Cell key={`${point.label}-${index}`} fill={fill} />;
          })}
        </Bar>
      </ChartBarChart>
    </ChartContainer>
  );
}

export function DashboardOverview({
  data,
}: {
  data: Record<DashboardPeriod, DashboardPeriodData>;
}) {
  const [chartsReady, setChartsReady] = useState(false);
  // Also cover fast/cached entries: the server data can finish before the
  // shared shell, so a route loading.tsx alone may never reach the screen.
  const [entering, setEntering] = useState(true);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    setChartsReady(true);
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) {
      setEntering(false);
      return;
    }
    const timer = setTimeout(() => setEntering(false), DASHBOARD_PERIOD_LOADING_MS);
    const onChange = () => {
      if (media.matches) {
        clearTimeout(timer);
        setEntering(false);
      }
    };
    media.addEventListener("change", onChange);
    return () => {
      clearTimeout(timer);
      media.removeEventListener("change", onChange);
    };
  }, []);
  // Both layouts stay in the DOM; charts in the display:none tree measure 0×0 and spam Recharts warnings.
  const isMobileViewport = useIsMobileChartViewport();
  const mobileChartsReady = chartsReady && isMobileViewport;
  const desktopChartsReady = chartsReady && !isMobileViewport;

  const { period, pending } = useDashboardPeriod();
  const loading = entering || pending;
  const { t, locale } = useI18n();
  const snapshot = data[period];
  const chartData = useMemo(() => {
    const labeled =
      locale !== "ur-ar" || period !== "monthly"
        ? snapshot.chart
        : snapshot.chart.map((point) => ({
            ...point,
            label: localizeMonthShortLabel(point.label, t),
          }));
    const values = labeled.map((p) => p.value);
    const max = values.length ? Math.max(...values) : 0;
    const min = values.length ? Math.min(...values) : 0;
    return labeled.map((point) => ({
      ...point,
      gradientTier: salesBarGradientTier(point.value, min, max),
    }));
  }, [locale, period, snapshot.chart, t]);
  const hint = periodHint(period, t);
  const byId = Object.fromEntries(snapshot.kpis.map((kpi) => [kpi.id, kpi]));
  const extra = snapshot.extra;
  const meterTone =
    extra.fiscalizedRate >= 80 ? "is-good" : extra.fiscalizedRate >= 50 ? "is-mid" : "is-bad";
  const alert = fbrAlertCopy(extra, t);

  const topKpiClass = "min-w-0 md:flex-1 md:basis-0";

  const chartConfig = useMemo(
    () => ({
      value: { label: t("dashboard.sales"), color: "var(--color-chart-sales)" },
    }),
    [t]
  );

  return (
    <div className="flex min-w-0 flex-col gap-4" aria-busy={loading}>
      <div className="erp-dash-rise md:hidden" style={{ animationDelay: "0ms" }}>
        <DashboardPeriodToggle className="w-full" />
      </div>
      {loading ? <DashboardSkeleton withPeriodControl={false} /> : <>
      {/* Mobile: dedicated phone layout (below md). Desktop tree below is unchanged. */}
      <div className="flex min-w-0 flex-col gap-4 overflow-x-hidden md:hidden">
        <div className="erp-dash-rise" style={{ animationDelay: "60ms" }}>
          <KpiCard
            compact
            tone="lime"
            title={kpiTitle("sales", byId.sales?.label ?? "", t) || t("dashboard.sales")}
            value={byId.sales?.value ?? "—"}
            delta={byId.sales?.delta}
            hint={hint}
            icon={Wallet}
            className="w-full"
          >
            {mobileChartsReady && byId.sales?.series?.length ? (
              <KpiSparkline
                data={byId.sales.series}
                color="var(--color-ink)"
                gradientId="dashKpiSalesMobile"
                height={32}
                isAnimationActive={!reducedMotion}
              />
            ) : null}
          </KpiCard>
        </div>

        <div className="erp-dash-rise" style={{ animationDelay: "120ms" }}>
          <Link
            href="/docs/sale_invoice"
            className={cn(
              "flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-card)] p-4 transition-[transform,background-color] duration-150 active:scale-[0.96] motion-reduce:transition-none",
              extra.failedFbr > 0 ? "bg-[var(--color-danger-tint)]" : "erp-card-tone-lime bg-[var(--color-lime)]"
            )}
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-balance text-[var(--color-ink)]">{alert.title}</p>
              <p className="mt-0.5 text-xs text-pretty text-[var(--color-ink-2)]">{alert.body}</p>
            </div>
            <ChevronRight className="icon-directional size-4 shrink-0 text-[var(--color-ink-2)]" aria-hidden />
          </Link>
        </div>

        <div className="erp-dash-rise" style={{ animationDelay: "180ms" }}>
          <div className="grid min-w-0 grid-cols-3 gap-2">
            <KpiCard
              compact
              tight
              title={t("dashboard.invoices")}
              value={byId.invoices?.value ?? "—"}
              delta={byId.invoices?.delta}
              hint={hint}
              mobileFooterSwap
              mobileTitleInFooter
              icon={FileText}
              className="h-full min-w-0"
            >
              {mobileChartsReady && byId.invoices?.series?.length ? (
                <KpiSparkline
                  data={byId.invoices.series}
                  color="var(--color-violet-deep)"
                  gradientId="dashKpiInvoicesMobile"
                  height={32}
                  isAnimationActive={!reducedMotion}
                />
              ) : null}
            </KpiCard>
            <KpiCard
              compact
              tight
              tone="violet"
              title={t("dashboard.customers")}
              value={byId.customers?.value ?? "—"}
              delta={byId.customers?.delta}
              hint={hint}
              mobileFooterSwap
              mobileTitleInFooter
              icon={Users}
              className="h-full min-w-0"
            >
              {mobileChartsReady && byId.customers?.series?.length ? (
                <KpiSparkline
                  data={byId.customers.series}
                  color="var(--color-ink)"
                  gradientId="dashKpiCustomersMobile"
                  height={32}
                  isAnimationActive={!reducedMotion}
                />
              ) : null}
            </KpiCard>
            <KpiCard
              compact
              tight
              tone="ink"
              title={t("dashboard.pendingFbr")}
              value={byId.pending?.value ?? "—"}
              delta={byId.pending?.delta}
              hint={hint}
              mobileFooterSwap
              mobileTitleInFooter
              icon={FileText}
              className="h-full min-w-0"
            >
              {mobileChartsReady && byId.pending?.series?.length ? (
                <KpiSparkline
                  data={byId.pending.series}
                  color="var(--color-lime-strong)"
                  gradientId="dashKpiPendingMobile"
                  height={32}
                  isAnimationActive={!reducedMotion}
                />
              ) : null}
            </KpiCard>
          </div>
        </div>

        <div className="erp-dash-rise" style={{ animationDelay: "240ms" }}>
          <Card className="min-w-0 rounded-[var(--radius-card)] border-[var(--color-border-subtle)] py-4 shadow-none">
            <CardHeader className="pb-0">
              <CardTitle className="text-lg text-balance text-[var(--color-ink)]">{t("dashboard.salesOverview")}</CardTitle>
            </CardHeader>
            <CardContent className="min-w-0 pt-2">
              {mobileChartsReady ? (
                <SalesVolumeChart chart={chartData} config={chartConfig} compact />
              ) : (
                <DashboardSalesChartSkeleton compact />
              )}
            </CardContent>
          </Card>
        </div>

        <div className="erp-dash-rise" style={{ animationDelay: "300ms" }}>
          <div className="grid min-w-0 grid-cols-2 gap-2">
            <KpiCard
              compact
              title={t("dashboard.purchases")}
              value={extra.purchasesValue}
              delta={extra.purchasesDelta}
              hint={hint}
              icon={ShoppingCart}
              className="h-full min-w-0"
            />
            <KpiCard
              compact
              title={t("dashboard.averageInvoice")}
              value={extra.avgInvoice}
              hint={t("dashboard.postedSalesPeriod")}
              icon={Wallet}
              className="h-full min-w-0"
            />
            <KpiCard
              compact
              title={t("dashboard.fiscalized")}
              value={`${extra.fiscalizedRate}%`}
              hint={t("dashboard.acceptedPeriod", { count: extra.fiscalizedCount })}
              icon={TrendingUp}
              className="col-span-2 h-full"
              footer={
                <div className={cn("erp-meter mt-1", meterTone)}>
                  <span style={{ width: `${Math.min(100, extra.fiscalizedRate)}%` }} />
                </div>
              }
            />
            <KpiCard
              compact
              title={t("dashboard.topCustomer")}
              value={extra.topCustomer?.value ?? "—"}
              hint={extra.topCustomer?.name ?? t("dashboard.noPostedSales")}
              icon={Users}
              className="col-span-2 h-full"
            />
          </div>
        </div>

        <div className="erp-dash-rise" style={{ animationDelay: "360ms" }}>
          <Card className="rounded-[var(--radius-card)] border-[var(--color-border-subtle)] py-4 shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg text-balance text-[var(--color-ink)]">{t("dashboard.recentActivity")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-1">
              {snapshot.recent.length ? (
                snapshot.recent
                  .slice(0, 6)
                  .map((txn) => <RecentRow key={`${txn.id}-${txn.direction}`} txn={txn} />)
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">{t("dashboard.noRecentDocs")}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Desktop (md+): unchanged layout. Hidden below md. */}
      <div className="hidden min-w-0 flex-col gap-4 overflow-x-hidden md:flex">
        <div className="flex min-w-0 flex-col gap-2 max-md:items-center">
          <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-stretch md:gap-2 sm:gap-3">
          <KpiCard
            compact
            tone="lime"
            title={kpiTitle("sales", byId.sales?.label ?? "", t) || t("dashboard.sales")}
            value={byId.sales?.value ?? "—"}
            delta={byId.sales?.delta}
            hint={hint}
            icon={Wallet}
            className={cn(topKpiClass, "h-full")}
          >
            {desktopChartsReady && byId.sales?.series?.length ? (
              <KpiSparkline
                data={byId.sales.series}
                color="var(--color-ink)"
                gradientId="dashKpiSales"
                height={32}
                isAnimationActive={!reducedMotion}
              />
            ) : null}
          </KpiCard>
          <div className="grid min-w-0 grid-cols-3 gap-2 md:contents">
            <KpiCard
              compact
              tight
              title={t("dashboard.invoices")}
              value={byId.invoices?.value ?? "—"}
              delta={byId.invoices?.delta}
              hint={hint}
              mobileFooterSwap
              mobileTitleInFooter
              icon={FileText}
              className={cn(topKpiClass, "h-full min-w-0")}
            >
              {desktopChartsReady && byId.invoices?.series?.length ? (
                <KpiSparkline
                  data={byId.invoices.series}
                  color="var(--color-violet-deep)"
                  gradientId="dashKpiInvoices"
                  height={32}
                  isAnimationActive={!reducedMotion}
                />
              ) : null}
            </KpiCard>
            <KpiCard
              compact
              tight
              tone="violet"
              title={t("dashboard.customers")}
              value={byId.customers?.value ?? "—"}
              delta={byId.customers?.delta}
              hint={hint}
              mobileFooterSwap
              mobileTitleInFooter
              icon={Users}
              className={cn(topKpiClass, "h-full min-w-0")}
            >
              {desktopChartsReady && byId.customers?.series?.length ? (
                <KpiSparkline
                  data={byId.customers.series}
                  color="var(--color-ink)"
                  gradientId="dashKpiCustomers"
                  height={32}
                  isAnimationActive={!reducedMotion}
                />
              ) : null}
            </KpiCard>
            <KpiCard
              compact
              tight
              tone="ink"
              title={t("dashboard.pendingFbr")}
              value={byId.pending?.value ?? "—"}
              delta={byId.pending?.delta}
              hint={hint}
              mobileFooterSwap
              mobileTitleInFooter
              icon={FileText}
              className={cn(topKpiClass, "h-full min-w-0")}
            >
              {desktopChartsReady && byId.pending?.series?.length ? (
                <KpiSparkline
                  data={byId.pending.series}
                  color="var(--color-lime-strong)"
                  gradientId="dashKpiPending"
                  height={32}
                  isAnimationActive={!reducedMotion}
                />
              ) : null}
            </KpiCard>
          </div>
          </div>
        </div>

        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(280px,1fr)] xl:items-stretch">
          <Card className="min-w-0 rounded-[var(--radius-card)] border-[var(--color-border-subtle)] shadow-none xl:h-full">
            <CardHeader className="pb-2">
              <CardTitle className="text-xl sm:text-2xl text-[var(--color-ink)]">{t("dashboard.salesOverview")}</CardTitle>
            </CardHeader>
            <CardContent className="flex min-h-0 min-w-0 flex-1 flex-col pt-2">
              {desktopChartsReady ? (
                <SalesVolumeChart chart={chartData} config={chartConfig} />
              ) : (
                <DashboardSalesChartSkeleton />
              )}
            </CardContent>
          </Card>

          <div className="flex min-w-0 flex-col gap-4 xl:h-full xl:min-h-0">
          <div
            className={cn(
              "flex shrink-0 flex-col gap-3 rounded-[var(--radius-card)] p-4 sm:p-5 md:flex-row md:items-center md:justify-between",
              extra.failedFbr > 0 ? "bg-[var(--color-danger-tint)]" : "erp-card-tone-lime bg-[var(--color-lime)]"
            )}
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-[var(--color-ink)]">{alert.title}</p>
              <p className="text-xs text-[var(--color-ink-2)]">{alert.body}</p>
            </div>
            <Link
              href="/docs/sale_invoice"
              className={cn(
                buttonVariants({ variant: "outline" }),
                "max-md:min-h-11 max-md:w-full max-md:justify-center shrink-0 bg-card md:w-auto"
              )}
            >
              {t("dashboard.viewInvoices")}
            </Link>
          </div>

          <Card className="min-h-0 rounded-[var(--radius-card)] border-[var(--color-border-subtle)] shadow-none xl:flex-1">
            <CardHeader className="pb-2">
              <CardTitle className="text-xl text-[var(--color-ink)]">{t("dashboard.recentActivity")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-1">
              {snapshot.recent.length ? (
                snapshot.recent
                  .slice(0, 6)
                  .map((txn) => <RecentRow key={`${txn.id}-${txn.direction}`} txn={txn} />)
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">{t("dashboard.noRecentDocs")}</p>
              )}
            </CardContent>
          </Card>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-4 md:items-stretch md:gap-2 sm:gap-3">
          <KpiCard
            compact
            title={t("dashboard.purchases")}
            value={extra.purchasesValue}
            delta={extra.purchasesDelta}
            hint={hint}
            icon={ShoppingCart}
            className="h-full"
          />
          <KpiCard
            compact
            title={t("dashboard.fiscalized")}
            value={`${extra.fiscalizedRate}%`}
            hint={t("dashboard.acceptedPeriod", { count: extra.fiscalizedCount })}
            icon={TrendingUp}
            className="h-full"
            footer={
              <div className={cn("erp-meter mt-1", meterTone)}>
                <span style={{ width: `${Math.min(100, extra.fiscalizedRate)}%` }} />
              </div>
            }
          />
          <KpiCard
            compact
            title={t("dashboard.averageInvoice")}
            value={extra.avgInvoice}
            hint={t("dashboard.postedSalesPeriod")}
            icon={Wallet}
            className="h-full"
          />
          <KpiCard
            compact
            title={t("dashboard.topCustomer")}
            value={extra.topCustomer?.value ?? "—"}
            hint={extra.topCustomer?.name ?? t("dashboard.noPostedSales")}
            icon={Users}
            className="h-full"
          />
        </div>
      </div>
      </>}
    </div>
  );
}
