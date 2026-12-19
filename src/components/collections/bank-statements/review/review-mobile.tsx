"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Check } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { amountText } from "@/components/collections/bank-statements/review/review-summary";
import { FLAG_LABEL, flagList } from "@/components/collections/bank-statements/review/review-grid";
import {
  channelCode,
  channelLabel,
  dayLabelLong,
  decodeEntities,
  highlightName,
  rowMatchState,
  type DayGroup,
} from "@/lib/bank-statement/review-model";
import { cn } from "@/lib/utils";
import type { BankStatementTransaction } from "@/types/database";

type Row = BankStatementTransaction;

/** Phone layout: one card per payment, a one-tap accept, and a bottom sheet for choosing a client. */
export function MobileCards({
  groups,
  canAccept,
  busy,
  onAccept,
  onOpenSheet,
}: {
  groups: DayGroup<Row>[];
  canAccept: boolean;
  busy: boolean;
  onAccept: (row: Row) => void;
  onOpenSheet: (id: string) => void;
}) {
  if (groups.length === 0) {
    return <p className="rounded-2xl border border-[var(--color-border-subtle)] bg-card p-6 text-center text-sm text-muted-foreground">No rows match.</p>;
  }
  return (
    <div className="space-y-3">
      {groups.map((group, index) => (
        <div key={`${group.date ?? "no-date"}-${group.rows[0]?.id ?? index}`} className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-3 px-1 pt-1.5">
            <span className="text-[13px] font-semibold text-[var(--color-ink)]">{dayLabelLong(group.date)}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{group.credits ? `In ${amountText(group.credits)}` : ""}</span>
          </div>
          {group.rows.map((row) => (
            <MobileCard key={row.id} row={row} canAccept={canAccept} busy={busy} onAccept={onAccept} onOpenSheet={onOpenSheet} />
          ))}
        </div>
      ))}
    </div>
  );
}

function MobileCard({
  row,
  canAccept,
  busy,
  onAccept,
  onOpenSheet,
}: {
  row: Row;
  canAccept: boolean;
  busy: boolean;
  onAccept: (row: Row) => void;
  onOpenSheet: (id: string) => void;
}) {
  const isCredit = Number(row.credit) > 0;
  const state = rowMatchState(row);
  const code = channelCode(row.description);
  const raw = decodeEntities(row.description);
  const flags = flagList(row).filter(() => !row.ignored);

  if (!isCredit) {
    return (
      <article className={cn("flex items-center gap-3 rounded-[18px] border border-[var(--color-border-subtle)] bg-card px-3.5 py-2.5", row.ignored && "opacity-60")}>
        <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-[10px] bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          <ArrowUpRight className="size-3.5" strokeWidth={2.4} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--color-ink-2)]">{row.ignored ? "Already imported · skipped" : raw || "Money out"}</span>
        <span className="shrink-0 text-sm font-semibold tabular-nums text-rose-700 dark:text-rose-300">−{amountText(Number(row.debit))}</span>
      </article>
    );
  }

  return (
    <article className={cn("space-y-3 rounded-[22px] border bg-card p-4", flags.length ? "border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/20" : "border-[var(--color-border-subtle)]", row.ignored && "opacity-60")}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-[14px] bg-[#E4F1EA] text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          <ArrowDownLeft className="size-[18px]" strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold text-[var(--color-ink)]">{row.clientName || channelLabel(code)}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {channelLabel(code)} · #{row.rowIndex}
            {flags.length ? ` · ${flags.map((flag) => FLAG_LABEL[flag] ?? flag).join(", ")}` : ""}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-base font-semibold tabular-nums text-emerald-800 dark:text-emerald-300">+{amountText(Number(row.credit))}</div>
          {row.balance !== null ? <div className="text-xs tabular-nums text-muted-foreground">Bal {amountText(Number(row.balance)) || "0.00"}</div> : null}
        </div>
      </div>
      <p className="truncate font-mono text-xs text-muted-foreground" title={raw}>{raw}</p>
      {row.ignored ? null : state === "suggested" ? (
        <button
          type="button"
          onClick={() => onAccept(row)}
          disabled={!canAccept || busy}
          className="flex min-h-12 w-full items-center justify-between gap-2.5 rounded-full border-[1.5px] border-dashed border-[#9B8CE6] bg-[var(--color-lavender-soft)] px-4 text-sm font-semibold text-[#2F2377] disabled:opacity-60 dark:text-[#CFC6FF]"
        >
          <span className="truncate">{row.clientName || "Suggested client"}</span>
          <span className="inline-flex shrink-0 items-center gap-2">
            <span className="rounded-full bg-card px-2 py-0.5 text-xs">Suggested</span>Accept
          </span>
        </button>
      ) : state === "confirmed" ? (
        <button
          type="button"
          onClick={() => onOpenSheet(row.id)}
          className="flex min-h-12 w-full items-center gap-2 rounded-full bg-[#DDF0E6] px-4 text-sm font-semibold text-[#0B5A3A] dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          <Check className="size-4 shrink-0" strokeWidth={2.6} aria-hidden />
          <span className="truncate">Matched to {row.clientName || "client"}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onOpenSheet(row.id)}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-[#D5D3CB] bg-card text-sm font-semibold text-[var(--color-ink)] dark:border-[#525252]"
        >
          Choose client
        </button>
      )}
      {row.applyError ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {row.applyError}
        </p>
      ) : null}
    </article>
  );
}

export function MobileMatchSheet({
  row,
  onOpenChange,
  canAccept,
  canNote,
  busy,
  onAccept,
  onSaveNote,
  clientControl,
}: {
  row: Row | null;
  onOpenChange: (open: boolean) => void;
  canAccept: boolean;
  canNote: boolean;
  busy: boolean;
  onAccept: (row: Row) => void;
  onSaveNote: (row: Row, note: string) => void;
  clientControl: ReactNode;
}) {
  const [draftNote, setDraftNote] = useState(row?.notes ?? "");
  useEffect(() => {
    setDraftNote(row?.notes ?? "");
  }, [row?.id, row?.notes]);

  const flushNote = () => {
    if (!row || !canNote) return;
    if (draftNote !== (row.notes ?? "")) onSaveNote(row, draftNote);
  };

  const state = row ? rowMatchState(row) : "none";
  const marked = row ? highlightName(decodeEntities(row.description), row.clientName) : null;
  return (
    <Sheet
      open={row !== null}
      onOpenChange={(open) => {
        if (!open) flushNote();
        onOpenChange(open);
      }}
    >
      <SheetContent side="bottom" className="max-h-[88dvh] gap-4 overflow-y-auto rounded-t-[28px] px-5 pb-7 pt-3">
        {row && marked ? (
          <>
            <span aria-hidden className="mx-auto h-1.5 w-10 shrink-0 rounded-full bg-[#D5D3CB] dark:bg-[#525252]" />
            <div className="min-w-0 pr-10">
              <SheetDescription className="text-xs font-semibold uppercase tracking-[0.05em]">
                Payment #{row.rowIndex} · {dayLabelLong(row.txnDate)}
              </SheetDescription>
              <SheetTitle className="mt-1.5 text-[32px] font-semibold leading-tight tracking-tight tabular-nums text-emerald-800 dark:text-emerald-300">
                +{amountText(Number(row.credit))}
              </SheetTitle>
              <p className="mt-1 truncate text-[15px] font-semibold text-[var(--color-ink)]">{row.clientName || channelLabel(channelCode(row.description))}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {channelLabel(channelCode(row.description))}
                {row.reference ? ` · Ref ${row.reference}` : ""}
              </p>
            </div>
            <div className="break-words rounded-2xl bg-[#14201A] p-3.5 font-mono text-[11.5px] leading-[1.65] text-[#AFC4B8]">
              {marked.before}
              {marked.hit ? <mark className="rounded bg-[#D9F26B] px-[3px] text-[#14201A]">{marked.hit}</mark> : null}
              {marked.after}
            </div>
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted-foreground">{state === "suggested" ? "Best match" : "Client"}</span>
              {state === "suggested" ? (
                <button
                  type="button"
                  onClick={() => onAccept(row)}
                  disabled={!canAccept || busy}
                  className="flex min-h-16 w-full items-center justify-between gap-3 rounded-[18px] border-[1.5px] border-[#9B8CE6] bg-[var(--color-lavender-soft)] px-4 py-2.5 text-left text-[var(--color-ink)] disabled:opacity-60"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-base font-semibold">{row.clientName || "Suggested client"}</span>
                    <span className="block text-xs text-muted-foreground">Suggested from the statement text</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-[#2F2377] dark:text-[#CFC6FF]">Suggested</span>
                </button>
              ) : null}
              <div className="min-w-0 [&_label]:sr-only">{clientControl}</div>
              {row.applyError ? (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {row.applyError}
                </p>
              ) : null}
            </div>
            <label className="space-y-1.5 text-xs font-semibold text-muted-foreground">
              Note
              <input
                value={draftNote}
                disabled={!canNote}
                maxLength={300}
                placeholder="Add a note for this row"
                onChange={(event) => setDraftNote(event.currentTarget.value)}
                onBlur={flushNote}
                className="h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 text-sm font-normal text-[var(--color-ink)] outline-none focus:border-ring focus:ring-2 focus:ring-ring/25 disabled:opacity-60"
              />
            </label>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  flushNote();
                  onOpenChange(false);
                }}
                className="min-h-[52px] flex-1 rounded-full border border-[#D5D3CB] bg-card text-[15px] font-semibold text-[var(--color-ink)] dark:border-[#525252]"
              >
                Close
              </button>
              {state === "suggested" ? (
                <button
                  type="button"
                  onClick={() => {
                    flushNote();
                    onAccept(row);
                    onOpenChange(false);
                  }}
                  disabled={!canAccept || busy}
                  className="min-h-[52px] flex-[2] rounded-full bg-[var(--color-forest)] text-[15px] font-semibold text-white disabled:opacity-60"
                >
                  Accept
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
