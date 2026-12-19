import type { LucideIcon } from "lucide-react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

const TONE = {
  white: "bg-card text-[var(--color-ink)]",
  lime: "erp-card-tone-lime bg-[var(--color-lime)] text-[var(--color-ink)]",
  /** Lavender matches the sidebar active nav pill; ink text keeps WCAG contrast */
  violet: "erp-card-tone-violet bg-[var(--color-violet-soft)] text-[var(--color-ink)]",
  ink: "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]",
} as const;

export type KpiCardTone = keyof typeof TONE;

export function KpiCard({
  tone = "white",
  title,
  value,
  delta,
  hint,
  icon: Icon,
  children,
  footer,
  compact,
  tight,
  centered,
  alignedMetric,
  mobileFooterSwap,
  mobileTitleInFooter,
  className,
  valueClassName,
}: {
  tone?: KpiCardTone;
  title: string;
  value: string;
  delta?: number;
  hint?: string;
  icon?: LucideIcon;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  compact?: boolean;
  /**
   * Keep a caption line even when `hint` is empty so sibling metric cards
   * can share one value baseline. Does not change cards that omit it.
   */
  alignedMetric?: boolean;
  /** Center all content (title, value, hint/delta) — used per card, e.g. the home Sales KPI. */
  centered?: boolean;
  /** Narrow equal-width row (e.g. mobile dashboard 3-up): wrap labels and scale type */
  tight?: boolean;
  /**
   * Below md: hint text on the left, percentage pill on the right.
   * md and up: percentage pill on the left, hint text on the right.
   */
  mobileFooterSwap?: boolean;
  /**
   * Below md: percentage pill moves to the header (left, next to the icon) and the title
   * moves to the footer (right, after the hint). md and up: layout is unchanged.
   */
  mobileTitleInFooter?: boolean;
  className?: string;
  /** Replaces the default value size. Use for one card that must fit its own width. */
  valueClassName?: string;
}) {
  const onDark = tone === "ink";
  /** Lime/violet fills need primary ink, not muted grays meant for white cards */
  const onTinted = tone === "lime" || tone === "violet";
  const positive = delta != null && delta > 0;
  const negative = delta != null && delta < 0;

  const titleToneClass = onDark ? "text-white/90" : onTinted ? "text-[var(--color-ink)]" : "text-[var(--color-ink-2)]";
  const circleToneClass = onDark
    ? "bg-white/15 text-white"
    : onTinted
      ? "bg-[color-mix(in_oklab,var(--color-ink)_12%,transparent)] text-[var(--color-ink)]"
      : "bg-[color-mix(in_oklab,var(--color-ink)_6%,transparent)]";
  const pillClassName = cn(
    "inline-flex max-w-full shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-medium",
    tight && "max-md:px-1.5 max-md:text-[10px]",
    onDark
      ? "bg-white/15 text-white"
      : "bg-[color-mix(in_oklab,var(--color-ink)_8%,transparent)] text-[var(--color-ink)]"
  );
  const pillContent = (
    <>
      {positive ? <TrendingUp className="size-3" aria-hidden /> : null}
      {negative ? <TrendingDown className="size-3" aria-hidden /> : null}
      {delta === 0 ? "No change" : `${delta != null && delta > 0 ? "+" : ""}${delta}%`}
    </>
  );

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col rounded-[var(--radius-card)] border border-[var(--color-border-subtle)]",
        compact ? (tight ? "gap-1.5 p-4 max-md:p-3" : "gap-1.5 p-4") : "gap-2 p-5",
        children || footer ? "justify-between" : undefined,
        centered && "text-center",
        TONE[tone],
        className
      )}
    >
      <div
        className={cn(
          "flex items-start gap-2",
          centered ? "justify-center items-center" : "justify-between",
          tight && "max-md:gap-1.5",
          mobileTitleInFooter && "max-md:justify-center"
        )}
      >
        <p
          className={cn(
            "text-[13px] leading-snug",
            tight && "min-w-0 flex-1 truncate max-md:text-[11px] max-md:leading-tight",
            mobileTitleInFooter && "max-md:hidden",
            titleToneClass
          )}
        >
          {title}
        </p>
        {mobileTitleInFooter && delta != null ? (
          <span className={cn(pillClassName, "md:hidden")}>{pillContent}</span>
        ) : null}
        {Icon ? (
          <span
            className={cn(
              "flex shrink-0 items-center justify-center rounded-full",
              compact ? (tight ? "size-8 max-md:size-6" : "size-8") : "size-9",
              mobileTitleInFooter && "max-md:hidden",
              circleToneClass
            )}
          >
            <Icon className={cn("size-4", tight && "max-md:size-3")} strokeWidth={1.6} aria-hidden />
          </span>
        ) : null}
      </div>
      <p
        className={cn(
          "font-medium tracking-[-0.03em] tabular-nums",
          valueClassName
            ? valueClassName
            : compact
              ? tight
                ? "text-xl leading-none sm:text-2xl max-md:break-words max-md:text-base max-md:leading-snug"
                : "text-xl leading-none sm:text-2xl"
              : "text-2xl leading-none sm:text-3xl",
          !valueClassName && mobileTitleInFooter && "max-md:text-center"
        )}
      >
        {value}
      </p>
      {delta != null || hint || alignedMetric || mobileTitleInFooter ? (
        <p
        aria-hidden={alignedMetric && !hint && delta == null ? true : undefined}
        className={cn(
          "flex flex-wrap items-center gap-x-2 gap-y-1 text-xs",
          tight && "max-md:gap-x-1 max-md:gap-y-0.5",
          centered && "justify-center",
          mobileTitleInFooter && "max-md:w-full max-md:justify-center",
          alignedMetric && "min-h-4 leading-4"
        )}
        >
          {alignedMetric && !hint ? <span className="invisible">&nbsp;</span> : null}
          {hint ? (
            <span
              className={cn(
                "min-w-0 break-words",
                mobileFooterSwap && "order-1 md:hidden",
                mobileTitleInFooter && "max-md:hidden",
                tight && "max-md:text-[10px] max-md:leading-tight",
                onDark ? "text-white/80" : onTinted || alignedMetric ? "text-[var(--color-ink-2)]" : "text-[var(--color-ink-3)]"
              )}
            >
              {hint}
            </span>
          ) : null}
          {mobileTitleInFooter ? (
            <span
              className={cn(
                "order-2 mx-auto min-w-0 max-w-full truncate text-center text-[13px] leading-snug md:hidden",
                tight && "max-md:text-[11px] max-md:leading-tight",
                titleToneClass
              )}
            >
              {title}
            </span>
          ) : null}
          {delta != null ? (
            <span
              className={cn(
                pillClassName,
                mobileFooterSwap && "order-2 md:order-1",
                mobileTitleInFooter && "max-md:hidden"
              )}
            >
              {pillContent}
            </span>
          ) : null}
        </p>
      ) : null}
      {children}
      {footer}
    </div>
  );
}
