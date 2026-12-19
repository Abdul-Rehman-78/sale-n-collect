"use client";

import { AlertTriangle, CheckCircle2, RotateCcw } from "lucide-react";
import type { BillingLogSummary } from "@/lib/collections/whatsapp-billing/types";
import { CollectionsBone } from "@/components/collections/collections-route-skeleton";
import { cn } from "@/lib/utils";
import { BillingButton } from "./billing-ui";
import { nf } from "./history-status";

/**
 * Two side cards next to the template breakdown: the total balance that was reminded, and a
 * "needs attention" card that puts retrying failed messages one click away.
 */
export function HistoryAside({
  summary,
  pending,
  retryableFailed,
  canRetry,
  retryBusy,
  retryDisabled,
  onRetry,
  onShowFailed,
  onShowUnreachable,
}: {
  summary: BillingLogSummary | undefined;
  /** Filter changed and its numbers have not arrived: show a skeleton. */
  pending: boolean;
  /** Failed messages that can be retried. AI handoff alerts fail too, but they have no retry. */
  retryableFailed: number;
  canRetry: boolean;
  /** Loading the failed messages for the retry dialog. */
  retryBusy: boolean;
  retryDisabled: boolean;
  onRetry: () => void;
  onShowFailed: () => void;
  onShowUnreachable: () => void;
}) {
  const failed = summary?.failed ?? 0;
  const hasFailed = failed > 0;
  /** Recipients that are not on WhatsApp: nothing for us to fix or retry, so a calmer amber state instead of red. */
  const unreachable = summary?.unreachable ?? 0;
  const hasUnreachable = unreachable > 0;
  if (pending) return (
    <div role="status" aria-busy="true" className="flex min-w-0 flex-[1_1_360px] flex-col gap-5">
      <span className="sr-only">Loading totals</span>
      <div aria-hidden className="rounded-3xl bg-[var(--color-lime)] px-6 py-6 md:px-7">
        <CollectionsBone light className="h-4 w-32" />
        <CollectionsBone light className="mt-4 h-10 w-48" />
        <CollectionsBone light className="mt-3 h-3.5 w-56 max-w-full" />
      </div>
      <div aria-hidden className="flex-1 rounded-3xl bg-card px-6 py-6 md:px-7">
        <div className="flex items-center gap-2.5"><CollectionsBone className="size-8 rounded-[10px]" /><CollectionsBone className="h-4 w-28" /></div>
        <CollectionsBone className="mt-4 h-8 w-32" />
        <CollectionsBone className="mt-3 h-3.5 w-full max-w-72" />
      </div>
    </div>
  );
  return (
    <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-5">
      <section aria-labelledby="history-amount-title" className="rounded-3xl bg-[var(--color-lime)] px-6 py-6 text-[#14201b] md:px-7">
        <h3 id="history-amount-title" className="text-sm font-semibold text-[#2c3a10]">Amount reminded</h3>
        <p className="mt-2.5 flex items-baseline gap-2">
          <span className="text-[15px] font-semibold text-[#2c3a10]">PKR</span>
          <span className="text-[34px] leading-none font-bold tracking-tight tabular-nums break-all md:text-[38px]">{summary ? nf(Math.round(summary.amountReminded)) : "—"}</span>
        </p>
        <p className="mt-1.5 text-[13px] text-[#2c3a10]">Across invoices that received a reminder</p>
      </section>

      <section aria-labelledby="history-attention-title" className={cn("flex-1 rounded-3xl px-6 py-6 md:px-7", hasFailed ? "bg-destructive/10" : hasUnreachable ? "bg-[var(--color-warning-soft)]" : "bg-[var(--color-success-soft)]")}>
        <div className="flex items-center gap-2.5">
          <span aria-hidden className={cn("flex size-8 items-center justify-center rounded-[10px]", hasFailed ? "bg-destructive/20 text-destructive" : hasUnreachable ? "bg-[var(--color-warning-ink)]/15 text-[var(--color-warning-ink)]" : "bg-[var(--color-success-ink)]/15 text-[var(--color-success-ink)]")}>
            {hasFailed || hasUnreachable ? <AlertTriangle className="size-[18px]" /> : <CheckCircle2 className="size-[18px]" />}
          </span>
          <h3 id="history-attention-title" className={cn("text-sm font-semibold", hasFailed ? "text-destructive" : hasUnreachable ? "text-[var(--color-warning-ink)]" : "text-[var(--color-success-ink)]")}>Needs attention</h3>
        </div>
        <p className="mt-3 text-[28px] leading-tight font-bold tabular-nums md:text-[32px]">{!summary ? "—" : hasFailed ? `${nf(failed)} failed` : hasUnreachable ? `${nf(unreachable)} not on WhatsApp` : "All clear"}</p>
        {summary && !hasFailed && !hasUnreachable ? <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">No failed sends in this period.</p> : null}
        {summary && !hasFailed && hasUnreachable ? <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">These numbers cannot receive WhatsApp messages. Check them with the customers.</p> : null}
        {hasFailed ? (
          <div className="mt-[18px] flex flex-wrap gap-2.5">
            {canRetry && retryableFailed > 0 ? (
              <BillingButton disabled={retryDisabled} onClick={onRetry} className="min-h-11 bg-[var(--color-ink-solid)] px-[18px] font-semibold text-white hover:bg-[var(--color-ink-solid)]/90 dark:bg-foreground dark:text-background">
                <RotateCcw className={cn("size-4", retryBusy && "animate-spin motion-reduce:animate-none")} aria-hidden />
                Retry all failed
              </BillingButton>
            ) : null}
            <BillingButton onClick={onShowFailed} className="min-h-11 px-[18px] font-semibold">Show only failed</BillingButton>
          </div>
        ) : null}
        {hasUnreachable ? (
          <div className={cn("flex flex-wrap items-center gap-2.5", hasFailed ? "mt-4" : "mt-[18px]")}>
            {hasFailed ? <p className="text-[13.5px] font-medium text-[var(--color-warning-ink)]">+ {nf(unreachable)} not on WhatsApp</p> : null}
            <BillingButton onClick={onShowUnreachable} className="min-h-11 px-[18px] font-semibold">Show not on WhatsApp</BillingButton>
          </div>
        ) : null}
      </section>
    </div>
  );
}
