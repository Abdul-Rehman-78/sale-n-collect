"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "@/components/language-provider";
import { KPI_TONES, resolveKpiTone, type KpiTone } from "@/components/ui/kpi/kpi-tones";
import {
  KpiBars,
  KpiProgress,
  KpiRing,
  KpiStack,
  KpiTrend,
  type KpiStackPart,
} from "@/components/ui/kpi/kpi-visuals";
import { cn } from "@/lib/utils";

export type KpiVisual =
  | { kind: "trend"; series: number[] }
  | { kind: "bars"; series: number[]; labels?: string[] }
  | { kind: "progress"; value: number }
  | { kind: "ring"; value: number }
  | { kind: "stack"; parts: KpiStackPart[] };

export type KpiDelta = { text: string; dir: "up" | "down" | "flat"; /** Colours the chip red when the movement is bad */ bad?: boolean };

export type KpiProps = {
  tone?: KpiTone;
  /** Names what the page counts ("Invoiced", "Returned"), sentence case, one line */
  label: string;
  /** Pre-formatted value (thousands separators, no currency symbol) */
  value: string;
  /** Small currency prefix, always "Rs" for money */
  prefix?: string;
  suffix?: string;
  /** One line stating the period or the whole: "Last 28 days", "of 73 items" */
  caption?: ReactNode;
  delta?: KpiDelta;
  visual?: KpiVisual;
  /** Status icon OR link, never both. The icon wins on conflict. */
  icon?: LucideIcon;
  /** Link label, e.g. "Review". Needs `href` or `onClick` on the card. */
  link?: string;
  href?: string;
  onClick?: () => void;
  selected?: boolean;
  state?: "default" | "loading" | "error";
  onRetry?: () => void;
  /** md = 148px, sm = 96px compact (phone rows) */
  size?: "md" | "sm";
  align?: "start" | "center";
  /** Raw count that drives warn/risk. At 0 the card turns neutral. */
  litWhen?: number;
  zeroTone?: KpiTone;
  className?: string;
};

const DELTA_ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: Minus } as const;

function valueSize(len: number, sm: boolean) {
  if (sm) return len <= 7 ? "text-[22px]" : len <= 10 ? "text-lg" : "text-[15px]";
  return len <= 10 ? "text-[32px]" : len <= 12 ? "text-[28px]" : "text-2xl";
}

/**
 * The one KPI card. Anatomy, top to bottom: label (+ icon or link), value, visual slot, caption row.
 * The caption row is pinned to the bottom edge so captions line up across a row.
 * Spec lives in the "Global KPI Card System" design.
 */
export function Kpi({
  tone = "neutral",
  label,
  value,
  prefix,
  suffix,
  caption,
  delta,
  visual,
  icon: Icon,
  link,
  href,
  onClick,
  selected,
  state = "default",
  onRetry,
  size = "md",
  align = "start",
  litWhen,
  zeroTone,
  className,
}: KpiProps) {
  const { t } = useI18n();
  const sm = size === "sm";
  const center = align === "center";
  const resolved = resolveKpiTone(tone, litWhen, zeroTone);
  const spec = KPI_TONES[resolved];
  const loading = state === "loading";
  const error = state === "error";
  const shown = error ? "—" : value;
  const interactive = Boolean(href || onClick);
  const isRing = !loading && !error && visual?.kind === "ring";
  const bg = "rgba(255,255,255,.7)";

  const root = cn(
    "relative flex min-w-0 flex-col items-stretch overflow-hidden rounded-[var(--radius-card)] text-start no-underline",
    sm ? "[zoom:0.95] h-[96px] gap-0.5 rounded-[20px] px-4 py-3" : "[zoom:0.95] h-[148px] gap-1 px-5 py-4",
    spec.surface,
    selected && "ring-2 ring-inset ring-[var(--color-ink)]",
    interactive &&
      "cursor-pointer transition-[transform,box-shadow] duration-150 hover:-translate-y-px hover:shadow-[0_8px_20px_rgba(19,19,19,.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ink)] focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:hover:translate-y-0",
    className
  );

  const body = loading ? (
    <>
      <span className="block h-3 w-2/5 animate-pulse rounded-md" style={{ background: spec.track }} />
      <span className="mt-1.5 block h-7 w-3/5 animate-pulse rounded-lg" style={{ background: spec.track }} />
      <span className="flex-1" />
      <span className="block h-2.5 w-1/2 animate-pulse rounded-md" style={{ background: spec.track }} />
    </>
  ) : (
    <>
      <span className={cn("flex min-h-[18px] items-center gap-2", center ? "justify-center" : "justify-between")}>
        <span className={cn("truncate text-[13px] font-medium leading-[18px]", spec.mute)}>{label}</span>
        {Icon && !center ? (
          <span
            aria-hidden
            className={cn("-me-1 -mt-1 flex shrink-0 items-center justify-center rounded-full", sm ? "size-6" : "size-7")}
            style={{ background: spec.chip }}
          >
            <Icon className="size-[15px]" strokeWidth={1.9} />
          </span>
        ) : link && !center ? (
          <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold underline underline-offset-[3px]">
            {link}
            <ArrowRight className="size-3 rtl:-scale-x-100" aria-hidden />
          </span>
        ) : null}
      </span>

      <span className={cn("flex items-baseline gap-[5px]", center ? "justify-center" : "justify-start", isRing && "pe-[82px]")}>
        {prefix && !error ? <span className={cn("font-medium", sm ? "text-xs" : "text-sm", spec.mute)}>{prefix}</span> : null}
        <span className={cn("whitespace-nowrap font-semibold leading-[1.1] tracking-[-0.02em] tabular-nums", valueSize(shown.length, sm))}>
          {shown}
        </span>
        {suffix && !error ? <span className={cn("whitespace-nowrap text-sm font-medium", spec.mute)}>{suffix}</span> : null}
      </span>

      <span className="relative flex min-h-0 flex-1 flex-col justify-end">
        {!error && visual?.kind === "trend" ? (
          <KpiTrend series={visual.series} acc={spec.acc} bg={bg} emptyLabel={t("kpi.trendEmpty")} mute={spec.mute} />
        ) : null}
        {!error && visual?.kind === "bars" ? <KpiBars series={visual.series} labels={visual.labels} acc={spec.acc} dim={spec.dim} /> : null}
        {!error && visual?.kind === "progress" ? <KpiProgress value={visual.value} acc={spec.acc} track={spec.track} /> : null}
        {!error && visual?.kind === "stack" ? <KpiStack parts={visual.parts} track={spec.track} /> : null}
      </span>

      <span className={cn("flex min-h-4 items-center gap-2", center ? "justify-center" : "justify-start")}>
        {delta && !error ? (
          <span
            className="inline-flex h-5 shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full ps-1.5 pe-2 text-xs font-semibold"
            style={{ background: spec.chip, color: delta.bad ? "var(--color-danger-ink, #9a1f18)" : undefined }}
          >
            {(() => {
              const D = DELTA_ICON[delta.dir];
              return <D className="size-3" strokeWidth={2.4} aria-hidden />;
            })()}
            {delta.text}
          </span>
        ) : null}
        {caption || error ? (
          <span className={cn("min-w-0 truncate text-xs leading-4", spec.mute)}>
            {error ? t("kpi.loadError") : caption}
          </span>
        ) : null}
      </span>

      {isRing && visual?.kind === "ring" ? <KpiRing value={visual.value} acc={spec.acc} track={spec.track} /> : null}
    </>
  );

  const aria = `${label}: ${shown}`;
  if (error && onRetry) {
    return (
      <button type="button" onClick={onRetry} aria-label={`${aria}. ${t("kpi.loadError")}`} className={cn(root, "cursor-pointer")}>
        {body}
      </button>
    );
  }
  if (href) {
    return (
      <Link href={href} aria-label={aria} className={root}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-label={aria} className={root}>
        {body}
      </button>
    );
  }
  return (
    <div role="group" aria-label={aria} aria-busy={loading || undefined} className={root}>
      {body}
    </div>
  );
}
