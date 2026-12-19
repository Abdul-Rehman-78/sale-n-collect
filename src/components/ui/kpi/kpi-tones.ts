/**
 * Global KPI tones. A tone answers one question, it is never decoration:
 *  hero    the page's headline money figure (max one per row)
 *  info    neutral counts that deserve a little emphasis
 *  neutral everything else
 *  warn    data that needs fixing (lights up only above zero, see `litWhen`)
 *  risk    overdue / failed / rejected (lights up only above zero)
 *  soft    calm positive ("All clear", Fiscalized)
 *  sand    inactive / zero-state segment
 *  action  the single primary-action tile, never data
 */
export type KpiTone = "hero" | "info" | "neutral" | "warn" | "risk" | "soft" | "sand" | "action";

export type KpiToneSpec = {
  /** Surface + primary text classes */
  surface: string;
  /** Secondary text (labels, captions) */
  mute: string;
  /** Stroke / fill colour for graphs and rings */
  acc: string;
  /** Soft track behind progress / ring, and chip background */
  track: string;
  chip: string;
  /** Dimmed accent for non-highlighted bars */
  dim: string;
};

const ON_TINT = "text-[var(--color-ink)]";

export const KPI_TONES: Record<KpiTone, KpiToneSpec> = {
  hero: {
    surface: `bg-[var(--color-lime)] ${ON_TINT}`,
    mute: "text-[color-mix(in_oklab,var(--color-ink)_68%,transparent)]",
    acc: "var(--color-forest)",
    track: "color-mix(in oklab, var(--color-forest) 18%, transparent)",
    chip: "color-mix(in oklab, var(--color-ink) 8%, transparent)",
    dim: "color-mix(in oklab, var(--color-forest) 30%, transparent)",
  },
  info: {
    surface: `bg-[var(--color-violet-soft)] ${ON_TINT}`,
    mute: "text-[color-mix(in_oklab,var(--color-ink)_68%,transparent)]",
    acc: "var(--color-violet-deep)",
    track: "color-mix(in oklab, var(--color-violet-deep) 18%, transparent)",
    chip: "color-mix(in oklab, var(--color-ink) 8%, transparent)",
    dim: "color-mix(in oklab, var(--color-violet-deep) 30%, transparent)",
  },
  neutral: {
    surface: `bg-card ${ON_TINT} ring-1 ring-inset ring-[var(--color-border-subtle)]`,
    mute: "text-[var(--color-ink-2)]",
    acc: "var(--color-violet-deep)",
    track: "var(--color-field)",
    chip: "var(--color-field)",
    dim: "color-mix(in oklab, var(--color-violet-deep) 28%, transparent)",
  },
  warn: {
    surface: `bg-[var(--color-warning-tint)] ${ON_TINT}`,
    mute: "text-[color-mix(in_oklab,var(--color-ink)_70%,transparent)]",
    acc: "var(--color-warning-ink)",
    track: "color-mix(in oklab, var(--color-warning-ink) 20%, transparent)",
    chip: "color-mix(in oklab, var(--color-ink) 8%, transparent)",
    dim: "color-mix(in oklab, var(--color-warning-ink) 30%, transparent)",
  },
  risk: {
    surface: `bg-[var(--color-danger-tint)] ${ON_TINT}`,
    mute: "text-[color-mix(in_oklab,var(--color-ink)_70%,transparent)]",
    acc: "var(--color-danger-ink, #b3261e)",
    track: "color-mix(in oklab, var(--color-danger-ink, #b3261e) 18%, transparent)",
    chip: "color-mix(in oklab, var(--color-ink) 8%, transparent)",
    dim: "color-mix(in oklab, var(--color-danger-ink, #b3261e) 28%, transparent)",
  },
  soft: {
    surface: `bg-[var(--color-success-tint)] ${ON_TINT}`,
    mute: "text-[color-mix(in_oklab,var(--color-ink)_68%,transparent)]",
    acc: "var(--color-forest)",
    track: "color-mix(in oklab, var(--color-forest) 16%, transparent)",
    chip: "color-mix(in oklab, var(--color-ink) 7%, transparent)",
    dim: "color-mix(in oklab, var(--color-forest) 28%, transparent)",
  },
  sand: {
    surface: `bg-[var(--color-field)] ${ON_TINT}`,
    mute: "text-[var(--color-ink-2)]",
    acc: "var(--color-ink-2)",
    track: "color-mix(in oklab, var(--color-ink) 12%, transparent)",
    chip: "color-mix(in oklab, var(--color-ink) 8%, transparent)",
    dim: "color-mix(in oklab, var(--color-ink) 20%, transparent)",
  },
  action: {
    surface: "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]",
    mute: "text-white/70",
    acc: "var(--color-lime)",
    track: "rgba(255,255,255,.18)",
    chip: "rgba(255,255,255,.14)",
    dim: "rgba(217,237,191,.35)",
  },
};

/** Warn / risk cards only light up when there is something to attend to. */
export function resolveKpiTone(tone: KpiTone, raw: number | undefined, zeroTone: KpiTone = "neutral"): KpiTone {
  if ((tone === "warn" || tone === "risk") && raw !== undefined && raw === 0) return zeroTone;
  return tone;
}
