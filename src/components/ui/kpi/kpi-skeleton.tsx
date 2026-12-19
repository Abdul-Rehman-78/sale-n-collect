import type { CSSProperties, ReactNode } from "react";
import { KPI_TONES, type KpiTone } from "@/components/ui/kpi/kpi-tones";
import { cn } from "@/lib/utils";

/**
 * Loading twin of `Kpi`: same height, radius, padding and row structure, so a page does not
 * jump when data arrives. Pass the tone and visual the loaded card will use.
 */
export function KpiSkeleton({
  tone = "neutral",
  size = "md",
  visual,
  className,
}: {
  tone?: KpiTone;
  size?: "md" | "sm";
  visual?: "trend" | "progress" | "ring" | "none";
  className?: string;
}) {
  const spec = KPI_TONES[tone];
  const sm = size === "sm";
  const bone = "animate-pulse rounded-md motion-reduce:animate-none";
  const style: CSSProperties = { background: spec.track };
  return (
    <div
      aria-hidden
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden",
        sm ? "[zoom:0.95] h-[96px] gap-0.5 rounded-[20px] px-4 py-3" : "[zoom:0.95] h-[148px] gap-1 rounded-[var(--radius-card)] px-5 py-4",
        spec.surface,
        className
      )}
    >
      <span className="flex min-h-[18px] items-center">
        <span className={cn(bone, "block h-3 w-2/5")} style={style} />
      </span>
      <span className={cn(bone, "mt-1 block rounded-lg", sm ? "h-5 w-3/5" : "h-7 w-3/5")} style={style} />
      <span className="flex min-h-0 flex-1 flex-col justify-end">
        {visual === "trend" && !sm ? <span className={cn(bone, "block h-8 w-full rounded-lg")} style={style} /> : null}
        {visual === "progress" ? <span className="block h-1.5 w-full rounded-full" style={style} /> : null}
      </span>
      <span className="flex min-h-4 items-center">
        <span className={cn(bone, "block h-2.5 w-1/2")} style={style} />
      </span>
      {visual === "ring" ? (
        <span
          className="absolute end-4 top-1/2 block size-[72px] -translate-y-1/2 rounded-full border-[6px]"
          style={{ borderColor: spec.track }}
        />
      ) : null}
    </div>
  );
}

/** Equal-width skeleton row that mirrors `KpiRow`'s grid (2 columns, single row from the breakpoint). */
export function KpiRowSkeleton({
  count = 4,
  at = "xl",
  className,
  children,
}: {
  count?: number;
  at?: "md" | "xl";
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3",
        at === "xl" ? "xl:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]" : "md:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]",
        className
      )}
      style={{ "--n": count } as CSSProperties}
    >
      {children}
    </div>
  );
}
