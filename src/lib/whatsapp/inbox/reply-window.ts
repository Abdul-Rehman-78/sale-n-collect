/** WhatsApp's free-form customer service window: 24h after the customer's last inbound message. */
export const REPLY_WINDOW_MS = 86_400_000;
/** Below this the meter turns amber. */
export const REPLY_WINDOW_WARN_MS = 6 * 3_600_000;
/** Below this the meter turns red and says the window is closing. */
export const REPLY_WINDOW_URGENT_MS = 3_600_000;

export type ReplyWindowStage = "safe" | "warn" | "urgent" | "closed";

export type ReplyWindowState = {
  stage: ReplyWindowStage;
  /** Milliseconds until the window closes (0 when closed). */
  remainingMs: number;
  /** 1 = just opened, 0 = closed. */
  fraction: number;
  /** Epoch ms when the window closes, or null without an inbound message. */
  expiresAt: number | null;
  /** Whole minutes left, rounded up, so the label never reads 0m while open. */
  totalMinutes: number;
};

export function replyWindowState(lastInboundAt: string | null | undefined, now = Date.now()): ReplyWindowState {
  const stamp = Date.parse(lastInboundAt ?? "");
  if (!Number.isFinite(stamp) || stamp > now) {
    return { stage: "closed", remainingMs: 0, fraction: 0, expiresAt: null, totalMinutes: 0 };
  }
  const expiresAt = stamp + REPLY_WINDOW_MS;
  const remainingMs = Math.max(0, expiresAt - now);
  if (remainingMs === 0) return { stage: "closed", remainingMs: 0, fraction: 0, expiresAt, totalMinutes: 0 };
  const stage: ReplyWindowStage =
    remainingMs <= REPLY_WINDOW_URGENT_MS ? "urgent" : remainingMs <= REPLY_WINDOW_WARN_MS ? "warn" : "safe";
  return {
    stage,
    remainingMs,
    fraction: Math.min(1, remainingMs / REPLY_WINDOW_MS),
    expiresAt,
    totalMinutes: Math.ceil(remainingMs / 60_000),
  };
}

/** Delay until the visible label (minute resolution, second resolution inside the last minute) can change. */
export function replyWindowNextTickMs(remainingMs: number) {
  if (remainingMs <= 0) return null;
  if (remainingMs <= 60_000) return remainingMs + 50;
  return (remainingMs % 60_000 || 60_000) + 50;
}

/** Thermometer stops, by hours of time left: red → orange → yellow → green. */
export const REPLY_WINDOW_COLOR_STOPS = [
  { name: "red", hours: 1 },
  { name: "orange", hours: 4 },
  { name: "yellow", hours: 8 },
  { name: "green", hours: 13 },
] as const;

/**
 * Thermometer colour for the time left: solid red up to the first stop, solid green after the last,
 * blended between neighbouring stops. Returns a CSS colour built from `<prefix>-red|orange|yellow|green`
 * custom properties, which the caller defines per theme (`--rw` for the ring, `--rwt` for text).
 */
export function replyWindowColor(remainingMs: number, prefix = "--rw"): string {
  const hours = remainingMs / 3_600_000;
  const stops = REPLY_WINDOW_COLOR_STOPS;
  const first = stops[0];
  const last = stops[stops.length - 1]!;
  if (hours <= first.hours) return `var(${prefix}-${first.name})`;
  if (hours >= last.hours) return `var(${prefix}-${last.name})`;
  for (let i = 1; i < stops.length; i += 1) {
    const from = stops[i - 1]!;
    const to = stops[i]!;
    if (hours < to.hours) {
      const t = Math.round(((hours - from.hours) / (to.hours - from.hours)) * 100);
      return `color-mix(in oklab, var(${prefix}-${to.name}) ${t}%, var(${prefix}-${from.name}))`;
    }
  }
  return `var(${prefix}-${last.name})`;
}

/** Conic gradient for the full ring: the angle (clockwise from 12 o'clock) equals the time left at that point. */
export function replyWindowConicGradient(): string {
  const stops = REPLY_WINDOW_COLOR_STOPS;
  const deg = (h: number) => Math.round((h / 24) * 360);
  const parts = stops.map((stop, i) => {
    const angle = `${deg(stop.hours)}deg`;
    if (i === 0) return `var(--rw-${stop.name}) 0deg ${angle}`;
    if (i === stops.length - 1) return `var(--rw-${stop.name}) ${angle} 360deg`;
    return `var(--rw-${stop.name}) ${angle}`;
  });
  return `conic-gradient(in oklab from 0deg, ${parts.join(", ")})`;
}
