"use client";

import { ChevronDown } from "lucide-react";
import type { ReceivableListInvoiceSummary } from "@/actions/collections";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";

const MENU_ITEM_CLASS = "cursor-pointer px-3 py-2 hover:font-bold focus:font-bold";

function invoiceStatusLabel(status: ReceivableListInvoiceSummary["status"]): string {
  if (status === "final") return "Final";
  if (status === "draft") return "Draft";
  return "Void";
}

function invoiceDisplayDate(inv: ReceivableListInvoiceSummary): string {
  return inv.issueDate?.slice(0, 10) || inv.createdAt.slice(0, 10);
}

type Props = {
  receivableId: string;
  invoiceCount: number;
  invoices: ReceivableListInvoiceSummary[];
  onOpenInvoice: (receivableId: string, invoiceId: string) => void;
  className?: string;
  interactiveSingle?: boolean;
  disabled?: boolean;
};

export function ReceivableInvoiceCountMenu({
  receivableId,
  invoiceCount,
  invoices,
  onOpenInvoice,
  className,
  interactiveSingle = false,
  disabled = false,
}: Props) {
  if (invoiceCount <= 1) {
    if (interactiveSingle && invoiceCount === 1 && invoices[0]) {
      return <button type="button" disabled={disabled} onClick={() => onOpenInvoice(receivableId, invoices[0].id)} className={cn("cursor-pointer rounded-lg px-2 text-sm font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50", className)} aria-label={`Preview invoice ${invoices[0].invoiceNo}`}>1 invoice</button>;
    }
    return (
      <span className={cn("tabular-nums", className)}>{invoiceCount === 1 ? "1" : "—"}</span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="group/inv-count"
        render={
          <button
            type="button"
            disabled={disabled}
            className={cn(
              "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-sm font-medium tabular-nums text-foreground",
              "hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              className,
            )}
            aria-label={`${invoiceCount} invoices — choose one to preview`}
            onClick={(e) => e.stopPropagation()}
          />
        }
      >
        {interactiveSingle ? `${invoiceCount} invoices` : invoiceCount}
        <ChevronDown
          className="size-3.5 text-muted-foreground transition-transform duration-200 group-data-popup-open/inv-count:rotate-180"
          aria-hidden
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[17rem] max-w-[min(100vw-2rem,22rem)]">
        {invoices.map((inv) => (
          <DropdownMenuItem
            disabled={disabled}
            key={inv.id}
            className={MENU_ITEM_CLASS}
            onClick={() => onOpenInvoice(receivableId, inv.id)}
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate font-medium text-foreground">{inv.invoiceNo}</span>
              <span className="text-xs text-muted-foreground">
                {invoiceDisplayDate(inv)}
                {" · "}
                <span className="tabular-nums">{pkr(inv.total)}</span>
                {" · "}
                {invoiceStatusLabel(inv.status)}
              </span>
            </div>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
