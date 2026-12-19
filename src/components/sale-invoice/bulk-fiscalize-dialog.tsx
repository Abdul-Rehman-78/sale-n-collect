"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, Send } from "lucide-react";
import { bulkFiscalizeSaleInvoices, type BulkFiscalizeResult } from "@/actions/fiscalize-approvals";
import type { DocumentListRow } from "@/actions/documents";
import { isRentalBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { ERP_FOREST_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Most invoices the server sends to FBR in one batch. */
const MAX_BATCH = 50;

const LABEL = "mb-2 block text-[13px] font-semibold text-foreground";
const ROW_ON = "bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))]";
const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] focus-visible:ring-offset-2 focus-visible:ring-offset-card";
const ROW_FOCUS = "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-[var(--color-forest)]";

function fmt(n: number) {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(n);
}

function displayName(name: string) {
  if (name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

function sumTotals(rows: DocumentListRow[]) {
  return rows.reduce((sum, row) => sum + row.grandTotal, 0);
}

/** Posted invoices FBR has not received yet. Monthly rental bills are ERP-only and never fiscalized. */
export function fiscalizableRows(rows: DocumentListRow[]): DocumentListRow[] {
  return rows.filter(
    (row) =>
      row.status === "posted" &&
      !row.cancelled &&
      !isRentalBillTemplateId(row.invoiceTemplateId) &&
      !["fiscalized", "pending"].includes(row.fbrStatus),
  );
}

function CheckMark({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-full border-2",
        active ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-[var(--color-on-forest)]" : "border-[#8c938c]",
      )}
    >
      {active ? <Check className="size-3" strokeWidth={3} /> : null}
    </span>
  );
}

const chip = (active: boolean) =>
  cn(
    "min-h-11 rounded-full border px-4 text-[13px] font-semibold transition-colors md:min-h-10",
    FOCUS_RING,
    "focus-visible:ring-[var(--color-lime)] focus-visible:ring-offset-[var(--color-forest)]",
    active
      ? "border-[var(--color-lime)] bg-[var(--color-lime)] text-[#1d2b24]"
      : "border-white/40 bg-transparent text-[var(--color-on-forest)] hover:bg-white/10",
  );

const DOT_TONE = {
  idle: "bg-white/60",
  ok: "bg-[var(--color-lime-strong)]",
  part: "bg-[#ffd479]",
  bad: "bg-[#ffb4a8]",
} as const;

export function BulkFiscalizeButton({
  rows,
  triggerClassName,
  triggerVariant = "default",
}: {
  rows: DocumentListRow[];
  /** Overrides the trigger's look, e.g. the forest button on the FBR progress card. */
  triggerClassName?: string;
  triggerVariant?: "outline" | "default";
}) {
  const eligible = useMemo(() => fiscalizableRows(rows), [rows]);
  const batchable = useMemo(() => eligible.slice(0, MAX_BATCH), [eligible]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [result, setResult] = useState<BulkFiscalizeResult | null>(null);
  const [pending, start] = useTransition();

  const chosen = eligible.filter((row) => selected.has(row.id));
  const count = chosen.length;
  const selectedTotal = sumTotals(chosen);
  const eligibleTotal = sumTotals(eligible);
  const remaining = Math.max(0, eligibleTotal - selectedTotal);
  const pct = eligibleTotal > 0 ? Math.min(100, Math.max(0, (selectedTotal / eligibleTotal) * 100)) : 0;
  const atLimit = count >= MAX_BATCH;
  const allSelected = batchable.length > 0 && count === batchable.length;
  const single = count === 1 ? chosen[0]! : null;

  let statusText = `Pick up to ${MAX_BATCH} invoices to send to FBR together.`;
  let statusTone: keyof typeof DOT_TONE = "idle";
  if (count > 0 && atLimit && eligible.length > count) {
    statusTone = "part";
    statusText = `Batch is full at ${MAX_BATCH}. Send these first, then pick the rest.`;
  } else if (count > 0 && allSelected) {
    statusTone = "ok";
    statusText = eligible.length > MAX_BATCH ? `The first ${count} invoices are selected.` : `All ${count} posted invoices are selected.`;
  } else if (count > 0) {
    statusTone = "part";
    statusText = `${count} selected. PKR ${fmt(remaining)} stays unsent.`;
  }

  const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const okCount = result?.results.filter((r) => r.ok).length ?? 0;
  const failCount = (result?.results.length ?? 0) - okCount;
  const resultTone: keyof typeof DOT_TONE = !result ? "idle" : failCount === 0 ? "ok" : okCount === 0 ? "bad" : "part";

  function reset() {
    setSelected(new Set());
    setResult(null);
  }

  function toggle(id: string, next: boolean) {
    setSelected((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(id);
      else copy.delete(id);
      return copy;
    });
  }

  function setBatch(ids: DocumentListRow[]) {
    setSelected(new Set(ids.map((row) => row.id)));
  }

  function send() {
    const ids = [...selected];
    start(async () => {
      const outcome = await bulkFiscalizeSaleInvoices(ids);
      setResult(outcome);
      if (outcome.message) toast[outcome.ok ? "success" : "error"](outcome.message);
    });
  }

  return (
    <>
      <Button
        type="button"
        variant={triggerVariant}
        className={cn(
          "h-10 min-h-10 w-fit cursor-pointer gap-2 rounded-full px-4 text-[13px] transition-[transform,background-color,color] duration-150 active:scale-[0.96] max-md:min-h-11 max-md:rounded-[14px]",
          triggerClassName,
        )}
        disabled={eligible.length === 0}
        onClick={() => {
          reset();
          setOpen(true);
        }}
      >
        <Send className="size-4" />
        Fiscalize invoices
      </Button>

      <Dialog open={open} onOpenChange={(next) => { if (!pending) { setOpen(next); if (!next) reset(); } }}>
        <DialogContent
          dir="ltr"
          lang="en"
          closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
          className={cn(
            "md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(47.5rem,calc(100vw-2rem))]",
            "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
          )}
        >
          <div className="grid min-h-0 flex-1 grid-cols-1 max-md:overflow-y-auto md:grid-cols-[296px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden">
            <header className="flex min-h-11 flex-col justify-center gap-1 px-6 pb-0 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5">
              <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
              <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">
                {result ? "Sent to FBR" : "Fiscalize invoices"}
              </DialogTitle>
              <DialogDescription className="sr-only">
                Choose posted invoices to send to FBR together. Up to {MAX_BATCH} at a time.
              </DialogDescription>
            </header>

            <aside className="flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-2 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:gap-6 md:p-7">
              {result ? (
                <>
                  <div className="min-w-0">
                    <p className="text-base font-semibold leading-tight">{okCount} accepted</p>
                    <p className="mt-0.5 text-[13px] text-white/80">{failCount ? `${failCount} need attention` : "Every invoice went through"}</p>
                  </div>
                  <div className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3.5">
                    <span className="text-[13.5px] text-white/85">Sent</span>
                    <span className="text-base font-semibold tabular-nums">{result.results.length} invoices</span>
                  </div>
                  <div className="flex flex-col gap-3 md:mt-auto">
                    <div className="flex items-start gap-2.5">
                      <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT_TONE[resultTone])} />
                      <p role="status" className="text-[13.5px] leading-snug">
                        {failCount === 0 ? "FBR accepted every invoice." : okCount === 0 ? "FBR did not accept these invoices." : "Some invoices were not accepted. Review them below."}
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {single ? (
                    <div className="flex items-center gap-3">
                      <PartyAvatar name={single.partyName} phone={single.partyPhone} className="size-11" />
                      <div className="min-w-0">
                        <p className="break-words text-base font-semibold leading-tight">{displayName(single.partyName)}</p>
                        <p className="mt-0.5 text-[13px] tabular-nums text-white/80">{single.number}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <p className="text-base font-semibold leading-tight">{count === 0 ? "No invoices yet" : `${count} invoices`}</p>
                      <p className="mt-0.5 text-[13px] text-white/80">Sent to FBR together</p>
                    </div>
                  )}

                  <div className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3.5">
                    <span className="text-[13.5px] text-white/85">Selected total</span>
                    <span className="text-base font-semibold tabular-nums">PKR {fmt(selectedTotal)}</span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button type="button" aria-pressed={allSelected} className={chip(allSelected)} onClick={() => setBatch(batchable)}>
                      {eligible.length > MAX_BATCH ? `Select first ${MAX_BATCH}` : "Select all"}
                    </button>
                    <button type="button" aria-pressed={count === 0} className={chip(count === 0)} onClick={() => setBatch([])}>Clear</button>
                  </div>

                  <div className="flex flex-col gap-3 md:mt-auto">
                    <div
                      role="progressbar"
                      aria-label="Share of posted value selected"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(pct)}
                      className="h-2.5 overflow-hidden rounded-full bg-white/15"
                    >
                      <div className="h-full rounded-full bg-[var(--color-lime-strong)] transition-[width] duration-200" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT_TONE[statusTone])} />
                      <p role="status" className="text-[13.5px] leading-snug">{statusText}</p>
                    </div>
                    <div className="flex items-center justify-between border-t border-white/20 pt-3">
                      <span className="text-[13px] text-white/80">Still not sent</span>
                      <span className="text-[15px] font-semibold tabular-nums">PKR {fmt(remaining)}</span>
                    </div>
                  </div>
                </>
              )}
            </aside>

            <div className="scrollbar-hide flex min-h-0 flex-col gap-5 px-6 py-5 md:col-start-2 md:row-start-2 md:overflow-y-auto md:px-8 md:pb-2 md:pt-6">
              {result ? (
                <div>
                  <span className={LABEL}>Results</span>
                  <div className="overflow-hidden rounded-[14px] border border-border">
                    {result.results.map((outcome, index) => {
                      const row = byId.get(outcome.id);
                      return (
                        <article
                          key={outcome.id}
                          className={cn("flex min-h-14 items-center gap-3 bg-card px-4 py-2.5", index > 0 && "border-t border-border")}
                        >
                          <PartyAvatar name={row?.partyName ?? outcome.number ?? "Invoice"} phone={row?.partyPhone} className="size-9" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold leading-tight tabular-nums">{outcome.number || "Invoice"}</span>
                            <span className="mt-0.5 block truncate text-[12.5px] leading-snug text-muted-foreground">
                              {row ? displayName(row.partyName) : ""}
                            </span>
                          </span>
                          <span className={cn("shrink-0 text-right text-[12.5px] font-semibold", outcome.ok ? "text-[var(--color-forest)] dark:text-[var(--color-lime)]" : "max-w-[10rem] text-destructive")}>
                            {outcome.ok ? (
                              <span className="inline-flex items-center gap-1.5"><Check className="size-4" strokeWidth={2.4} aria-hidden="true" />Accepted</span>
                            ) : (
                              outcome.message || "Failed"
                            )}
                          </span>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className={cn(LABEL, "mb-0")}>Posted invoices</span>
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                      {eligible.length} · PKR {fmt(eligibleTotal)}
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-[14px] border border-border">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={allSelected}
                      aria-label={eligible.length > MAX_BATCH ? `Select first ${MAX_BATCH} invoices` : "Select all invoices"}
                      disabled={batchable.length === 0}
                      onClick={() => setBatch(allSelected ? [] : batchable)}
                      className={cn(
                        "flex min-h-12 w-full items-center gap-3 bg-card px-4 py-3 text-left text-sm font-semibold transition-colors hover:bg-[var(--color-field)] disabled:cursor-not-allowed disabled:opacity-45",
                        ROW_FOCUS,
                        allSelected && ROW_ON,
                      )}
                    >
                      <CheckMark active={allSelected} />
                      {eligible.length > MAX_BATCH ? `Select first ${MAX_BATCH}` : "Select all"}
                    </button>
                    {eligible.map((row) => {
                      const active = selected.has(row.id);
                      const disabled = !active && atLimit;
                      return (
                        <article key={row.id} className="border-t border-border">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={active}
                            aria-label={`Select ${row.number}`}
                            disabled={disabled}
                            onClick={() => toggle(row.id, !active)}
                            className={cn(
                              "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[var(--color-field)] disabled:cursor-not-allowed disabled:opacity-45",
                              ROW_FOCUS,
                              active ? ROW_ON : "bg-card",
                            )}
                          >
                            <PartyAvatar name={row.partyName} phone={row.partyPhone} className="size-9" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold leading-tight tabular-nums">{row.number}</span>
                              <span className="mt-0.5 block truncate text-[12.5px] leading-snug text-muted-foreground">{displayName(row.partyName)}</span>
                            </span>
                            <span className="shrink-0 text-right text-[13px] font-semibold tabular-nums">PKR {fmt(row.grandTotal)}</span>
                            <CheckMark active={active} />
                          </button>
                        </article>
                      );
                    })}
                  </div>
                  {eligible.length > MAX_BATCH ? (
                    <p className="mt-2 text-xs text-muted-foreground">Only the first {MAX_BATCH} are listed in one batch. Send them, then fiscalize the rest.</p>
                  ) : null}
                </div>
              )}
            </div>

            <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:pb-6">
              {result ? (
                <Button
                  className={cn(ERP_FOREST_ACTION_BTN, "h-12 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1")}
                  onClick={() => setOpen(false)}
                >
                  <Check className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
                  Done
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    className="h-12 rounded-[14px] px-5 text-[15px] font-semibold"
                    onClick={() => setOpen(false)}
                    disabled={pending}
                  >
                    Cancel
                  </Button>
                  <Button
                    className={cn(ERP_FOREST_ACTION_BTN, "h-12 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1")}
                    disabled={pending || count === 0}
                    onClick={send}
                  >
                    <Send className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />
                    {pending ? "Sending…" : count ? `Send ${count} to FBR` : "Send to FBR"}
                  </Button>
                </>
              )}
            </footer>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
