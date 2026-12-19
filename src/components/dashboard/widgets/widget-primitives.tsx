"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, TrendingDown, TrendingUp } from "lucide-react";
import { AppLink } from "@/components/loading/app-link";
import { useI18n } from "@/components/language-provider";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";
import type { DashboardSizeTier } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";

export type RowDensity = "compact" | "standard" | "spacious" | "hero";

export function resolveRowDensity(slotHeight: number): RowDensity {
  if (slotHeight >= 96) return "hero";
  if (slotHeight >= 66) return "spacious";
  if (slotHeight >= 50) return "standard";
  return "compact";
}

/** Scale tiers for avatar/entity list rows, chosen from the measured row slot height. */
export const LIST_ROW_SCALE: Record<
  RowDensity,
  {
    listGap: string;
    card: string;
    avatar: string;
    title: string;
    subtitle: string;
    amount: string;
    barHeight: string;
    barTrack: string;
  }
> = {
  compact: {
    listGap: "gap-1",
    card: "rounded-[10px] px-2 hover:bg-[var(--color-field)]",
    avatar: "size-8",
    title: "text-[12.5px] font-medium leading-tight",
    subtitle: "text-[10.5px] leading-tight",
    amount: "text-[12.5px] font-semibold",
    barHeight: "h-1.5",
    barTrack: "bg-[var(--color-field)]",
  },
  standard: {
    listGap: "gap-1.5",
    card: "rounded-[12px] bg-[var(--color-field)]/55 px-3 hover:bg-[var(--color-field)]",
    avatar: "size-9",
    title: "text-[13.5px] font-semibold leading-tight",
    subtitle: "text-[11.5px] leading-tight",
    amount: "text-[14px] font-semibold",
    barHeight: "h-2",
    barTrack: "bg-card",
  },
  spacious: {
    listGap: "gap-2",
    card: "rounded-[14px] bg-[var(--color-field)]/65 px-3.5 hover:bg-[var(--color-field)]",
    avatar: "size-10",
    title: "text-[14.5px] font-semibold leading-tight",
    subtitle: "text-xs leading-tight",
    amount: "text-[15px] font-bold",
    barHeight: "h-2",
    barTrack: "bg-card",
  },
  hero: {
    listGap: "gap-2.5",
    card: "rounded-[14px] bg-[var(--color-field)]/72 px-4 hover:bg-[var(--color-field)]",
    avatar: "size-11",
    title: "text-[15.5px] font-semibold leading-tight",
    subtitle: "text-[12.5px] leading-tight",
    amount: "text-[17px] font-bold",
    barHeight: "h-2.5",
    barTrack: "bg-card",
  },
};

/**
 * Measures a flex-1 min-h-0 list container via ResizeObserver and returns both:
 * - the exact number of whole rows that fit without clipping or inner scrolling, and
 * - the live per-row slot height & RowDensity tier so rows scale to fill the card.
 */
export function useFitCount({
  totalCount,
  minRowHeight,
  gap = 6,
  fallbackCount = 2,
  minCount = 1,
}: {
  totalCount: number;
  minRowHeight: number;
  gap?: number;
  fallbackCount?: number;
  minCount?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height ?? el.clientHeight;
      setMeasuredHeight((prev) => (prev !== null && Math.abs(prev - h) < 1 ? prev : h));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (totalCount <= 0) {
    return {
      containerRef,
      visibleCount: 0,
      hiddenCount: 0,
      containerHeight: measuredHeight,
      slotHeight: minRowHeight,
      density: "compact" as RowDensity,
    };
  }

  const rawFit =
    measuredHeight !== null && measuredHeight > 0
      ? Math.floor((measuredHeight + gap) / (minRowHeight + gap))
      : fallbackCount;
  const visibleCount = Math.max(Math.min(minCount, totalCount), Math.min(totalCount, rawFit));
  const slotHeight =
    measuredHeight !== null && measuredHeight > 0 && visibleCount > 0
      ? (measuredHeight - gap * Math.max(0, visibleCount - 1)) / visibleCount
      : minRowHeight;

  return {
    containerRef,
    visibleCount,
    hiddenCount: Math.max(0, totalCount - visibleCount),
    containerHeight: measuredHeight,
    slotHeight,
    density: resolveRowDensity(slotHeight),
  };
}

export type WidgetRenderContext = {
  cols: number;
  rows: number;
  tier: DashboardSizeTier;
  isMobile: boolean;
  period: DashboardPeriod;
  chartsReady: boolean;
  reducedMotion: boolean;
};

/** Concentric inner radius tokens matching 24px (--radius-card) outer widget radius + 16px padding. */
export const INNER_PANEL = "rounded-[14px]";
export const INNER_CHIP = "rounded-[10px]";

export function usePeriodCompareHint(period: DashboardPeriod): string {
  const { t } = useI18n();
  if (period === "daily") return t("period.vsYesterday");
  if (period === "weekly") return t("period.vsLastWeek");
  return t("period.vsLastMonth");
}

export function DeltaPill({
  delta,
  dark = false,
  invertGood = false,
}: {
  delta: number | null | undefined;
  dark?: boolean;
  /** True for metrics like Purchase Spend where a drop is favorable. */
  invertGood?: boolean;
}) {
  if (delta === null || delta === undefined) return null;
  const positive = delta > 0;
  const negative = delta < 0;
  const isFavorable = invertGood ? negative : positive;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
        dark
          ? "bg-white/14 text-white"
          : delta === 0
            ? "bg-[color-mix(in_oklab,var(--color-ink)_7%,transparent)] text-[var(--color-ink-2)]"
            : isFavorable
              ? "bg-[var(--color-success-tint)] text-[var(--color-success-ink)] dark:text-emerald-300"
              : "bg-[color-mix(in_oklab,var(--color-ink)_8%,transparent)] text-[var(--color-ink)]"
      )}
    >
      {positive ? <TrendingUp className="size-3" aria-hidden /> : null}
      {negative ? <TrendingDown className="size-3" aria-hidden /> : null}
      {delta === 0 ? "0%" : `${delta > 0 ? "+" : ""}${delta}%`}
    </span>
  );
}

/** SVG progress ring with a centered percentage readout. */
export function RadialRing({
  percent,
  size = 52,
  strokeWidth = 5,
  color = "var(--color-forest)",
  trackColor = "var(--color-field)",
  label,
  dark = false,
}: {
  percent: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  label?: string;
  dark?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${clamped}%`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <span
        className={cn(
          "absolute font-bold tracking-tight tabular-nums",
          size >= 80 ? "text-[19px]" : size >= 56 ? "text-[13px]" : "text-[11px]",
          dark ? "text-white" : "text-[var(--color-ink)]"
        )}
      >
        {label ?? `${clamped}%`}
      </span>
    </div>
  );
}

/** Proportional multi-segment horizontal ribbon bar for distributions (ageing, delivery funnel, pipeline). */
export function SegmentedBar({
  segments,
  height = 8,
  dark = false,
  className,
}: {
  segments: Array<{ key: string; value: number; color: string; title?: string }>;
  height?: number;
  dark?: boolean;
  className?: string;
}) {
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const active = segments.filter((s) => s.value > 0);

  return (
    <div
      style={{ height }}
      className={cn(
        "flex w-full gap-0.5 overflow-hidden rounded-full",
        dark ? "bg-white/14" : "bg-[var(--color-field)]",
        className
      )}
    >
      {total > 0
        ? active.map((seg) => (
            <div
              key={seg.key}
              title={seg.title}
              style={{
                width: `${Math.max(4, (seg.value / total) * 100)}%`,
                backgroundColor: seg.color,
              }}
              className="h-full first:rounded-s-full last:rounded-e-full transition-[width] duration-300"
            />
          ))
        : null}
    </div>
  );
}

export function WidgetEmptyState({
  title,
  hint,
  ctaLabel,
  ctaHref,
  dark = false,
}: {
  title: string;
  hint?: string;
  ctaLabel?: string;
  ctaHref?: string;
  dark?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-full min-h-[84px] flex-1 flex-col items-center justify-center gap-1.5 rounded-[14px] px-4 py-3 text-center",
        dark ? "bg-white/8 text-white/80" : "bg-[var(--color-field)]/75 text-muted-foreground"
      )}
    >
      <p className={cn("text-xs font-semibold text-balance", dark ? "text-white" : "text-foreground")}>
        {title}
      </p>
      {hint ? <p className="max-w-[240px] text-[11px] leading-snug text-pretty">{hint}</p> : null}
      {ctaLabel && ctaHref ? (
        <AppLink
          href={ctaHref}
          className={cn(
            "mt-1 inline-flex h-7 items-center rounded-full px-3 text-[11px] font-semibold transition-transform active:scale-[0.96]",
            dark
              ? "bg-[var(--color-lime)] text-[var(--color-ink-solid)]"
              : "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
          )}
        >
          {ctaLabel}
        </AppLink>
      ) : null}
    </div>
  );
}

export function WidgetErrorState({
  message,
  onRetry,
  dark = false,
}: {
  message: string;
  onRetry: () => void;
  dark?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div
      className={cn(
        "flex h-full min-h-[84px] flex-1 flex-col items-start justify-center gap-2 rounded-[14px] p-3.5 text-xs",
        dark
          ? "bg-white/10 text-white"
          : "border border-destructive/20 bg-destructive/[0.05] text-destructive"
      )}
    >
      <p className="font-medium text-pretty">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className={cn(
          "inline-flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-semibold transition-transform active:scale-[0.96]",
          dark
            ? "bg-white text-[var(--color-ink-solid)]"
            : "border border-[var(--color-border-subtle)] bg-card text-foreground hover:bg-[var(--color-field)]"
        )}
      >
        <RotateCcw className="size-3" aria-hidden />
        {t("dashboard.w.retry")}
      </button>
    </div>
  );
}

export function compactPkr(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "−" : "";
  if (abs >= 10_000_000) {
    return `${sign}Rs ${(abs / 10_000_000).toFixed(2)} Cr`;
  }
  if (abs >= 100_000) {
    return `${sign}Rs ${(abs / 100_000).toFixed(1)} L`;
  }
  return `${sign}Rs ${Math.round(abs).toLocaleString("en-PK")}`;
}

/** Formats PKR cleanly for narrow 2-up mobile KPI cards: exact up to 999,999, compact L/Cr at 10L+ so values never truncate. */
export function mobileKpiPkr(amount: number): string {
  if (Math.abs(amount) >= 1_000_000) {
    return compactPkr(amount);
  }
  const sign = amount < 0 ? "−" : "";
  return `${sign}Rs ${Math.round(Math.abs(amount)).toLocaleString("en-PK")}`;
}
