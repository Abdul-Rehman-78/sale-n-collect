"use client";

import { useMemo, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import {
  replyWindowColor,
  replyWindowConicGradient,
  replyWindowNextTickMs,
  replyWindowState,
  type ReplyWindowStage,
  type ReplyWindowState,
} from "@/lib/whatsapp/inbox/reply-window";

/**
 * Thermometer palette per theme. `--rw-*` are bright ring colours; `--rwt-*` are darker text colours so the
 * label keeps contrast (yellow text on white would not).
 */
const PALETTE = [
  "[--rw-red:#ef4444] [--rw-orange:#f97316] [--rw-yellow:#facc15] [--rw-green:#16a34a]",
  "[--rwt-red:#b91c1c] [--rwt-orange:#c2410c] [--rwt-yellow:#a16207] [--rwt-green:#047857]",
  "dark:[--rw-red:#f87171] dark:[--rw-orange:#fb923c] dark:[--rw-yellow:#fde047] dark:[--rw-green:#4ade80]",
  "dark:[--rwt-red:#fca5a5] dark:[--rwt-orange:#fdba74] dark:[--rwt-yellow:#fde047] dark:[--rwt-green:#6ee7b7]",
].join(" ");

const CONIC = replyWindowConicGradient();
const RING_BAND = (stroke: number) =>
  `radial-gradient(farthest-side, transparent calc(100% - ${stroke}px), #000 calc(100% - ${stroke - 0.5}px))`;

/**
 * Single shared minute-resolution clock for all ReplyWindowAvatarRing and ReplyWindowMeter
 * instances on the page, avoiding dozens of per-row timers and visibilitychange listeners.
 */
let sharedClockNow = Date.now();
let sharedClockTimer: ReturnType<typeof setTimeout> | undefined;
const clockListeners = new Map<() => void, number | null>();

function emitClockTick() {
  sharedClockNow = Date.now();
  for (const listener of clockListeners.keys()) listener();
  scheduleSharedClock();
}

function scheduleSharedClock() {
  if (sharedClockTimer) {
    clearTimeout(sharedClockTimer);
    sharedClockTimer = undefined;
  }
  if (clockListeners.size === 0) return;
  let minDelay: number | null = null;
  for (const expiresAt of clockListeners.values()) {
    if (expiresAt === null) continue;
    const delay = replyWindowNextTickMs(Math.max(0, expiresAt - sharedClockNow));
    if (delay !== null && (minDelay === null || delay < minDelay)) minDelay = delay;
  }
  if (minDelay !== null) {
    sharedClockTimer = setTimeout(emitClockTick, minDelay);
  }
}

function onClockVisible() {
  if (typeof document !== "undefined" && document.visibilityState === "visible") {
    emitClockTick();
  }
}

function subscribeSharedClock(expiresAt: number | null) {
  return (listener: () => void) => {
    const wasEmpty = clockListeners.size === 0;
    // The snapshot only advances on ticks, so it goes stale while nobody is subscribed; refresh it before use.
    if (wasEmpty || Date.now() - sharedClockNow > 30_000) sharedClockNow = Date.now();
    clockListeners.set(listener, expiresAt);
    if (wasEmpty && typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onClockVisible);
    }
    scheduleSharedClock();
    return () => {
      clockListeners.delete(listener);
      if (clockListeners.size === 0) {
        if (sharedClockTimer) {
          clearTimeout(sharedClockTimer);
          sharedClockTimer = undefined;
        }
        if (typeof document !== "undefined") {
          document.removeEventListener("visibilitychange", onClockVisible);
        }
      } else {
        scheduleSharedClock();
      }
    };
  };
}

function getSharedClockSnapshot() {
  return sharedClockNow;
}

/**
 * Live state of the 24h free-form reply window. Subscribes to a single shared clock so the inbox
 * never spawns per-row timers or visibility listeners, and stops ticking once windows close.
 */
function useReplyWindow(lastInboundAt: string | null, enabled: boolean) {
  const { t, locale } = useI18n();
  const expiresAt = useMemo(() => {
    if (!enabled || !lastInboundAt) return null;
    const parsed = Date.parse(lastInboundAt);
    return Number.isFinite(parsed) ? parsed + 86_400_000 : null;
  }, [enabled, lastInboundAt]);
  const subscribe = useMemo(() => subscribeSharedClock(expiresAt), [expiresAt]);
  const now = useSyncExternalStore(subscribe, getSharedClockSnapshot, getSharedClockSnapshot);
  const state: ReplyWindowState = useMemo(() => replyWindowState(lastInboundAt, now), [lastInboundAt, now]);

  const stage: ReplyWindowStage = enabled ? state.stage : "closed";
  const time = state.remainingMs < 60_000
    ? t("inbox.windowTimeLt1")
    : state.totalMinutes >= 60
      ? t("inbox.windowTimeHM", { h: Math.floor(state.totalMinutes / 60), m: state.totalMinutes % 60 })
      : t("inbox.windowTimeM", { m: state.totalMinutes });
  const dateLocale = locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB";
  return {
    state,
    stage,
    color: replyWindowColor(state.remainingMs, "--rwt"),
    full: stage === "urgent" ? t("inbox.windowClosingSoon", { time }) : t("inbox.windowLeft", { time }),
    short: t("inbox.windowLeftShort", { time }),
    closesAt: state.expiresAt === null ? "" : t("inbox.windowClosesAt", { time: formatCloseTime(state.expiresAt, now, dateLocale) }),
  };
}

/**
 * Subtitle for the thread header: time left as text, in the same thermometer colour as the tip of the
 * ring drawn around the avatar.
 */
export function ReplyWindowMeter({
  lastInboundAt,
  enabled,
  className,
}: {
  lastInboundAt: string | null;
  /** False when free-form replies are not possible for another reason (e.g. no send permission). */
  enabled: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const w = useReplyWindow(lastInboundAt, enabled);

  if (w.stage === "closed") {
    return <p className={cn("text-xs text-muted-foreground", className)}>{t("inbox.windowClosed")}</p>;
  }

  const announce = w.stage === "urgent"
    ? t("inbox.windowAnnounceUrgent")
    : w.stage === "warn"
      ? t("inbox.windowAnnounceWarn")
      : "";

  return (
    <div
      role="progressbar"
      aria-label={t("inbox.windowLabel")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(w.state.fraction * 100)}
      aria-valuetext={w.full}
      title={w.closesAt || undefined}
      className={cn("min-w-0 text-xs font-medium", PALETTE, className)}
      style={{ color: w.color }}
    >
      <span aria-hidden className="block truncate tabular-nums" dir="auto">
        <span className="hidden sm:inline">{w.full}</span>
        <span className="sm:hidden">{w.stage === "urgent" ? w.full : w.short}</span>
      </span>
      {/* Announced only when the stage changes, not every minute. */}
      <span className="sr-only" role="status" aria-live="polite">{announce}</span>
    </div>
  );
}

/**
 * Wraps a contact avatar with a thermometer ring. The full ring is a red → amber → green gradient where
 * each point is coloured by the time that point represents, so the visible arc (12 o'clock, clockwise)
 * drains back toward red as the window runs out. The wrapper has a negative margin equal to the ring
 * gutter, so layout is identical whether or not a ring is drawn. Closed windows draw nothing.
 */
export function ReplyWindowAvatarRing({
  lastInboundAt,
  enabled = true,
  stroke = 4,
  gap = 2,
  srLabel = false,
  className,
  children,
}: {
  lastInboundAt: string | null;
  enabled?: boolean;
  stroke?: number;
  /** Space between avatar and ring in px. */
  gap?: number;
  /** Also expose the time left to screen readers (use in list rows, where the ring is the only cue). */
  srLabel?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const w = useReplyWindow(lastInboundAt, enabled);
  const gutter = gap + stroke;
  const open = w.stage !== "closed";
  const band = RING_BAND(stroke);
  const sweep = `${(w.state.fraction * 360).toFixed(2)}deg`;
  const arcMask: CSSProperties = {
    maskImage: `${band}, conic-gradient(#000 ${sweep}, transparent ${sweep})`,
    maskComposite: "intersect",
    WebkitMaskImage: `${band}, conic-gradient(#000 ${sweep}, transparent ${sweep})`,
    WebkitMaskComposite: "source-in",
  };

  return (
    <span
      className={cn("relative inline-flex shrink-0", PALETTE, className)}
      style={{ margin: -gutter, padding: gutter }}
      title={open ? `${w.full} · ${w.closesAt}` : undefined}
    >
      {children}
      {open && (
        <>
          <span
            aria-hidden
            className={cn("pointer-events-none absolute inset-0 rounded-full", w.stage === "urgent" && "animate-pulse motion-reduce:animate-none")}
          >
            <span
              className="absolute inset-0 rounded-full bg-foreground/10"
              style={{ maskImage: band, WebkitMaskImage: band }}
            />
            <span className="absolute inset-0 rounded-full" style={{ backgroundImage: CONIC, ...arcMask }} />
            {/* Rounded ends: a dot centred on each cut edge of the arc, in the colour at that point. */}
            {w.state.fraction < 0.995 && (
              <>
                <ArcCap angle={0} size={stroke} color="var(--rw-red)" />
                <ArcCap angle={w.state.fraction * 360} size={stroke} color={replyWindowColor(w.state.remainingMs, "--rw")} />
              </>
            )}
          </span>
          {srLabel && <span className="sr-only">{w.full}</span>}
        </>
      )}
    </span>
  );
}

/** A round end cap on the ring band, `angle` degrees clockwise from 12 o'clock. */
function ArcCap({ angle, size, color }: { angle: number; size: number; color: string }) {
  return (
    <span className="absolute inset-0" style={{ transform: `rotate(${angle.toFixed(2)}deg)` }}>
      <span
        className="absolute top-0 left-1/2 rounded-full"
        style={{ width: size, height: size, marginLeft: -size / 2, background: color }}
      />
    </span>
  );
}

function formatCloseTime(expiresAt: number, now: number, locale: string) {
  const sameDay = new Date(expiresAt).toDateString() === new Date(now).toDateString();
  return new Date(expiresAt).toLocaleString(
    locale,
    sameDay ? { hour: "2-digit", minute: "2-digit" } : { weekday: "short", hour: "2-digit", minute: "2-digit" },
  );
}
