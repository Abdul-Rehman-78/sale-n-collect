import { Children, isValidElement, type CSSProperties, type ReactElement, type ReactNode } from "react";
import type { KpiProps } from "@/components/ui/kpi/kpi";
import { cn } from "@/lib/utils";

/** Rough pixel width a card needs to show its content without truncating. */
function kpiNeed(p: KpiProps): number {
  const len = (p.value ?? "").length || 1;
  const vs = p.size === "sm" ? 22 : len <= 10 ? 32 : len <= 12 ? 28 : 24;
  const value =
    len * vs * 0.58 +
    (p.prefix ? vs * 0.45 * 2 + 6 : 0) +
    (p.suffix ? p.suffix.length * 8 + 6 : 0) +
    (p.visual?.kind === "ring" ? 86 : 0);
  const label = p.label.length * 7.4 + (p.icon || p.link ? 40 : 0);
  // Captions truncate gracefully, so they count for less than the value.
  const caption = (typeof p.caption === "string" ? p.caption.length : 48) * 6.3 * 0.9 + (p.delta ? 64 : 0);
  return Math.max(190, value, label, caption) + 40;
}

/**
 * A row of KPI cards that shares width by need: a card with a long amount or caption gets more
 * of the row, a short count (e.g. "Receivable 266") gives its spare width away.
 * Below the breakpoint it falls back to two equal columns.
 */
export function KpiRow({
  children,
  at = "xl",
  className,
}: {
  children: ReactNode;
  /** Breakpoint where the weighted single row starts */
  at?: "md" | "xl";
  className?: string;
}) {
  const cols = Children.toArray(children)
    .filter((c): c is ReactElement<KpiProps> => isValidElement(c))
    .map((c) => `minmax(0,${Math.round(kpiNeed(c.props))}fr)`)
    .join(" ");
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3",
        at === "xl" ? "xl:[grid-template-columns:var(--kpi-cols)]" : "md:[grid-template-columns:var(--kpi-cols)]",
        className
      )}
      style={{ "--kpi-cols": cols } as CSSProperties}
    >
      {children}
    </div>
  );
}
