"use client";

import { useI18n } from "@/components/language-provider";
import { useId, useMemo } from "react";
import { AlertTriangle, ChevronRight, FileInput, PackageCheck } from "lucide-react";
import { Bar, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { DashboardSalesChartSkeleton } from "@/components/dashboard-skeleton";
import { AppLink } from "@/components/loading/app-link";
import { KpiSparkline } from "@/components/ui/area-chart-kpi-card";
import {
  ChartBarChart,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { pkr } from "@/lib/format";
import type { PurchasesInsightData } from "@/lib/insights-hub/types";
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

const VIOLET_BAR_GRADIENTS = [
  { top: "#ece5fe", bottom: "#c4b2f7" },
  { top: "#d8cbfb", bottom: "#9b80ee" },
  { top: "#b7a4f4", bottom: "#6b47dc" },
] as const;

export function PurchasesSpendKpiWidget({
  data,
  ctx,
}: {
  data: PurchasesInsightData;
  ctx: WidgetRenderContext;
}) {
  const hint = usePeriodCompareHint(ctx.period);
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
            {is2Up ? mobileKpiPkr(data.netSpend) : pkr(data.netSpend)}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <DeltaPill delta={data.spendDeltaPct} invertGood />
            <span className="truncate text-[11px] text-[var(--color-ink-2)]">{hint}</span>
          </div>
        </div>

        {!is2Up ? (
          <div className="grid grid-cols-2 gap-2">
            <div className={cn(INNER_CHIP, "bg-black/[0.06] px-2.5 py-1.5")}>
              <span className="block text-[10px] text-[var(--color-ink-2)]">Posted bills</span>
              <span className="mt-0.5 block truncate text-xs font-semibold tabular-nums text-[var(--color-ink)]">
                {data.piCount} {data.piCount === 1 ? "bill" : "bills"}
              </span>
            </div>
            <div className={cn(INNER_CHIP, "bg-black/[0.06] px-2.5 py-1.5")}>
              <span className="block text-[10px] text-[var(--color-ink-2)]">Open POs</span>
              <span className="mt-0.5 block truncate text-xs font-semibold tabular-nums text-[var(--color-ink)]">
                {data.openPoCount} · {compactPkr(data.openPoValue)}
              </span>
            </div>
          </div>
        ) : null}

        {ctx.chartsReady && data.sparkline.length > 0 ? (
          <div className="w-full pt-0.5">
            <KpiSparkline
              data={data.sparkline}
              color="var(--color-violet-deep)"
              gradientId={is2Up ? "dashWidgetPurchaseSpendMob" : "dashWidgetPurchaseSpendMobFull"}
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
            {pkr(data.netSpend)}
          </p>
          <div className="flex items-center gap-1.5">
            <DeltaPill delta={data.spendDeltaPct} invertGood />
            <span className="truncate text-[11.5px] text-[var(--color-ink-2)]">{hint}</span>
          </div>
        </div>

        <div className="flex w-[48%] shrink-0 flex-col justify-between gap-2 border-s border-black/10 ps-4">
          <div className="grid shrink-0 grid-cols-2 gap-2">
            <div className={cn(INNER_CHIP, "flex flex-col justify-center bg-black/[0.06] px-2.5 py-1.5")}>
              <span className="block truncate text-[10px] leading-tight text-[var(--color-ink-2)]">
                Posted bills
              </span>
              <span className="mt-0.5 block truncate text-xs font-semibold leading-tight tabular-nums text-[var(--color-ink)]">
                {data.piCount} {data.piCount === 1 ? "bill" : "bills"}
              </span>
            </div>
            <div className={cn(INNER_CHIP, "flex flex-col justify-center bg-black/[0.06] px-2.5 py-1.5")}>
              <span className="block truncate text-[10px] leading-tight text-[var(--color-ink-2)]">
                Open POs
              </span>
              <span className="mt-0.5 block truncate text-xs font-semibold leading-tight tabular-nums text-[var(--color-ink)]">
                {data.openPoCount} · {compactPkr(data.openPoValue)}
              </span>
            </div>
          </div>

          {ctx.chartsReady && data.sparkline.length > 0 ? (
            <div className="min-h-0 flex-1 flex items-end">
              <div className="w-full">
                <KpiSparkline
                  data={data.sparkline}
                  color="var(--color-violet-deep)"
                  gradientId="dashWidgetPurchaseSpendWide"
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
          {pkr(data.netSpend)}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <DeltaPill delta={data.spendDeltaPct} invertGood />
          <span className="truncate text-[11px] text-[var(--color-ink-2)]">{hint}</span>
          {isMedium ? (
            <span className="ms-auto rounded-full bg-black/[0.07] px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-[var(--color-ink)]">
              {data.piCount} bills
            </span>
          ) : null}
        </div>
      </div>

      {ctx.chartsReady && data.sparkline.length > 0 ? (
        <div className="mt-auto w-full pt-1">
          <KpiSparkline
            data={data.sparkline}
            color="var(--color-violet-deep)"
            gradientId="dashWidgetPurchaseSpend"
            formatTooltip={(v) => pkr(v)}
            height={34}
            isAnimationActive={!ctx.reducedMotion}
          />
        </div>
      ) : null}
    </div>
  );
}

export function PurchasesPayablesKpiWidget({
  data,
  ctx,
}: {
  data: PurchasesInsightData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const isWide = !ctx.isMobile && ctx.cols >= 6;
  const overdueShare =
    data.payableAmount > 0 ? Math.min(100, Math.round((data.overdueAmount / data.payableAmount) * 100)) : 0;
  const ringColor = data.overdueCount > 0 ? "#f4a574" : "var(--color-lime-strong)";

  if (ctx.isMobile) {
    const is2Up = ctx.tier === "compact";
    if (is2Up) {
      return (
        <div className="flex h-full flex-col justify-between gap-2.5">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-1.5">
              <p className="text-[18px] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-white">
                {mobileKpiPkr(data.payableAmount)}
              </p>
              <span
                className={cn(
                  "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                  data.overdueCount > 0
                    ? "bg-[#f4a574]/25 text-[#ffd4b8]"
                    : "bg-[var(--color-lime)]/20 text-[var(--color-lime)]"
                )}
              >
                {overdueShare}%
              </span>
            </div>
            <p className="text-[11px] leading-snug tabular-nums text-white/75">
              {data.overdueCount > 0
                ? t("dashboard.w.overdueBills", { count: data.overdueCount, amount: compactPkr(data.overdueAmount) })
                : t("dashboard.w.billsUnder30")}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[10.5px] tabular-nums text-white/75">
            <span>{data.piCount} {t("dashboard.w.bills")}</span>
            <span>{data.openPoCount} {t("dashboard.w.openPos")}</span>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[22px] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-white">
              {pkr(data.payableAmount)}
            </p>
            <p className="flex items-center gap-1.5 text-xs tabular-nums text-white/80">
              {data.overdueCount > 0 ? (
                <>
                  <AlertTriangle className="size-3.5 shrink-0 text-[#f4a574]" aria-hidden />
                  <span className="truncate text-[#ffd4b8]">
                    {data.overdueCount} bills &gt;30d ({compactPkr(data.overdueAmount)})
                  </span>
                </>
              ) : (
                <span className="truncate text-white/75">{t("dashboard.w.allBills30")}</span>
              )}
            </p>
          </div>
          <RadialRing
            percent={overdueShare}
            size={48}
            strokeWidth={5}
            color={ringColor}
            trackColor="rgba(255,255,255,0.14)"
            dark
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className={cn(INNER_CHIP, "bg-white/[0.08] px-3 py-2")}>
            <span className="block text-[10px] text-white/65">{t("dashboard.w.bills")}</span>
            <span className="mt-0.5 block text-sm font-bold tabular-nums text-white">{data.piCount}</span>
          </div>
          <div className={cn(INNER_CHIP, "bg-white/[0.08] px-3 py-2")}>
            <span className="block text-[10px] text-white/65">{t("dashboard.w.openPos")}</span>
            <span className="mt-0.5 block text-sm font-bold tabular-nums text-white">{data.openPoCount}</span>
          </div>
        </div>
      </div>
    );
  }

  if (isWide) {
    return (
      <div className="flex h-full min-h-0 items-center justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="truncate text-[clamp(1.5rem,7cqi,2.15rem)] font-semibold leading-none tracking-[-0.035em] tabular-nums text-white">
            {pkr(data.payableAmount)}
          </p>
          <p className="flex items-center gap-1.5 text-xs tabular-nums text-white/80">
            {data.overdueCount > 0 ? (
              <>
                <AlertTriangle className="size-3.5 shrink-0 text-[#f4a574]" aria-hidden />
                <span className="truncate text-[#ffd4b8]">
                  {data.overdueCount} bills &gt;30d ({pkr(data.overdueAmount)})
                </span>
              </>
            ) : (
              <span className="truncate text-white/75">{t("dashboard.w.allBills30")}</span>
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3.5 border-s border-white/12 ps-4">
          <div className="grid grid-cols-2 gap-2">
            <div className={cn(INNER_CHIP, "bg-white/[0.08] px-3 py-2 text-center")}>
              <span className="block text-[10px] text-white/65">{t("dashboard.w.bills")}</span>
              <span className="mt-0.5 block text-sm font-bold tabular-nums text-white">{data.piCount}</span>
            </div>
            <div className={cn(INNER_CHIP, "bg-white/[0.08] px-3 py-2 text-center")}>
              <span className="block text-[10px] text-white/65">{t("dashboard.w.openPos")}</span>
              <span className="mt-0.5 block text-sm font-bold tabular-nums text-white">{data.openPoCount}</span>
            </div>
          </div>
          <div className="flex flex-col items-center gap-1">
            <RadialRing
              percent={overdueShare}
              size={54}
              strokeWidth={5}
              color={ringColor}
              trackColor="rgba(255,255,255,0.14)"
              dark
            />
            <span className="text-[10px] text-white/65">{t("dashboard.w.aged30")}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 items-center justify-between gap-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="truncate text-[clamp(1.3rem,10cqi,1.85rem)] font-semibold leading-none tracking-[-0.035em] tabular-nums text-white">
          {pkr(data.payableAmount)}
        </p>
        <p className="truncate text-[11px] tabular-nums text-white/75">
          {data.overdueCount > 0 ? t("dashboard.w.overdueBills", { count: data.overdueCount, amount: compactPkr(data.overdueAmount) }) : t("dashboard.w.billsUnder30")}
        </p>
      </div>
      <RadialRing
        percent={overdueShare}
        size={48}
        strokeWidth={5}
        color={ringColor}
        trackColor="rgba(255,255,255,0.14)"
        dark
      />
    </div>
  );
}

export function PurchasesSpendChartWidget({
  data,
  ctx,
}: {
  data: PurchasesInsightData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const gradientBaseId = useId().replace(/:/g, "");
  const hasSpend = data.chart.some((p) => p.value > 0);
  const maxVal = useMemo(() => Math.max(1, ...data.chart.map((p) => p.value)), [data.chart]);
  const config = useMemo(
    () => ({ value: { label: "Net PI Spend", color: "var(--color-violet-deep)" } }),
    []
  );

  if (!ctx.chartsReady) {
    return <DashboardSalesChartSkeleton compact={ctx.rows <= 3} />;
  }

  if (!hasSpend) {
    return (
      <WidgetEmptyState
        title={t("dashboard.w.noSpend")}
        hint={t("dashboard.w.noSpendHint")}
        ctaLabel={t("dashboard.w.openPurchases")}
        ctaHref="/docs/purchase_invoice"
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
            {pkr(data.netSpend)}
          </p>
          <DeltaPill delta={data.spendDeltaPct} invertGood />
        </div>
        <span className="rounded-full bg-[var(--color-field)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
          {data.piCount} bills · Open POs <strong className="text-foreground">{ctx.isMobile ? compactPkr(data.openPoValue) : pkr(data.openPoValue)}</strong>
        </span>
      </div>

      <ChartContainer
        config={config}
        className={cn(
          "ltr-isolate w-full aspect-auto [&_.recharts-cartesian-axis-tick_text]:[font-variant-numeric:tabular-nums]",
          ctx.isMobile ? "h-[195px]" : "min-h-0 flex-1"
        )}
      >
        <ChartBarChart
          data={data.chart}
          margin={ctx.isMobile ? { top: 6, right: 4, left: 2, bottom: 0 } : { top: 8, right: 6, left: 0, bottom: 0 }}
        >
          <defs>
            {VIOLET_BAR_GRADIENTS.map((g, i) => (
              <linearGradient key={i} id={`${gradientBaseId}-v${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={g.top} />
                <stop offset="100%" stopColor={g.bottom} />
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
            radius={[6, 6, 0, 0]}
            maxBarSize={36}
            animationDuration={420}
            isAnimationActive={!ctx.reducedMotion}
          >
            {data.chart.map((pt, idx) => {
              const ratio = pt.value / maxVal;
              const tier = ratio < 0.35 ? 0 : ratio < 0.7 ? 1 : 2;
              return <Cell key={`${pt.label}-${idx}`} fill={`url(#${gradientBaseId}-v${tier})`} />;
            })}
          </Bar>
        </ChartBarChart>
      </ChartContainer>
    </div>
  );
}

export function PurchasesPipelineWidget({
  data,
  ctx,
}: {
  data: PurchasesInsightData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const maxVal = Math.max(1, ...data.pipeline.map((p) => p.value));
  const compactAmount = ctx.isMobile || ctx.cols <= 4;
  const showConnectors = !ctx.isMobile && ctx.cols >= 6;
  const stageHref: Record<string, string> = {
    po: "/docs/purchase_order",
    grn: "/docs/goods_receipt",
    pi: "/docs/purchase_invoice",
  };
  const poTotal = data.pipeline[0]?.value ?? 0;

  if (ctx.isMobile) {
    return (
      <div className="flex flex-col gap-2.5">
        <div className="grid grid-cols-3 gap-2">
          {data.pipeline.map((step, idx) => {
            const pct = Math.max(step.value > 0 ? 10 : 0, Math.round((step.value / maxVal) * 100));
            return (
              <AppLink
                key={step.stage}
                href={stageHref[step.stage] ?? "/docs/purchase_order"}
                title={`${step.label}: ${pkr(step.value)} (${step.count})`}
                className={cn(
                  INNER_PANEL,
                  "flex min-h-[78px] min-w-0 flex-col justify-between bg-[var(--color-field)] p-2.5 transition-[background-color,transform] active:scale-[0.98]"
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[11.5px] font-semibold text-foreground">{step.label}</span>
                  <span className="shrink-0 rounded-full bg-card px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                    {step.count}
                  </span>
                </div>
                <div className="mt-2 space-y-1.5">
                  <p className="truncate text-[13px] font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
                    {compactPkr(step.value)}
                  </p>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-card">
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width] duration-300",
                        idx === 0
                          ? "bg-[var(--color-violet)]"
                          : idx === 1
                            ? "bg-[var(--color-violet-deep)]"
                            : "bg-[var(--color-forest)]"
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </AppLink>
            );
          })}
        </div>

        <div
          className={cn(
            INNER_CHIP,
            "flex items-center justify-between gap-2 bg-[var(--color-field)]/70 px-3 py-2 text-[11.5px] text-muted-foreground tabular-nums"
          )}
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <PackageCheck className="size-3.5 shrink-0 text-[var(--color-violet-deep)]" aria-hidden />
            Open POs: <strong className="text-foreground">{data.openPoCount}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 truncate">
            <FileInput className="size-3.5 shrink-0 text-[var(--color-forest)]" aria-hidden />
            <strong className="text-foreground">{mobileKpiPkr(data.openPoValue)}</strong>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-2.5">
      <div className="flex min-h-0 flex-1 items-stretch gap-1.5">
        {data.pipeline.map((step, idx) => {
          const pct = Math.max(step.value > 0 ? 10 : 0, Math.round((step.value / maxVal) * 100));
          const ratioLabel =
            idx > 0 && poTotal > 0 ? t("dashboard.w.pctOfPo", { pct: Math.round((step.value / poTotal) * 100) }) : t("dashboard.w.committed");
          return (
            <div key={step.stage} className="flex min-w-0 flex-1 items-center gap-1.5">
              <AppLink
                href={stageHref[step.stage] ?? "/docs/purchase_order"}
                title={`${step.label}: ${pkr(step.value)} (${step.count})`}
                className={cn(
                  INNER_PANEL,
                  "flex h-full min-w-0 flex-1 flex-col justify-between bg-[var(--color-field)] p-3 transition-[background-color,transform] hover:bg-muted active:scale-[0.98]"
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-semibold text-foreground">{step.label}</span>
                  <span className="shrink-0 rounded-full bg-card px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-muted-foreground">
                    {step.count}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <p
                    className={cn(
                      "truncate font-bold tracking-tight tabular-nums text-[var(--color-ink)]",
                      compactAmount ? "text-sm" : "text-lg"
                    )}
                  >
                    {compactAmount ? compactPkr(step.value) : pkr(step.value)}
                  </p>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-card">
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width] duration-300",
                        idx === 0
                          ? "bg-[var(--color-violet)]"
                          : idx === 1
                            ? "bg-[var(--color-violet-deep)]"
                            : "bg-[var(--color-forest)]"
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {showConnectors ? (
                    <span className="block truncate text-[10.5px] tabular-nums text-muted-foreground">
                      {ratioLabel}
                    </span>
                  ) : null}
                </div>
              </AppLink>
              {showConnectors && idx < data.pipeline.length - 1 ? (
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/50" aria-hidden />
              ) : null}
            </div>
          );
        })}
      </div>

      <div
        className={cn(
          INNER_CHIP,
          "flex shrink-0 items-center justify-between gap-2 bg-[var(--color-field)]/70 px-3 py-2 text-[11.5px] text-muted-foreground tabular-nums"
        )}
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          <PackageCheck className="size-3.5 shrink-0 text-[var(--color-violet-deep)]" aria-hidden />
          Open POs: <strong className="text-foreground">{data.openPoCount}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5 truncate">
          <FileInput className="size-3.5 shrink-0 text-[var(--color-forest)]" aria-hidden />
          <strong className="text-foreground">{pkr(data.openPoValue)}</strong>
        </span>
      </div>
    </div>
  );
}

export function PurchasesTopVendorsWidget({
  data,
  ctx,
}: {
  data: PurchasesInsightData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const allRows = data.topVendors.filter((v) => v.amount > 0 || v.openPos > 0);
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
        title={t("dashboard.w.noVendors")}
        hint={t("dashboard.w.noVendorsHint")}
        ctaLabel={t("dashboard.w.viewVendors")}
        ctaHref="/maintain/vendors"
      />
    );
  }

  // Sparse spotlight scaling when only 1 supplier exists
  if (allRows.length === 1) {
    const lead = allRows[0];
    return (
      <div className={cn(INNER_PANEL, "flex h-full min-h-0 flex-1 flex-col justify-between bg-[var(--color-field)]/75 p-4")}>
        <div className="flex items-center gap-3">
          <PartyAvatar name={lead.name} className="size-11 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-[var(--color-violet-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-ink)]">
                #1 Supplier
              </span>
              {lead.openPos > 0 ? (
                <span className="rounded-full bg-card px-2 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                  {lead.openPos} open PO
                </span>
              ) : null}
            </div>
            <p className="mt-1 truncate text-base font-semibold text-foreground">{lead.name}</p>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
              {pkr(lead.amount)}
            </p>
            <span className="text-xs font-semibold tabular-nums text-[var(--color-violet-deep)]">
              {lead.sharePct}% share
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-card">
            <div className="h-full rounded-full bg-[var(--color-violet-deep)]" style={{ width: "100%" }} />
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
        {mobileRows.map((v) => (
          <li
            key={v.id}
            className="flex min-w-0 items-center gap-2.5 rounded-[12px] bg-[var(--color-field)]/55 px-3 py-2.5"
          >
            <PartyAvatar name={v.name} className="size-8 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[13px] font-semibold leading-tight text-foreground">
                    {v.name}
                  </span>
                  {v.openPos > 0 ? (
                    <span className="shrink-0 rounded-full bg-[var(--color-violet-soft)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--color-ink)]">
                      {v.openPos} PO
                    </span>
                  ) : null}
                </div>
                <span className="shrink-0 text-[13px] font-semibold tabular-nums text-foreground">
                  {mobileKpiPkr(v.amount)}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-card">
                  <div
                    className="h-full rounded-full bg-[var(--color-violet-deep)] transition-[width] duration-300"
                    style={{ width: `${Math.max(5, Math.round((v.amount / mobileMax) * 100))}%` }}
                  />
                </div>
                <span className="w-8 shrink-0 text-end text-[11px] font-semibold tabular-nums text-muted-foreground">
                  {v.sharePct}%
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
        {rows.map((v) => (
          <li
            key={v.id}
            className={cn(
              "flex min-h-0 min-w-0 flex-1 items-center gap-3 transition-colors",
              scale.card
            )}
          >
            <PartyAvatar name={v.name} className={cn("shrink-0", scale.avatar)} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className={cn("truncate text-foreground", scale.title)}>
                    {v.name}
                  </span>
                  {v.openPos > 0 ? (
                    <span className="shrink-0 rounded-full bg-[var(--color-violet-soft)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--color-ink)]">
                      {v.openPos} PO
                    </span>
                  ) : null}
                </div>
                <span className={cn("shrink-0 tabular-nums text-foreground", scale.amount)}>
                  {pkr(v.amount)}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className={cn("flex-1 overflow-hidden rounded-full", scale.barHeight, scale.barTrack)}>
                  <div
                    className="h-full rounded-full bg-[var(--color-violet-deep)] transition-[width] duration-300"
                    style={{ width: `${Math.max(5, Math.round((v.amount / maxVal) * 100))}%` }}
                  />
                </div>
                <span className={cn("w-8 shrink-0 text-end font-semibold tabular-nums text-muted-foreground", scale.subtitle)}>
                  {v.sharePct}%
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
