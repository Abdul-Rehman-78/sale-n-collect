"use client";

import { useEffect, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  formatPreviousBalanceMonth,
  normalizePreviousBalanceItems,
} from "@/lib/collections/previous-balance";
import { cleanRecurringPlanTemplateId } from "@/lib/collections/templates";
import { effectiveInvoiceBreakdown, formatBillingPeriodLabel } from "@/lib/collections/recurring/schedule";
import type { RecurringPlanRow } from "@/lib/collections/recurring/types";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";

export type GenerateConfirmTarget = {
  row: RecurringPlanRow;
  early: boolean;
  billingMonth: string;
  billingDate: string | null;
};

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${iso.slice(0, 10)}T00:00:00Z`),
  );
}

/** The two layouts a recurring collection invoice can use. */
const LAYOUT_CHOICES = [
  { id: "description", label: "Descriptive" },
  { id: "minimal", label: "Minimal" },
] as const;

/** Confirms generating one recurring invoice (it may post to the ledger and submit to FBR). */
export function RecurringGenerateConfirmDialog({
  target,
  busy,
  onConfirm,
  onClose,
}: {
  target: GenerateConfirmTarget | null;
  busy: boolean;
  /** Receives the layout chosen for this invoice (a plan template id). */
  onConfirm: (templateId: string) => void;
  onClose: () => void;
}) {
  const row = target?.row;
  const breakdown = row ? effectiveInvoiceBreakdown(row) : null;
  // Sale-invoice plans bill through FBR and have no collection layout to pick.
  const showLayoutPicker = Boolean(row) && row?.invoiceMode !== "sale_invoice";
  const defaultLayout = cleanRecurringPlanTemplateId(row?.templateId) || "description";
  const [layout, setLayout] = useState<string>(defaultLayout);
  useEffect(() => {
    setLayout(defaultLayout);
  }, [target, defaultLayout]);
  const previousItems = row && breakdown && breakdown.previous > 0
    ? normalizePreviousBalanceItems(row.previousBalanceItems)
    : [];
  const posts = row ? row.invoiceMode === "collection_receivable" || row.postingBehavior === "post" : false;
  const effects: string[] = [];
  if (row) {
    effects.push(posts ? "Posts the invoice" : "Saves a draft sale invoice");
    if (posts && row.submitToFbr) effects.push("submits to FBR");
  }

  return (
    <Dialog open={Boolean(target)} onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent
        dir="ltr"
        lang="en"
        className={cn(
          "flex flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(30rem,calc(100vw-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
        )}
      >
        <DialogHeader className="flex flex-row items-center gap-3.5 px-6 pb-1 pt-6 pe-14">
          {row ? <PartyAvatar name={row.partyName} phone={row.customerPhone} className="size-12" /> : null}
          <div className="min-w-0 space-y-1">
            <DialogTitle className="text-xl font-semibold tracking-tight">
              {target?.early ? "Generate invoice early" : "Generate invoice"}
            </DialogTitle>
            <DialogDescription className="text-sm">
              {row ? `${row.partyName} · ${formatBillingPeriodLabel(target!.billingMonth)}` : ""}
            </DialogDescription>
          </div>
        </DialogHeader>

        {row && target && breakdown ? (
          <div className="space-y-3 px-6 pb-2 pt-4 text-sm">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-2xl bg-[var(--color-field)] p-4">
              {breakdown.previous > 0 ? (
                <>
                  <dt className="text-muted-foreground">Monthly charge</dt>
                  <dd className="text-right font-medium tabular-nums">{pkr(breakdown.monthly)}</dd>
                  {previousItems.length > 0 ? (
                    previousItems.map((item) => (
                      <div key={item.month} className="contents">
                        <dt className="text-muted-foreground">
                          Previous balance ({formatPreviousBalanceMonth(item.month, "short")})
                        </dt>
                        <dd className="text-right font-medium tabular-nums">{pkr(item.amount)}</dd>
                      </div>
                    ))
                  ) : (
                    <>
                      <dt className="text-muted-foreground">Previous balance</dt>
                      <dd className="text-right font-medium tabular-nums">{pkr(breakdown.previous)}</dd>
                    </>
                  )}
                  <dt className="border-t border-border/70 pt-2 font-semibold text-foreground">Total to bill</dt>
                  <dd className="border-t border-border/70 pt-2 text-right font-semibold tabular-nums text-foreground">
                    {pkr(breakdown.total)}
                  </dd>
                </>
              ) : (
                <>
                  <dt className="text-muted-foreground">Amount</dt>
                  <dd className="text-right font-semibold tabular-nums">{pkr(breakdown.total)}</dd>
                </>
              )}
              <dt className="text-muted-foreground">{target.early ? "Billing date" : "Due date"}</dt>
              <dd className="text-right font-medium">{formatDate(target.billingDate)}</dd>
              <dt className="text-muted-foreground">Service(s)</dt>
              <dd className="line-clamp-2 text-right">{row.serviceSummary}</dd>
            </dl>
            {showLayoutPicker ? (
              <div className="space-y-2">
                <p className="text-[13px] font-semibold">Invoice layout</p>
                <div role="radiogroup" aria-label="Invoice layout" className="grid grid-cols-2 gap-2">
                  {LAYOUT_CHOICES.map((choice) => {
                    const selected = layout === choice.id;
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={busy}
                        onClick={() => setLayout(choice.id)}
                        className={cn(
                          "min-h-11 rounded-[14px] border px-3 text-sm font-semibold transition-colors disabled:opacity-60",
                          selected
                            ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-white"
                            : "border-border bg-background text-foreground hover:bg-muted",
                        )}
                      >
                        {choice.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
            <p className="text-[13px] leading-snug text-muted-foreground">
              {effects.join(" and ")}. Nothing is emailed or sent on WhatsApp until you choose to send it.
              {breakdown.previous > 0 ? " Previous balance is added to this invoice only and then cleared." : ""}
              {target.early ? " This counts as that month's invoice, so it will not be generated again later." : ""}
            </p>
          </div>
        ) : null}

        <DialogFooter className="mx-0 mb-0 flex-row items-center justify-end gap-3 rounded-none border-t border-border bg-card px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 [&_button]:min-h-11 [&_button]:rounded-[14px] [&_button]:px-5 [&_button]:text-sm [&_button]:font-semibold">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            onClick={() => onConfirm(showLayoutPicker ? layout : "")}
            disabled={busy}
            className="bg-[var(--color-forest)] text-white hover:bg-[var(--color-forest)]/90"
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
            {busy ? "Generating…" : "Generate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
