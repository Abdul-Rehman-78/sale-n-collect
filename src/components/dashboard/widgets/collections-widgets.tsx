"use client";

import type { TFunction } from "@/lib/i18n/types";
import { useI18n } from "@/components/language-provider";
import { useCallback, useId, useMemo, useState } from "react";
import { ArrowRight, ChevronRight, FileText, Mail, Repeat } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { DashboardSalesChartSkeleton } from "@/components/dashboard-skeleton";
import { AppLink } from "@/components/loading/app-link";
import { ChartBarChart, ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { WhatsAppMonoIcon } from "@/components/ui/whatsapp-mono-icon";
import type { RecurringOverviewSummary } from "@/lib/collections/recurring/types";
import { receivablesHref } from "@/lib/collections/receivable-filters";
import { pkr } from "@/lib/format";
import type { BankRecInsightData, CollectionsInsightData } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";
import {
  compactPkr,
  INNER_CHIP,
  INNER_PANEL,
  LIST_ROW_SCALE,
  mobileKpiPkr,
  RadialRing,
  SegmentedBar,
  useFitCount,
  WidgetEmptyState,
  type WidgetRenderContext,
} from "./widget-primitives";

const COLLECTION_BAR_GRADIENTS = [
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

function collectionBarTier(value: number, min: number, max: number) {
  if (max <= 0 || value <= 0) return 0;
  const ratio = max === min ? 1 : (value - min) / (max - min);
  if (ratio < 0.28) return 1;
  if (ratio < 0.58) return 2;
  return 3;
}

export function CollectionsCashCollectedWidget({
  data,
  ctx,
}: {
  data: CollectionsInsightData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const recoveryPct =
    data.billedTotal > 0 ? Math.min(100, Math.round((data.collectedInPeriod / data.billedTotal) * 100)) : 0;
  const isWide = !ctx.isMobile && ctx.cols >= 6;
  const isTall = !ctx.isMobile && ctx.rows >= 3;
  const showRing = !ctx.isMobile && ctx.cols >= 4;

  if (ctx.isMobile) {
    const is2Up = ctx.tier === "compact";
    if (is2Up) {
      return (
        <div className="flex h-full flex-col justify-between gap-2.5">
          <div className="min-w-0 space-y-1">
            <p className="text-[18px] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-[var(--color-ink)]">
              {mobileKpiPkr(data.collectedInPeriod)}
            </p>
            <p className="truncate text-[11px] tabular-nums text-[var(--color-ink-2)]">
              All-time <strong className="text-[var(--color-ink)]">{compactPkr(data.collectedOverall)}</strong>
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1 text-[10.5px] tabular-nums text-[var(--color-ink-2)]">
              <span className="truncate">
                {data.avgDaysToCollect !== null
                  ? t("dashboard.w.avgToCollect", { count: Math.round(data.avgDaysToCollect) })
                  : t("dashboard.w.collectedPeriod")}
              </span>
              <span className="shrink-0 rounded-full bg-black/[0.08] px-1.5 py-0.5 text-[10px] font-bold text-[var(--color-ink)]">
                {recoveryPct}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10">
              <div
                className="h-full rounded-full bg-[var(--color-forest)]"
                style={{ width: `${Math.max(recoveryPct > 0 ? 5 : 0, recoveryPct)}%` }}
              />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[22px] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-[var(--color-ink)]">
              {pkr(data.collectedInPeriod)}
            </p>
            <p className="text-xs tabular-nums text-[var(--color-ink-2)]">
              All-time <strong className="text-[var(--color-ink)]">{compactPkr(data.collectedOverall)}</strong>
            </p>
          </div>
          <RadialRing
            percent={recoveryPct}
            size={48}
            strokeWidth={5}
            color="var(--color-forest)"
            trackColor="rgba(19,19,19,0.10)"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className={cn(INNER_CHIP, "bg-black/[0.06] px-2.5 py-1.5")}>
            <span className="block text-[10px] text-[var(--color-ink-2)]">{t("dashboard.w.periodBilled")}</span>
            <span className="block truncate text-xs font-semibold tabular-nums text-[var(--color-ink)]">
              {pkr(data.billedTotal)}
            </span>
          </div>
          <div className={cn(INNER_CHIP, "bg-black/[0.06] px-2.5 py-1.5")}>
            <span className="block text-[10px] text-[var(--color-ink-2)]">{t("dashboard.w.avgDays")}</span>
            <span className="block truncate text-xs font-semibold tabular-nums text-[var(--color-ink)]">
              {data.avgDaysToCollect !== null ? t("dashboard.w.daysValue", { count: Math.round(data.avgDaysToCollect) }) : "—"}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-2 overflow-hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="truncate text-[clamp(1.3rem,10cqi,2rem)] font-semibold leading-none tracking-[-0.035em] tabular-nums text-[var(--color-ink)]">
            {pkr(data.collectedInPeriod)}
          </p>
          <p className="truncate text-[11px] tabular-nums text-[var(--color-ink-2)]">
            All-time <strong className="text-[var(--color-ink)]">{compactPkr(data.collectedOverall)}</strong>
          </p>
        </div>

        {showRing ? (
          <RadialRing
            percent={recoveryPct}
            size={isWide || isTall ? 56 : 48}
            strokeWidth={5}
            color="var(--color-forest)"
            trackColor="rgba(19,19,19,0.10)"
          />
        ) : null}
      </div>

      {isWide || isTall ? (
        <div className="grid grid-cols-2 gap-2">
          <div className={cn(INNER_CHIP, "bg-black/[0.06] px-2.5 py-1.5")}>
            <span className="block text-[10px] text-[var(--color-ink-2)]">{t("dashboard.w.periodBilled")}</span>
            <span className="block truncate text-xs font-semibold tabular-nums text-[var(--color-ink)]">
              {pkr(data.billedTotal)}
            </span>
          </div>
          <div className={cn(INNER_CHIP, "bg-black/[0.06] px-2.5 py-1.5")}>
            <span className="block text-[10px] text-[var(--color-ink-2)]">{t("dashboard.w.avgDays")}</span>
            <span className="block truncate text-xs font-semibold tabular-nums text-[var(--color-ink)]">
              {data.avgDaysToCollect !== null ? t("dashboard.w.daysValue", { count: Math.round(data.avgDaysToCollect) }) : "—"}
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10.5px] tabular-nums text-[var(--color-ink-2)]">
            <span>{data.avgDaysToCollect !== null ? t("dashboard.w.avgToCollect", { count: Math.round(data.avgDaysToCollect) }) : t("dashboard.w.collectedPeriod")}</span>
            {!showRing ? <span className="font-semibold text-[var(--color-ink)]">{recoveryPct}%</span> : null}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10">
            <div
              className="h-full rounded-full bg-[var(--color-forest)]"
              style={{ width: `${Math.max(recoveryPct > 0 ? 5 : 0, recoveryPct)}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function CollectionsOutstandingWidget({
  data,
  ctx,
}: {
  data: CollectionsInsightData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const overduePct = Math.round(data.overdueShare);
  const isWideCompact = !ctx.isMobile && ctx.cols >= 6 && ctx.rows <= 2;
  const isTall = !ctx.isMobile && ctx.rows >= 3;
  const ringColor = overduePct > 30 ? "#ff7b7b" : "var(--color-lime-strong)";

  if (ctx.isMobile) {
    const is2Up = ctx.tier === "compact";
    if (is2Up) {
      return (
        <div className="flex h-full flex-col justify-between gap-2.5">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-1.5">
              <p className="text-[18px] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-white">
                {mobileKpiPkr(data.totalOutstanding)}
              </p>
              <span
                className={cn(
                  "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                  overduePct > 30
                    ? "bg-[#ff7b7b]/25 text-[#ffb4b4]"
                    : "bg-[var(--color-lime)]/20 text-[var(--color-lime)]"
                )}
              >
                {overduePct}%
              </span>
            </div>
            <p className="text-[11px] leading-snug tabular-nums text-white/75">
              {data.openCount} open ·{" "}
              <span className={data.overdueCount > 0 ? "font-semibold text-[#ff9a9a]" : ""}>
                {data.overdueCount} overdue
              </span>
            </p>
          </div>

          <div className="space-y-0.5 border-t border-white/10 pt-2 text-[10.5px] tabular-nums">
            <div className="flex items-center justify-between gap-1 text-[#ffb4b4]">
              <span className="text-white/65">{t("dashboard.w.overdue")}</span>
              <span className="font-semibold">{compactPkr(data.overdueAmount)}</span>
            </div>
            <div className="flex items-center justify-between gap-1 text-[var(--color-lime)]">
              <span className="text-white/65">{t("dashboard.w.due7dShort")}</span>
              <span className="font-semibold">{compactPkr(data.dueSoonAmount)}</span>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[22px] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-white">
              {pkr(data.totalOutstanding)}
            </p>
            <p className="text-xs tabular-nums text-white/75">
              {data.openCount} open ·{" "}
              <span className={data.overdueCount > 0 ? "font-semibold text-[#ff9a9a]" : ""}>
                {data.overdueCount} overdue
              </span>
            </p>
          </div>
          <RadialRing
            percent={overduePct}
            size={48}
            strokeWidth={5}
            color={ringColor}
            trackColor="rgba(255,255,255,0.14)"
            dark
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className={cn(INNER_CHIP, "bg-white/[0.08] px-3 py-2")}>
            <span className="block text-[10px] text-white/70">{t("dashboard.w.overdue")}</span>
            <p className="mt-0.5 truncate text-xs font-semibold tabular-nums text-[#ffb4b4]">
              {pkr(data.overdueAmount)}
            </p>
          </div>
          <div className={cn(INNER_CHIP, "bg-white/[0.08] px-3 py-2")}>
            <span className="block text-[10px] text-white/70">{t("dashboard.w.due7d")}</span>
            <p className="mt-0.5 truncate text-xs font-semibold tabular-nums text-[var(--color-lime)]">
              {pkr(data.dueSoonAmount)}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (isWideCompact) {
    return (
      <div className="flex h-full min-h-0 items-center justify-between gap-4 overflow-hidden">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="truncate text-[clamp(1.45rem,7cqi,2.05rem)] font-semibold leading-none tracking-[-0.035em] tabular-nums text-white">
            {pkr(data.totalOutstanding)}
          </p>
          <p className="truncate text-xs tabular-nums text-white/75">
            {data.openCount} open ·{" "}
            <span className={data.overdueCount > 0 ? "font-semibold text-[#ff9a9a]" : ""}>
              {data.overdueCount} overdue
            </span>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3 border-s border-white/12 ps-4">
          <div className="grid grid-cols-2 gap-2">
            <div className={cn(INNER_CHIP, "bg-white/[0.08] px-2.5 py-1.5")}>
              <span className="block text-[10px] text-white/65">{t("dashboard.w.overdue")}</span>
              <span className="mt-0.5 block truncate text-xs font-bold tabular-nums text-[#ffb4b4]">
                {compactPkr(data.overdueAmount)}
              </span>
            </div>
            <div className={cn(INNER_CHIP, "bg-white/[0.08] px-2.5 py-1.5")}>
              <span className="block text-[10px] text-white/65">{t("dashboard.w.due7dShort")}</span>
              <span className="mt-0.5 block truncate text-xs font-bold tabular-nums text-[var(--color-lime)]">
                {compactPkr(data.dueSoonAmount)}
              </span>
            </div>
          </div>
          <RadialRing
            percent={overduePct}
            size={50}
            strokeWidth={5}
            color={ringColor}
            trackColor="rgba(255,255,255,0.14)"
            dark
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-2 overflow-hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[clamp(1.3rem,10cqi,2rem)] font-semibold leading-none tracking-[-0.035em] tabular-nums text-white">
            {pkr(data.totalOutstanding)}
          </p>
          <p className="mt-1.5 truncate text-[11.5px] tabular-nums text-white/75">
            {data.openCount} open ·{" "}
            <span className={data.overdueCount > 0 ? "font-semibold text-[#ff9a9a]" : ""}>
              {data.overdueCount} overdue
            </span>
          </p>
        </div>

        <RadialRing
          percent={overduePct}
          size={isTall ? 54 : 46}
          strokeWidth={5}
          color={ringColor}
          trackColor="rgba(255,255,255,0.14)"
          dark
        />
      </div>

      {isTall ? (
        <div className="grid grid-cols-2 gap-2">
          <div className={cn(INNER_PANEL, "bg-white/[0.08] p-3")}>
            <span className="block text-[10.5px] text-white/70">{t("dashboard.w.overdue")}</span>
            <p className="mt-1 truncate text-sm font-semibold tabular-nums text-[#ffb4b4]">
              {pkr(data.overdueAmount)}
            </p>
          </div>
          <div className={cn(INNER_PANEL, "bg-white/[0.08] p-3")}>
            <span className="block text-[10.5px] text-white/70">{t("dashboard.w.due7d")}</span>
            <p className="mt-1 truncate text-sm font-semibold tabular-nums text-[var(--color-lime)]">
              {pkr(data.dueSoonAmount)}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px] tabular-nums text-white/80">
          <span className="truncate text-[#ffb4b4]">Overdue {compactPkr(data.overdueAmount)}</span>
          <span className="truncate text-[var(--color-lime)]">7d {compactPkr(data.dueSoonAmount)}</span>
        </div>
      )}
    </div>
  );
}

export function CollectionsStageTrendWidget({
  data,
  ctx,
}: {
  data: CollectionsInsightData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const gradientBaseId = useId().replace(/:/g, "");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const stageList = useMemo(
    () => data.stages.filter((s) => s.status !== "disputed" && s.status !== "written_off"),
    [data.stages]
  );

  const series = useMemo(() => {
    const byDate = new Map<string, Record<string, number>>();
    for (const row of data.stageTrendRows) {
      const key = row.date.slice(0, 10);
      const bucket = byDate.get(key) ?? {};
      bucket[row.status] = (bucket[row.status] ?? 0) + row.amount;
      byDate.set(key, bucket);
    }

    const daysToShow = ctx.period === "daily" ? 7 : ctx.period === "weekly" ? 7 : 10;
    const anchor = data.asOf || new Date().toISOString().slice(0, 10);
    const anchorMs = Date.parse(`${anchor}T00:00:00Z`);
    const dateKeys: string[] = [];
    if (Number.isFinite(anchorMs)) {
      for (let i = daysToShow - 1; i >= 0; i--) {
        const d = new Date(anchorMs - i * 86_400_000).toISOString().slice(0, 10);
        dateKeys.push(d);
      }
    } else {
      dateKeys.push(...[...byDate.keys()].sort().slice(-daysToShow));
    }

    const raw = dateKeys.map((key) => {
      const bucket = byDate.get(key) ?? {};
      const total = Object.values(bucket).reduce((s, v) => s + v, 0);
      const dt = new Date(`${key}T00:00:00Z`);
      const label = Number.isNaN(dt.getTime())
        ? key.slice(5)
        : dt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
      return { label, total, ...bucket } as { label: string; total: number } & Record<string, number | string>;
    });

    const totals = raw.map((p) => p.total);
    const max = totals.length ? Math.max(...totals) : 0;
    const min = totals.length ? Math.min(...totals) : 0;

    return raw.map((pt) => ({
      ...pt,
      gradientTier: collectionBarTier(pt.total, min, max),
    }));
  }, [data.stageTrendRows, data.asOf, ctx.period]);

  const peak = useMemo(
    () => series.reduce((best, pt) => (pt.total > best.total ? pt : best), { label: "", total: 0 }),
    [series]
  );

  const defaultSelectedIndex = useMemo(() => {
    for (let i = series.length - 1; i >= 0; i--) {
      if (series[i].total > 0) return i;
    }
    return Math.max(0, series.length - 1);
  }, [series]);

  const selectedIndex =
    activeIndex !== null && activeIndex < series.length ? activeIndex : defaultSelectedIndex;
  const selected = series[selectedIndex];

  // Stable handlers with a same-value guard: a widget moving under the pointer fires mouse events
  // on every frame, and a new handler or state write each time re-renders the chart in a loop.
  const handleChartMove = useCallback((st: { activeTooltipIndex?: number | string | null } | undefined) => {
    if (st?.activeTooltipIndex == null) return;
    const next = Number(st.activeTooltipIndex);
    if (!Number.isFinite(next)) return;
    setActiveIndex((prev) => (prev === next ? prev : next));
  }, []);
  const handleChartLeave = useCallback(() => setActiveIndex((prev) => (prev === null ? prev : null)), []);

  const config = useMemo(
    () =>
      ({
        total: { label: "Stage balance", color: "var(--color-chart-sales)" },
        ...Object.fromEntries(
          stageList.map((s) => [s.status, { label: s.label, color: "var(--color-chart-sales)" }])
        ),
      }) satisfies ChartConfig,
    [stageList]
  );

  if (!ctx.chartsReady) {
    return <DashboardSalesChartSkeleton compact={ctx.rows <= 3} />;
  }

  if (series.every((pt) => pt.total === 0)) {
    return (
      <WidgetEmptyState
        title={t("dashboard.w.noActivity")}
        hint={t("dashboard.w.noActivityHint")}
        ctaLabel={t("dashboard.w.openCollections")}
        ctaHref="/collections/receivables"
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p
            className={cn(
              "font-semibold leading-none tracking-[-0.03em] tabular-nums text-[var(--color-ink)]",
              ctx.isMobile ? "text-[20px]" : "text-[clamp(1.25rem,4cqi,1.65rem)]"
            )}
          >
            {pkr(selected?.total ?? 0)}
          </p>
          {selected?.label ? (
            <span className="inline-flex shrink-0 items-center rounded-full bg-[var(--color-success-tint)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--color-success-ink)] dark:text-emerald-300">
              {selected.label}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {!ctx.isMobile && ctx.cols >= 10 ? (
            <div className="hidden items-center gap-1.5 sm:flex">
              {stageList.slice(0, 3).map((st) => (
                <span
                  key={st.status}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--color-field)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground"
                >
                  <span className="size-1.5 rounded-full" style={{ backgroundColor: st.color }} aria-hidden />
                  {st.label}: <strong className="text-foreground">{st.count}</strong>
                </span>
              ))}
            </div>
          ) : null}
          {peak.total > 0 ? (
            <span className="rounded-full bg-[var(--color-field)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
              Peak {peak.label}: <strong className="text-foreground">{ctx.isMobile ? compactPkr(peak.total) : pkr(peak.total)}</strong>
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
          data={series}
          margin={ctx.isMobile ? { top: 6, right: 4, left: 2, bottom: 0 } : { top: 8, right: 6, left: 0, bottom: 0 }}
          onMouseMove={handleChartMove}
          onMouseLeave={handleChartLeave}
        >
          <defs>
            {COLLECTION_BAR_GRADIENTS.map((tier, idx) => (
              <linearGradient
                key={idx}
                id={`${gradientBaseId}-c${idx}`}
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
          <Tooltip
            cursor={false}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const pt = payload[0]?.payload as { label: string; total: number } & Record<string, number>;
              return (
                <div className="pointer-events-none min-w-40 rounded-[12px] border border-[var(--color-border-subtle)] bg-popover/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm">
                  <div className="flex items-baseline justify-between gap-3 font-semibold text-[var(--color-forest)]">
                    <span>{pt.label}</span>
                    <span className="tabular-nums">{pkr(pt.total)}</span>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {stageList
                      .filter((st) => Number(pt[st.status] ?? 0) > 0)
                      .map((st) => (
                        <div key={st.status} className="flex justify-between gap-3 text-[11px]">
                          <span className="text-muted-foreground">{st.label}</span>
                          <span className="font-medium tabular-nums text-foreground">
                            {pkr(Number(pt[st.status]))}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              );
            }}
          />
          <Bar
            dataKey="total"
            radius={[6, 6, 0, 0]}
            maxBarSize={38}
            animationDuration={420}
            isAnimationActive={!ctx.reducedMotion}
          >
            {series.map((pt, idx) => (
              <Cell
                key={`${pt.label}-${idx}`}
                fill={`url(#${gradientBaseId}-c${Math.min(3, Math.max(0, pt.gradientTier))})`}
              />
            ))}
          </Bar>
        </ChartBarChart>
      </ChartContainer>
    </div>
  );
}

function ageingColor(bucket: string): string {
  if (bucket === "90+" || bucket === "61-90") return "#d93a3d";
  if (bucket === "31-60") return "#d9631a";
  if (bucket === "1-30") return "#ea8c2e";
  return "var(--color-forest)";
}

export function CollectionsAgeingWidget({
  data,
  ctx,
}: {
  data: CollectionsInsightData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const allBuckets = data.ageing.filter((b) => b.bucket !== "undated");
  const has90Plus = allBuckets.some((b) => b.bucket === "90+" && b.amount > 0);
  const visible =
    ctx.rows >= 4 || has90Plus
      ? allBuckets.slice(0, 5)
      : allBuckets.slice(0, 4);

  const totalBucketAmt = visible.reduce((sum, b) => sum + b.amount, 0);
  const maxAmount = Math.max(1, ...visible.map((b) => b.amount));
  const { containerRef: ageingRef, slotHeight: bucketSlot } = useFitCount({
    totalCount: visible.length,
    minRowHeight: 24,
    gap: 6,
    fallbackCount: visible.length,
    minCount: visible.length,
  });
  const roomyBuckets = bucketSlot >= 42;
  const tightRows = ctx.rows <= 3 && visible.length >= 5;

  if (totalBucketAmt === 0) {
    return (
      <WidgetEmptyState
        title={t("dashboard.w.noReceivables")}
        hint={t("dashboard.w.noReceivablesHint")}
        ctaLabel={t("dashboard.w.viewReceivables")}
        ctaHref="/collections/receivables"
      />
    );
  }

  if (ctx.isMobile) {
    return (
      <div className="flex flex-col gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[18px] font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
              {pkr(data.totalOutstanding)}
            </span>
            <span className="shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground">
              {data.openCount} open · <strong className="text-destructive">{Math.round(data.overdueShare)}%</strong> overdue
            </span>
          </div>
          <SegmentedBar
            height={7}
            segments={visible.map((b) => ({
              key: b.bucket,
              value: b.amount,
              color: ageingColor(b.bucket),
              title: `${b.label}: ${pkr(b.amount)}`,
            }))}
          />
        </div>

        <div className="flex flex-col gap-2">
          {visible.map((bucket) => {
            const color = ageingColor(bucket.bucket);
            const widthPct = Math.max(bucket.amount > 0 ? 5 : 0, Math.round((bucket.amount / maxAmount) * 100));
            const sharePct = totalBucketAmt > 0 ? Math.round((bucket.amount / totalBucketAmt) * 100) : 0;

            return (
              <AppLink
                key={bucket.bucket}
                href={receivablesHref({ open: "1" })}
                className="flex min-h-[46px] flex-col justify-center gap-1.5 rounded-[12px] bg-[var(--color-field)]/55 px-3 py-2 transition-[background-color,transform] active:scale-[0.985]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex min-w-0 items-center gap-2 text-xs font-medium text-foreground">
                    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
                    <span className="truncate">{bucket.label}</span>
                  </span>
                  <span className="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap tabular-nums">
                    <span className="text-[12.5px] font-semibold text-foreground">{pkr(bucket.amount)}</span>
                    <span className="text-[10.5px] text-muted-foreground">
                      {bucket.count} · {sharePct}%
                    </span>
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-card">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${widthPct}%`, backgroundColor: color }}
                  />
                </div>
              </AppLink>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex h-full min-h-0 flex-col overflow-hidden", tightRows ? "gap-2" : "gap-2.5")}>
      {/* Proportional summary ribbon */}
      <div className="shrink-0 space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-base font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
            {pkr(data.totalOutstanding)}
          </span>
          <span className="shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground">
            {data.openCount} open · <strong className="text-destructive">{Math.round(data.overdueShare)}%</strong> overdue
          </span>
        </div>
        <SegmentedBar
          height={7}
          segments={visible.map((b) => ({
            key: b.bucket,
            value: b.amount,
            color: ageingColor(b.bucket),
            title: `${b.label}: ${pkr(b.amount)}`,
          }))}
        />
      </div>

      {/* Ageing rows scaled to fill the remaining height */}
      <div ref={ageingRef} className="min-h-0 flex-1 overflow-hidden">
        <div className={cn("flex h-full flex-col", roomyBuckets ? "gap-1.5" : "gap-1")}>
          {visible.map((bucket) => {
            const color = ageingColor(bucket.bucket);
            const widthPct = Math.max(bucket.amount > 0 ? 5 : 0, Math.round((bucket.amount / maxAmount) * 100));
            const sharePct = totalBucketAmt > 0 ? Math.round((bucket.amount / totalBucketAmt) * 100) : 0;

            return (
              <AppLink
                key={bucket.bucket}
                href={receivablesHref({ open: "1" })}
                className={cn(
                  "group flex min-h-0 flex-1 items-center gap-2.5 transition-colors",
                  roomyBuckets
                    ? "rounded-[12px] bg-[var(--color-field)]/55 px-3 hover:bg-[var(--color-field)]"
                    : cn(INNER_CHIP, "px-2 hover:bg-[var(--color-field)]")
                )}
              >
                <span
                  className={cn("shrink-0 rounded-full", roomyBuckets ? "size-2.5" : "size-2")}
                  style={{ backgroundColor: color }}
                  aria-hidden
                />
                <span
                  className={cn(
                    "shrink-0 truncate whitespace-nowrap font-medium text-muted-foreground",
                    roomyBuckets ? "w-[84px] text-[13px]" : "w-[74px] text-xs"
                  )}
                >
                  {bucket.label}
                </span>
                <div
                  className={cn(
                    "flex-1 overflow-hidden rounded-full",
                    roomyBuckets ? "h-2.5 bg-card" : "h-2 bg-[var(--color-field)]"
                  )}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${widthPct}%`, backgroundColor: color }}
                  />
                </div>
                <div className="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap text-end">
                  <span
                    className={cn(
                      "font-semibold tabular-nums text-foreground",
                      roomyBuckets ? "text-[13.5px]" : "text-xs"
                    )}
                  >
                    {ctx.cols <= 4 ? compactPkr(bucket.amount) : pkr(bucket.amount)}
                  </span>
                  {ctx.cols >= 6 ? (
                    <span
                      className={cn(
                        "tabular-nums text-muted-foreground",
                        roomyBuckets ? "w-14 text-[11.5px]" : "w-12 text-[10.5px]"
                      )}
                    >
                      {bucket.count} · {sharePct}%
                    </span>
                  ) : null}
                </div>
              </AppLink>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function CollectionsPriorityFollowupsWidget({
  data,
  ctx,
}: {
  data: CollectionsInsightData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const allRows = data.priorityReceivables;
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
        title={t("dashboard.w.noFollowups")}
        hint={t("dashboard.w.noFollowupsHint")}
        ctaLabel={t("dashboard.w.openBoard")}
        ctaHref="/collections/board"
      />
    );
  }

  // Single entry: scale the row up
  if (allRows.length === 1) {
    const row = allRows[0];
    return (
      <AppLink
        href={receivablesHref({ open: "1", q: row.referenceNo })}
        className={cn(
          INNER_PANEL,
          "flex h-full min-h-0 flex-1 flex-col justify-between border border-destructive/15 bg-destructive/[0.04] p-4 transition-colors hover:bg-destructive/[0.07]"
        )}
      >
        <div className="flex items-center gap-3">
          <PartyAvatar name={row.partyName} phone={row.contactPhone} className="size-11 shrink-0" />
          <div className="min-w-0 flex-1">
            <span className="inline-block rounded-full bg-destructive/15 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-destructive">
              {row.daysOverdue > 0 ? t("dashboard.w.overdueDays", { count: row.daysOverdue }) : t("dashboard.w.priorityDue")}
            </span>
            <p className="mt-1 truncate text-base font-semibold text-foreground">{row.partyName}</p>
            <p className="truncate text-xs tabular-nums text-muted-foreground">{row.referenceNo}</p>
          </div>
        </div>
        <div className="flex items-baseline justify-between gap-2 border-t border-destructive/10 pt-3">
          <span className="text-xs text-muted-foreground">{t("dashboard.w.outstandingBalance")}</span>
          <span className="text-xl font-bold tabular-nums text-destructive">{pkr(row.outstanding)}</span>
        </div>
      </AppLink>
    );
  }

  const rows = allRows.slice(0, visibleCount);
  const scale = LIST_ROW_SCALE[density];

  if (ctx.isMobile) {
    const mobileRows = allRows.slice(0, 5);
    return (
      <ul className="flex flex-col gap-2">
        {mobileRows.map((row) => (
          <li key={row.id}>
            <AppLink
              href={receivablesHref({ open: "1", q: row.referenceNo })}
              className="flex min-h-[54px] items-center gap-2.5 rounded-[12px] bg-[var(--color-field)]/55 px-3 py-2.5 transition-[background-color,transform] active:scale-[0.985]"
            >
              <PartyAvatar name={row.partyName} phone={row.contactPhone} className="size-8 shrink-0" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="truncate text-[13px] font-semibold leading-tight text-foreground">
                    {row.partyName}
                  </p>
                  <span
                    className={cn(
                      "shrink-0 text-[13px] font-semibold tabular-nums",
                      row.daysOverdue > 0 ? "text-destructive" : "text-foreground"
                    )}
                  >
                    {mobileKpiPkr(row.outstanding)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                  <span className="truncate text-muted-foreground">{row.referenceNo}</span>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      row.daysOverdue > 0
                        ? "bg-destructive/12 text-destructive"
                        : "bg-card text-muted-foreground"
                    )}
                  >
                    {row.daysOverdue > 0
                      ? t("dashboard.w.overdueDays", { count: row.daysOverdue })
                      : (row.dueDate ?? t("dashboard.w.open"))}
                  </span>
                </div>
              </div>
            </AppLink>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div ref={containerRef} className="min-h-0 flex-1 overflow-hidden">
      <ul className={cn("flex h-full flex-col", scale.listGap)}>
        {rows.map((row) => (
          <li key={row.id} className="min-h-0 min-w-0 flex-1">
            <AppLink
              href={receivablesHref({ open: "1", q: row.referenceNo })}
              className={cn(
                "flex h-full items-center justify-between gap-3 transition-[background-color,transform] active:scale-[0.985]",
                scale.card
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <PartyAvatar
                  name={row.partyName}
                  phone={row.contactPhone}
                  className={cn("shrink-0", scale.avatar)}
                />
                <div className="min-w-0">
                  <p className={cn("truncate text-foreground", scale.title)}>{row.partyName}</p>
                  <p className={cn("mt-0.5 truncate tabular-nums text-muted-foreground", scale.subtitle)}>
                    {row.referenceNo} ·{" "}
                    <span className={row.daysOverdue > 0 ? "font-semibold text-destructive" : ""}>
                      {row.daysOverdue > 0 ? t("dashboard.w.overdueDays", { count: row.daysOverdue }) : row.dueDate ?? t("dashboard.w.open")}
                    </span>
                  </p>
                </div>
              </div>
              <span
                className={cn(
                  "shrink-0 tabular-nums",
                  scale.amount,
                  row.daysOverdue > 0 ? "text-destructive" : "text-foreground"
                )}
              >
                {pkr(row.outstanding)}
              </span>
            </AppLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CollectionsRemindersCtaWidget({
  collections,
  recurring,
  canWhatsApp,
  canEmail,
  ctx,
}: {
  collections: CollectionsInsightData;
  recurring: RecurringOverviewSummary | null;
  canWhatsApp: boolean;
  canEmail: boolean;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const hasRecurringDue = Boolean(recurring?.schemaReady && recurring.dueCount > 0);
  const tall = !ctx.isMobile && ctx.rows >= 3;

  if (ctx.isMobile) {
    return (
      <div className="flex flex-col gap-3 text-white">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[20px] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-white">
              {pkr(collections.dueSoonAmount)}
            </p>
            <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">
              {collections.dueSoonCount} due 7d
            </span>
          </div>

          <p className="text-xs leading-snug text-pretty text-white/80">
            {hasRecurringDue && recurring
              ? `${recurring.dueCount} recurring ${recurring.dueCount === 1 ? "invoice" : "invoices"} ready · ${recurring.currentMonthLabel}`
              : t("dashboard.w.remindAhead")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canWhatsApp ? (
            <AppLink
              href="/collections/whatsapp"
              className={cn(
                INNER_CHIP,
                "inline-flex h-10 flex-1 items-center justify-center gap-1.5 bg-[var(--color-lime)] px-3 text-xs font-semibold text-[var(--color-ink-solid)] transition-[opacity,transform] active:scale-[0.96]"
              )}
            >
              <WhatsAppMonoIcon className="size-4 shrink-0" />
              <span>{t("dashboard.w.whatsapp")}</span>
            </AppLink>
          ) : null}
          {canEmail ? (
            <AppLink
              href="/collections/email"
              className={cn(
                INNER_CHIP,
                "inline-flex h-10 flex-1 items-center justify-center gap-1.5 border border-white/25 bg-white/12 px-3 text-xs font-semibold text-white transition-[background-color,transform] active:scale-[0.96]"
              )}
            >
              <Mail className="size-3.5 shrink-0" aria-hidden />
              <span>{t("dashboard.w.email")}</span>
            </AppLink>
          ) : null}
          {!canWhatsApp && !canEmail ? (
            <AppLink
              href="/collections/receivables?open=1"
              className={cn(
                INNER_CHIP,
                "inline-flex h-10 flex-1 items-center justify-center gap-1.5 bg-[var(--color-lime)] px-3 text-xs font-semibold text-[var(--color-ink-solid)] transition-transform active:scale-[0.96]"
              )}
            >
              <span>{t("dashboard.w.openReceivables")}</span>
              <ArrowRight className="size-3.5" aria-hidden />
            </AppLink>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-2 overflow-hidden text-white">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <p className="truncate text-[clamp(1.3rem,10cqi,2rem)] font-semibold leading-none tracking-[-0.035em] tabular-nums text-white">
            {pkr(collections.dueSoonAmount)}
          </p>
          <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-white">
            {collections.dueSoonCount} due 7d
          </span>
        </div>

        {tall && hasRecurringDue && recurring ? (
          <AppLink
            href="/collections/recurring?tab=due"
            className={cn(
              INNER_CHIP,
              "flex items-center justify-between gap-2 bg-white/12 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/18"
            )}
          >
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <Repeat className="size-3.5 shrink-0 text-[var(--color-lime)]" aria-hidden />
              <span className="truncate tabular-nums">
                {recurring.dueCount} recurring · {pkr(recurring.dueAmount)}
              </span>
            </span>
            <ArrowRight className="size-3.5 shrink-0" aria-hidden />
          </AppLink>
        ) : tall ? (
          <div className="grid grid-cols-2 gap-2">
            <div className={cn(INNER_CHIP, "bg-white/10 px-2.5 py-2")}>
              <span className="block text-[10px] text-white/70">{t("dashboard.w.overdue")}</span>
              <span className="mt-0.5 block truncate text-xs font-semibold tabular-nums text-white">
                {compactPkr(collections.overdueAmount)}
              </span>
            </div>
            <div className={cn(INNER_CHIP, "bg-white/10 px-2.5 py-2")}>
              <span className="block text-[10px] text-white/70">{t("dashboard.w.openAccounts")}</span>
              <span className="mt-0.5 block truncate text-xs font-semibold tabular-nums text-white">
                {collections.openCount} open
              </span>
            </div>
          </div>
        ) : (
          <p className="truncate text-[11.5px] text-white/80">
            {hasRecurringDue && recurring
              ? `${recurring.dueCount} recurring ${recurring.dueCount === 1 ? "invoice" : "invoices"} ready · ${recurring.currentMonthLabel}`
              : t("dashboard.w.remindAhead")}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {canWhatsApp ? (
          <AppLink
            href="/collections/whatsapp"
            className={cn(
              INNER_CHIP,
              "inline-flex h-9 flex-1 items-center justify-center gap-1.5 bg-[var(--color-lime)] px-3 text-xs font-semibold text-[var(--color-ink-solid)] transition-[opacity,transform] hover:opacity-92 active:scale-[0.96]"
            )}
          >
            <WhatsAppMonoIcon className="size-4 shrink-0" />
            <span>{t("dashboard.w.whatsapp")}</span>
          </AppLink>
        ) : null}
        {canEmail ? (
          <AppLink
            href="/collections/email"
            className={cn(
              INNER_CHIP,
              "inline-flex h-9 flex-1 items-center justify-center gap-1.5 border border-white/25 bg-white/12 px-3 text-xs font-semibold text-white transition-[background-color,transform] hover:bg-white/20 active:scale-[0.96]"
            )}
          >
            <Mail className="size-3.5 shrink-0" aria-hidden />
            <span>{t("dashboard.w.email")}</span>
          </AppLink>
        ) : null}
        {!canWhatsApp && !canEmail ? (
          <AppLink
            href="/collections/receivables?open=1"
            className={cn(
              INNER_CHIP,
              "inline-flex h-9 flex-1 items-center justify-center gap-1.5 bg-[var(--color-lime)] px-3 text-xs font-semibold text-[var(--color-ink-solid)] transition-transform active:scale-[0.96]"
            )}
          >
            <span>{t("dashboard.w.openReceivables")}</span>
            <ArrowRight className="size-3.5" aria-hidden />
          </AppLink>
        ) : null}
      </div>
    </div>
  );
}

function statementStatusBadge(status: string, t: TFunction): { label: string; className: string } {
  switch (status) {
    case "applied":
      return { label: t("dashboard.w.applied"), className: "bg-[var(--color-success-tint)] text-[var(--color-success-ink)]" };
    case "needs_review":
      return { label: t("dashboard.w.review"), className: "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)]" };
    case "failed":
      return { label: t("dashboard.w.failed"), className: "bg-destructive/12 text-destructive" };
    default:
      return { label: status.replace(/_/g, " "), className: "bg-card text-muted-foreground" };
  }
}

export function CollectionsBankRecWidget({
  data,
  ctx,
}: {
  data: BankRecInsightData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const dash = data.dashboard;
  const tall = ctx.rows >= 4;
  const hasMonths = dash.months.length > 0 && ctx.chartsReady;
  const compact = ctx.cols <= 4;
  const showStatementLedger = tall && !hasMonths && data.recentStatements.length > 0;

  const {
    containerRef: statementsRef,
    visibleCount: statementsVisible,
    hiddenCount: hiddenStatements,
    slotHeight: statementSlotHeight,
  } = useFitCount({
    totalCount: showStatementLedger ? data.recentStatements.length : 0,
    minRowHeight: 38,
    gap: 6,
    fallbackCount: 2,
    minCount: 1,
  });
  const statements = data.recentStatements.slice(0, statementsVisible);
  const statementRoomy = statementSlotHeight >= 44;

  const pipelineSteps = [
    { label: t("dashboard.w.uploaded"), val: data.pipeline.uploaded, warn: false },
    { label: t("dashboard.w.read"), val: data.pipeline.read, warn: false },
    { label: t("dashboard.w.review"), val: data.pipeline.needsReview, warn: data.pipeline.needsReview > 0 },
    { label: t("dashboard.w.applied"), val: data.pipeline.applied, warn: false },
  ];

  if (ctx.isMobile) {
    const mobileStatements = data.recentStatements.slice(0, 3);
    return (
      <div className="flex flex-col gap-2.5">
        {/* Top matched tile + 2-up balance/waiting row */}
        <div className={cn(INNER_PANEL, "flex items-center justify-between gap-3 bg-[var(--color-field)] px-3.5 py-2.5")}>
          <div className="min-w-0">
            <span className="block text-[11px] text-muted-foreground">{t("dashboard.w.matched")}</span>
            <p className="mt-0.5 text-lg font-bold leading-tight tabular-nums text-[var(--color-ink)]">
              {dash.matchedPercent}%
            </p>
            <span className="block text-[11px] tabular-nums text-muted-foreground">
              {dash.matchedCount} matched
            </span>
          </div>
          <RadialRing
            percent={dash.matchedPercent}
            size={46}
            strokeWidth={4.5}
            color="var(--color-violet-deep)"
            trackColor="var(--card)"
            label={`${dash.matchedPercent}%`}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className={cn(INNER_PANEL, "bg-[var(--color-field)] px-3 py-2.5")}>
            <span className="block truncate text-[10.5px] text-muted-foreground">{t("dashboard.w.balance")}</span>
            <p className="mt-0.5 truncate text-sm font-bold leading-tight tabular-nums text-[var(--color-ink)]">
              {dash.latestBalance !== null ? mobileKpiPkr(dash.latestBalance) : "—"}
            </p>
            <span className="block truncate text-[10px] tabular-nums text-muted-foreground">
              {dash.latestBalanceDate ?? t("dashboard.w.latest")}
            </span>
          </div>
          <div
            className={cn(
              INNER_PANEL,
              "px-3 py-2.5",
              dash.waitingCount > 0 ? "bg-[var(--color-warning-tint)]/75" : "bg-[var(--color-field)]"
            )}
          >
            <span className="block truncate text-[10.5px] text-muted-foreground">{t("dashboard.w.waiting")}</span>
            <p className="mt-0.5 truncate text-sm font-bold leading-tight tabular-nums text-[var(--color-ink)]">
              {mobileKpiPkr(dash.waitingAmount)}
            </p>
            <span className="block truncate text-[10px] tabular-nums text-muted-foreground">
              {dash.waitingCount} unmatched
            </span>
          </div>
        </div>

        {/* 4-stage pipeline strip */}
        <div className="grid grid-cols-4 gap-1.5">
          {pipelineSteps.map((step) => (
            <div
              key={step.label}
              className={cn(
                INNER_CHIP,
                "flex flex-col items-center justify-center px-1.5 py-2 text-center",
                step.warn ? "bg-[var(--color-warning-tint)]" : "bg-[var(--color-field)]"
              )}
            >
              <span className="block w-full truncate text-[10px] font-medium text-muted-foreground">
                {step.label}
              </span>
              <span className="mt-0.5 text-sm font-bold leading-tight tabular-nums text-foreground">
                {step.val}
              </span>
            </div>
          ))}
        </div>

        {tall ? (
          hasMonths ? (
            <div className={cn(INNER_PANEL, "flex flex-col border border-[var(--color-border-subtle)] p-2.5")}>
              <span className="mb-1.5 text-[10.5px] font-semibold text-muted-foreground">
                {t("dashboard.w.creditsVsDebits")}
              </span>
              <div className="h-[140px] w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={dash.months.slice(-6)} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "var(--color-ink-3)" }} />
                    <Bar dataKey="credits" fill="var(--color-forest)" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={!ctx.reducedMotion} />
                    <Bar dataKey="debits" fill="var(--color-violet)" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={!ctx.reducedMotion} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : mobileStatements.length > 0 ? (
            <div className={cn(INNER_PANEL, "flex flex-col gap-1.5 bg-[var(--color-field)]/60 p-2.5")}>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-foreground">{t("dashboard.w.recentStatements")}</span>
                <AppLink href="/collections/bank-statements" className="shrink-0 font-medium text-muted-foreground">
                  {t("dashboard.w.viewAll")}
                </AppLink>
              </div>
              <ul className="flex flex-col gap-1.5">
                {mobileStatements.map((st) => {
                  const badge = statementStatusBadge(st.status, t);
                  return (
                    <li key={st.id}>
                      <AppLink
                        href={`/collections/bank-statements/${encodeURIComponent(st.slug)}`}
                        className={cn(
                          INNER_CHIP,
                          "flex min-h-[42px] items-center justify-between gap-2 bg-card px-2.5 py-2 text-xs"
                        )}
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium text-foreground">
                          <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                          <span className="truncate">{st.fileName}</span>
                        </span>
                        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", badge.className)}>
                          {badge.label}
                        </span>
                      </AppLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-2 overflow-hidden">
      {/* Top 3 metric tiles (14px inner radius) */}
      <div className={cn("grid grid-cols-3 gap-2", tall ? "shrink-0" : "flex-1")}>
        <div
          className={cn(
            INNER_PANEL,
            "flex items-center justify-between gap-2 bg-[var(--color-field)] px-3",
            tall ? "py-2" : "py-2.5"
          )}
        >
          <div className="min-w-0">
            <span className="block truncate text-[10.5px] text-muted-foreground">{t("dashboard.w.matched")}</span>
            <p className="mt-0.5 text-base font-bold leading-tight tabular-nums text-[var(--color-ink)]">
              {dash.matchedPercent}%
            </p>
            <span className="block truncate text-[10px] tabular-nums text-muted-foreground">
              {dash.matchedCount} matched
            </span>
          </div>
          {!compact ? (
            <RadialRing
              percent={dash.matchedPercent}
              size={tall ? 38 : 42}
              strokeWidth={4}
              color="var(--color-violet-deep)"
              trackColor="var(--card)"
              label={`${dash.matchedPercent}%`}
            />
          ) : null}
        </div>

        <div
          className={cn(
            INNER_PANEL,
            "flex flex-col justify-center bg-[var(--color-field)] px-3",
            tall ? "py-2" : "py-2.5"
          )}
        >
          <span className="block truncate text-[10.5px] text-muted-foreground">{t("dashboard.w.balance")}</span>
          <p className="mt-0.5 truncate text-sm font-bold leading-tight tabular-nums text-[var(--color-ink)]">
            {dash.latestBalance !== null ? (compact ? compactPkr(dash.latestBalance) : pkr(dash.latestBalance)) : "—"}
          </p>
          <span className="block truncate text-[10px] tabular-nums text-muted-foreground">
            {dash.latestBalanceDate ?? t("dashboard.w.latest")}
          </span>
        </div>

        <div
          className={cn(
            INNER_PANEL,
            "flex flex-col justify-center px-3",
            tall ? "py-2" : "py-2.5",
            dash.waitingCount > 0 ? "bg-[var(--color-warning-tint)]/75" : "bg-[var(--color-field)]"
          )}
        >
          <span className="block truncate text-[10.5px] text-muted-foreground">{t("dashboard.w.waiting")}</span>
          <p className="mt-0.5 truncate text-sm font-bold leading-tight tabular-nums text-[var(--color-ink)]">
            {compact ? compactPkr(dash.waitingAmount) : pkr(dash.waitingAmount)}
          </p>
          <span className="block truncate text-[10px] tabular-nums text-muted-foreground">
            {dash.waitingCount} unmatched
          </span>
        </div>
      </div>

      {/* Connected 4-stage pipeline strip */}
      <div className={cn("flex items-stretch gap-1", tall ? "shrink-0" : "flex-1")}>
        {pipelineSteps.map((step, idx) => (
          <div key={step.label} className="flex min-w-0 flex-1 items-center gap-1">
            <div
              className={cn(
                INNER_CHIP,
                "flex h-full flex-1 flex-col items-center justify-center px-2 text-center",
                tall ? "py-1.5" : "py-2",
                step.warn ? "bg-[var(--color-warning-tint)]" : "bg-[var(--color-field)]"
              )}
            >
              <span className="block truncate text-[10px] font-medium text-muted-foreground">
                {step.label}
              </span>
              <span className="mt-0.5 text-sm font-bold leading-tight tabular-nums text-foreground">
                {step.val}
              </span>
            </div>
            {!compact && idx < pipelineSteps.length - 1 ? (
              <ChevronRight className="size-3 shrink-0 text-muted-foreground/45" aria-hidden />
            ) : null}
          </div>
        ))}
      </div>

      {/* Lower zone for tall sizes (h >= 4): chart, or a statement ledger sized by ResizeObserver */}
      {tall ? (
        hasMonths ? (
          <div className={cn(INNER_PANEL, "flex min-h-0 flex-1 flex-col border border-[var(--color-border-subtle)] p-2.5")}>
            <span className="mb-1 shrink-0 text-[10.5px] font-semibold text-muted-foreground">{t("dashboard.w.creditsVsDebits")}</span>
            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={dash.months.slice(-6)} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "var(--color-ink-3)" }} />
                  <Tooltip
                    cursor={{ fill: "var(--color-field)" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload as { label: string; credits: number; debits: number };
                      return (
                        <div className="rounded-[10px] border border-[var(--color-border-subtle)] bg-popover px-2.5 py-1.5 text-[11px] shadow-md">
                          <p className="font-semibold text-foreground">{row.label}</p>
                          <p className="tabular-nums text-[var(--color-forest)]">In: {pkr(row.credits)}</p>
                          <p className="tabular-nums text-muted-foreground">Out: {pkr(row.debits)}</p>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="credits" fill="var(--color-forest)" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={!ctx.reducedMotion} />
                  <Bar dataKey="debits" fill="var(--color-violet)" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={!ctx.reducedMotion} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : showStatementLedger ? (
          <div className={cn(INNER_PANEL, "flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden bg-[var(--color-field)]/60 p-2.5")}>
            <div className="flex shrink-0 items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-foreground">{t("dashboard.w.recentStatements")}</span>
              <AppLink
                href="/collections/bank-statements"
                className="shrink-0 font-medium tabular-nums text-muted-foreground hover:text-foreground"
              >
                {hiddenStatements > 0 ? t("dashboard.w.viewAllCount", { count: data.recentStatements.length }) : t("dashboard.w.viewAll")}
              </AppLink>
            </div>
            <div ref={statementsRef} className="min-h-0 flex-1 overflow-hidden">
              <ul className="flex h-full flex-col gap-1.5">
                {statements.map((st) => {
                  const badge = statementStatusBadge(st.status, t);
                  return (
                    <li key={st.id} className="min-h-0 min-w-0 flex-1">
                      <AppLink
                        href={`/collections/bank-statements/${encodeURIComponent(st.slug)}`}
                        className={cn(
                          INNER_CHIP,
                          "flex h-full items-center justify-between gap-2 bg-card transition-colors hover:bg-[var(--color-field)]",
                          statementRoomy ? "px-3 text-[12.5px]" : "px-2.5 text-xs"
                        )}
                      >
                        <span className="inline-flex min-w-0 items-center gap-2 truncate font-medium text-foreground">
                          <FileText
                            className={cn("shrink-0 text-muted-foreground", statementRoomy ? "size-4" : "size-3.5")}
                            aria-hidden
                          />
                          <span className="truncate">{st.fileName}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <span className={cn("tabular-nums text-muted-foreground", statementRoomy ? "text-[11px]" : "text-[10.5px]")}>
                            {st.rowCount} rows
                          </span>
                          <span
                            className={cn(
                              "rounded-full font-semibold",
                              statementRoomy ? "px-2.5 py-0.5 text-[10.5px]" : "px-2 py-0.5 text-[10px]",
                              badge.className
                            )}
                          >
                            {badge.label}
                          </span>
                        </span>
                      </AppLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        ) : (
          <WidgetEmptyState
            title={t("dashboard.w.uploadStatement")}
            ctaLabel={t("dashboard.w.uploadStatementCta")}
            ctaHref="/collections/bank-statements"
          />
        )
      ) : null}
    </div>
  );
}
