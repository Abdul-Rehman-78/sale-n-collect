"use client";

import { DatePickerField } from "@/components/date-picker-field";
import { formatDayKeyLabel } from "@/lib/collections/whatsapp-billing/schedule";
import { cn } from "@/lib/utils";
import { BillingButton, CONTROL } from "./billing-ui";
import { nf } from "./history-status";

export type HistoryDayCell = { day: string; total: number };

const BAR_MAX = 112;
const BAR_MIN = 4;

/**
 * Last 7 Karachi days as a small bar chart (today included). Each bar is a button that picks that day;
 * the chips below switch to the whole week, all time, or an older date.
 */
export function HistoryDayStrip({
  cells,
  today,
  selectedDay,
  weekActive,
  allActive,
  olderDay,
  busy,
  onDay,
  onWeek,
  onAll,
  onOlder,
}: {
  cells: HistoryDayCell[];
  today: string;
  /** The single day being viewed, or "" when a range or all-time view is active. */
  selectedDay: string;
  weekActive: boolean;
  allActive: boolean;
  /** An older day picked from the date control, or "". */
  olderDay: string;
  busy: boolean;
  onDay: (day: string) => void;
  onWeek: () => void;
  onAll: () => void;
  onOlder: (day: string) => void;
}) {
  const largest = cells.reduce((max, cell) => Math.max(max, cell.total), 0);
  return (
    <section aria-labelledby="history-week-title" className="flex min-w-0 flex-[1_1_360px] flex-col rounded-3xl bg-card p-5 md:p-7">
      <div className="flex items-center justify-between gap-3">
        <h3 id="history-week-title" className="text-sm font-semibold text-muted-foreground">Last 7 days</h3>
        <p className="text-[12.5px] text-muted-foreground">Tap a day to view it</p>
      </div>
      <div role="group" aria-label="Pick a day from the last 7 days" className="mt-4 flex min-h-44 flex-1 items-stretch gap-1.5">
        {cells.map(({ day, total }) => {
          const selected = selectedDay === day;
          const [weekday = "", dayOfMonth = ""] = formatDayKeyLabel(day).split(" ");
          const label = day === today ? "Today" : weekday;
          const height = total && largest ? Math.max(BAR_MIN + 6, Math.round((total / largest) * BAR_MAX)) : BAR_MIN;
          return (
            <button
              key={day}
              type="button"
              aria-pressed={selected}
              aria-label={`${day === today ? "Today" : formatDayKeyLabel(day)}, ${nf(total)} messages`}
              disabled={busy}
              onClick={() => onDay(day)}
              className={cn(
                "flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-end gap-2 rounded-2xl py-2.5 transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
                selected ? "bg-[var(--color-success-tint)] ring-2 ring-[var(--color-forest)] dark:ring-primary" : "bg-[var(--color-field)] hover:bg-muted",
              )}
            >
              <span className={cn("text-[12.5px] font-semibold tabular-nums", !selected && "text-muted-foreground")}>{nf(total)}</span>
              <span
                aria-hidden
                className={cn("block w-[70%] max-w-8.5 rounded-lg transition-[height] duration-300 motion-reduce:transition-none", selected ? "bg-[var(--color-forest)] dark:bg-primary" : total ? "bg-[var(--color-forest)]/45 dark:bg-primary/45" : "bg-[var(--color-border-subtle)]")}
                style={{ height }}
              />
              <span className="flex flex-col items-center gap-px leading-tight">
                <span className={cn("text-[10.5px] font-semibold tracking-wide uppercase", selected ? "text-[var(--color-success-ink)]" : "text-muted-foreground")}>{label}</span>
                <span className="text-[15px] font-bold tabular-nums">{dayOfMonth}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <BillingButton aria-pressed={weekActive} disabled={busy} onClick={onWeek} className={cn("min-h-11 md:min-h-10", weekActive && "border-transparent bg-[var(--color-violet-soft)] font-semibold text-[#2a1f5c] hover:bg-[var(--color-violet-soft)]")}>Last 7 days</BillingButton>
        <BillingButton aria-pressed={allActive} disabled={busy} onClick={onAll} className={cn("min-h-11 md:min-h-10", allActive && "border-transparent bg-[var(--color-violet-soft)] font-semibold text-[#2a1f5c] hover:bg-[var(--color-violet-soft)]")}>All time</BillingButton>
        <div className="min-w-32 flex-1">
          <label htmlFor="history-older-day" className="sr-only">Pick an older date</label>
          <DatePickerField id="history-older-day" value={olderDay} onChange={onOlder} className={CONTROL} />
        </div>
      </div>
    </section>
  );
}
