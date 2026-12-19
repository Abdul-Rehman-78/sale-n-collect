"use client";

import { KPI_TONES, resolveKpiTone, type KpiTone } from "@/components/ui/kpi/kpi-tones";
import { cn } from "@/lib/utils";

export type KpiSegment<Id extends string = string> = {
  id: Id;
  label: string;
  value: number;
  tone?: KpiTone;
  /** 0..1 share of the group total. Drawn as a thin bar on md size. */
  share?: number;
  /** warn / risk segments turn sand at zero */
  lit?: boolean;
  /** Legend dot colour (compact filter chips) */
  dot?: string;
  /** Legend dot as a utility class (e.g. `bg-violet-500`) when a CSS colour is not at hand */
  dotClass?: string;
};

/**
 * Any set of status counts that doubles as a filter: one white pill, one height.
 * The selected segment gets a 2px ink ring and keeps its own tone.
 */
export function KpiSegments<Id extends string = string>({
  segments,
  active,
  onSelect,
  label,
  size = "md",
  className,
}: {
  segments: KpiSegment<Id>[];
  active: Id | null;
  onSelect: (id: Id) => void;
  label: string;
  size?: "md" | "sm";
  className?: string;
}) {
  if (!segments.length) return null;
  const sm = size === "sm";
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "grid gap-1.5 bg-card p-1.5 ring-1 ring-inset ring-[var(--color-border-subtle)]",
        sm ? "[zoom:0.95] h-[96px] rounded-[24px]" : "[zoom:0.95] h-[148px] rounded-[var(--radius-card)]",
        className
      )}
      style={{ gridTemplateColumns: `repeat(${segments.length}, minmax(0, 1fr))` }}
    >
      {segments.map((seg) => {
        const tone = seg.lit && seg.value === 0 ? "sand" : resolveKpiTone(seg.tone ?? "neutral", undefined);
        const spec = KPI_TONES[tone];
        const on = seg.id === active;
        const surface = tone === "neutral" ? "bg-[var(--color-field)] text-[var(--color-ink)]" : spec.surface;
        return (
          <button
            key={seg.id}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(seg.id)}
            className={cn(
              "flex min-w-0 cursor-pointer flex-col justify-between text-start transition-[transform,box-shadow] duration-150 hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ink)] focus-visible:ring-offset-1",
              sm ? "items-center rounded-[18px] px-2 py-2.5 text-center" : "items-start rounded-[calc(var(--radius-card)-6px)] px-4 py-3.5",
              surface.replace(" ring-1 ring-inset ring-[var(--color-border-subtle)]", ""),
              on && "ring-2 ring-inset ring-[var(--color-ink)]"
            )}
          >
            <span className={cn("flex max-w-full items-center gap-1.5 text-[13px] font-medium leading-[18px]", spec.mute)}>
              {seg.dot || seg.dotClass ? <span aria-hidden className={cn("size-2 shrink-0 rounded-full", seg.dotClass)} style={seg.dot ? { background: seg.dot } : undefined} /> : null}
              <span className="truncate">{seg.label}</span>
            </span>
            <span className={cn("flex w-full flex-col gap-[7px]", sm ? "items-center" : "items-start")}>
              <span className={cn("font-semibold leading-[1.05] tracking-[-0.02em] tabular-nums", sm ? "text-[22px]" : "text-[32px]")}>
                {seg.value.toLocaleString("en-PK")}
              </span>
              {!sm && typeof seg.share === "number" ? (
                <span
                  className="block h-1 w-full overflow-hidden rounded-full"
                  style={{ background: "color-mix(in oklab, var(--color-ink) 10%, transparent)" }}
                  aria-hidden
                >
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${Math.round(Math.min(1, Math.max(0, seg.share)) * 100)}%`, background: "color-mix(in oklab, var(--color-ink) 55%, transparent)" }}
                  />
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
