"use client";

import type { BillingLogTemplateStat } from "@/lib/collections/whatsapp-billing/types";
import { CollectionsBone } from "@/components/collections/collections-route-skeleton";
import { cn } from "@/lib/utils";
import { nf, percentOf, STATUS_FILL } from "./history-status";

/**
 * Which notice templates produced the filtered messages. Each row shows how its messages split by
 * status and how many reached the customer; selecting a row filters the list to that template.
 */
export function HistoryTemplateBreakdown({
  rows,
  activeKey,
  pending,
  onSelect,
}: {
  rows: BillingLogTemplateStat[];
  activeKey: string;
  /** Filter changed and its numbers have not arrived: show a skeleton. */
  pending: boolean;
  onSelect: (key: string) => void;
}) {
  return (
    <section aria-labelledby="history-templates-title" className="min-w-0 flex-[1.6_1_560px] rounded-3xl bg-card px-3 pt-5 pb-3 md:px-5 md:pt-7 md:pb-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-2">
        <h3 id="history-templates-title" className="text-[17px] font-bold">Templates used</h3>
        <p className="text-[13px] text-muted-foreground">Select one to filter the list below</p>
      </div>
      {pending ? (
        <div role="status" aria-busy="true" className="mt-3.5 space-y-0.5">
          <span className="sr-only">Loading templates</span>
          {[0, 1, 2].map((index) => (
            <div key={index} aria-hidden className="flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-3">
              <div className="min-w-0 flex-[1_1_220px]"><CollectionsBone className="h-4 w-40" /><CollectionsBone className="mt-3 h-2 w-full rounded" /></div>
              <div className="flex gap-1.5"><CollectionsBone className="h-9 w-[4.5rem]" /><CollectionsBone className="h-9 w-[4.5rem]" /><CollectionsBone className="h-9 w-[3.75rem]" /></div>
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
          <div className="mx-2 mt-4 mb-2 rounded-2xl border border-dashed border-[var(--color-border-subtle)] px-4 py-9 text-center">
            <p className="text-[15px] font-semibold">No templates were used</p>
            <p className="mt-1 text-[13.5px] text-muted-foreground">Nothing was sent in this period, so there is nothing to break down.</p>
          </div>
      ) : (
        <ul className="mt-3.5 space-y-0.5">
          {rows.map((row) => {
            const active = activeKey === row.key;
            return (
              <li key={row.key}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelect(active ? "" : row.key)}
                  className={cn(
                    "flex min-h-11 w-full cursor-pointer flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl px-3 py-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "bg-[var(--color-violet-soft)] text-[#2a1f5c] dark:bg-[var(--color-violet-soft)]/20 dark:text-foreground" : "hover:bg-[var(--color-field)]",
                  )}
                >
                  <span className="min-w-0 flex-[1_1_220px]">
                    <span className="block truncate text-[14.5px] font-semibold">{row.name}</span>
                    <span aria-hidden className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded bg-[var(--color-field)]">
                      {(["read", "delivered", "sent", "queued", "failed", "unreachable"] as const).filter((key) => row[key] > 0).map((key) => (
                        <span key={key} className={cn("block", STATUS_FILL[key])} style={{ flexGrow: row[key], flexBasis: 0 }} />
                      ))}
                    </span>
                  </span>
                  <span className="grid shrink-0 grid-cols-[4.5rem_4.5rem_3.75rem] gap-x-1.5 text-end tabular-nums">
                    <Stat label="Total" value={nf(row.total)} />
                    <Stat label="Reached" value={percentOf(row.delivered + row.read, row.total)} tone="success" />
                    <Stat label="Failed" value={nf(row.failed)} tone={row.failed > 0 ? "danger" : undefined} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "success" | "danger" }) {
  return (
    <span className="block">
      <span className={cn("block text-[11.5px]", "text-muted-foreground")}>{label}</span>
      <span className={cn("block text-[15px] font-bold", tone === "success" && "text-[var(--color-success-ink)]", tone === "danger" && "text-destructive")}>{value}</span>
    </span>
  );
}
