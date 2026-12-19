"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus, Plus } from "lucide-react";
import type { FinanceDelta, FinanceKpi } from "@/lib/insights/finance/types";
import { cn } from "@/lib/utils";
import { CountUp } from "./count-up";
import { MiniSparkline } from "./mini-sparkline";

const TONE = {
  white: "border-[var(--color-border-subtle)] bg-card text-[var(--color-ink)]",
  lime: "erp-card-tone-lime border-transparent bg-[var(--color-lime)] text-[var(--color-ink)]",
  violet: "erp-card-tone-violet border-transparent bg-[var(--color-violet-soft)] text-[var(--color-ink)]",
  ink: "border-transparent bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]",
} as const;

const DELTA_TONE: Record<FinanceDelta["direction"], string> = {
  up: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  down: "bg-red-500/15 text-red-700 dark:text-red-300",
  flat: "bg-muted text-muted-foreground",
  new: "bg-violet-500/15 text-violet-800 dark:text-violet-300",
  none: "bg-muted text-muted-foreground",
};

export type InsightsKpiPrimary =
  | { kind: "link"; href: string; label: string }
  | { kind: "button"; onClick: () => void; label: string };

export type InsightsKpiFooterLink = { href: string; label: string };

function formatDelta(delta: FinanceDelta, basisLabel: string) {
  if (delta.direction === "none") return "No activity in either period";
  if (delta.direction === "new") return `New · ${basisLabel}`;
  const pct = delta.pct ?? 0;
  if (delta.direction === "flat" && pct === 0) return `Unchanged ${basisLabel}`;
  const sign = pct > 0 ? "+" : pct < 0 ? "−" : "";
  return `${sign}${Math.abs(pct)}${delta.unit} ${basisLabel}`;
}

function DeltaIcon({ direction }: { direction: FinanceDelta["direction"] }) {
  if (direction === "up") return <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />;
  if (direction === "down") return <ArrowDownRight className="size-3.5 shrink-0" aria-hidden />;
  if (direction === "new") return <Plus className="size-3.5 shrink-0" aria-hidden />;
  return <Minus className="size-3.5 shrink-0" aria-hidden />;
}

/**
 * Insights KPI card. Kept separate from the shared KpiCard so home dashboard pages are unchanged.
 * The primary action is a stretched link/button so the whole card is clickable; footer links stay separate.
 */
export function InsightsKpiCard({
  kpi,
  icon: Icon,
  formatValue,
  basisLabel,
  primary,
  footerLink,
  emptyNote,
  index = 0,
}: {
  kpi: FinanceKpi;
  icon?: LucideIcon;
  formatValue: (n: number) => string;
  basisLabel: string;
  primary: InsightsKpiPrimary | null;
  footerLink?: InsightsKpiFooterLink | null;
  /** Shown when the value is zero, explaining what is counted and where to look. */
  emptyNote?: string | null;
  index?: number;
}) {
  const onDark = kpi.tone === "ink";
  const onTinted = kpi.tone === "lime" || kpi.tone === "violet";
  const deltaText = kpi.delta ? formatDelta(kpi.delta, basisLabel) : null;
  const hasSparkline = kpi.sparkline.some((v) => v > 0);
  const isEmpty = kpi.value === 0;

  const primaryClass = cn(
    "absolute inset-0 z-0 rounded-[inherit] outline-none",
    "focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] focus-visible:ring-offset-2",
    "focus-visible:ring-offset-[var(--color-background,transparent)]"
  );

  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className={cn("text-[13px] font-medium leading-snug", onDark ? "text-white/85" : onTinted ? "text-[var(--color-ink)]" : "text-[var(--color-ink-2)]")}>
          {kpi.title}
        </p>
        {Icon ? (
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 motion-reduce:transform-none",
              onDark
                ? "bg-white/15 text-white"
                : onTinted
                  ? "bg-white/70 text-[var(--color-ink)]"
                  : "bg-[color-mix(in_oklab,var(--color-forest)_12%,transparent)] text-[var(--color-forest)]"
            )}
            aria-hidden
          >
            <Icon className="size-4" strokeWidth={1.7} />
          </span>
        ) : null}
      </div>

      <div className="flex items-end justify-between gap-2">
        <p
          className={cn(
            "min-w-0 font-semibold tabular-nums tracking-[-0.02em] text-xl leading-none sm:text-[26px]",
            isEmpty && !onDark && "text-[var(--color-ink-2)]"
          )}
        >
          <CountUp value={kpi.value} format={formatValue} />
        </p>
        {hasSparkline ? (
          <MiniSparkline values={kpi.sparkline} className={cn("mb-0.5 shrink-0", onDark ? "text-white/70" : onTinted ? "text-[var(--color-ink-2)]" : "text-[var(--color-violet-deep)]")} />
        ) : null}
      </div>

      <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        {deltaText && kpi.delta ? (
          <span
            title={kpi.delta.comparedTo}
            className={cn(
              "inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 font-medium tabular-nums",
              onDark ? "bg-white/15 text-white" : DELTA_TONE[kpi.delta.direction]
            )}
          >
            <DeltaIcon direction={kpi.delta.direction} />
            <span className="truncate">{deltaText}</span>
          </span>
        ) : kpi.scope === "queue" ? (
          <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 font-medium", onDark ? "bg-white/15 text-white" : "bg-muted text-muted-foreground")}>
            Open queue
          </span>
        ) : null}
        <span className={cn("min-w-0 break-words", onDark ? "text-white/80" : onTinted ? "text-[var(--color-ink-2)]" : "text-[var(--color-ink-3)]")}>
          {kpi.deltaLabel}
        </span>
      </div>

      {kpi.footnote ? (
        <p className={cn("text-[11px] leading-snug", onDark ? "text-white/70" : onTinted ? "text-[var(--color-ink-2)]" : "text-[var(--color-ink-3)]")}>
          {kpi.footnote}
        </p>
      ) : null}

      {isEmpty && emptyNote ? (
        <p className={cn("rounded-xl border border-dashed px-3 py-2 text-xs leading-relaxed", onDark ? "border-white/25 text-white/80" : "border-[var(--color-border-subtle)] bg-[var(--color-field)] text-[var(--color-ink-2)]")}>
          {emptyNote}
        </p>
      ) : null}

      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        {primary ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 text-xs font-medium transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transform-none",
              onDark ? "text-white" : "text-[var(--color-ink)]"
            )}
          >
            {primary.label}
            <ArrowRight className="size-3.5" aria-hidden />
          </span>
        ) : (
          <span />
        )}
        {footerLink ? (
          <Link
            href={footerLink.href}
            className={cn(
              "pointer-events-auto relative z-10 inline-flex min-h-11 items-center rounded-md px-1 text-xs font-medium underline-offset-4 hover:underline sm:min-h-8",
              onDark ? "text-white" : "text-[var(--color-violet-deep)]"
            )}
          >
            {footerLink.label}
          </Link>
        ) : null}
      </div>
    </>
  );

  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-col gap-2.5 rounded-[var(--radius-card)] border p-4 shadow-none",
        "transition-[transform,box-shadow,border-color] duration-200 ease-out",
        "motion-safe:hover:-translate-y-0.5 hover:shadow-[0_6px_18px_-10px_rgba(0,0,0,0.25)] motion-reduce:transition-none",
        "fin-fade-in",
        primary && "cursor-pointer",
        TONE[kpi.tone]
      )}
      style={{ animationDelay: `${index * 50}ms` }}
      data-kpi={kpi.key}
    >
      {primary?.kind === "link" ? (
        <Link href={primary.href} className={primaryClass} aria-label={`${kpi.title}: ${kpi.valueLabel}. ${primary.label}`}>
          <span className="sr-only">{primary.label}</span>
        </Link>
      ) : primary?.kind === "button" ? (
        <button
          type="button"
          onClick={primary.onClick}
          className={cn(primaryClass, "cursor-pointer")}
          aria-label={`${kpi.title}: ${kpi.valueLabel}. ${primary.label}`}
        >
          <span className="sr-only">{primary.label}</span>
        </button>
      ) : null}
      <div className="pointer-events-none relative z-0 flex min-w-0 flex-1 flex-col gap-2.5">{body}</div>
    </article>
  );
}
