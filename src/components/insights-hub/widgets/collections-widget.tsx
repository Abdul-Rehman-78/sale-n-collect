"use client";

import { PartyAvatar } from "@/components/collections/party-avatar";
import { AppLink } from "@/components/loading/app-link";
import { HighlightedText } from "@/components/ui/command-palette/highlighted-text";
import { pkr } from "@/lib/format";
import type { CollectionsInsightData, InsightsWidgetSize } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

export function CollectionsWidget({
  data,
  size,
  searchQuery,
  onInspect,
}: {
  data: CollectionsInsightData;
  size: InsightsWidgetSize;
  searchQuery: string;
  onInspect: () => void;
}) {
  const activeAgeing = data.ageing.filter((a) => a.amount > 0);
  const maxAgeing = Math.max(1, ...activeAgeing.map((a) => a.amount));
  const priorityList = data.priorityReceivables.slice(0, size === "compact" ? 2 : 4);
  const splitDetails = size === "wide" && activeAgeing.length > 0 && priorityList.length > 0;

  return (
    <div className="flex flex-col gap-3.5">
      <div className="grid grid-cols-2 gap-3 @md:grid-cols-3">
        <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
          <span className="text-xs text-muted-foreground">Outstanding</span>
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
            {pkr(data.totalOutstanding)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {data.openCount} open
          </p>
        </div>

        <div className={cn("rounded-2xl p-3.5", data.overdueCount > 0 ? "bg-destructive/[0.08]" : "bg-[var(--color-field)]")}>
          <span className="text-xs text-muted-foreground">Overdue</span>
          <p className={cn("mt-1 text-xl font-bold tracking-tight tabular-nums", data.overdueCount > 0 ? "text-destructive" : "text-[var(--color-ink)]")}>
            {pkr(data.overdueAmount)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {data.overdueCount} overdue · {Math.round(data.overdueShare)}%
          </p>
        </div>

        <div className="col-span-2 rounded-2xl bg-[var(--color-field)] p-3.5 @md:col-span-1">
          <span className="text-xs text-muted-foreground">Due in 7 days</span>
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
            {pkr(data.dueSoonAmount)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {data.avgDaysToCollect !== null ? `Avg ${Math.round(data.avgDaysToCollect)}d to collect` : `${data.dueSoonCount} due soon`}
          </p>
        </div>
      </div>

      {/* Ageing + Priority Follow-ups */}
      {activeAgeing.length > 0 || priorityList.length > 0 ? (
        <div className={cn("grid items-start gap-3", splitDetails ? "grid-cols-1 @2xl:grid-cols-12" : "grid-cols-1")}>
          {activeAgeing.length > 0 ? (
            <div className={cn("rounded-2xl border border-[var(--color-border-subtle)] p-3.5", splitDetails ? "@2xl:col-span-6" : "")}>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">Ageing buckets</span>
                <AppLink href="/collections/receivables?open=1" className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
                  Receivables →
                </AppLink>
              </div>
              <div className="flex flex-col gap-2">
                {activeAgeing.map((bucket) => {
                  const isSevere = bucket.bucket === "61-90" || bucket.bucket === "90+";
                  const isMid = bucket.bucket === "31-60" || bucket.bucket === "1-30";
                  return (
                    <div key={bucket.bucket} className="flex items-center gap-2.5 text-xs">
                      <span className="w-20 shrink-0 text-[11.5px] font-medium text-muted-foreground">{bucket.label}</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--color-field)]">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            isSevere ? "bg-destructive" : isMid ? "bg-[#D9631A]" : "bg-[var(--color-forest)]"
                          )}
                          style={{ width: `${Math.max(4, Math.round((bucket.amount / maxAgeing) * 100))}%` }}
                        />
                      </div>
                      <span className="w-24 shrink-0 text-end font-semibold tabular-nums text-foreground">
                        {pkr(bucket.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {priorityList.length > 0 ? (
            <div className={cn("rounded-2xl bg-[var(--color-field)] p-3.5", splitDetails ? "@2xl:col-span-6" : "")}>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">Priority follow-ups</span>
                <button type="button" onClick={onInspect} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
                  Full ageing →
                </button>
              </div>
              <ul className="flex flex-col gap-2">
                {priorityList.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2.5 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <PartyAvatar name={row.partyName} phone={row.contactPhone} className="size-7" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          <HighlightedText text={row.partyName} query={searchQuery} />
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          <HighlightedText text={row.referenceNo} query={searchQuery} /> · {row.daysOverdue}d overdue
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-bold tabular-nums text-destructive">
                      {pkr(row.outstanding)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
