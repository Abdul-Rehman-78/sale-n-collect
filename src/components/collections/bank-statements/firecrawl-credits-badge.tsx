"use client";

import { useId } from "react";
import type { FirecrawlCredits } from "@/lib/bank-statement/firecrawl";

const TIME_ZONE = "Asia/Karachi";
const DAY_MS = 86_400_000;

/** Calendar date (YYYY-MM-DD) in the company's time zone. */
function dateKey(date: Date): string {
  return date.toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

function daysBetween(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split("-").map(Number);
  const [ty, tm, td] = toKey.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_MS);
}

/** Days left and the reset date, or null when the reset date is missing or invalid. */
function resetInfo(iso: string | null, now: Date): { daysLeft: number; dateLabel: string } | null {
  if (!iso) return null;
  const reset = new Date(iso);
  if (Number.isNaN(reset.getTime())) return null;
  const daysLeft = Math.max(0, daysBetween(dateKey(now), dateKey(reset)));
  const dateLabel = reset.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TIME_ZONE });
  return { daysLeft, dateLabel };
}

/** Small counter for Firecrawl credits left. Hover or focus shows days left and the reset date above it. */
export function FirecrawlCreditsBadge({ credits }: { credits: FirecrawlCredits | null }) {
  const tooltipId = useId();
  if (!credits) return null;
  const count = credits.remaining.toLocaleString("en-US");
  const info = resetInfo(credits.resetAt, new Date());
  const daysText = info ? (info.daysLeft === 1 ? "1 day" : `${info.daysLeft} days`) : "Unavailable";
  const dateText = info ? info.dateLabel : "Unavailable";

  return (
    <span className="group relative inline-flex">
      <span
        tabIndex={0}
        aria-label={`Pages left: ${count}. Days left: ${daysText}. Reset date: ${dateText}.`}
        aria-describedby={tooltipId}
        className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-card px-3 text-sm text-[var(--color-muted-on-field)] shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-forest)]"
      >
        Pages left
        <span className="rounded-md bg-[var(--color-field)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--color-ink)]">
          {count}
        </span>
      </span>
      <span
        id={tooltipId}
        role="tooltip"
        className="pointer-events-none absolute end-full top-1/2 z-50 me-3 hidden w-max -translate-y-1/2 rounded-lg bg-foreground px-3 py-2 text-xs text-background shadow-lg group-hover:block group-focus-within:block"
      >
        <span className="flex items-center justify-between gap-4">
          <span className="opacity-70">Days left</span>
          <span className="font-semibold tabular-nums">{daysText}</span>
        </span>
        <span className="mt-1 flex items-center justify-between gap-4">
          <span className="opacity-70">Reset date</span>
          <span className="font-semibold tabular-nums">{dateText}</span>
        </span>
      </span>
    </span>
  );
}
