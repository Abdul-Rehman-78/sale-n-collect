import { cn } from "@/lib/utils";

/** A trend only earns its place with 3+ active periods and some movement. */
export function isTrendChartable(series: number[]): boolean {
  if (series.length < 3) return false;
  const active = series.filter((v) => v > 0).length;
  const mx = Math.max(...series);
  const mn = Math.min(...series);
  return active >= 3 && mx !== mn;
}

function smoothPath(p: [number, number][]): string {
  let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] ?? p[i];
    const p1 = p[i];
    const p2 = p[i + 1];
    const p3 = p[i + 2] ?? p2;
    const t = 0.18;
    const c1 = [p1[0] + (p2[0] - p0[0]) * t, p1[1] + (p2[1] - p0[1]) * t];
    const c2 = [p2[0] - (p3[0] - p1[0]) * t, p2[1] - (p3[1] - p1[1]) * t];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/** Smooth area trend that fills its slot. Falls back to a dashed baseline when data is thin. */
export function KpiTrend({
  series,
  acc,
  bg,
  emptyLabel,
  mute,
}: {
  series: number[];
  acc: string;
  /** Surface colour, used for the end-dot halo */
  bg: string;
  emptyLabel: string;
  mute: string;
}) {
  if (!isTrendChartable(series)) {
    return (
      <div className="flex flex-col justify-end gap-1.5 pb-1">
        <span className={cn("text-[11px] leading-3.5", mute)}>{emptyLabel}</span>
        <span className="block border-t-2 border-dashed" style={{ borderColor: "color-mix(in oklab, currentColor 18%, transparent)" }} />
      </div>
    );
  }
  const n = series.length;
  const mx = Math.max(...series);
  const mn = Math.min(...series);
  const pts = series.map((v, i): [number, number] => [(i * 200) / (n - 1), 34 - ((v - mn) / (mx - mn)) * 28]);
  const line = smoothPath(pts);
  const dotTop = (pts[n - 1][1] / 40) * 100;
  return (
    <div className="absolute inset-y-0 start-0 end-2" aria-hidden>
      <div className="kpi-reveal absolute inset-0">
        <svg viewBox="0 0 200 40" preserveAspectRatio="none" className="block size-full overflow-visible">
          <path d={`${line} L200,40 L0,40 Z`} fill={acc} fillOpacity={0.14} />
          <path
            d={line}
            fill="none"
            stroke={acc}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
      {/* Outside the clipped reveal wrapper so the halo is never cut off. */}
      <span
        className="kpi-dot absolute end-0 size-2 translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ top: `${dotTop}%`, background: acc, boxShadow: `0 0 0 3px ${bg}` }}
      />
    </div>
  );
}

/** Per-bucket volume. The latest bar is solid, earlier ones are softened. */
export function KpiBars({
  series,
  labels,
  acc,
  dim,
}: {
  series: number[];
  labels?: string[];
  acc: string;
  dim: string;
}) {
  const mx = Math.max(...series, 0);
  return (
    <div className="absolute inset-0 flex items-end gap-1" role="img" aria-label={labels ? labels.map((l, i) => `${l} ${series[i]}`).join(", ") : undefined}>
      {series.map((v, i) => (
        <span
          key={i}
          title={`${labels?.[i] ? `${labels[i]}: ` : ""}${v}`}
          className="min-h-[3px] flex-1 rounded-t-[4px] rounded-b-[2px]"
          style={{ height: `${mx ? Math.max(8, Math.round((v / mx) * 100)) : 8}%`, background: i === series.length - 1 ? acc : dim }}
        />
      ))}
    </div>
  );
}

/** A part of a known whole (0..1). */
export function KpiProgress({ value, acc, track }: { value: number; acc: string; track: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="mb-1.5 h-1.5 overflow-hidden rounded-full"
      style={{ background: track }}
    >
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: acc }} />
    </div>
  );
}

const RING_R = 31;
const RING_C = 2 * Math.PI * RING_R;

/** One percentage that is the point of the card. Sits mid-card, clear of label and caption rows. */
export function KpiRing({ value, acc, track }: { value: number; acc: string; track: string }) {
  const p = Math.min(1, Math.max(0, value));
  const pct = Math.round(p * 100);
  return (
    <div className="pointer-events-none absolute end-4 top-1/2 size-[72px] -translate-y-1/2" aria-hidden>
      <svg width="72" height="72" viewBox="0 0 72 72" className="block -rotate-90 rtl:rotate-90 rtl:-scale-x-100">
        <circle cx="36" cy="36" r={RING_R} fill="none" stroke={track} strokeWidth={6} />
        <circle
          cx="36"
          cy="36"
          r={RING_R}
          fill="none"
          stroke={acc}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={`${(p * RING_C).toFixed(1)} ${RING_C.toFixed(1)}`}
        />
      </svg>
      <span
        className={cn(
          "absolute inset-0 flex items-center justify-center font-semibold tracking-[-0.01em] tabular-nums",
          pct >= 100 ? "text-[15px]" : "text-[17px]"
        )}
      >
        {pct}
        <span className="ms-px text-[10px] font-medium opacity-70">%</span>
      </span>
    </div>
  );
}

export type KpiStackPart = { label: string; value: number; color?: string };
const STACK_PALETTE = ["var(--color-forest)", "#5b7fc4", "#b9b7ae", "#d08a2e", "#b3261e"];

/** One total split into states. The legend belongs in the card caption. */
export function KpiStack({ parts, track }: { parts: KpiStackPart[]; track: string }) {
  const live = parts.filter((p) => p.value > 0);
  return (
    <div className="mb-1.5 flex h-2 gap-0.5" role="img" aria-label={live.map((p) => `${p.label} ${p.value}`).join(", ")}>
      {live.length ? (
        live.map((p, i) => (
          <span
            key={p.label}
            title={`${p.label} ${p.value}`}
            className="rounded-[4px]"
            style={{ flex: `${p.value} 1 0`, background: p.color ?? STACK_PALETTE[i % STACK_PALETTE.length] }}
          />
        ))
      ) : (
        <span className="flex-1 rounded-[4px]" style={{ background: track }} />
      )}
    </div>
  );
}
