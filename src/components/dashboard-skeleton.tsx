"use client";

import type { CSSProperties } from "react";
import { DashboardPeriodToggle } from "@/components/dashboard-period";
import { useI18n } from "@/components/language-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const sparkPaths = [
  "M0 25 C20 17 30 27 50 17 S90 8 110 15 S150 5 170 10 S190 3 200 5",
  "M0 28 C20 22 30 29 50 20 S90 10 110 17 S150 6 170 10 S190 5 200 6",
  "M0 23 C25 29 40 14 60 18 S100 26 120 16 S160 10 200 14",
  "M0 29 C30 25 60 19 90 21 S140 9 170 12 S190 7 200 5",
];
const barHeights = [36, 62, 48, 78, 54, 90, 68, 42, 82, 96, 58, 74];

function entrance(delay: number): CSSProperties {
  return { animationDelay: `${delay}ms` };
}

function MetricSkeleton({ tone = "white", tight = false, spark = -1, meter = false, delay = 0, className }: {
  tone?: "white" | "lime" | "violet" | "ink";
  tight?: boolean;
  spark?: number;
  meter?: boolean;
  delay?: number;
  className?: string;
}) {
  const bone = tone === "ink" ? "erp-ld-bone erp-ld-bone-light" : "erp-ld-bone";
  const stroke = ["var(--color-ink)", "var(--color-violet-deep)", "var(--color-ink)", "var(--color-lime-strong)"][spark];
  return (
    <div className={cn(
      "erp-dash-rise flex min-w-0 flex-col gap-1.5 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-4",
      tight && "max-md:p-3",
      tone === "white" && "bg-card",
      tone === "lime" && "erp-card-tone-lime bg-[var(--color-lime)]",
      tone === "violet" && "erp-card-tone-violet bg-[var(--color-violet-soft)]",
      tone === "ink" && "bg-[var(--color-ink-solid)]",
      className,
    )} style={entrance(delay)}>
      <div className={cn("flex h-8 items-start justify-between gap-2", tight && "max-md:h-5 max-md:justify-center")}>
        <div className={cn(bone, "mt-1 h-2.5 w-20 max-w-[60%]", tight && "max-md:mt-0 max-md:h-5 max-md:w-14 max-md:rounded-full")} />
        <div className={cn(bone, "size-8 shrink-0 rounded-full", tight && "max-md:hidden")} style={{ borderRadius: "50%" }} />
      </div>
      <div className={cn(bone, "h-6 w-28 max-w-[70%]", tight && "max-md:mx-auto max-md:h-[22px] max-md:w-14")} />
      <div className={cn("flex min-h-5 items-center gap-2", tight && "max-md:min-h-[14px] max-md:justify-center")}>
        <div className={cn(bone, "h-3 w-20 max-w-[65%]", tight && "max-md:h-2 max-md:w-16")} />
        {spark >= 0 ? <div className={cn(bone, "h-5 w-16 rounded-full", tight && "max-md:hidden")} style={{ borderRadius: 999 }} /> : null}
      </div>
      {spark >= 0 ? (
        <svg className="mt-auto h-8 w-full" viewBox="0 0 200 32" preserveAspectRatio="none">
          <path className="erp-ld-draw" pathLength={100} d={sparkPaths[spark]} fill="none" stroke={stroke} strokeWidth={1.6} strokeLinecap="round" />
        </svg>
      ) : null}
      {meter ? <div className="erp-ld-bone mt-1 h-1.5 w-full rounded-full" /> : null}
    </div>
  );
}

/** Also used while Recharts waits for a measurable viewport. */
export function DashboardSalesChartSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div aria-hidden className={cn(
      "ltr-isolate relative flex w-full flex-col",
      compact ? "h-[190px]" : "aspect-[16/9] min-h-[200px] sm:min-h-[220px] xl:aspect-auto xl:min-h-[220px] xl:flex-1",
    )}>
      <div className={cn("absolute inset-x-0 top-2 bottom-7 flex flex-col justify-between", compact ? "ps-10" : "ps-16")}>
        {[0, 1, 2, 3, 4].map((line) => <div key={line} className="border-t border-dashed border-[var(--color-border-subtle)]" />)}
      </div>
      <div className={cn("relative flex min-h-0 flex-1 items-end gap-2 pt-2 pb-7 pe-2 sm:gap-3", compact ? "ps-10" : "ps-16")}>
        {barHeights.map((height, index) => (
          <div key={index} className="erp-ld-bar w-full max-w-10 flex-1 rounded-t-md bg-[var(--color-chart-sales)]"
            style={{ height: `${height}%`, opacity: index % 3 === 0 ? 0.7 : 0.25, animationDelay: `${index * 25}ms` }} />
        ))}
      </div>
      <div className={cn("absolute inset-x-0 bottom-1 flex gap-2 pe-2 sm:gap-3", compact ? "ps-10" : "ps-16")}>
        {barHeights.map((_, index) => <div key={index} className="erp-ld-bone h-2 min-w-0 flex-1" />)}
      </div>
    </div>
  );
}

function SalesCardSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <Card className="erp-dash-rise min-w-0 shadow-none xl:h-full" style={entrance(140)}>
      <CardHeader className={compact ? "pb-0" : "pb-2"}>
        <CardTitle className={compact ? "text-lg" : "text-xl sm:text-2xl"}>
          <span className="erp-ld-bone block h-[1.375em] w-44 max-w-[65%]" />
        </CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-0 min-w-0 flex-1 flex-col pt-2">
        <DashboardSalesChartSkeleton compact={compact} />
      </CardContent>
    </Card>
  );
}

function FbrBannerSkeleton({ mobile = false }: { mobile?: boolean }) {
  return (
    <div className={cn("erp-dash-rise erp-card-tone-lime flex min-w-0 shrink-0 items-center gap-3 rounded-[var(--radius-card)] bg-[var(--color-lime)] p-4", !mobile && "justify-between sm:p-5")} style={entrance(170)}>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="erp-ld-bone h-3.5 w-44 max-w-[90%]" />
        <div className="erp-ld-bone h-3 w-56 max-w-full" />
      </div>
      <div className={cn("erp-ld-bone shrink-0", mobile ? "size-4" : "h-8 w-24 rounded-full")} style={mobile ? undefined : { borderRadius: 999 }} />
    </div>
  );
}

function RecentActivitySkeleton({ className }: { className?: string }) {
  return (
    <Card className={cn("erp-dash-rise min-h-0 shadow-none xl:flex-1", className)} style={entrance(200)}>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg md:text-xl"><span className="erp-ld-bone block h-[1.375em] w-40 max-w-[70%]" /></CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-1">
        {[68, 54, 62].map((width, index) => (
          <div key={width} className="erp-dash-rise flex min-w-0 items-center gap-3 px-1 py-2" style={entrance(230 + index * 30)}>
            <div className="erp-ld-bone size-9 shrink-0 rounded-full" style={{ borderRadius: "50%" }} />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="erp-ld-bone h-3" style={{ width: `${width}%` }} />
              <div className="erp-ld-bone h-2.5 w-16 max-w-full" />
            </div>
            <div className="erp-ld-bone h-3 w-16 shrink-0" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function DashboardSkeleton({ withPeriodControl = true }: { withPeriodControl?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex min-w-0 flex-col gap-4" data-dashboard-skeleton="" aria-busy="true">
      {withPeriodControl ? <div className="md:hidden"><DashboardPeriodToggle className="w-full" /></div> : null}
      <span role="status" className="sr-only">{t("dashboard.loading")}</span>
      <div aria-hidden className="flex min-w-0 flex-col gap-4 overflow-x-hidden">
        <div className="contents md:grid md:grid-cols-4 md:gap-2">
          <MetricSkeleton tone="lime" spark={0} className="order-1 md:order-none" />
          <div className="order-3 grid min-w-0 grid-cols-3 gap-2 md:contents">
            <MetricSkeleton tight spark={1} delay={30} />
            <MetricSkeleton tight tone="violet" spark={2} delay={60} />
            <MetricSkeleton tight tone="ink" spark={3} delay={90} />
          </div>
        </div>
        <div className="order-2 md:hidden"><FbrBannerSkeleton mobile /></div>
        <div className="order-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(280px,1fr)] xl:items-stretch">
          <div className="flex min-w-0 flex-col md:hidden"><SalesCardSkeleton compact /></div>
          <div className="hidden min-w-0 flex-col md:flex"><SalesCardSkeleton /></div>
          <div className="hidden min-w-0 flex-col gap-4 md:flex xl:h-full xl:min-h-0">
            <FbrBannerSkeleton />
            <RecentActivitySkeleton />
          </div>
        </div>
        <div className="order-5 grid min-w-0 grid-cols-2 gap-2 md:grid-cols-4 md:items-stretch">
          <MetricSkeleton className="order-1 h-full" delay={230} />
          <MetricSkeleton meter className="order-3 col-span-2 h-full md:order-2 md:col-span-1" delay={260} />
          <MetricSkeleton className="order-2 h-full md:order-3" delay={290} />
          <MetricSkeleton className="order-4 col-span-2 h-full md:col-span-1" delay={320} />
        </div>
        <RecentActivitySkeleton className="order-6 md:hidden" />
      </div>
    </div>
  );
}
