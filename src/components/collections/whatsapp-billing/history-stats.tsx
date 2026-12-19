"use client";

import type { BillingLogSummary } from "@/lib/collections/whatsapp-billing/types";
import { WHATSAPP_STATUS_LABEL } from "@/lib/collections/whatsapp-billing/types";
import { CollectionsBone } from "@/components/collections/collections-route-skeleton";
import { cn } from "@/lib/utils";
import { nf, percentOf, STATUS_FILL, type HistoryStatusKey } from "./history-status";

/** Status tiles. Queued has no tile (its share still shows in the bar); "No WhatsApp" takes its slot next to Failed. */
const KEYS: HistoryStatusKey[] = ["read", "delivered", "sent", "unreachable", "failed"];
/** Every status, for the bar and its accessible label. */
const ALL_KEYS: HistoryStatusKey[] = ["read", "delivered", "sent", "queued", "failed", "unreachable"];
/** Shorter label for the tile only, so it fits the compact card. */
const TILE_LABEL: Partial<Record<HistoryStatusKey, string>> = { unreachable: "No WhatsApp" };
const BAR_KEYS: HistoryStatusKey[] = ["read", "delivered", "sent", "queued", "failed", "unreachable"];

/** Share of all messages that reached the handset (delivered or read). Null when nothing was sent. */
export function reachedRate(summary: Pick<BillingLogSummary, "total" | "delivered" | "read">): number | null {
  if (!summary.total) return null;
  return Math.round(((summary.delivered + summary.read) / summary.total) * 100);
}

/**
 * Headline card for the filtered messages: total, how many reached the customer, and a bar that splits
 * the total by delivery status, with one tile per status below it.
 */
export function HistoryStats({ summary, title, loading, pending }: { summary: BillingLogSummary | undefined; title: string; loading: boolean; /** Filter changed and its numbers have not arrived: show a skeleton. */ pending: boolean }) {
  if (pending) return <HistoryStatsSkeleton title={title} />;
  const total = summary?.total ?? 0;
  const reached = summary ? reachedRate(summary) : null;
  const barLabel = summary && total
    ? ALL_KEYS.filter((key) => summary[key] > 0).map((key) => `${WHATSAPP_STATUS_LABEL[key]} ${nf(summary[key])}`).join(", ")
    : "No messages";

  return (
    <section aria-labelledby="history-funnel-title" className="min-w-0 flex-[1.6_1_560px] rounded-3xl bg-card p-5 md:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 id="history-funnel-title" className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            {title}
            {loading ? <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-[var(--color-forest)] motion-reduce:animate-none dark:bg-primary" /> : null}
          </h3>
          <p className="mt-1.5 flex items-baseline gap-2.5">
            <span className="text-[44px] leading-none font-bold tracking-tight tabular-nums md:text-[56px]">{summary ? nf(total) : "—"}</span>
            <span className="text-[15px] text-muted-foreground">messages</span>
          </p>
        </div>
        <div className="text-end">
          <p className="text-sm font-semibold text-muted-foreground">Reached the customer</p>
          <p className="mt-1.5 text-[28px] leading-tight font-bold tabular-nums text-[var(--color-success-ink)] md:text-[32px]">{reached === null ? "—" : `${reached}%`}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">delivered or read</p>
        </div>
      </div>

      <div role="img" aria-label={barLabel} className="mt-6 flex h-4 gap-[3px] overflow-hidden rounded-lg bg-[var(--color-field)]">
        {summary && total ? BAR_KEYS.filter((key) => summary[key] > 0).map((key) => (
          <div key={key} className={cn("min-w-1 transition-[flex-grow] duration-300 motion-reduce:transition-none", STATUS_FILL[key])} style={{ flexGrow: summary[key], flexBasis: 0 }} />
        )) : null}
      </div>

      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-3">
        {KEYS.map((key) => {
          const count = summary?.[key] ?? 0;
          return (
            <div key={key} className={cn("rounded-2xl px-3.5 pt-3.5 pb-3", key === "failed" && count > 0 ? "bg-destructive/10" : key === "unreachable" && count > 0 ? "bg-[var(--color-warning-soft)]" : "bg-[var(--color-field)]")}>
              <p className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
                <span aria-hidden className={cn("size-2.5 rounded-[3px]", STATUS_FILL[key])} />{TILE_LABEL[key] ?? WHATSAPP_STATUS_LABEL[key]}
              </p>
              <p className={cn("mt-2 text-2xl leading-none font-bold tabular-nums", key === "failed" && count > 0 && "text-destructive", key === "unreachable" && count > 0 && "text-[var(--color-warning-ink)]")}>{summary ? nf(count) : "—"}</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground tabular-nums">{!summary ? "" : total ? (count ? `${percentOf(count, total)} of total` : "None") : "None"}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function HistoryStatsSkeleton({ title }: { title: string }) {
  return (
    <section role="status" aria-busy="true" aria-label={`Loading ${title}`} className="min-w-0 flex-[1.6_1_560px] rounded-3xl bg-card p-5 md:p-7">
      <span className="sr-only">Loading delivery summary</span>
      <div aria-hidden className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <CollectionsBone className="h-4 w-40" />
          <CollectionsBone className="mt-3 h-12 w-36 md:h-14" />
        </div>
        <div className="flex flex-col items-end gap-2">
          <CollectionsBone className="h-4 w-36" />
          <CollectionsBone className="h-9 w-24" />
          <CollectionsBone className="h-3.5 w-28" />
        </div>
      </div>
      <div aria-hidden><CollectionsBone className="mt-6 h-4 w-full rounded-lg" /></div>
      <div aria-hidden className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-3">
        {[0, 1, 2, 3, 4].map((index) => (
          <div key={index} className="rounded-2xl bg-[var(--color-field)] px-3.5 pt-3.5 pb-3">
            <CollectionsBone className="h-3.5 w-16" />
            <CollectionsBone className="mt-3 h-6 w-10" />
            <CollectionsBone className="mt-2 h-3 w-20" />
          </div>
        ))}
      </div>
    </section>
  );
}
