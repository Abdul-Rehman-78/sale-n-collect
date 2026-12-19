"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LoaderCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { compactAmount, dayLabelShort, type DayTotal, type MatchProgress } from "@/lib/bank-statement/review-model";
import { cn } from "@/lib/utils";

/** Progress through the client matching, and a bar per day that filters the table below. */
export function MatchingOverview({
  progress,
  days,
  selectedDay,
  onPickDay,
  onAcceptSuggestions,
  accepting,
  canAccept,
}: {
  progress: MatchProgress;
  days: DayTotal[];
  selectedDay: string | null;
  onPickDay: (day: string | null) => void;
  onAcceptSuggestions: () => void;
  accepting: boolean;
  canAccept: boolean;
}) {
  const percent = progress.credits ? (progress.confirmed / progress.credits) * 100 : 0;
  const max = Math.max(1, ...days.map((day) => day.collected));
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const sync = () => {
      setCanScrollLeft(el.scrollLeft > 4);
      setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", sync);
      ro.disconnect();
    };
  }, [days.length]);

  const scrollDays = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(220, el.clientWidth * 0.65), behavior: "smooth" });
  };

  const chips = [
    { label: "Matched", value: progress.confirmed, className: "bg-[#DDF0E6] text-[#0B5A3A] dark:bg-emerald-950/40 dark:text-emerald-300" },
    { label: "Suggested", value: progress.suggested, className: "bg-[var(--color-lavender-soft)] text-[#3F2FA0] dark:text-[#CFC6FF]" },
    { label: "Still open", value: progress.open - progress.suggested, className: "bg-[var(--color-field)] text-[var(--color-ink)]" },
  ];

  return (
    <section aria-label="Matching progress" className="flex flex-col gap-5 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted-foreground">Client matching</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-[32px] font-semibold leading-none tracking-tight tabular-nums text-[var(--color-ink)]">{progress.confirmed.toLocaleString("en-PK")}</span>
          <span className="text-sm tabular-nums text-muted-foreground">of {progress.credits.toLocaleString("en-PK")} matched</span>
        </div>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={progress.credits}
          aria-valuenow={progress.confirmed}
          aria-label="Payments matched to a client"
          className="h-2.5 min-w-32 flex-1 basis-40 overflow-hidden rounded-full bg-[var(--color-field)]"
        >
          <div className="h-full rounded-full bg-[var(--color-forest)] transition-[width] duration-300 ease-out" style={{ width: `${percent}%`, minWidth: progress.confirmed ? 10 : 0 }} />
        </div>
        <dl className="flex flex-wrap gap-2">
          {chips.map((chip) => (
            <div key={chip.label} className={cn("inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px]", chip.className)}>
              <dt className="font-medium opacity-80">{chip.label}</dt>
              <dd className="font-semibold tabular-nums">{Math.max(0, chip.value).toLocaleString("en-PK")}</dd>
            </div>
          ))}
        </dl>
        <Button
          type="button"
          onClick={onAcceptSuggestions}
          disabled={!canAccept || accepting || progress.suggested === 0}
          className="h-9 rounded-full bg-[var(--color-lavender-soft)] px-3.5 text-[13px] font-semibold text-[#2F2377] hover:bg-[var(--color-lavender-soft)]/80 disabled:opacity-50 dark:text-[#CFC6FF]"
        >
          {accepting ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Sparkles className="size-3.5" aria-hidden />}
          {accepting ? "Accepting…" : progress.suggested ? `Accept ${progress.suggested} suggestions` : "No suggestions left"}
        </Button>
      </div>

      {days.length ? (
        // The title floats over the top-left of the panel, so it takes no height of its own.
        <div className="relative flex h-[190px] min-w-0 flex-col rounded-2xl bg-[var(--color-field)]/60 px-4 pb-3 pt-3">
          <div className="pointer-events-none absolute inset-x-4 top-3 z-[1] flex items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted-foreground">Collected by day · tap a bar to filter the table</span>
            <div className="pointer-events-auto flex items-center gap-1.5">
              {selectedDay ? (
                <button
                  type="button"
                  onClick={() => onPickDay(null)}
                  className="min-h-8 rounded-full border border-[var(--color-border-subtle)] bg-card px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-field)]"
                >
                  Show all days
                </button>
              ) : null}
              {canScrollLeft || canScrollRight ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Scroll days left"
                    disabled={!canScrollLeft}
                    onClick={() => scrollDays(-1)}
                    className="inline-flex size-7 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card text-[var(--color-ink)] hover:bg-[var(--color-field)] disabled:opacity-35"
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label="Scroll days right"
                    disabled={!canScrollRight}
                    onClick={() => scrollDays(1)}
                    className="inline-flex size-7 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card text-[var(--color-ink)] hover:bg-[var(--color-field)] disabled:opacity-35"
                  >
                    <ChevronRight className="size-4" aria-hidden />
                  </button>
                </div>
              ) : null}
            </div>
          </div>
          <div ref={scrollerRef} className="mt-10 flex min-h-0 flex-1 items-end gap-2 overflow-x-auto px-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {days.map((day) => {
              const on = selectedDay === day.date;
              // Square-root scale, so one huge day does not flatten every other bar.
              const height = Math.round(12 + Math.sqrt(day.collected / max) * 64);
              return (
                <button
                  key={day.date}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${dayLabelShort(day.date)}, ${compactAmount(day.collected)} collected`}
                  onClick={() => onPickDay(on ? null : day.date)}
                  className="flex h-full min-w-[2.65rem] flex-1 flex-col items-stretch justify-end gap-1.5 bg-transparent p-0 text-[var(--color-ink)]"
                >
                  <span className="text-center text-xs font-semibold tabular-nums">{compactAmount(day.collected)}</span>
                  <span
                    className={cn(
                      "block w-full rounded-t-xl rounded-b-md transition-colors",
                      on ? "bg-[var(--color-forest)]" : selectedDay ? "bg-emerald-100 dark:bg-emerald-950/40" : "bg-emerald-300 hover:bg-emerald-400 dark:bg-emerald-800/60 dark:hover:bg-emerald-700/70",
                    )}
                    style={{ height }}
                  />
                  <span className="text-center text-xs text-muted-foreground">{dayLabelShort(day.date)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">No collected payments with a date yet.</p>
      )}
    </section>
  );
}
