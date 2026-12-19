"use client";

import { PreviewCard } from "@base-ui/react/preview-card";
import type { ReceivableListRow } from "@/actions/collections";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "2026-11-03" → "Nov 2026" (month and year only; no timezone shift). */
export function invoiceMonthYear(isoDate: string | null) {
  const match = /^(\d{4})-(\d{2})/.exec(isoDate ?? "");
  if (!match) return null;
  return new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)));
}

/**
 * Hover (or keyboard focus) on a client's per-invoice-type amount: a small card lists each bill of that type
 * with its invoice month and year, and the total the column shows.
 */
export function BillAmountPreview({ label, templateId, bills, value }: {
  label: string;
  templateId: string;
  /** Every bill of the client line; filtered to this invoice type here. */
  bills: ReceivableListRow[];
  /** The amount the column shows (sum of outstanding for this type). */
  value: number;
}) {
  const items = bills.filter((bill) => (bill.sourceInvoiceTemplateId ?? STANDARD_INVOICE_TEMPLATE_ID) === templateId);
  const amount = value.toLocaleString("en-PK", { maximumFractionDigits: 2 });
  if (!items.length) return <span>{amount}</span>;

  return <PreviewCard.Root>
    <PreviewCard.Trigger
      delay={120}
      closeDelay={80}
      render={<span tabIndex={0} />}
      className="cursor-help rounded-sm underline decoration-[var(--color-border-subtle)] decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-soft)]"
    >
      {amount}
    </PreviewCard.Trigger>
    <PreviewCard.Portal>
      <PreviewCard.Positioner side="bottom" align="end" sideOffset={8} className="isolate z-50">
        <PreviewCard.Popup
          className={cn(
            "z-50 w-64 origin-(--transform-origin) rounded-[var(--radius-card)] bg-card p-3 text-left text-sm text-foreground shadow-lg ring-1 ring-[var(--color-border-subtle)]",
            "duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-open:slide-in-from-top-1",
            "data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          )}
        >
          <p className="pb-2 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label} · {items.length} {items.length === 1 ? "bill" : "bills"}</p>
          <ul className="max-h-60 space-y-1.5 overflow-y-auto">
            {items.map((bill) => {
              const month = invoiceMonthYear(bill.sourceBillingPeriod || bill.invoiceDate);
              return <li key={bill.id} className="flex items-center justify-between gap-3 rounded-lg px-1.5 py-1 hover:bg-[var(--color-violet-soft)]/40">
                {month
                  ? <span className="rounded-md bg-[var(--color-violet-soft)] px-1.5 py-0.5 text-[13px] font-bold text-[var(--color-ink)]">{month}</span>
                  : <span className="text-xs text-muted-foreground">No billing period</span>}
                <span className="tabular-nums font-medium">{pkr(bill.outstanding)}</span>
              </li>;
            })}
          </ul>
          <div className="erp-card-tone-lime mt-2 flex items-center justify-between gap-3 rounded-lg bg-[var(--color-lime)] px-2.5 py-2 text-[var(--color-ink)]">
            <span className="text-xs font-medium">Total</span>
            <span className="tabular-nums text-sm font-semibold">{pkr(value)}</span>
          </div>
        </PreviewCard.Popup>
      </PreviewCard.Positioner>
    </PreviewCard.Portal>
  </PreviewCard.Root>;
}
