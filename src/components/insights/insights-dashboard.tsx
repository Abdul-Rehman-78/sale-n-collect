"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Bar, CartesianGrid, XAxis, YAxis } from "recharts";
import type { LucideIcon } from "lucide-react";
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  FileText,
  Info,
  Lock,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { generateInsights, type InsightsPagePayload } from "@/actions/analytics";
import { InsightsAssistantProvider } from "@/components/insights/insights-assistant-context";
import { ReportExportDialog } from "@/components/insights/report-export-dialog";
import type { FinancialYear } from "@/types/database";
import type { InsightsTab } from "@/lib/analytics/insights-permissions";
import type { InsightsAlert } from "@/lib/analytics/alerts";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";
import { useDashboardPeriod } from "@/components/dashboard-period";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartBarChart,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { KpiCard } from "@/components/ui/kpi-card";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  PLATFORM_TABLE_CELL,
  PLATFORM_TABLE_HEAD,
  PLATFORM_TABLE_ROW,
  PlatformTableEmptyRow,
  PlatformTableShell,
} from "@/components/platform/platform-table";
import { cn } from "@/lib/utils";
import { pkr } from "@/lib/format";
import { useI18n } from "@/components/language-provider";
import type { TFunction } from "@/lib/i18n/types";

type Props = {
  payload: InsightsPagePayload;
  initialTab: InsightsTab | null;
  financialYears: FinancialYear[];
};

function periodLabel(period: DashboardPeriod, t: TFunction) {
  if (period === "daily") return t("period.daily");
  if (period === "weekly") return t("period.weekly");
  return t("period.monthly");
}

function periodHint(period: DashboardPeriod, t: TFunction) {
  if (period === "daily") return t("period.vsPriorDay");
  if (period === "weekly") return t("period.vsPriorWeek");
  return t("period.vsPriorMonth");
}

function failedFbrFromAlerts(alerts: InsightsAlert[]) {
  const msg = alerts.find((a) => a.id === "fbr-queue")?.message ?? "";
  const m = msg.match(/(\d+) failed FBR/);
  return m ? Number(m[1]) : 0;
}

function FbrAlertBanner({
  postedPendingFbr,
  failedFbr,
}: {
  postedPendingFbr: number;
  failedFbr: number;
}) {
  const { t } = useI18n();
  return (
    <div
      className={cn(
        "flex shrink-0 flex-col gap-3 rounded-[var(--radius-card)] p-5 sm:flex-row sm:items-center sm:justify-between",
        failedFbr > 0 ? "bg-[var(--color-danger-tint)]" : "erp-card-tone-lime bg-[var(--color-lime)]"
      )}
    >
      <div className="min-w-0">
        <p className="text-sm font-medium text-[var(--color-ink)]">
          {postedPendingFbr > 0
            ? postedPendingFbr === 1
              ? t("dashboard.fbrPendingTitle", { count: postedPendingFbr })
              : t("dashboard.fbrPendingTitlePlural", { count: postedPendingFbr })
            : t("dashboard.allFiscalized")}
        </p>
        <p className="text-xs text-[var(--color-ink-2)]">
          {failedFbr > 0
            ? t("dashboard.fbrFailedBody", { count: failedFbr })
            : postedPendingFbr > 0
              ? t("dashboard.fbrRequiredBody")
              : t("dashboard.fbrNoneWaiting")}
        </p>
      </div>
      <Link
        href={failedFbr > 0 ? "/docs/sale_invoice?fbr=failed" : "/docs/sale_invoice"}
        className={cn(buttonVariants({ variant: "outline" }), "shrink-0 bg-card")}
      >
        {t("dashboard.viewInvoices")}
      </Link>
    </div>
  );
}

function SecondaryInsightsAlerts({ alerts }: { alerts: InsightsAlert[] }) {
  const { t } = useI18n();
  const rows = alerts.filter((a) => a.id !== "fbr-queue");
  if (!rows.length) return null;
  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border-subtle)] shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold text-[var(--color-ink)]">{t("insights.attention")}</CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-border p-0 pt-0">
        {rows.map((alert) => {
          const meta = ALERT_META[alert.severity];
          const Icon = meta.icon;
          return (
            <div
              key={alert.id}
              className={cn("flex items-start gap-3 px-4 py-3", meta.row)}
            >
              <Icon className="mt-0.5 size-4 shrink-0 opacity-80" aria-hidden />
              <div className="min-w-0">
                {alert.href ? (
                  <Link
                    href={alert.href}
                    className="text-sm font-medium text-foreground underline-offset-2 hover:underline"
                  >
                    {alert.message}
                  </Link>
                ) : (
                  <p className="text-sm text-foreground">{alert.message}</p>
                )}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

const ALERT_META: Record<
  InsightsAlert["severity"],
  { label: string; icon: LucideIcon; row: string; chip: string }
> = {
  danger: {
    label: "Critical",
    icon: AlertCircle,
    row: "border-destructive/20 bg-destructive/5",
    chip: "bg-destructive/10 text-destructive",
  },
  warning: {
    label: "Warning",
    icon: AlertTriangle,
    row: "border-[var(--color-warning-ink)]/20 bg-[var(--color-warning-tint)]",
    chip: "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)]",
  },
  info: {
    label: "Info",
    icon: Info,
    row: "border-border bg-muted/40",
    chip: "bg-muted text-muted-foreground",
  },
};

function SectionLabel({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="text-sm font-medium text-muted-foreground">
      {children}
    </h2>
  );
}

function InsightsEmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-4 py-14 text-center">
      <div
        className="flex size-12 items-center justify-center rounded-full border border-border bg-muted/50 text-muted-foreground"
        aria-hidden
      >
        <Icon className="size-6" strokeWidth={1.5} />
      </div>
      <div className="max-w-sm space-y-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

function ChartEmpty({ message }: { message: string }) {
  return (
    <div className="flex aspect-[16/10] min-h-[220px] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-muted/30 px-4 text-center">
      <BarChart3 className="size-8 text-muted-foreground/70" strokeWidth={1.5} aria-hidden />
      <p className="max-w-xs text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

function hasChartValues(data: Record<string, unknown>[], keys: string[]) {
  if (!data.length) return false;
  return data.some((row) => keys.some((key) => Number(row[key]) > 0));
}

const chartMargin = { top: 8, right: 8, left: 0, bottom: 0 };

const axisTick = { fill: "var(--color-ink-3)", fontSize: 12 };

function RankedAmountList({
  rows,
  emptyMessage,
}: {
  rows: { key: string; name: string; amount: string }[];
  emptyMessage: string;
}) {
  if (!rows.length) {
    return <p className="py-8 text-center text-sm text-muted-foreground">{emptyMessage}</p>;
  }
  return (
    <ul className="divide-y divide-border">
      {rows.map((row, index) => (
        <li key={row.key} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
          <span className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums text-muted-foreground"
              aria-hidden
            >
              {index + 1}
            </span>
            <span className="truncate text-sm font-medium text-foreground">{row.name}</span>
          </span>
          <span className="shrink-0 text-sm font-medium tabular-nums text-muted-foreground">{row.amount}</span>
        </li>
      ))}
    </ul>
  );
}

export function InsightsDashboard({ payload, initialTab, financialYears }: Props) {
  const { period } = useDashboardPeriod();
  const { t } = useI18n();
  const snapshot = payload.byPeriod[period];
  const [tab, setTab] = useState<InsightsTab | null>(initialTab);
  const [insightOverride, setInsightOverride] = useState<typeof snapshot.insightCard | null>(null);
  const [enhancePending, startEnhance] = useTransition();
  const [reportOpen, setReportOpen] = useState(false);
  const periodName = periodLabel(period, t);

  useEffect(() => {
    setInsightOverride(null);
  }, [period, snapshot.insightCard]);

  const card = insightOverride ?? snapshot.insightCard;

  function onEnhanceWithAi() {
    startEnhance(async () => {
      const next = await generateInsights(period);
      setInsightOverride(next);
    });
  }

  const complianceConfig = useMemo(
    () => ({
      fiscalized: { label: t("insights.chart.fiscalized"), color: "var(--color-chart-sales)" },
      pending: { label: t("insights.chart.pending"), color: "var(--color-violet)" },
      failed: { label: t("insights.chart.failed"), color: "var(--color-danger)" },
    }),
    [t]
  );

  const dualConfig = useMemo(
    () => ({
      poValue: { label: t("insights.chart.poCommitted"), color: "var(--color-violet)" },
      piSpend: { label: t("insights.chart.netPi"), color: "var(--color-chart-sales)" },
    }),
    [t]
  );

  const salesMeterTone =
    snapshot.sales && snapshot.sales.fiscalizationRate >= 80
      ? "is-good"
      : snapshot.sales && snapshot.sales.fiscalizationRate >= 50
        ? "is-mid"
        : "is-bad";

  if (!payload.perms.canViewInsights) {
    return (
      <Card className="rounded-[var(--radius-card)] border-border shadow-none">
        <CardContent className="p-0">
          <InsightsEmptyState
            icon={Lock}
            title={t("insights.unavailable")}
            description="You do not have permission to view analytics for this company. Contact your administrator if you need access."
          />
        </CardContent>
      </Card>
    );
  }

  if (!tab) {
    return (
      <Card className="rounded-[var(--radius-card)] border-border shadow-none">
        <CardContent className="p-0">
          <InsightsEmptyState
            icon={Lock}
            title={t("insights.noModules")}
            description="Ask your administrator for sales or purchase view access to use Insights."
          />
        </CardContent>
      </Card>
    );
  }

  const essentials = snapshot.essentials;
  const sales = snapshot.sales;
  const purchases = snapshot.purchases;
  const topKpiClass = "min-w-0 flex-1 basis-0";
  const hint = periodHint(period, t);
  const postedPendingFbr = essentials.salesBacklog ?? sales?.backlogAll ?? 0;
  const failedFbrAll = failedFbrFromAlerts(payload.alerts);

  const highlightsSection = (
    <Card className="min-h-0 rounded-[var(--radius-card)] border-[var(--color-border-subtle)] shadow-none xl:flex-1">
      <CardHeader className="space-y-2 pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-[var(--color-ink-3)]" aria-hidden />
            <CardTitle className="text-xl text-[var(--color-ink)]">{t("insights.highlights")}</CardTitle>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="bg-card"
            disabled={enhancePending}
            onClick={onEnhanceWithAi}
          >
            {enhancePending ? t("insights.enhancing") : t("insights.enhanceAi")}
          </Button>
        </div>
        <p className="text-xs text-[var(--color-ink-3)]">{card.disclaimer}</p>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="leading-relaxed text-[var(--color-ink)]">{card.summary}</p>
        {card.bullets.length > 0 ? (
          <ul className="space-y-3 border-t border-[var(--color-border-subtle)] pt-4">
            {card.bullets.map((bullet, index) => (
              <li key={index} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-[var(--color-ink-2)]">{bullet.text}</span>
                {bullet.actionHref ? (
                  <Link
                    href={bullet.actionHref}
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0 bg-card")}
                  >
                    {bullet.actionLabel || t("common.view")}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );

  const moduleTabs = (
    <div
      className="inline-flex w-full max-w-sm rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-1 shadow-none"
      role="tablist"
      aria-label={t("insights.modulesAria")}
    >
      {payload.perms.canViewSales ? (
        <button
          type="button"
          role="tab"
          aria-selected={tab === "sales"}
          className={cn(
            "flex-1 rounded-[calc(var(--radius-card)-4px)] px-3 py-2 text-sm font-medium transition-[color,background-color]",
            tab === "sales"
              ? "bg-[var(--color-violet-soft)] text-[var(--color-ink)]"
              : "text-[var(--color-ink-3)] hover:text-[var(--color-ink)]"
          )}
          onClick={() => setTab("sales")}
        >
          {t("insights.salesFbr")}
        </button>
      ) : null}
      {payload.perms.canViewPurchases ? (
        <button
          type="button"
          role="tab"
          aria-selected={tab === "purchases"}
          className={cn(
            "flex-1 rounded-[calc(var(--radius-card)-4px)] px-3 py-2 text-sm font-medium transition-[color,background-color]",
            tab === "purchases"
              ? "bg-[var(--color-violet-soft)] text-[var(--color-ink)]"
              : "text-[var(--color-ink-3)] hover:text-[var(--color-ink)]"
          )}
          onClick={() => setTab("purchases")}
        >
          {t("insights.purchasesTab")}
        </button>
      ) : null}
    </div>
  );

  return (
    <InsightsAssistantProvider tab={tab} perms={payload.perms}>
    <div className="flex min-w-0 flex-col gap-4 pb-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {moduleTabs}
        <div className="flex flex-wrap items-center gap-2">
          {payload.perms.canGenerateReport ? (
            <Button
              type="button"
              variant="outline"
              className="shrink-0 bg-card"
              onClick={() => setReportOpen(true)}
            >
              Generate report
            </Button>
          ) : null}
          {essentials.canLinkDashboard ? (
            <Link href="/" className={cn(buttonVariants({ variant: "outline" }), "shrink-0 bg-card")}>
              Open dashboard
            </Link>
          ) : null}
        </div>
      </div>
      <ReportExportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        financialYears={financialYears}
        canGenerateReport={payload.perms.canGenerateReport}
        canUseAi={payload.perms.canAskAi}
      />

      {tab === "sales" && sales ? (
        <div className="flex flex-col gap-4">
          <div className="flex min-w-0 items-stretch gap-2 sm:gap-3">
            <KpiCard
              compact
              tone="lime"
              title="Gross posted"
              value={sales.grossPosted}
              hint={`${periodName} · posted sales`}
              icon={Wallet}
              className={topKpiClass}
            />
            <KpiCard
              compact
              title="Posted eligible"
              value={String(sales.eligiblePosted)}
              hint={`${sales.fiscalizedCount} fiscalized`}
              icon={FileText}
              className={topKpiClass}
            />
            <KpiCard
              compact
              tone="violet"
              title="Fiscalization"
              value={`${sales.fiscalizationRate}%`}
              hint={hint}
              icon={TrendingUp}
              className={topKpiClass}
              footer={
                <div className={cn("erp-meter mt-1", salesMeterTone)}>
                  <span style={{ width: `${Math.min(100, sales.fiscalizationRate)}%` }} />
                </div>
              }
            />
            <KpiCard
              compact
              tone="ink"
              title="Pending FBR"
              value={String(postedPendingFbr)}
              hint="Posted awaiting fiscalization"
              icon={FileText}
              className={topKpiClass}
            />
          </div>

          <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(280px,1fr)] xl:items-stretch">
            <Card className="min-w-0 rounded-[var(--radius-card)] border-[var(--color-border-subtle)] shadow-none xl:h-full">
              <CardHeader className="pb-2">
                <CardTitle className="text-xl sm:text-2xl text-[var(--color-ink)]">{t("insights.fbrTrend")}</CardTitle>
                <p className="text-sm text-[var(--color-ink-3)]">Fiscalized, pending, and failed by bucket</p>
              </CardHeader>
              <CardContent className="flex min-h-0 min-w-0 flex-1 flex-col pt-2">
                {hasChartValues(sales.chartCompliance, ["fiscalized", "pending", "failed"]) ? (
                  <ChartContainer
                    config={complianceConfig}
                    className="aspect-[16/9] min-h-[200px] w-full sm:min-h-[220px] xl:aspect-auto xl:min-h-0 xl:flex-1"
                  >
                    <ChartBarChart data={sales.chartCompliance} margin={chartMargin}>
                      <CartesianGrid vertical={false} stroke="var(--color-border-subtle)" strokeDasharray="4 4" />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={10}
                        tick={axisTick}
                        minTickGap={12}
                        interval="preserveStartEnd"
                      />
                      <YAxis tickLine={false} axisLine={false} width={36} tick={axisTick} allowDecimals={false} />
                      <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
                      <Bar
                        dataKey="fiscalized"
                        stackId="a"
                        fill="var(--color-chart-sales)"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={42}
                      />
                      <Bar dataKey="pending" stackId="a" fill="var(--color-violet)" maxBarSize={42} />
                      <Bar
                        dataKey="failed"
                        stackId="a"
                        fill="var(--color-danger)"
                        radius={[0, 0, 4, 4]}
                        maxBarSize={42}
                      />
                    </ChartBarChart>
                  </ChartContainer>
                ) : (
                  <ChartEmpty message="No compliance activity in this period yet." />
                )}
              </CardContent>
            </Card>

            <div className="flex min-w-0 flex-col gap-4 xl:h-full xl:min-h-0">
              <FbrAlertBanner postedPendingFbr={postedPendingFbr} failedFbr={failedFbrAll} />
              {highlightsSection}
              <SecondaryInsightsAlerts alerts={payload.alerts} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4 md:items-stretch">
            <KpiCard
              compact
              title="Sales tax (fiscalized)"
              value={sales.outputTaxFiscalized}
              hint="Output tax accepted"
              icon={Wallet}
              className="h-full"
            />
            <KpiCard
              compact
              title="Failed (period)"
              value={String(sales.failedPeriod)}
              hint={`${periodName} submissions`}
              icon={AlertCircle}
              className="h-full"
            />
            <KpiCard compact className="h-full" title="Returns (posted)" value={String(sales.returnsCount)} hint={periodName} />
            <KpiCard compact className="h-full" title="Draft invoices" value={String(sales.draftCount)} hint="Not posted" />
          </div>

          <section className="space-y-3">
            <SectionLabel>Revenue trend</SectionLabel>
            <Card className="min-w-0 rounded-[var(--radius-card)] border-[var(--color-border-subtle)] shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-semibold text-[var(--color-ink)]">Gross sales &amp; fiscalized tax</CardTitle>
                <p className="text-sm text-[var(--color-ink-3)]">
                  Posted gross <span className="tabular-nums font-medium text-[var(--color-ink)]">{sales.grossPosted}</span>
                </p>
              </CardHeader>
              <CardContent>
                {hasChartValues(sales.chartRevenue, ["gross", "tax"]) ? (
                  <ChartContainer
                    config={{
                      gross: { label: "Gross", color: "var(--color-chart-sales)" },
                      tax: { label: "Tax", color: "var(--color-violet)" },
                    }}
                    className="aspect-[16/10] w-full min-h-[220px]"
                  >
                    <ChartBarChart data={sales.chartRevenue} margin={chartMargin}>
                      <CartesianGrid vertical={false} stroke="var(--color-border-subtle)" strokeDasharray="4 4" />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={10}
                        tick={axisTick}
                        minTickGap={12}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        width={64}
                        tick={axisTick}
                        tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                      />
                      <ChartTooltip
                        cursor={false}
                        content={<ChartTooltipContent formatter={(v) => pkr(Number(v))} />}
                      />
                      <Bar dataKey="gross" fill="var(--color-chart-sales)" radius={[7, 7, 7, 7]} maxBarSize={42} />
                      <Bar dataKey="tax" fill="var(--color-violet)" radius={[7, 7, 7, 7]} maxBarSize={42} />
                    </ChartBarChart>
                  </ChartContainer>
                ) : (
                  <ChartEmpty message="No posted sales in this period to chart yet." />
                )}
              </CardContent>
            </Card>
          </section>

          <section className="space-y-3">
            <SectionLabel>Details</SectionLabel>
            <div className="grid min-w-0 gap-4 xl:grid-cols-2">
              <Card className="min-w-0 rounded-[var(--radius-card)] border-[var(--color-border-subtle)] shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-semibold text-[var(--color-ink)]">Top PRAL errors (90d)</CardTitle>
                </CardHeader>
                <CardContent className="p-0 sm:p-6 sm:pt-0">
                  <div className="erp-table-scroll max-h-[min(360px,50vh)] overflow-auto">
                    <PlatformTableShell embedded aria-label="Top PRAL errors">
                      <thead className="sticky top-0 z-10 bg-card">
                        <tr>
                          <th className={cn(PLATFORM_TABLE_HEAD, "bg-card")}>Code</th>
                          <th className={cn(PLATFORM_TABLE_HEAD, "bg-card text-right")}>Count</th>
                          <th className={cn(PLATFORM_TABLE_HEAD, "bg-card")}>Sample</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sales.topErrors.length ? (
                          sales.topErrors.map((row) => (
                            <tr key={row.code} className={PLATFORM_TABLE_ROW}>
                              <td className={cn(PLATFORM_TABLE_CELL, "font-mono text-xs")}>{row.code}</td>
                              <td className={cn(PLATFORM_TABLE_CELL, "text-right tabular-nums font-medium")}>{row.count}</td>
                              <td className={cn(PLATFORM_TABLE_CELL, "text-muted-foreground")}>{row.sampleMessage}</td>
                            </tr>
                          ))
                        ) : (
                          <PlatformTableEmptyRow colSpan={3}>
                            No failed submissions in the lookback window.
                          </PlatformTableEmptyRow>
                        )}
                      </tbody>
                    </PlatformTableShell>
                  </div>
                </CardContent>
              </Card>

              <Card className="min-w-0 rounded-[var(--radius-card)] border-border shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-semibold text-foreground">{t("insights.topCustomers")}</CardTitle>
                  <p className="text-sm text-muted-foreground">{periodName} period</p>
                </CardHeader>
                <CardContent>
                  <RankedAmountList
                    rows={sales.topCustomers.map((row) => ({
                      key: String(row.rank),
                      name: row.name,
                      amount: row.amount,
                    }))}
                    emptyMessage="No posted customer revenue in this period."
                  />
                </CardContent>
              </Card>
            </div>
          </section>
        </div>
      ) : null}

      {tab === "purchases" && purchases ? (
        <div className="flex flex-col gap-4">
          <div className="flex min-w-0 items-stretch gap-2 sm:gap-3">
            <KpiCard
              compact
              tone="lime"
              title="Net PI spend"
              value={purchases.netPiSpend}
              hint={`${periodName} · posted`}
              icon={Wallet}
              className={topKpiClass}
            />
            <KpiCard
              compact
              title="PO count (posted)"
              value={String(purchases.poCount)}
              hint={periodName}
              icon={ShoppingCart}
              className={topKpiClass}
            />
            <KpiCard
              compact
              tone="violet"
              title="PO committed"
              value={purchases.poCommitted}
              hint={hint}
              className={topKpiClass}
            />
            <KpiCard
              compact
              tone={purchases.grnWithoutPi > 0 ? "ink" : "white"}
              title="GRN without PI"
              value={String(purchases.grnWithoutPi)}
              hint="Needs invoicing"
              icon={AlertCircle}
              className={topKpiClass}
            />
          </div>

          <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(280px,1fr)] xl:items-stretch">
            <Card className="min-w-0 rounded-[var(--radius-card)] border-[var(--color-border-subtle)] shadow-none xl:h-full">
              <CardHeader className="pb-2">
                <CardTitle className="text-xl sm:text-2xl text-[var(--color-ink)]">PO vs PI spend</CardTitle>
                <p className="text-sm text-[var(--color-ink-3)]">{periodName} buckets</p>
              </CardHeader>
              <CardContent className="flex min-h-0 min-w-0 flex-1 flex-col pt-2">
                {hasChartValues(purchases.chartCommitmentVsSpend, ["poValue", "piSpend"]) ? (
                  <ChartContainer
                    config={dualConfig}
                    className="aspect-[16/9] min-h-[200px] w-full sm:min-h-[220px] xl:aspect-auto xl:min-h-0 xl:flex-1"
                  >
                    <ChartBarChart data={purchases.chartCommitmentVsSpend} margin={chartMargin}>
                      <CartesianGrid vertical={false} stroke="var(--color-border-subtle)" strokeDasharray="4 4" />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={10}
                        tick={axisTick}
                        minTickGap={12}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        width={64}
                        tick={axisTick}
                        tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                      />
                      <ChartTooltip
                        cursor={false}
                        content={<ChartTooltipContent formatter={(v) => pkr(Number(v))} />}
                      />
                      <Bar dataKey="poValue" fill="var(--color-violet)" radius={[7, 7, 7, 7]} maxBarSize={42} />
                      <Bar dataKey="piSpend" fill="var(--color-chart-sales)" radius={[7, 7, 7, 7]} maxBarSize={42} />
                    </ChartBarChart>
                  </ChartContainer>
                ) : (
                  <ChartEmpty message="No purchase activity in this period to chart yet." />
                )}
              </CardContent>
            </Card>

            <div className="flex min-w-0 flex-col gap-4 xl:h-full xl:min-h-0">
              <div
                className={cn(
                  "flex shrink-0 flex-col gap-3 rounded-[var(--radius-card)] p-5 sm:flex-row sm:items-center sm:justify-between",
                  purchases.openPoCount > 0
                    ? "erp-card-tone-lime bg-[var(--color-lime)]"
                    : "border border-[var(--color-border-subtle)] bg-card"
                )}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--color-ink)]">
                    {purchases.openPoCount > 0
                      ? `${purchases.openPoCount} open posted PO${purchases.openPoCount === 1 ? "" : "s"} without GRN`
                      : "No open posted POs"}
                  </p>
                  <p className="text-xs text-[var(--color-ink-2)]">
                    {purchases.grnWithoutPi > 0
                      ? `${purchases.grnWithoutPi} GRN${purchases.grnWithoutPi === 1 ? "" : "s"} still need a purchase invoice.`
                      : "Procurement chain is up to date for posted documents."}
                  </p>
                </div>
                <Link
                  href="/docs/purchase_order"
                  className={cn(buttonVariants({ variant: "outline" }), "shrink-0 bg-card")}
                >
                  View POs
                </Link>
              </div>
              {highlightsSection}
              <SecondaryInsightsAlerts alerts={payload.alerts} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4 md:items-stretch">
            <KpiCard compact className="h-full" title="Open POs" value={String(purchases.openPoCount)} hint="Without GRN" />
            <KpiCard compact className="h-full" title="GRN count" value={String(purchases.grnCount)} hint={periodName} />
            <KpiCard compact className="h-full" title="Direct PI %" value={`${purchases.directPiPct}%`} hint="Posted PIs" />
            <KpiCard compact className="h-full" title="Procurement funnel" value={`${purchases.funnel.pi} PI`} hint={`${purchases.funnel.po} PO · ${purchases.funnel.grn} GRN`} />
          </div>

          <section className="space-y-3">
            <SectionLabel>Procurement snapshot</SectionLabel>
            <Card className="min-w-0 rounded-[var(--radius-card)] border-[var(--color-border-subtle)] shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-semibold text-[var(--color-ink)]">Posted document funnel</CardTitle>
                <p className="text-sm text-[var(--color-ink-3)]">Counts in the current period window</p>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-3 gap-3">
                  {(
                    [
                      { label: "PO", value: purchases.funnel.po },
                      { label: "GRN", value: purchases.funnel.grn },
                      { label: "PI", value: purchases.funnel.pi },
                    ] as const
                  ).map((step) => (
                    <div
                      key={step.label}
                      className="flex flex-col items-center justify-center gap-1 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-field)] px-3 py-5"
                    >
                      <p className="text-2xl font-semibold tabular-nums tracking-tight text-[var(--color-ink)]">{step.value}</p>
                      <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-ink-3)]">{step.label}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </section>

          <section className="space-y-3">
            <SectionLabel>Details</SectionLabel>
            <div className="grid min-w-0 gap-4 xl:grid-cols-2">
              <Card className="min-w-0 rounded-[var(--radius-card)] border-border shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-semibold text-foreground">Open purchase orders</CardTitle>
                </CardHeader>
                <CardContent className="p-0 sm:p-6 sm:pt-0">
                  <div className="erp-table-scroll max-h-[min(360px,50vh)] overflow-auto">
                    <PlatformTableShell embedded aria-label="Open purchase orders">
                      <thead className="sticky top-0 z-10 bg-card">
                        <tr>
                          <th className={cn(PLATFORM_TABLE_HEAD, "bg-card")}>PO</th>
                          <th className={cn(PLATFORM_TABLE_HEAD, "bg-card")}>Vendor</th>
                          <th className={cn(PLATFORM_TABLE_HEAD, "bg-card text-right")}>Age</th>
                          <th className={cn(PLATFORM_TABLE_HEAD, "bg-card text-right")}>Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {purchases.openPos.length ? (
                          purchases.openPos.map((row) => (
                            <tr key={row.number} className={PLATFORM_TABLE_ROW}>
                              <td className={PLATFORM_TABLE_CELL}>
                                <Link href={row.href} className="font-medium text-foreground hover:underline">
                                  {row.number}
                                </Link>
                              </td>
                              <td className={cn(PLATFORM_TABLE_CELL, "text-muted-foreground")}>{row.vendor}</td>
                              <td className={cn(PLATFORM_TABLE_CELL, "text-right tabular-nums")}>{row.ageDays}d</td>
                              <td className={cn(PLATFORM_TABLE_CELL, "text-right tabular-nums font-medium")}>{row.value}</td>
                            </tr>
                          ))
                        ) : (
                          <PlatformTableEmptyRow colSpan={4}>
                            No open posted POs without GRN.
                          </PlatformTableEmptyRow>
                        )}
                      </tbody>
                    </PlatformTableShell>
                  </div>
                </CardContent>
              </Card>

              <Card className="min-w-0 rounded-[var(--radius-card)] border-border shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-semibold text-foreground">Top vendors (net PI spend)</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    PDF import:{" "}
                    <span className="tabular-nums">{purchases.importFunnel.uploaded}</span> uploads ·{" "}
                    <span className="tabular-nums">{purchases.importFunnel.extracted}</span> extracted ·{" "}
                    <span className="tabular-nums">{purchases.importFunnel.draftLinked}</span> linked ·{" "}
                    <span className="tabular-nums">{purchases.importFunnel.posted}</span> posted
                  </p>
                </CardHeader>
                <CardContent>
                  <RankedAmountList
                    rows={purchases.topVendors.map((row) => ({
                      key: row.name,
                      name: row.name,
                      amount: row.spend,
                    }))}
                    emptyMessage="No vendor spend in this period."
                  />
                </CardContent>
              </Card>
            </div>
          </section>
        </div>
      ) : null}
    </div>
    </InsightsAssistantProvider>
  );
}
