"use client";

import { amountText } from "@/components/collections/bank-statements/review/review-summary";

/** Count and sums for the ticked rows, or for the active row when nothing is ticked. */
export function ReviewStatusBar({
  label,
  count,
  credits,
  debits,
  shown,
  total,
  bare = false,
}: {
  label: string;
  count: number;
  credits: number;
  debits: number;
  shown: number;
  total: number;
  /** No background and no "showing" count, for when the bar shares a row with the pager. */
  bare?: boolean;
}) {
  return (
    <div className={bare ? "flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-[var(--color-ink-2)]" : "flex min-h-12 flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl bg-[var(--color-field)] px-[18px] py-2 text-[13px] text-[var(--color-ink-2)]"}>
      <span className="font-semibold text-[var(--color-ink)]">{label}</span>
      <span className="tabular-nums">
        Count <strong className="text-[var(--color-ink)]">{count}</strong>
      </span>
      <span className="tabular-nums">
        Sum Cr <strong className="text-emerald-800 dark:text-emerald-300">{amountText(credits) || "0.00"}</strong>
      </span>
      <span className="tabular-nums">
        Sum Dr <strong className="text-rose-700 dark:text-rose-300">{amountText(debits) || "0.00"}</strong>
      </span>
      {bare ? null : (
        <span className="ml-auto tabular-nums">
          Showing {shown.toLocaleString("en-PK")} of {total.toLocaleString("en-PK")}
        </span>
      )}
    </div>
  );
}
