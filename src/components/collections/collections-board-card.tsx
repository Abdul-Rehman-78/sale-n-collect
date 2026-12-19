"use client";

import { memo } from "react";
import { useDraggable } from "@dnd-kit/core";
import { ArrowRight, GripVertical, Loader2, MoreHorizontal } from "lucide-react";
import type { ReceivableListRow } from "@/actions/collections";
import type { BoardLayout } from "@/lib/collections/board-layout";
import { ATTENTION_COLUMN_KEY } from "@/lib/collections/attention";
import { boardAmount, boardCardHeadline, boardColumnBlockReason, boardColumnFor, boardColumnsFor, boardOverdueDays, invoicesSentDateIso, invoicesSentInvoiceNo, invoicesSentPaymentState, isBankCredit, isBankDebit, isBoardOpen, isRecurringReceivable, type BoardCapabilities, type BoardColumnKey, type InvoicesSentPaymentState } from "@/lib/collections/board";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PartyAvatar } from "./party-avatar";
import { CollectionsBone } from "./collections-route-skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Formatted once. Building an Intl.DateTimeFormat per card per render was a measurable cost on a full board. */
const DATE_LABEL = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dateLabelFor = (iso: string) => DATE_LABEL.format(new Date(`${iso}T00:00:00Z`));

export type BoardMovePhase = "saving" | "awaiting";

export type BoardActionCaps = BoardCapabilities & { canSend: boolean; layout: BoardLayout };
export type BoardActionHandlers = {
  onView: (row: ReceivableListRow) => void;
  onInvoice: (row: ReceivableListRow) => void;
  onGenerate: (row: ReceivableListRow) => void;
  onSend: (row: ReceivableListRow) => void;
  onPayment: (row: ReceivableListRow) => void;
  onMove: (row: ReceivableListRow, to: BoardColumnKey) => void;
  /** Opens Add missing details for an Attention needed card. */
  onAddDetails?: (row: ReceivableListRow) => void;
};

export function recurringPayState(row: Pick<ReceivableListRow, "cadence" | "boardStage" | "status" | "outstanding" | "source" | "recurringPlanId">) {
  if (row.cadence !== "monthly" && !isRecurringReceivable(row)) return undefined;
  return row.status === "paid" || row.outstanding <= 0.005 ? "paid" : "unpaid";
}

function primaryBoardAction(row: ReceivableListRow, caps: BoardActionCaps, handlers?: BoardActionHandlers) {
  const hasInvoice = row.invoices.some((invoice) => invoice.status === "final");
  const canPay = caps.canConfirmPayment && isBoardOpen(row) && row.outstanding > 0;
  const attention = boardColumnFor(row, caps.layout) === ATTENTION_COLUMN_KEY;
  if (attention) return { label: "Add details", run: () => (handlers?.onAddDetails ?? handlers?.onView)?.(row) };
  if (row.status === "pending" && !hasInvoice && caps.canGenerate) return { label: "Generate invoice", run: () => handlers?.onGenerate(row) };
  if (row.status === "invoiced" && hasInvoice && caps.canSend) return { label: "Send invoice", run: () => handlers?.onSend(row) };
  if (canPay && row.status !== "pending") return { label: "Record payment", run: () => handlers?.onPayment(row) };
  return { label: hasInvoice ? "View invoice" : "View details", run: () => (hasInvoice ? handlers?.onInvoice(row) : handlers?.onView(row)) };
}

export function BoardRecordActions({ row, caps, handlers, disabled = false, compactMenu = false, tinted = false, inDetail = false }: {
  row: ReceivableListRow; caps: BoardActionCaps; handlers: BoardActionHandlers; disabled?: boolean;
  /** Board cards: the next step fills the row as a soft forest button. The detail dialog keeps the ghost button. */
  tinted?: boolean;
  /** Desktop-only tighter rows. Card overflow menu only; the detail drawer stays at the default size. */
  compactMenu?: boolean;
  /** Inside the detail dialog: "View details" would only reopen it, so it is not offered. */
  inDetail?: boolean;
}) {
  const hasInvoice = row.invoices.some((invoice) => invoice.status === "final");
  const canPay = caps.canConfirmPayment && isBoardOpen(row) && row.outstanding > 0;
  const primary = primaryBoardAction(row, caps, handlers);
  const hidePrimary = inDetail && primary.label === "View details";
  return (
    <div className={cn("flex items-center gap-2", hidePrimary ? "justify-end" : "justify-between")}>
      {hidePrimary ? null : <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={primary.run}
        className={cn("min-h-11 min-w-0 text-xs text-[var(--color-chart-sales)] transition-transform active:scale-[0.96]",
          tinted
            ? "flex-1 justify-between rounded-xl bg-[color-mix(in_oklab,var(--color-forest)_10%,var(--card))] px-3 font-semibold hover:bg-[color-mix(in_oklab,var(--color-forest)_17%,var(--card))] md:min-h-9"
            : "justify-start px-2 md:min-h-8")}>
        <span className="truncate">{primary.label}</span><ArrowRight className="size-3.5 shrink-0" aria-hidden />
      </Button>}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon" disabled={disabled}
          className={cn("min-h-11 min-w-11 rounded-xl", tinted && "md:min-h-9 md:min-w-9")} aria-label={`Actions and move stage for ${row.referenceNo}`} />}>
          <MoreHorizontal className="size-4" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="bottom" className={cn(
          "w-64 max-w-[calc(100vw-2rem)] [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:hover:font-bold [&_[role=menuitem]]:focus:font-bold",
          compactMenu && "md:px-1 md:py-0.5 md:[&_[role=menuitem]]:min-h-9 md:[&_[role=menuitem]]:py-0.5 md:[&_[data-slot=dropdown-menu-label]]:py-0.5 md:[&_[data-slot=dropdown-menu-label]]:leading-4 md:[&_[data-slot=dropdown-menu-separator]]:my-0.5",
        )}>
          {inDetail ? null : <DropdownMenuItem onClick={() => handlers.onView(row)}>View details</DropdownMenuItem>}
          {hasInvoice ? <DropdownMenuItem onClick={() => handlers.onInvoice(row)}>View invoice / PDF</DropdownMenuItem> : null}
          {caps.canGenerate && !hasInvoice && isBoardOpen(row) ? <DropdownMenuItem onClick={() => handlers.onGenerate(row)}>Generate invoice</DropdownMenuItem> : null}
          {caps.canSend && hasInvoice && isBoardOpen(row) ? <DropdownMenuItem onClick={() => handlers.onSend(row)}>Send invoice</DropdownMenuItem> : null}
          {canPay ? <DropdownMenuItem onClick={() => handlers.onPayment(row)}>Record payment</DropdownMenuItem> : null}
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
          <DropdownMenuLabel>Move to</DropdownMenuLabel>
          {[...boardColumnsFor(caps.layout).filter((column) => column.key === "monthly"), ...boardColumnsFor(caps.layout).filter((column) => column.key !== "monthly")].filter((column) => column.key !== boardColumnFor(row, caps.layout)).map((column) => {
            const blocked = boardColumnBlockReason(row, column.key, caps, caps.layout);
            return <DropdownMenuItem key={column.key} disabled={Boolean(blocked)} title={blocked ?? column.description}
              className={cn("min-h-11 hover:font-bold focus:font-bold", compactMenu && "md:min-h-9 md:py-0.5")} onClick={() => handlers.onMove(row, column.key)}>
              <span className="size-2 shrink-0 rounded-full" style={{ background: column.color }} aria-hidden />{column.label}
            </DropdownMenuItem>;
          })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Four ticks: 1-14 days, 15-30, 31-45, 46+. Only the last two turn red, so red keeps its meaning. */
export function AgingMeter({ days }: { days: number }) {
  const level = days > 45 ? 4 : days > 30 ? 3 : days > 14 ? 2 : 1;
  return <span aria-hidden className="flex shrink-0 gap-0.5">
    {[0, 1, 2, 3].map((index) => <span key={index}
      className={cn("h-1 w-3 rounded-full", index < level ? (level >= 3 ? "bg-destructive" : "bg-foreground/55") : "bg-[var(--color-border-subtle)]")} />)}
  </span>;
}

export function BoardCardContent({ row, today }: { row: ReceivableListRow; today: string }) {
  const amount = boardAmount(row);
  const overdue = isBoardOpen(row) && row.outstanding > 0 ? boardOverdueDays(row.dueDate, today) : 0;
  const dueLabel = row.dueDate ? dateLabelFor(row.dueDate) : null;
  return <>
    <div className="flex items-center gap-2 pe-6">
      <PartyAvatar name={row.partyName} phone={row.contactPhone} className="size-[30px]" />
      <p className="line-clamp-2 min-w-0 flex-1 break-words text-[13.3px] font-semibold leading-snug text-foreground">{row.partyName}</p>
    </div>
    <p className="mt-1 truncate font-mono text-xs font-medium leading-4 tracking-tight tabular-nums text-foreground/80">{boardCardHeadline(row)}</p>
    <div className="mt-2.5 flex flex-wrap items-end justify-between gap-x-2 gap-y-1.5">
      <div className="min-w-0">
        <p className="text-[9.5px] text-muted-foreground">{amount.label}</p>
        {amount.label === "Paid" && (row.discountGiven ?? 0) > 0 ? (
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <p className="whitespace-nowrap text-[13px] font-medium tabular-nums text-muted-foreground line-through decoration-muted-foreground/70">{pkr(amount.value)}</p>
            <p className="whitespace-nowrap text-[17px] font-semibold leading-tight tracking-tight tabular-nums text-emerald-700 dark:text-emerald-300">{pkr(row.discountGiven ?? 0)}</p>
            <span className="whitespace-nowrap text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">discount</span>
          </div>
        ) : (
          <p className={cn("break-words text-[17px] font-semibold leading-tight tracking-tight tabular-nums", isBankCredit(row) ? "text-emerald-800 dark:text-emerald-300" : isBankDebit(row) ? "text-rose-800 dark:text-rose-300" : "text-foreground")}>{pkr(amount.value)}</p>
        )}
      </div>
      {dueLabel && isBoardOpen(row) ? (overdue
        ? <p title={`Due ${dueLabel}`} className="flex max-w-full items-center gap-1.5 pb-0.5">
          <AgingMeter days={overdue} />
          <span className={cn("whitespace-nowrap text-[10.5px] tabular-nums", overdue > 30 ? "font-semibold text-destructive" : "font-medium text-muted-foreground")}>{overdue}d overdue</span>
        </p>
        : <p title={`Due ${dueLabel}`} className="max-w-full rounded-lg bg-[var(--color-field)] px-2 py-1 text-[9.5px] font-medium text-muted-foreground">
          {row.dueDate === today ? "Due today" : `Due ${dueLabel}`}
        </p>) : null}
    </div>
  </>;
}

const SENT_PAYMENT_TAG: Record<InvoicesSentPaymentState, { label: string; className: string }> = {
  paid: {
    label: "Paid",
    className: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  partial: {
    label: "Partially paid",
    className: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
  },
  unpaid: {
    label: "Unpaid",
    className: "bg-[var(--color-field)] text-muted-foreground",
  },
};

export function InvoicesSentCardContent({ row }: { row: ReceivableListRow }) {
  const paymentState = invoicesSentPaymentState(row);
  const tag = SENT_PAYMENT_TAG[paymentState];
  const invoiceNo = invoicesSentInvoiceNo(row);
  const dateIso = invoicesSentDateIso(row);
  const dateLabel = dateIso ? dateLabelFor(dateIso) : null;
  const fullAmount = Number(row.amountTotal) || 0;
  return <>
    <div className="flex items-start gap-2.5">
      <PartyAvatar name={row.partyName} phone={row.contactPhone} className="size-8" />
      <p className="line-clamp-2 min-w-0 flex-1 break-words pt-1 text-sm font-semibold leading-snug text-foreground">{row.partyName}</p>
      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", tag.className)}>{tag.label}</span>
    </div>
    <p className="mt-1.5 truncate font-mono text-xs font-medium leading-4 tracking-tight tabular-nums text-foreground/80">{invoiceNo}</p>
    <div className="mt-3 flex flex-wrap items-end justify-between gap-x-2 gap-y-1.5">
      <div className="min-w-0">
        <p className="text-[10px] text-muted-foreground">Total</p>
        <p className="break-words text-base font-semibold leading-snug tabular-nums text-foreground">{pkr(fullAmount)}</p>
        {paymentState === "partial" ? (
          <p className="mt-0.5 text-[10px] tabular-nums text-muted-foreground">Outstanding {pkr(row.outstanding)}</p>
        ) : null}
      </div>
      {dateLabel ? <p className="max-w-full rounded-lg bg-[var(--color-field)] px-2 py-1 text-[10px] font-medium text-muted-foreground">{dateLabel}</p> : null}
    </div>
  </>;
}

export const InvoicesSentBoardCard = memo(function InvoicesSentBoardCard({ row, caps, handlers, busy }: {
  row: ReceivableListRow; caps: BoardActionCaps; handlers: BoardActionHandlers; busy: boolean;
}) {
  const paymentState = invoicesSentPaymentState(row);
  const invoiceNo = invoicesSentInvoiceNo(row);
  return <article aria-label={`${row.partyName}, ${invoiceNo}`} data-sent-state={paymentState}
    className={cn(
      "collections-board-card relative shrink-0 rounded-2xl border",
      paymentState === "paid"
        ? "border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/15"
        : "border-[var(--color-border-subtle)] bg-[color-mix(in_oklab,var(--color-field)_55%,var(--card))]",
    )}>
    <button type="button" disabled={busy} onClick={() => handlers.onView(row)}
      className="block w-full cursor-pointer rounded-2xl px-3 pt-2.5 pb-0.5 text-left outline-none transition-colors hover:bg-muted/25 focus-visible:ring-2 focus-visible:ring-ring">
      <InvoicesSentCardContent row={row} />
    </button>
    <div className="px-2.5 pb-2 pt-1"><BoardRecordActions row={row} caps={caps} handlers={handlers} disabled={busy} compactMenu tinted /></div>
  </article>;
});

/** Centered loader on a card whose move is still being confirmed or is waiting for the user's details. */
function BoardCardPending({ phase, label }: { phase: BoardMovePhase; label: string }) {
  return <div role="status" aria-live="polite" className="collections-board-card-pending absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-2xl px-4 text-center">
    <span className="flex max-w-full items-center gap-2 text-[12px] font-semibold text-foreground">
      {phase === "saving"
        ? <Loader2 className="size-3.5 shrink-0 animate-spin text-[var(--color-forest)]" aria-hidden />
        : <span className="collections-board-card-await-dot size-2 shrink-0 rounded-full bg-[var(--color-forest)]" aria-hidden />}
      <span className="truncate">{label}</span>
    </span>
    <CollectionsBone className="h-1.5 w-24 rounded-full" />
  </div>;
}

export const DraggableBoardCard = memo(function DraggableBoardCard({ row, today, caps, handlers, busy, movePhase, moveLabel }: {
  row: ReceivableListRow; today: string; caps: BoardActionCaps; handlers: BoardActionHandlers; busy: boolean;
  /** Set while this card's move is saving or waiting for a dialog. The card is locked, every other card stays live. */
  movePhase?: BoardMovePhase; moveLabel?: string;
}) {
  const moving = Boolean(movePhase);
  const locked = busy || moving;
  const { setNodeRef, setActivatorNodeRef, listeners, isDragging } = useDraggable({ id: row.id, disabled: locked });
  return <article ref={setNodeRef} data-board-card-id={row.id} data-move-state={movePhase} aria-busy={moving || undefined} aria-label={`${row.partyName}, ${row.referenceNo}`} data-pay={recurringPayState(row)}
    className={cn("collections-board-card relative shrink-0 rounded-2xl border border-[var(--color-border-subtle)] bg-[color-mix(in_oklab,var(--color-field)_55%,var(--card))]", isDragging && "collections-board-card--placeholder")}
    inert={isDragging || undefined}>
    <button type="button" disabled={locked} onClick={() => handlers.onView(row)}
      className="block w-full cursor-pointer rounded-2xl px-3 pt-2.5 pb-0.5 text-left outline-none transition-colors hover:bg-muted/25 focus-visible:ring-2 focus-visible:ring-ring">
      <BoardCardContent row={row} today={today} />
    </button>
    <span ref={setActivatorNodeRef} {...listeners} aria-hidden="true"
      className="collections-board-card-handle absolute top-1.5 right-0.5 hidden h-10 w-8 items-center justify-center text-muted-foreground/60 md:inline-flex">
      <GripVertical className="size-4" />
    </span>
    <div className="px-2.5 pb-2 pt-1"><BoardRecordActions row={row} caps={caps} handlers={handlers} disabled={locked} compactMenu tinted /></div>
    {movePhase ? <BoardCardPending phase={movePhase} label={moveLabel ?? (movePhase === "saving" ? "Moving…" : "Waiting for details…")} /> : null}
  </article>;
});

/**
 * Non-interactive DragOverlay twin of DraggableBoardCard with identical padding, grip handle, and action row
 * so returning a card to its original slot has zero height jump or pop on handoff.
 */
export function BoardCardOverlay({ row, today, caps }: { row: ReceivableListRow; today: string; caps: BoardActionCaps }) {
  const primary = primaryBoardAction(row, caps);
  return <div className="collections-board-card collections-board-card--grabbed pointer-events-none relative w-full rounded-2xl border" data-pay={recurringPayState(row)} aria-hidden="true">
    <div className="block w-full rounded-2xl px-3 pt-2.5 pb-0.5 text-left">
      <BoardCardContent row={row} today={today} />
    </div>
    <span className="absolute top-1.5 right-0.5 hidden h-10 w-8 items-center justify-center text-muted-foreground/60 md:inline-flex">
      <GripVertical className="size-4" />
    </span>
    <div className="px-2.5 pb-2 pt-1">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex min-h-11 min-w-0 flex-1 items-center justify-between gap-1.5 rounded-xl bg-[color-mix(in_oklab,var(--color-forest)_10%,var(--card))] px-3 text-xs font-semibold text-[var(--color-chart-sales)] md:min-h-9">
          <span className="truncate">{primary.label}</span>
          <ArrowRight className="size-3.5 shrink-0" />
        </div>
        <div className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-foreground md:min-h-9 md:min-w-9">
          <MoreHorizontal className="size-4" />
        </div>
      </div>
    </div>
  </div>;
}
