"use client";

import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import dynamic from "next/dynamic";
import { DndContext, DragOverlay, MeasuringStrategy, PointerSensor, useDroppable, useSensor, useSensors, type CollisionDetection, type DropAnimation } from "@dnd-kit/core";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { ArrowLeft, ArrowRight, ArrowUpFromLine, ChevronsLeft, ChevronsRight, Columns3, Loader2, Lock, Search, Send, SlidersHorizontal, X } from "lucide-react";
import { toast } from "sonner";
import { setReceivableBoardStage } from "@/actions/collection-board-layout";
import { loadOlderPaidBoardRows, refreshBoardRows } from "@/actions/collection-board-data";
import { getReceivableDetail, setReceivableBoardCadence, settlementAdjustmentsAvailable, transitionReceivable, type ReceivableListRow, type TransitionInput } from "@/actions/collections";
import { BoardCardOverlay, DraggableBoardCard, InvoicesSentBoardCard, type BoardActionCaps, type BoardActionHandlers, type BoardMovePhase } from "./collections-board-card";
import { useBoardCardFlight } from "./use-board-card-flight";
import { ConfirmPaymentDialog } from "./confirm-payment-dialog";
import { GenerateInvoiceDialog } from "./generate-invoice-dialog";
import { SendInvoiceDialog } from "./send-invoice-dialog";
import { BoardColumnsEditor } from "./board-columns-editor";
import { CollectionsBoardDetail } from "./collections-board-detail";
import { warmDialogsForColumn } from "./board-dialog-prefetch";
import { useColumnReflow } from "./use-column-reflow";
import { ReceivableMissingDetailsDialog, missingDetailsTargetFor, type MissingDetailsTarget } from "./receivable-missing-details-dialog";
import { ERP_FOREST_ACTION_BTN } from "./receivable-row-actions";
import type { SendInvoiceTarget } from "./send-invoice-dialog";
import { idleBoardDrag, reduceBoardDrag } from "./collections-board-drag";
import { boardRevealTargetLeft, boardWheelScrollDelta, createBoardScrollMotion, horizontalScrollbarHit } from "./collections-board-scroll";
import { BANK_PAID_STAGE, BOARD_BATCH_SIZE, BOARD_RECURRING_COLUMN, DEFAULT_BOARD_FILTERS, activeCustomColumn, applyOptimisticMove, applyRowPatch, predictMoveNeeds, reconcileRows, type ReceivableMovePatch, boardAmount, boardColumnBlockReason, boardColumnConfig, boardColumnFor, boardColumnsFor, boardPaidCutoffMs, buildBoardView, bankColumnKind, invoicesSentTotals, isBankSourced, isBoardColumn, isInvoicesSentColumn, isOlderPaidRow, visibleBoardRows, BOARD_AMOUNT_STATE_OPTIONS, type BoardColumnKey, type BoardFilters } from "@/lib/collections/board";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { isCustomColumnKey, type BoardLayout } from "@/lib/collections/board-layout";
import type { ReceivableStatus } from "@/types/database";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Dialogs and drawers load when first needed, so the board itself parses less script on every visit.
const BoardExportDialog = dynamic(() => import("./board-export-dialog").then((m) => m.BoardExportDialog), { ssr: false });
const BoardInvoicePreview = dynamic(() => import("./collections-board-detail").then((m) => m.BoardInvoicePreview), { ssr: false });

/** True from the first time `flag` is true onward, so a lazily loaded dialog mounts once and then keeps its close animation. */
function useMountedOnce(flag: boolean) {
  const [mounted, setMounted] = useState(flag);
  if (flag && !mounted) setMounted(true);
  return mounted || flag;
}

const EMPTY_MOVES: ReadonlyMap<string, PendingMove> = new Map();
const EMPTY_ROWS: ReceivableListRow[] = [];

function sameRows(a: readonly ReceivableListRow[], b: readonly ReceivableListRow[]) {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return false;
  return true;
}

function sameMoves(a: ReadonlyMap<string, PendingMove>, b: ReadonlyMap<string, PendingMove>) {
  if (a.size !== b.size) return false;
  for (const [id, move] of a) if (b.get(id) !== move) return false;
  return true;
}

/** Server rows win. Older paid rows the user loaded on demand stay, since a refresh only returns the recent window. */
function mergeServerRows(previous: readonly ReceivableListRow[], next: readonly ReceivableListRow[], keepOlderPaid: boolean): ReceivableListRow[] {
  if (!keepOlderPaid) return reconcileRows(previous, next);
  const cutoff = boardPaidCutoffMs();
  const seen = new Set(next.map((row) => row.id));
  const kept = previous.filter((row) => !seen.has(row.id) && isOlderPaidRow(row, cutoff));
  return reconcileRows(previous, kept.length ? [...next, ...kept] : next);
}

/** How far past a collapsed column's edges a held card still counts as being on it (the strip itself is 56px). */
const RAIL_REACH = 35;
/** Columns that just folded back. Their reach is ignored until the pointer has left it, so a card parked beside one cannot flip it open and shut. */
const railReachPaused = new Set<string>();

/**
 * Which column is under the pointer, read from the live layout. Columns open and close while a card is held,
 * so cached rectangles go stale and a card could land in a neighbour. A column the card cannot land in
 * (its own) still claims its area, so it is never handed to a rail by mistake, with one exception: a collapsed
 * column reaches RAIL_REACH px past its edges and wins over the card's own column and the gaps, but never over
 * another column the card could land in.
 */
const boardCollision: CollisionDetection = ({ droppableContainers, pointerCoordinates }) => {
  if (!pointerCoordinates) return [];
  const { x, y } = pointerCoordinates;
  const enabled = new Set(droppableContainers.map((container) => String(container.id)));
  let exact: string | null = null;
  let reach: { id: string; gap: number } | null = null;
  for (const node of document.querySelectorAll<HTMLElement>("[data-board-status]")) {
    const id = node.dataset.boardStatus ?? "";
    const rect = node.getBoundingClientRect();
    if (y < rect.top || y > rect.bottom) continue;
    if (x >= rect.left && x <= rect.right) { exact = id; railReachPaused.delete(id); continue; }
    if (!node.hasAttribute("data-collapsed") || !enabled.has(id)) continue;
    const gap = x < rect.left ? rect.left - x : x - rect.right;
    if (gap > RAIL_REACH) { railReachPaused.delete(id); continue; }
    if (!railReachPaused.has(id) && (!reach || gap < reach.gap)) reach = { id, gap };
  }
  if (exact && enabled.has(exact)) return [{ id: exact }];
  return reach ? [{ id: reach.id }] : [];
};
function formatBound(value: string) {
  const [whole, fraction] = value.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction !== undefined ? `.${fraction}` : "");
}
const CONTROL = "min-h-11 rounded-xl bg-card text-xs md:min-h-10";

/** A card whose move is not final yet. `awaiting` means a dialog is collecting details; `saving` means the server is confirming. */
type PendingMove = { from: BoardColumnKey; to: BoardColumnKey; phase: BoardMovePhase; paid?: number; label?: string; inPlace?: boolean };
/** Critically damped zero-overshoot spring matching `.collections-board-column` for unified board motion. */
const BOARD_SPRING_LINEAR =
  "linear(0, 0.062 5%, 0.191 10%, 0.337 15%, 0.475 20%, 0.594 25%, 0.692 30%, 0.77 35%, 0.829 40%, 0.875 45%, 0.909 50%, 0.935 55%, 0.953 60%, 0.967 65%, 0.977 70%, 0.985 75%, 0.99 80%, 0.994 85%, 0.997 90%, 0.999 95%, 1)";
const BOARD_SPRING_FALLBACK = "cubic-bezier(0.22, 1, 0.36, 1)";
const DROP_RETURN_MS = 340;

function resolveDropEasing() {
  if (typeof window !== "undefined" && typeof window.CSS?.supports === "function" && window.CSS.supports("animation-timing-function", "linear(0, 1)")) {
    return BOARD_SPRING_LINEAR;
  }
  return BOARD_SPRING_FALLBACK;
}

/**
 * Smooth return-to-slot drop animation when a card is released back into its original column or cancelled:
 * keeps the home slot recessed (preventing double-card ghosting), morphs the lifted card's tilt, tint,
 * border, and shadow back into its exact resting surface during the flight, and swaps cleanly on landing
 * with zero blink.
 */
function createCardDropAnimation(): DropAnimation {
  return {
    duration: DROP_RETURN_MS,
    easing: resolveDropEasing(),
    sideEffects: ({ active, dragOverlay }) => {
      const slot = active.node;
      slot.classList.add("collections-board-card--returning");
      const inner = dragOverlay.node.firstElementChild;
      if (inner instanceof HTMLElement) {
        // Ensure the browser has committed the grabbed state before morphing to resting surface.
        void inner.offsetWidth;
        inner.classList.add("collections-board-card--settling");
      }
      return () => {
        // Suppress resting opacity/border transition on the exact handoff frame so overlay -> card is zero-blink.
        slot.dataset.justLanded = "true";
        slot.classList.remove("collections-board-card--returning");
        void slot.offsetWidth;
        requestAnimationFrame(() => {
          delete slot.dataset.justLanded;
        });
      };
    },
  };
}
/** The board catches up with the server once, this long after the last move settles. */
const QUIET_REFRESH_MS = 4000;

const COLLAPSED_KEY = "jadeedx-collections-board-collapsed";
/** Side tracks start as slim rails so the main pipeline gets the width. */
const DEFAULT_COLLAPSED = ["disputed", "monthly"];

/** What a column's headline figure adds up to. Shared by the column header and the share bar. */
function columnAmount(column: BoardColumnKey, rows: ReceivableListRow[], invoicesSent: boolean, partialCollected: number) {
  if (invoicesSent) return invoicesSentTotals(rows).total;
  if (column === "monthly" || column === BOARD_RECURRING_COLUMN) return rows.reduce((sum, row) => sum + row.outstanding, 0);
  const paidOwn = rows.reduce((sum, row) => sum + boardAmount(row).value, 0);
  return column === "paid" ? paidOwn + partialCollected : paidOwn;
}

/** Resolves a card's pending move into the primitives the memoized card compares, so unrelated moves do not re-render it. */
function BoardColumnCard({ row, today, caps, handlers, move }: { row: ReceivableListRow; today: string; caps: BoardActionCaps; handlers: BoardActionHandlers; move: PendingMove | undefined }) {
  const label = move ? (move.label ?? (move.phase === "saving" ? `Moving to ${boardColumnConfig(move.to, caps.layout).label}…` : "Waiting for details…")) : undefined;
  return <DraggableBoardCard row={row} today={today} caps={caps} handlers={handlers} busy={false} movePhase={move?.phase} moveLabel={label} />;
}

const BoardColumn = memo(function BoardColumn({ column, index, share, collapsed: collapsedByUser, forceOpen, onToggle, onReveal, filterKey, rows, totalCount, today, caps, handlers, pendingMoves, blockedReason, isOver, onClear, partialCollected, hiddenPaid, loadingOlder, onLoadOlder }: {
  column: BoardColumnKey; index: number; share: number | null; collapsed: boolean;
  /** An empty column opens while a card is dragged over it. */
  forceOpen: boolean; onToggle: (key: BoardColumnKey) => void; onReveal: (key: BoardColumnKey) => void; filterKey: string; rows: ReceivableListRow[]; totalCount: number; today: string; caps: BoardActionCaps; handlers: BoardActionHandlers;
  /** Only this column's pending moves, so a move elsewhere does not re-render it. */
  pendingMoves: ReadonlyMap<string, PendingMove>;
  /** Why the card being dragged cannot land here, or null. Computed once per drag by the board. */
  blockedReason: string | null; isOver: boolean; onClear: () => void; partialCollected: number;
  /** Paid column only: older paid receivables that were left out of the first load. */
  hiddenPaid: number; loadingOlder: boolean; onLoadOlder: () => void;
}) {
  const [limit, setLimit] = useState(BOARD_BATCH_SIZE);
  const bodyRef = useRef<HTMLDivElement>(null);
  // The count badge pops when a card arrives or leaves, so a move registers on both columns it touches.
  const [countPop, setCountPop] = useState(0);
  const lastCount = useRef(rows.length);
  useEffect(() => {
    if (lastCount.current !== rows.length) { lastCount.current = rows.length; setCountPop((value) => value + 1); }
  }, [rows.length]);
  const prevFilterKey = useRef(filterKey);
  useEffect(() => {
    if (prevFilterKey.current !== filterKey) {
      prevFilterKey.current = filterKey;
      setLimit(BOARD_BATCH_SIZE);
    }
  }, [filterKey]);
  const cfg = boardColumnConfig(column, caps.layout);
  const invoicesSent = isInvoicesSentColumn(cfg);
  // A column with nothing in it folds into a rail on its own. It opens while a card hovers over it, and stays open if the card lands.
  const empty = totalCount === 0 && pendingMoves.size === 0 && !(column === "paid" && hiddenPaid > 0);
  // Auto-collapse is for a fresh page load only: once someone opens an empty column it stays open until they close it or reload.
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const collapsed = !forceOpen && (empty ? !pinnedOpen : collapsedByUser);
  const blocked = invoicesSent
    ? "Invoices Sent fills in automatically once an invoice is sent."
    : blockedReason;
  const { setNodeRef } = useDroppable({ id: column, disabled: invoicesSent || Boolean(blocked) });
  const dropTarget = isOver && !blocked;
  // Slides cards into place when this column's cards change. It reads layout, so it runs only when they can have moved.
  useColumnReflow(bodyRef, filterKey, [rows, limit, dropTarget, collapsed]);
  // The Bank statements column totals money collected from statement credits, not what is outstanding.
  const sentTotals = invoicesSent ? invoicesSentTotals(rows) : null;
  const bankKind = bankColumnKind(cfg.label);
  const amountLabel = invoicesSent ? "Total" : column === "paid" ? "Paid" : bankKind === "credit" ? "Collected" : bankKind === "debit" ? "Paid out" : "Outstanding";
  const paidOwn = rows.reduce((sum, row) => sum + boardAmount(row).value, 0);
  const amountValue = columnAmount(column, rows, invoicesSent, partialCollected);
  const paidTitle = column === "paid" && partialCollected > 0 ? `Paid ${pkr(paidOwn)} (paid invoices) + ${pkr(partialCollected)} (partial payments) = ${pkr(paidOwn + partialCollected)}` : undefined;
  const countLabel = rows.length === totalCount ? String(rows.length) : `${rows.length} / ${totalCount}`;
  const stepNo = String(index + 1).padStart(2, "0");
  return <section ref={setNodeRef} data-board-status={column} aria-label={`${cfg.label}, ${rows.length} records`}
    className={cn("collections-board-column relative flex min-h-0 shrink-0 snap-start flex-col self-stretch overflow-clip rounded-3xl border border-[var(--color-border-subtle)] bg-card",
      collapsed ? "w-14" : "w-[min(calc(100%-2.5rem),22rem)] md:w-[274px]", dropTarget && "collections-board-column--drop")}
    style={{ "--col-accent": cfg.color } as CSSProperties}
    data-drop-target={dropTarget} data-collapsed={collapsed || undefined}>
    {/* Both views stay mounted at fixed widths so text never re-wraps while the shell glides between rail and column. */}
    <button type="button" inert={!collapsed || undefined} onClick={() => { if (empty) { setPinnedOpen(true); onReveal(column); } else { onToggle(column); } }} aria-expanded={false}
      title={empty ? "Empty. Click to open it, or drag a card here." : undefined}
      aria-label={empty ? `${cfg.label}, empty. Open it` : `Expand ${cfg.label}, ${rows.length} records`}
      className="collections-board-rail group/rail absolute inset-y-0 left-0 z-10 flex w-14 cursor-pointer flex-col items-center gap-3.5 px-0 py-4 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
      <span className="rounded-full bg-[var(--color-field)] px-2 py-0.5 text-xs font-semibold tabular-nums">{rows.length}</span>
      <span className="text-sm font-semibold [writing-mode:vertical-rl]">{cfg.label}</span>
      <span className="mt-auto text-xs tabular-nums text-muted-foreground [writing-mode:vertical-rl]">{pkr(amountValue)}</span>
      <ChevronsRight className="size-4 text-muted-foreground transition-transform duration-150 ease-out group-hover/rail:translate-x-0.5" aria-hidden />
    </button>
    <div inert={collapsed || undefined} aria-hidden={collapsed || undefined}
      className={cn("relative z-10 flex min-h-0 w-[calc(min(calc(100vw-4.5rem),22rem)-2px)] flex-1 shrink-0 flex-col md:w-[272px]", collapsed && "pointer-events-none")}>
    <header className="collections-board-pane-header relative z-10 shrink-0 px-3.5 pt-2.5 pb-2">
      <div className="flex items-center gap-1.5">
        <span className="text-[10.5px] font-medium tabular-nums text-muted-foreground" aria-hidden>{stepNo}</span>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight text-foreground" title={cfg.description}>{cfg.label}</h2>
        <span key={countPop} className={cn("rounded-full bg-[var(--color-field)] px-1.5 py-px text-[11px] font-semibold tabular-nums text-foreground", countPop > 0 && "collections-board-count-pop")}
          aria-label={`${rows.length} matching of ${totalCount} records`}>{countLabel}</span>
        <button type="button" onClick={() => (empty ? setPinnedOpen(false) : onToggle(column))} aria-expanded aria-label={`Collapse ${cfg.label}`}
          className="group/collapse -me-1 grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground outline-none transition-[background-color,color,transform] duration-150 ease-out hover:bg-[var(--color-field)] hover:text-foreground active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-ring max-md:size-11"><ChevronsLeft className="size-3.5 transition-transform duration-150 ease-out group-hover/collapse:-translate-x-0.5" aria-hidden /></button>
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="shrink-0 text-[10.5px] text-muted-foreground">{amountLabel}</span>
        {paidTitle ? <span tabIndex={0} className="group/paid relative min-w-0 cursor-help rounded-sm text-right text-[15px] font-semibold leading-tight tracking-tight tabular-nums break-words text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {pkr(amountValue)}
          <span role="tooltip" className="pointer-events-none invisible absolute right-0 top-full z-20 mt-1.5 w-max max-w-[16rem] rounded-lg border border-[var(--color-border-subtle)] bg-card px-2.5 py-2 text-left text-[11px] font-normal leading-snug tracking-normal text-muted-foreground opacity-0 shadow-md transition-opacity group-hover/paid:visible group-hover/paid:opacity-100 group-focus-visible/paid:visible group-focus-visible/paid:opacity-100">
            <span className="flex justify-between gap-3"><span>Paid invoices</span><span className="tabular-nums text-foreground">{pkr(paidOwn)}</span></span>
            <span className="flex justify-between gap-3"><span>Partial payments</span><span className="tabular-nums text-foreground">{pkr(partialCollected)}</span></span>
            <span className="mt-1 flex justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-1 font-medium"><span>Total</span><span className="tabular-nums text-foreground">{pkr(paidOwn + partialCollected)}</span></span>
          </span>
        </span> : <span className={cn("min-w-0 text-right text-[15px] font-semibold leading-tight tracking-tight tabular-nums break-words", bankKind === "credit" ? "text-emerald-800 dark:text-emerald-300" : bankKind === "debit" ? "text-rose-800 dark:text-rose-300" : "text-foreground")}>{pkr(amountValue)}</span>}
      </div>
      {sentTotals ? (
        <p className="mt-0.5 flex flex-wrap justify-between gap-x-2 text-[9.5px] text-muted-foreground">
          <span>Outstanding</span>
          <span className="min-w-0 font-medium tabular-nums break-words">{pkr(sentTotals.outstanding)}</span>
        </p>
      ) : null}
      {share != null ? <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-[var(--color-border-subtle)]" aria-hidden>
        <div className="h-full rounded-full bg-foreground" style={{ width: `${Math.max(2, Math.round(share * 100))}%` }} />
      </div> : null}
    </header>
    <div ref={bodyRef} data-board-column-body className="collections-board-pane-body scrollbar-hide relative z-0 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-y-contain px-2.5 pt-1 pb-8 [mask-image:linear-gradient(#000_calc(100%-28px),transparent)]">
      {dropTarget ? <div className="collections-board-drop-hint shrink-0 rounded-2xl border border-dashed border-[var(--color-forest)] bg-card/70 px-3 py-7 text-center text-[13px] font-semibold text-[var(--color-forest)] dark:text-foreground">Release to move to {cfg.label}</div> : null}
      {rows.length ? <>
        {visibleBoardRows(rows, limit).map((row) =>
          invoicesSent
            ? <InvoicesSentBoardCard key={row.id} row={row} caps={caps} handlers={handlers} busy={false} />
            : <BoardColumnCard key={row.id} row={row} today={today} caps={caps} handlers={handlers} move={pendingMoves.get(row.id)} />,
        )}
        {rows.length > limit ? <div className="shrink-0 px-2 pt-1 text-center">
          <p className="text-[11px] tabular-nums text-muted-foreground">Showing {limit} of {rows.length}</p>
          <Button type="button" variant="ghost" className="mt-1 min-h-11 w-full text-xs" onClick={() => setLimit((value) => value + BOARD_BATCH_SIZE)}>Load {Math.min(BOARD_BATCH_SIZE, rows.length - limit)} more</Button>
        </div> : null}
      </> : dropTarget ? null : <div className="flex min-h-36 flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-border px-3 text-center text-xs text-muted-foreground">
        <p>{invoicesSent ? (totalCount ? "No matching invoices" : "No invoices sent") : totalCount ? "No matching receivables" : "No receivables"}</p>
        {totalCount > 0 ? <Button type="button" variant="ghost" size="sm" className="mt-2 min-h-11 text-xs" onClick={onClear}>Clear filters</Button> : null}
      </div>}
      {hiddenPaid > 0 ? <div className="shrink-0 rounded-2xl border border-dashed border-border px-3 py-2 text-center">
        <p className="text-[11px] tabular-nums text-muted-foreground">{hiddenPaid} older paid not loaded</p>
        <Button type="button" variant="ghost" size="sm" className="mt-1 min-h-11 w-full text-xs" disabled={loadingOlder} onClick={onLoadOlder}>{loadingOlder ? "Loading…" : "Load older paid"}</Button>
      </div> : null}
    </div>
    </div>
  </section>;
});

type BoardToolbarProps = {
  filters: BoardFilters; activeFilters: boolean; dateInvalid: boolean; amountInvalid: boolean; saving: boolean; canEditColumns: boolean;
  canScrollLeft: boolean; canScrollRight: boolean;
  hiddenPaid: number; loadingOlder: boolean; shown: number; total: number; summary: { outstanding: number; overdue: number; dueToday: number };
  onFilter: <K extends keyof BoardFilters>(key: K, value: BoardFilters[K]) => void;
  onAmount: (key: "minAmount" | "maxAmount", value: string) => void;
  onClear: () => void; onExport: () => void; onEditColumns: () => void; onLoadOlder: () => void; onScrollBy: (direction: -1 | 1) => void;
};

/** A small label that shows what its filter does on hover. */
function BoardHint({ label, hint }: { label: string; hint: string }) {
  return <TooltipProvider delay={150}>
    <Tooltip>
      <TooltipTrigger render={<span tabIndex={0} className="w-fit cursor-help rounded-sm underline decoration-dotted decoration-muted-foreground/60 underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring" />}>
        {label}
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-56 text-center leading-snug">{hint}</TooltipContent>
    </Tooltip>
  </TooltipProvider>;
}

/**
 * Search, filters, export and column editing. It renders twice, in the app header on desktop and in the page on
 * phones (the other copy is hidden by CSS), so each copy keeps its own popover state.
 */
function BoardToolbar({ placement, filters, activeFilters, dateInvalid, amountInvalid, saving, canEditColumns, canScrollLeft, canScrollRight, hiddenPaid, loadingOlder, shown, total, summary, onFilter, onAmount, onClear, onExport, onEditColumns, onLoadOlder, onScrollBy }: BoardToolbarProps & { placement: "header" | "mobile" }) {
  const [open, setOpen] = useState(false);
  const header = placement === "header";
  return <div className={header ? "flex min-w-0 items-center gap-2" : "flex min-w-0 shrink-0 items-center gap-2 md:hidden"}
    {...(header ? { "data-board-toolbar": "" } : { "data-board-toolbar-mobile": "" })}>
    <div className="relative min-w-0 flex-1 md:w-64 md:flex-none">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input type="search" dir="ltr" aria-label="Search collections by party, invoice, reference, phone or email" placeholder="Search collections…"
        className={cn(CONTROL, "w-full ps-9")} value={filters.query} onChange={(event) => onFilter("query", event.target.value)} />
    </div>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="outline" className={cn(CONTROL, "relative min-w-11 shrink-0 gap-1.5 px-3")} aria-label="Filters and board summary" />}>
        <SlidersHorizontal className="size-4" aria-hidden /><span className="hidden sm:inline">Filters</span>
        {activeFilters || filters.sort !== "priority" ? <span className="absolute top-1 right-1 size-1.5 rounded-full bg-[var(--color-chart-sales)]" /> : null}
      </PopoverTrigger>
      <PopoverContent align="start" className="scrollbar-hide max-h-[min(80dvh,var(--available-height))] w-80 max-w-[calc(100vw-2rem)] gap-4 overflow-y-auto rounded-2xl p-4" dir="ltr" lang="en">
        <div className="flex items-center justify-between gap-2"><PopoverTitle>Filters & summary</PopoverTitle>
          <Button type="button" variant="ghost" size="sm" className="min-h-11 text-xs" onClick={onClear}>Reset</Button></div>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">Due date
          <ErpDropdown value={filters.due} onChange={(value) => onFilter("due", value as BoardFilters["due"])} aria-label="Filter by due date"
            options={[{ value: "all", label: "Any due date" }, { value: "overdue", label: "Overdue" }, { value: "today", label: "Due today" }, { value: "week", label: "Next 7 days" }]} className={CONTROL} popupClassName="[&_[role=option]]:min-h-11" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0 text-xs text-muted-foreground">Invoice from
            <Input type="date" value={filters.dateFrom ?? ""} max={filters.dateTo || undefined}
              onChange={(event) => onFilter("dateFrom", event.target.value)} className="mt-1 min-h-11 tabular-nums" />
          </label>
          <label className="min-w-0 text-xs text-muted-foreground">Invoice to
            <Input type="date" value={filters.dateTo ?? ""} min={filters.dateFrom || undefined}
              onChange={(event) => onFilter("dateTo", event.target.value)} className="mt-1 min-h-11 tabular-nums" />
          </label>
        </div>
        {dateInvalid ? <p role="alert" className="text-xs text-destructive">End date must be on or after the start date.</p> : null}
        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
          <BoardHint label="Sort" hint="Oldest overdue first: earliest due date first. Highest balance: largest amount first. Newest first: most recently created first." />
          <ErpDropdown value={filters.sort} onChange={(value) => onFilter("sort", value as BoardFilters["sort"])} aria-label="Sort collections"
            options={[{ value: "priority", label: "Oldest overdue first" }, { value: "amount", label: "Highest balance" }, { value: "newest", label: "Newest first" }]} className={CONTROL} popupClassName="[&_[role=option]]:min-h-11" />
        </div>
        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
          <BoardHint label="Amount status" hint="Narrow the board to records with a specific amount state. Hover each option for what it shows." />
          <TooltipProvider delay={150}>
            <div role="group" aria-label="Filter by amount status" className="grid grid-cols-2 gap-1.5">
              {BOARD_AMOUNT_STATE_OPTIONS.map((option) => {
                const active = filters.amountState === option.value;
                return <Tooltip key={option.value}>
                  <TooltipTrigger render={<Button type="button" variant={active ? "default" : "outline"} aria-pressed={active} className="min-h-11 px-2 text-xs" onClick={() => onFilter("amountState", option.value)} />}>
                    {option.label}
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-56 text-center leading-snug">{option.hint}</TooltipContent>
                </Tooltip>;
              })}
            </div>
          </TooltipProvider>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0 text-xs text-muted-foreground">Min amount (PKR)<Input inputMode="decimal" value={formatBound(filters.minAmount)}
            onChange={(event) => onAmount("minAmount", event.target.value)} placeholder="0" className="mt-1 min-h-11 tabular-nums" /></label>
          <label className="min-w-0 text-xs text-muted-foreground">Max amount (PKR)<Input inputMode="decimal" value={formatBound(filters.maxAmount)}
            onChange={(event) => onAmount("maxAmount", event.target.value)} placeholder="No limit" aria-invalid={amountInvalid} className="mt-1 min-h-11 tabular-nums" /></label>
        </div>
        {amountInvalid ? <p role="alert" className="text-xs text-destructive">Maximum must be at least the minimum amount.</p> : null}
        <dl className="space-y-2 border-t border-border pt-3 text-xs">
          {[["Outstanding", pkr(summary.outstanding)], ["Overdue", pkr(summary.overdue)], ["Due today", summary.dueToday]].map(([label, value]) =>
            <div key={label} className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium tabular-nums">{value}</dd></div>)}
        </dl>
        {hiddenPaid > 0 ? <div className="flex items-center justify-between gap-2 text-xs">
          <span className="tabular-nums text-muted-foreground">{hiddenPaid} older paid not loaded</span>
          <Button type="button" variant="ghost" size="sm" className="min-h-11 text-xs" disabled={loadingOlder} onClick={onLoadOlder}>{loadingOlder ? "Loading…" : "Load"}</Button>
        </div> : null}
        <div className="flex items-center justify-between gap-2"><span className="text-xs tabular-nums text-muted-foreground">{shown} of {total} records</span>
          <Button type="button" size="sm" className="min-h-11" onClick={() => setOpen(false)}>Done</Button></div>
      </PopoverContent>
    </Popover>
    {activeFilters ? <Button type="button" variant="ghost" size="icon" onClick={onClear} className="min-h-11 min-w-11 shrink-0" aria-label="Clear filters"><X className="size-3.5" /></Button> : null}
    {saving ? <Loader2 className="hidden size-4 shrink-0 animate-spin text-muted-foreground md:block" aria-label="Updating receivable" /> : null}
    <Button type="button" variant="outline" className={cn("min-h-11 min-w-11 shrink-0 rounded-xl px-3 text-xs md:min-h-10 max-md:ms-auto", header && "ms-auto")} aria-label="Export" onClick={onExport}><ArrowUpFromLine className="size-4" aria-hidden /><span className="hidden sm:inline">Export</span></Button>
    {canEditColumns ? <Button type="button" variant="outline" className="min-h-11 min-w-11 shrink-0 rounded-xl px-3 text-xs md:min-h-10" aria-label="Edit columns" onClick={onEditColumns}><Columns3 className="size-4" aria-hidden /><span className="hidden sm:inline">Edit columns</span></Button> : null}
    {header ? <div className="hidden shrink-0 items-center gap-1.5 md:flex">
      <Button type="button" variant="outline" size="icon" disabled={!canScrollLeft} onClick={() => onScrollBy(-1)} aria-label="Scroll columns left" className="size-10 shrink-0 rounded-full border-[var(--color-border-subtle)] bg-card">
        <ArrowLeft className="size-4" strokeWidth={1.65} aria-hidden />
      </Button>
      <Button type="button" variant="outline" size="icon" disabled={!canScrollRight} onClick={() => onScrollBy(1)} aria-label="Scroll columns right" className="size-10 shrink-0 rounded-full border-[var(--color-border-subtle)] bg-card">
        <ArrowRight className="size-4" strokeWidth={1.65} aria-hidden />
      </Button>
    </div> : null}
  </div>;
}

export function CollectionsBoardWorkspace({ initialRows, initialHiddenPaid = 0, initialLayout, canEditColumns = false, today, role, requireReasonOnBackward, canGenerate, canSend, canConfirmPayment, canWriteoff }: {
  initialRows: ReceivableListRow[]; initialHiddenPaid?: number; initialLayout: BoardLayout; canEditColumns?: boolean; today: string; role: string; requireReasonOnBackward: boolean; canGenerate: boolean; canSend: boolean; canConfirmPayment: boolean; canWriteoff: boolean;
}) {
  // The board owns a local copy so a move shows at once. Server props still win: a refresh replaces it,
  // keeping the object for every row that did not change so memoized cards do not re-render.
  const [baseRows, setBaseRows] = useState(initialRows);
  // Older paid receivables are loaded on request. Once they are, a refresh keeps them.
  const [hiddenPaid, setHiddenPaid] = useState(initialHiddenPaid);
  const [settlementAllowed, setSettlementAllowed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void settlementAdjustmentsAvailable()
      .then((allowed) => { if (!cancelled) setSettlementAllowed(allowed); })
      .catch(() => { if (!cancelled) setSettlementAllowed(false); });
    return () => { cancelled = true; };
  }, []);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const olderLoadedRef = useRef(false);
  useEffect(() => {
    setBaseRows((previous) => mergeServerRows(previous, initialRows, olderLoadedRef.current));
    if (!olderLoadedRef.current) setHiddenPaid(initialHiddenPaid);
  }, [initialRows, initialHiddenPaid]);
  const [pendingMoves, setPendingMoves] = useState<ReadonlyMap<string, PendingMove>>(() => new Map());
  const pendingRef = useRef<ReadonlyMap<string, PendingMove>>(pendingMoves);
  const [layout, setLayout] = useState<BoardLayout>(initialLayout);
  const [editingColumns, setEditingColumns] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  useEffect(() => { setLayout(initialLayout); }, [initialLayout]);
  const columns = useMemo(() => boardColumnsFor(layout), [layout]);
  const [filters, setFilters] = useState<BoardFilters>(DEFAULT_BOARD_FILTERS);
  const [drag, dispatchDrag] = useReducer(reduceBoardDrag, idleBoardDrag);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [preview, setPreview] = useState<{ id: string; invoiceNo: string } | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<ReceivableListRow | null>(null);
  const [generateIds, setGenerateIds] = useState<string[]>([]);
  const [missingTarget, setMissingTarget] = useState<MissingDetailsTarget | null>(null);
  const [sendTarget, setSendTarget] = useState<SendInvoiceTarget | null>(null);
  const [reasonPrompt, setReasonPrompt] = useState<{ row: ReceivableListRow; to: Exclude<ReceivableStatus, "written_off">; manual: boolean } | null>(null);
  const [reason, setReason] = useState("");
  /** A dialog's own Save is running. Only that dialog locks; every other card stays live. */
  const [submitting, setSubmitting] = useState(false);
  const [validDrop, setValidDrop] = useState(false);
  const [reducedDropMotion, setReducedDropMotion] = useState(false);
  const cardDropAnimation = useMemo(() => createCardDropAnimation(), []);
  // Empty columns that are open only because a card is hovering over them.
  const [dragOpened, setDragOpened] = useState<ReadonlySet<string>>(() => new Set());
  const dragOverRef = useRef<string | null>(null);
  const dragDwell = useRef<number>(0);
  const dragRelease = useRef<number>(0);
  const dragClose = useRef<number>(0);
  const generatedRef = useRef(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const boardRef = useRef<HTMLDivElement>(null);
  const smoothTargetRef = useRef<{ left: number; expiresAt: number } | null>(null);
  const captureFlight = useBoardCardFlight(boardRef);
  const scrollMotion = useRef(createBoardScrollMotion());
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set(DEFAULT_COLLAPSED));
  const [boardAnimated, setBoardAnimated] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [fade, setFade] = useState({ left: false, right: false });
  const laneFrame = useRef(0);
  const chipsRef = useRef<HTMLDivElement>(null);
  // Before paint, so a saved layout does not flash the default one.
  useLayoutEffect(() => {
    try {
      const raw = window.localStorage.getItem(COLLAPSED_KEY);
      const saved: unknown = raw ? JSON.parse(raw) : null;
      if (Array.isArray(saved)) setCollapsed(new Set(saved.filter((key): key is string => typeof key === "string")));
    } catch { /* storage can be blocked; the defaults stay */ }
  }, []);
  // Enable column collapse/expand transitions only after the first hydrated paint so page load never animates.
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setBoardAnimated(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);
  const rows = useMemo(() => {
    if (!pendingMoves.size) return baseRows;
    return baseRows.map((row) => {
      const move = pendingMoves.get(row.id);
      return move && !move.inPlace ? applyOptimisticMove(row, move.to, layout, move.paid) : row;
    });
  }, [baseRows, pendingMoves, layout]);
  const caps = useMemo<BoardActionCaps>(() => ({ role, canGenerate, canSend, canConfirmPayment, canWriteoff, layout }), [role, canGenerate, canSend, canConfirmPayment, canWriteoff, layout]);
  // Typing stays instant; the board re-sorts and re-renders at lower priority, so a keystroke never waits on it.
  const deferredFilters = useDeferredValue(filters);
  const view = useMemo(() => buildBoardView(rows, deferredFilters, today, layout), [rows, deferredFilters, today, layout]);
  const rowsById = useMemo(() => new Map(rows.map((row) => [row.id, row] as const)), [rows]);
  // A column whose cards did not change keeps its array, so its memoized component skips rendering.
  const previousColumnRows = useRef(new Map<string, ReceivableListRow[]>());
  const columnRows = useMemo(() => {
    const next = new Map<string, ReceivableListRow[]>();
    for (const [key, list] of view.columns) {
      const before = previousColumnRows.current.get(key);
      next.set(key, before && sameRows(before, list) ? before : list);
    }
    previousColumnRows.current = next;
    return next;
  }, [view]);
  // Each column gets only the pending moves of its own cards, reusing the previous map when nothing in it changed.
  const previousMoves = useRef(new Map<string, ReadonlyMap<string, PendingMove>>());
  const movesByColumn = useMemo(() => {
    const grouped = new Map<string, Map<string, PendingMove>>();
    if (pendingMoves.size) {
      for (const [key, list] of view.columns) {
        for (const row of list) {
          const move = pendingMoves.get(row.id);
          if (!move) continue;
          let group = grouped.get(key);
          if (!group) { group = new Map(); grouped.set(key, group); }
          group.set(row.id, move);
        }
      }
    }
    const next = new Map<string, ReadonlyMap<string, PendingMove>>();
    for (const [key, group] of grouped) {
      const before = previousMoves.current.get(key);
      next.set(key, before && sameMoves(before, group) ? before : group);
    }
    previousMoves.current = next;
    return next;
  }, [pendingMoves, view]);
  // Money already collected on unpaid cards (partial payments). Added into the Paid column total.
  const partialCollected = useMemo(() => {
    let total = 0;
    for (const [key, columnRows] of view.columns) {
      if (key === "paid" || isInvoicesSentColumn(boardColumnConfig(key, layout))) continue;
      for (const row of columnRows) if (row.status !== "paid") total += Number(row.amountPaid) || 0;
    }
    return total;
  }, [view, layout]);
  // Share of the open money each outstanding-type column holds. Paid, Invoices Sent and bank columns do not take part.
  const shares = useMemo(() => {
    const amounts = new Map<string, number>();
    for (const column of columns) {
      const cfg = boardColumnConfig(column.key, layout);
      if (isInvoicesSentColumn(cfg) || column.key === "paid" || bankColumnKind(cfg.label)) continue;
      amounts.set(column.key, columnAmount(column.key, view.columns.get(column.key) ?? [], false, 0));
    }
    const total = [...amounts.values()].reduce((sum, value) => sum + value, 0);
    return new Map([...amounts].map(([key, value]) => [key, total > 0 ? value / total : 0]));
  }, [columns, view, layout]);
  const filterKey = JSON.stringify(deferredFilters);
  const activeFilters = Boolean(filters.query.trim() || filters.due !== "all" || filters.dateFrom || filters.dateTo || filters.minAmount || filters.maxAmount || filters.amountState !== "all");
  const dateInvalid = Boolean(filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo);
  const amountInvalid = Boolean(filters.minAmount && filters.maxAmount && Number(filters.minAmount) > Number(filters.maxAmount));
  const busy = submitting;
  const saving = useMemo(() => [...pendingMoves.values()].some((move) => move.phase === "saving"), [pendingMoves]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const activeRow = drag.activeId ? rowsById.get(drag.activeId) ?? null : null;
  const detailRow = detailId ? rowsById.get(detailId) : null;
  // Why the dragged card cannot land in each column. Worked out once per drag, not once per column per render.
  const blockedByColumn = useMemo(() => {
    const blocked = new Map<string, string | null>();
    if (activeRow) for (const column of columns) blocked.set(column.key, boardColumnBlockReason(activeRow, column.key, caps, layout));
    return blocked;
  }, [activeRow, columns, caps, layout]);
  const paymentTargets = useMemo(() => paymentTarget ? [{ id: paymentTarget.id, referenceNo: paymentTarget.referenceNo, partyName: paymentTarget.partyName, outstanding: paymentTarget.outstanding, phone: paymentTarget.contactPhone }] : [], [paymentTarget]);

  function updateFilter<K extends keyof BoardFilters>(key: K, value: BoardFilters[K]) { setFilters((current) => ({ ...current, [key]: value })); }
  function updateAmount(key: "minAmount" | "maxAmount", value: string) {
    const raw = value.replace(/,/g, "");
    if (/^\d*\.?\d{0,2}$/.test(raw)) updateFilter(key, raw === "." ? "0." : raw);
  }
  const clearFilters = useCallback(() => setFilters(DEFAULT_BOARD_FILTERS), []);
  function refreshDetails() { setRevision((value) => value + 1); }
  function showReason(row: ReceivableListRow, to: Exclude<ReceivableStatus, "written_off">, manual: boolean) { setReason(""); setReasonPrompt({ row, to, manual }); }
  function setPendingMove(id: string, value: PendingMove | null) {
    const next = new Map(pendingRef.current);
    if (value) next.set(id, value); else next.delete(id);
    pendingRef.current = next;
    setPendingMoves(next);
  }
  /** The card glides back to where it came from. */
  function rollbackMove(id: string) { captureFlight(id); setPendingMove(id, null); }
  /** A dialog was dismissed without saving: nothing was asked of the server, so only the card returns. */
  function cancelAwaiting(id: string | undefined) { if (id && pendingRef.current.get(id)?.phase === "awaiting") rollbackMove(id); }
  /** The move is final. The server's patch (or, for lane moves, the optimistic placement) becomes the row. */
  function commitMove(id: string, to: BoardColumnKey, patch?: ReceivableMovePatch, paid?: number) {
    setBaseRows((previous) => previous.map((row) => row.id !== id ? row : patch ? applyRowPatch(row, patch) : applyOptimisticMove(row, to, layout, paid)));
    setPendingMove(id, null);
  }
  /** Fetches the board's rows again (not the page around them) and folds them in; unchanged rows keep their objects. */
  async function refreshRows() {
    try {
      const result = await refreshBoardRows();
      setBaseRows((previous) => mergeServerRows(previous, result.rows, olderLoadedRef.current));
      if (!olderLoadedRef.current) setHiddenPaid(result.hiddenPaidCount);
    } catch { /* the board keeps what it has; the next move or visit catches up */ }
  }
  /** Status changes alter derived data (invoice sent, sparklines). Catch up quietly once a burst of moves settles. */
  function scheduleRefresh() {
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      if (pendingRef.current.size) { scheduleRefresh(); return; }
      // A hidden tab waits until it is shown again instead of working in the background.
      if (document.hidden) {
        document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleRefresh(); }, { once: true });
        return;
      }
      void refreshRows();
    }, QUIET_REFRESH_MS);
  }
  async function loadOlderPaid() {
    if (loadingOlder) return;
    setLoadingOlder(true);
    try {
      const { rows: older } = await loadOlderPaidBoardRows();
      olderLoadedRef.current = true;
      setBaseRows((previous) => {
        const seen = new Set(previous.map((row) => row.id));
        return [...previous, ...older.filter((row) => !seen.has(row.id))];
      });
      setHiddenPaid(0);
    } catch { toast.error("Could not load older paid receivables. Please try again."); }
    finally { setLoadingOlder(false); }
  }
  function move(row: ReceivableListRow, to: BoardColumnKey, extra: Pick<TransitionInput, "reason" | "payment"> = {}, origin?: { rect?: { left: number; top: number; width: number; height: number } | null }) {
    const current = baseRows.find((candidate) => candidate.id === row.id) ?? row;
    const existing = pendingRef.current.get(row.id);
    if (existing?.phase === "saving") return;
    const blocked = boardColumnBlockReason(current, to, caps, layout);
    if (blocked) { toast.error(blocked); return; }
    const from = existing?.from ?? boardColumnFor(current, layout) ?? to;
    const fromDialog = Boolean(extra.reason || extra.payment);
    // The card takes its new place now. A fresh move captures where it flies from; a dialog follow-up is already there.
    const place = (phase: BoardMovePhase, paid?: number) => {
      if (!existing) captureFlight(row.id, origin?.rect);
      setPendingMove(row.id, { from, to, phase, paid });
    };
    // Paying needs an amount first. The dialog opens on drop, with no wait on the server.
    if (to === "paid" && !extra.payment && !isBankSourced(current) && current.status !== "paid") {
      if (!canConfirmPayment) { toast.error("Payment confirmation access is required."); return; }
      place("awaiting"); setPaymentTarget(current);
      return;
    }
    // Moves the card's own data says will need input open their dialog on drop too. Anything unsure still asks the server.
    const needs = fromDialog ? null : predictMoveNeeds(current, to, { isStaff: role === "staff", requireReasonOnBackward });
    if (needs === "generate") {
      if (!canGenerate) { toast.error("Generate an invoice before moving to Invoice Ready."); return; }
      place("awaiting"); setGenerateIds([row.id]);
      return;
    }
    if (needs === "send" || needs === "reason") {
      place("awaiting"); showReason(current, to as Exclude<ReceivableStatus, "written_off">, needs === "send");
      return;
    }
    place("saving", extra.payment?.amount);
    if (fromDialog) setSubmitting(true);
    const awaitDetails = () => setPendingMove(row.id, { from, to, phase: "awaiting" });
    // A failed save sends the card home. When a dialog is open the card stays put so the user can fix it and retry.
    const fail = (message: string) => { toast.error(message); if (fromDialog) awaitDetails(); else rollbackMove(row.id); };
    void (async () => {
      try {
        // A custom column is a lane only. Status and every workflow rule stay as they are.
        // A bank credit moved into Paid keeps its status (paid) and is placed with the Paid stage marker.
        if (isBankSourced(current) && to === "paid" && boardColumnFor(current, layout) !== "paid") {
          const placed = await setReceivableBoardStage(row.id, BANK_PAID_STAGE);
          if (placed.ok) { toast.success("Moved to Paid."); commitMove(row.id, to); } else fail(placed.message);
          return;
        }
        const leavingBoardLane = !isCustomColumnKey(to) && to !== "monthly" && to !== BOARD_RECURRING_COLUMN && current.cadence !== "monthly" && current.status === to && (Boolean(activeCustomColumn(current, layout)) || current.boardStage === BOARD_RECURRING_COLUMN);
        if (isCustomColumnKey(to) || to === BOARD_RECURRING_COLUMN || leavingBoardLane) {
          const placed = await setReceivableBoardStage(row.id, leavingBoardLane ? null : to);
          if (placed.ok) { toast.success(placed.message); commitMove(row.id, to); } else fail(placed.message);
          return;
        }
        if (to === "monthly" || (current.cadence === "monthly" && current.status === to)) {
          const cadence = await setReceivableBoardCadence(row.id, to === "monthly" ? "monthly" : "once");
          if (cadence.ok) { toast.success(cadence.message); setReasonPrompt(null); setReason(""); commitMove(row.id, to); }
          else fail(cadence.message);
          return;
        }
        const result = await transitionReceivable({
          id: row.id,
          to: to as Exclude<ReceivableStatus, "written_off">,
          via: "board",
          clearBoardStage: Boolean(current.boardStage),
          clearMonthly: current.cadence === "monthly",
          ...extra,
        });
        if (result.ok) {
          toast.success(result.message); setReasonPrompt(null); setReason(""); setPaymentTarget(null);
          commitMove(row.id, to, result.patch, extra.payment?.amount);
          scheduleRefresh();
        } else if (result.code === "GENERATE_INVOICE_REQUIRED") {
          if (canGenerate) { awaitDetails(); setGenerateIds([row.id]); } else fail("Generate an invoice before moving to Invoice Ready.");
        } else if (result.code === "CONFIRM_PAYMENT_REQUIRED") {
          if (canConfirmPayment) { awaitDetails(); setPaymentTarget(current); } else fail("Payment confirmation access is required.");
        } else if (result.code === "SEND_REQUIRED" || result.code === "REASON_REQUIRED") {
          awaitDetails(); showReason(current, to as Exclude<ReceivableStatus, "written_off">, result.code === "SEND_REQUIRED");
        } else {
          fail(result.message);
          // The card changed under us. Show what the server has now.
          if (result.code === "STALE") void refreshRows();
        }
      } catch { fail("Could not update this receivable. Please try again."); }
      finally { if (fromDialog) setSubmitting(false); }
    })();
  }
  function openSend(row: ReceivableListRow) {
    if (!canSend) return;
    const existing = pendingRef.current.get(row.id);
    if (existing?.phase === "saving") return;
    // "Send invoice instead" from the manual-send dialog: the card was waiting in Sent, send first and let it follow.
    if (existing?.phase === "awaiting") rollbackMove(row.id);
    const knownInvoice = row.invoices.find((item) => item.status === "final");
    if (knownInvoice) {
      setReasonPrompt(null);
      setReason("");
      setSendTarget({ invoiceId: knownInvoice.id, invoiceNo: knownInvoice.invoiceNo, partyName: row.partyName, contactEmail: row.contactEmail, contactPhone: row.contactPhone });
      return;
    }
    const column = boardColumnFor(row, layout) ?? "pending";
    setPendingMove(row.id, { from: column, to: column, phase: "saving", inPlace: true, label: "Opening invoice…" });
    void (async () => {
      try {
        const detail = await getReceivableDetail(row.id);
        const invoice = detail?.invoices.find((item) => item.status === "final" && !item.mergedIntoId);
        if (!invoice && !canGenerate) { toast.error("You need permission to generate invoices before sending this one."); return; }
        setReasonPrompt(null);
        setReason("");
        // No invoice yet: the shared dialog generates it when Send is pressed.
        setSendTarget(invoice
          ? { invoiceId: invoice.id, invoiceNo: invoice.invoiceNo, partyName: row.partyName, contactEmail: row.contactEmail, contactPhone: row.contactPhone }
          : { invoiceNo: row.referenceNo, partyName: row.partyName, contactEmail: row.contactEmail, contactPhone: row.contactPhone, generateReceivableIds: [row.id], generateTotal: row.outstanding });
      } catch { toast.error("Could not load the invoice. Please try again."); }
      finally { setPendingMove(row.id, null); }
    })();
  }
  // The handlers object never changes, so memoized columns and cards skip rendering. It calls the latest closures through a ref.
  const actions = useRef({ move, openSend, busy, canGenerate, canConfirmPayment, toggleLane, revealExpandedLane, loadOlderPaid });
  useLayoutEffect(() => { actions.current = { move, openSend, busy, canGenerate, canConfirmPayment, toggleLane, revealExpandedLane, loadOlderPaid }; });
  const onToggleLane = useCallback((key: string) => actions.current.toggleLane(key), []);
  const onRevealLane = useCallback((key: string) => actions.current.revealExpandedLane(key), []);
  const onLoadOlderPaid = useCallback(() => { void actions.current.loadOlderPaid(); }, []);
  const handlers = useMemo<BoardActionHandlers>(() => ({
    onView: (row) => setDetailId(row.id),
    onAddDetails: (row) => setMissingTarget(missingDetailsTargetFor(row)),
    onInvoice: (row) => {
      const invoice = row.invoices.find((item) => item.status === "final");
      if (invoice) setPreview({ id: invoice.id, invoiceNo: invoice.invoiceNo }); else setDetailId(row.id);
    },
    onGenerate: (row) => { if (!actions.current.busy && actions.current.canGenerate) setGenerateIds([row.id]); },
    onSend: (row) => actions.current.openSend(row),
    onPayment: (row) => { if (!actions.current.busy && actions.current.canConfirmPayment) setPaymentTarget(row); },
    onMove: (row, to) => actions.current.move(row, to),
  }), []);
  useEffect(() => () => clearTimeout(refreshTimer.current), []);

  function updateActiveLane() {
    if (laneFrame.current) return;
    laneFrame.current = requestAnimationFrame(() => {
      laneFrame.current = 0;
      const element = boardRef.current;
      if (!element) return;
      const atEnd = element.scrollLeft + element.clientWidth >= element.scrollWidth - 2;
      const left = element.scrollLeft > 2;
      setFade((current) => (current.left === left && current.right === !atEnd ? current : { left, right: !atEnd }));
      if (chipsRef.current?.offsetParent === null) return;
      const lanes = [...element.querySelectorAll<HTMLElement>("[data-board-status]")];
      let best = atEnd ? lanes.at(-1) : undefined;
      if (!best) {
        let distance = Infinity;
        for (const lane of lanes) {
          const gap = Math.abs(lane.offsetLeft - element.scrollLeft);
          if (gap < distance) { distance = gap; best = lane; }
        }
      }
      const key = best?.dataset.boardStatus ?? null;
      setActiveKey((current) => (current === key ? current : key));
    });
  }
  function prefersReducedScroll() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  function releaseDirectScroll(element: HTMLElement | null) {
    if (element && !scrollMotion.current.running) delete element.dataset.boardScrollDirect;
  }
  function animateBoardTo(left: number) {
    const element = boardRef.current;
    if (!element) return;
    const reduced = prefersReducedScroll();
    if (!reduced) element.dataset.boardScrollDirect = "true";
    scrollMotion.current.scrollTo(element, left, reduced, () => releaseDirectScroll(element));
  }
  function scrollToLane(status: string) {
    const element = boardRef.current;
    const column = element?.querySelector<HTMLElement>(`[data-board-status="${status}"]`);
    if (element && column) animateBoardTo(Math.max(0, column.offsetLeft - (window.matchMedia("(min-width: 768px)").matches ? 20 : 0)));
  }
  function scrollBoardBy(direction: -1 | 1) {
    const element = boardRef.current;
    if (!element) return;
    scrollMotion.current.cancel();
    delete element.dataset.boardScrollDirect;
    const step = Math.max(286, Math.round(element.clientWidth * 0.55));
    const maxLeft = Math.max(0, element.scrollWidth - element.clientWidth);
    const now = performance.now();
    const base = smoothTargetRef.current && smoothTargetRef.current.expiresAt > now ? smoothTargetRef.current.left : element.scrollLeft;
    const nextLeft = Math.max(0, Math.min(maxLeft, base + direction * step));
    smoothTargetRef.current = { left: nextLeft, expiresAt: now + 500 };
    element.scrollTo({ left: nextLeft, behavior: prefersReducedScroll() ? "instant" : "smooth" });
  }
  function saveCollapsed(next: Set<string>) {
    setCollapsed(next);
    try { window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next])); } catch { /* storage can be blocked */ }
  }
  function setLaneCollapsed(key: string, value: boolean) {
    const next = new Set(collapsed);
    if (value) next.add(key); else next.delete(key);
    saveCollapsed(next);
  }
  /** Gently frames an expanding column only if its open width would clip past the viewport edges. */
  function revealExpandedLane(status: string) {
    const element = boardRef.current;
    const column = element?.querySelector<HTMLElement>(`[data-board-status="${CSS.escape(status)}"]`);
    if (!element || !column) return;
    const isDesktop = window.matchMedia("(min-width: 768px)").matches;
    const pad = isDesktop ? 20 : 0;
    const expandedWidth = isDesktop ? 274 : Math.min(Math.max(220, element.clientWidth - 40), 352);
    const targetLeft = boardRevealTargetLeft({
      columnLeft: column.offsetLeft,
      expandedWidth,
      scrollLeft: element.scrollLeft,
      clientWidth: element.clientWidth,
      padding: pad,
    });
    if (targetLeft == null) return;
    const reduced = prefersReducedScroll();
    if (reduced) {
      requestAnimationFrame(() => {
        scrollMotion.current.scrollTo(element, targetLeft, true, () => updateActiveLane());
      });
      return;
    }
    element.dataset.boardScrollDirect = "true";
    scrollMotion.current.followTo(element, targetLeft, 380, false, () => {
      releaseDirectScroll(element);
      updateActiveLane();
    });
  }
  function toggleLane(key: string) {
    if (collapsed.has(key)) {
      setLaneCollapsed(key, false);
      revealExpandedLane(key);
    } else {
      setLaneCollapsed(key, true);
    }
  }
  /** Opens a collapsed lane (from mobile stage chips) and eases the board to frame it cleanly. */
  function jumpToStage(status: string) {
    if (!collapsed.has(status)) { scrollToLane(status); return; }
    setLaneCollapsed(status, false);
    const element = boardRef.current;
    const column = element?.querySelector<HTMLElement>(`[data-board-status="${CSS.escape(status)}"]`);
    if (!element || !column) return;
    const targetLeft = Math.max(0, column.offsetLeft - (window.matchMedia("(min-width: 768px)").matches ? 20 : 0));
    const reduced = prefersReducedScroll();
    if (reduced) {
      requestAnimationFrame(() => {
        scrollMotion.current.scrollTo(element, targetLeft, true, () => updateActiveLane());
      });
      return;
    }
    element.dataset.boardScrollDirect = "true";
    scrollMotion.current.followTo(element, targetLeft, 380, false, () => {
      releaseDirectScroll(element);
      updateActiveLane();
    });
  }
  function handScrollToUser(element: HTMLDivElement) {
    scrollMotion.current.cancel();
    smoothTargetRef.current = null;
    element.dataset.boardScrollDirect = "true";
  }
  function onBoardPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const element = boardRef.current;
    if (!element) return;
    if (event.pointerType === "touch") {
      handScrollToUser(element);
      return;
    }
    const rect = element.getBoundingClientRect();
    const hit = horizontalScrollbarHit({
      clientX: event.clientX,
      clientY: event.clientY,
      rectLeft: rect.left,
      rectBottom: rect.bottom,
      scrollLeft: element.scrollLeft,
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      offsetHeight: element.offsetHeight,
      clientHeight: element.clientHeight,
    });
    if (!hit) return;
    scrollMotion.current.cancel();
    element.dataset.boardScrollDirect = "true";
    if (hit === "thumb") element.scrollTo({ left: element.scrollLeft, behavior: "instant" });
  }
  useEffect(() => {
    const strip = chipsRef.current;
    const chip = activeKey && strip ? strip.querySelector<HTMLElement>(`[data-lane-chip="${activeKey}"]`) : null;
    if (strip && chip) strip.scrollTo({ left: Math.max(0, chip.offsetLeft - 16), behavior: "smooth" });
  }, [activeKey]);
  useEffect(() => {
    const element = boardRef.current;
    if (!element) return;
    const motion = scrollMotion.current;
    const observer = new ResizeObserver(() => updateActiveLane());
    observer.observe(element);
    updateActiveLane();
    const onWheel = (event: WheelEvent) => {
      const body = event.target instanceof Element ? event.target.closest("[data-board-column-body]") : null;
      const delta = boardWheelScrollDelta({
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        shiftKey: event.shiftKey,
        clientWidth: element.clientWidth,
        columnCanScrollY: body instanceof HTMLElement && body.scrollHeight > body.clientHeight + 1,
      });
      if (delta == null) {
        handScrollToUser(element);
        return;
      }
      event.preventDefault();
      handScrollToUser(element);
      element.scrollLeft += delta;
    };
    const endPointer = () => releaseDirectScroll(element);
    element.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointerup", endPointer);
    window.addEventListener("pointercancel", endPointer);
    return () => {
      observer.disconnect();
      element.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointerup", endPointer);
      window.removeEventListener("pointercancel", endPointer);
      motion.cancel();
      cancelAnimationFrame(laneFrame.current);
      laneFrame.current = 0;
    };
  }, []);

  useEffect(() => {
    updateActiveLane();
  }, [collapsed]);

  const toolbarProps: BoardToolbarProps = {
    filters, activeFilters, dateInvalid, amountInvalid, saving, canEditColumns,
    canScrollLeft: fade.left, canScrollRight: fade.right,
    hiddenPaid, loadingOlder,
    shown: view.rows.length, total: rows.length, summary: view.summary,
    onFilter: updateFilter, onAmount: updateAmount, onClear: clearFilters,
    onExport: () => setExportOpen(true), onEditColumns: () => setEditingColumns(true), onLoadOlder: onLoadOlderPaid, onScrollBy: scrollBoardBy,
  };
  const payMounted = useMountedOnce(Boolean(paymentTarget));
  const generateMounted = useMountedOnce(generateIds.length > 0);
  const sendMounted = useMountedOnce(Boolean(sendTarget));

  return <div data-board-animated={boardAnimated ? "true" : undefined} className={cn("collections-board erp-english-only-pane flex min-h-0 min-w-0 flex-1 flex-col gap-2", Boolean(drag.activeId) && "select-none")} dir="ltr" lang="en">
    <span className="sr-only" role="status" aria-live="polite">{saving || busy ? "Updating receivable…" : `${view.rows.length} of ${rows.length} records`}</span>
    <AppHeaderSlot><BoardToolbar placement="header" {...toolbarProps} /></AppHeaderSlot>
    <BoardToolbar placement="mobile" {...toolbarProps} />
    <div ref={chipsRef} role="group" aria-label="Jump to stage" className="scrollbar-hide relative -mx-1 flex shrink-0 items-center gap-1.5 overflow-x-auto px-1 md:hidden">
      {columns.map((column) => {
        const active = activeKey === column.key;
        return <button key={column.key} type="button" data-lane-chip={column.key} aria-current={active || undefined} onClick={() => jumpToStage(column.key)}
          className={cn("inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]",
            active ? "border-foreground bg-foreground text-background" : "border-[var(--color-border-subtle)] bg-card text-foreground")}>
          {column.label}<span className="tabular-nums opacity-70">{view.columns.get(column.key)?.length ?? 0}</span>
        </button>;
      })}
    </div>
    <DndContext sensors={sensors} collisionDetection={boardCollision} measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      accessibility={{ screenReaderInstructions: { draggable: "Use the actions menu to move a receivable to another stage." } }}
      autoScroll={{ threshold: { x: 0.12, y: 0.12 }, acceleration: 14, canScroll: (element) => element.hasAttribute("data-board-scroll") || element.hasAttribute("data-board-column-body") }}
      onDragStart={(event) => {
        const element = boardRef.current;
        scrollMotion.current.cancel();
        if (element) element.dataset.boardScrollDirect = "true";
        if (typeof window !== "undefined") {
          window.getSelection()?.removeAllRanges();
          setReducedDropMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
        }
        setValidDrop(false);
        railReachPaused.clear();
        window.clearTimeout(dragRelease.current);
        dispatchDrag({ type: "start", activeId: String(event.active.id) });
      }}
      onDragOver={(event) => {
        const overId = event.over ? String(event.over.id) : null;
        warmDialogsForColumn(overId);
        dragOverRef.current = overId;
        window.clearTimeout(dragDwell.current);
        // A column that opened for the card folds back once the pointer has really left it. The short wait keeps a pass over the gap between columns from flickering it.
        window.clearTimeout(dragClose.current);
        dragClose.current = window.setTimeout(() => {
          setDragOpened((current) => {
            if (current.size === 0 || (dragOverRef.current && current.has(dragOverRef.current))) return current;
            current.forEach((id) => railReachPaused.add(id));
            return new Set();
          });
        }, 240);
        // A collapsed column opens once the pointer rests on it, so sweeping across a row of rails does not fling them open.
        if (overId && (collapsed.has(overId) || view.totalCounts.get(overId) === 0)) {
          dragDwell.current = window.setTimeout(() => {
            if (dragOverRef.current === overId) setDragOpened(new Set([overId]));
          }, 160);
        }
        dispatchDrag({ type: "over", overId });
      }}
      onDragCancel={() => {
        window.clearTimeout(dragDwell.current);
        window.clearTimeout(dragClose.current);
        dragOverRef.current = null;
        window.clearTimeout(dragRelease.current);
        dragRelease.current = window.setTimeout(() => setDragOpened(new Set()), 560);
        releaseDirectScroll(boardRef.current);
        dispatchDrag({ type: "cancel" });
      }}
      onDragEnd={(event) => {
        window.clearTimeout(dragDwell.current);
        window.clearTimeout(dragClose.current);
        dragOverRef.current = null;
        // Hold the open column through the landing, so the card flies to where its column really is.
        window.clearTimeout(dragRelease.current);
        dragRelease.current = window.setTimeout(() => setDragOpened(new Set()), 560);
        releaseDirectScroll(boardRef.current);
        dispatchDrag({ type: "end" });
        const row = baseRows.find((item) => item.id === String(event.active.id));
        const overId = event.over ? String(event.over.id) : "";
        // Dropping a card back in its own column is not a move: let the overlay glide home smoothly instead of skipping the animation.
        const droppedOnColumn = Boolean(row) && isBoardColumn(overId, layout) && boardColumnFor(row!, layout) !== overId;
        // A valid drop skips the overlay's return trip: the card flies from where it was let go to its new column.
        setValidDrop(droppedOnColumn);
        // A collapsed column that received a card stays open, so the card is visible where it landed.
        if (row && droppedOnColumn && collapsed.has(overId)) setLaneCollapsed(overId, false);
        if (row && droppedOnColumn) move(row, overId, {}, { rect: event.active.rect.current.translated });
      }}>
      <div ref={boardRef} data-board-scroll onScroll={updateActiveLane} onTransitionEnd={(event) => { if (event.propertyName === "width") updateActiveLane(); }} onPointerDown={onBoardPointerDown} onKeyDown={(event) => {
        const element = boardRef.current;
        if (!element || event.target !== element) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          handScrollToUser(element);
        } else if (event.key === "Home") {
          event.preventDefault();
          handScrollToUser(element);
          element.scrollLeft = 0;
        } else if (event.key === "End") {
          event.preventDefault();
          handScrollToUser(element);
          element.scrollLeft = Math.max(0, element.scrollWidth - element.clientWidth);
        } else if (event.key === "PageUp" || event.key === "PageDown") {
          event.preventDefault();
          handScrollToUser(element);
          const step = Math.max(280, Math.round(element.clientWidth * 0.75));
          element.scrollLeft += event.key === "PageUp" ? -step : step;
        }
      }} tabIndex={0} aria-label="Collection board columns" role="region"
        className={cn("collections-board-scroll relative flex min-h-0 flex-1 snap-x snap-mandatory items-stretch gap-3 overflow-x-auto md:-mx-5 md:snap-none md:px-5 overflow-y-hidden overscroll-x-contain pb-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")} style={fade.left || fade.right ? { maskImage: `linear-gradient(to right, ${fade.left ? "transparent, #000 60px" : "#000, #000"}, ${fade.right ? "#000 calc(100% - 60px), transparent" : "#000, #000"})`, WebkitMaskImage: `linear-gradient(to right, ${fade.left ? "transparent, #000 60px" : "#000, #000"}, ${fade.right ? "#000 calc(100% - 60px), transparent" : "#000, #000"})` } : undefined}>
        {columns.map((column, index) => <BoardColumn key={column.key} filterKey={filterKey} column={column.key} index={index} share={shares.get(column.key) ?? null}
          collapsed={collapsed.has(column.key)} forceOpen={dragOpened.has(column.key)} onToggle={onToggleLane} onReveal={onRevealLane} rows={columnRows.get(column.key) ?? EMPTY_ROWS}
          totalCount={view.totalCounts.get(column.key) ?? 0} today={today} caps={caps} handlers={handlers} pendingMoves={movesByColumn.get(column.key) ?? EMPTY_MOVES}
          blockedReason={blockedByColumn.get(column.key) ?? null} isOver={drag.overId === column.key} onClear={clearFilters} partialCollected={partialCollected}
          hiddenPaid={column.key === "paid" ? hiddenPaid : 0} loadingOlder={loadingOlder} onLoadOlder={onLoadOlderPaid} />)}
      </div>
      <DragOverlay dropAnimation={validDrop || reducedDropMotion ? null : cardDropAnimation}>
        {activeRow ? <BoardCardOverlay row={activeRow} today={today} caps={caps} /> : null}
      </DragOverlay>
    </DndContext>
    {exportOpen ? <BoardExportDialog open stages={columns.map((column) => ({ key: column.key, label: column.label }))} onClose={() => setExportOpen(false)} /> : null}
    {editingColumns ? <BoardColumnsEditor layout={layout} onClose={() => setEditingColumns(false)} onSaved={(next) => { setLayout(next); setEditingColumns(false); }} /> : null}
    {detailRow ? <CollectionsBoardDetail key={detailRow.id} row={detailRow} revision={revision} caps={caps} handlers={handlers} busy={busy} onClose={() => setDetailId(null)} /> : null}
    {preview ? <BoardInvoicePreview key={preview.id} invoice={preview} onClose={() => setPreview(null)} /> : null}
    <MoveReasonDialog
      prompt={reasonPrompt}
      layout={layout}
      reason={reason}
      onReasonChange={setReason}
      busy={busy}
      canSendInstead={canSend}
      onClose={() => { cancelAwaiting(reasonPrompt?.row.id); setReasonPrompt(null); setReason(""); }}
      onConfirm={() => { if (reasonPrompt) move(reasonPrompt.row, reasonPrompt.to, { reason: reason.trim() }); }}
      onSendInstead={() => { if (reasonPrompt) openSend(reasonPrompt.row); }}
    />
    {payMounted ? <ConfirmPaymentDialog open={Boolean(paymentTarget)} onOpenChange={(open) => { if (!open && !busy) { cancelAwaiting(paymentTarget?.id); setPaymentTarget(null); } }} targets={paymentTargets} pending={busy}
      allowSettlement={settlementAllowed}
      onConfirm={async (input) => {
        if (paymentTarget && input.items[0]) move(paymentTarget, "paid", { payment: { amount: input.items[0].amount, adjustment: input.items[0].adjustment, kind: input.kind, paidOn: input.paidOn, method: input.method, reference: input.reference, notes: input.notes } });
      }} /> : null}
    <ReceivableMissingDetailsDialog target={missingTarget} onOpenChange={(open) => { if (!open) setMissingTarget(null); }} onSaved={() => { refreshDetails(); scheduleRefresh(); }} />
    {generateMounted ? <GenerateInvoiceDialog open={generateIds.length > 0} receivableIds={generateIds}
      selection={rows.filter((row) => generateIds.includes(row.id)).map((row) => ({ id: row.id, referenceNo: row.referenceNo, partyName: row.partyName, outstanding: row.outstanding, phone: row.contactPhone }))}
      onOpenChange={(open) => {
        if (open) return;
        // A successful run closes the dialog and then calls onDone in the same tick, so the card is only sent home if onDone did not follow.
        const ids = generateIds;
        generatedRef.current = false;
        setGenerateIds([]);
        setTimeout(() => { if (!generatedRef.current) ids.forEach((id) => cancelAwaiting(id)); }, 0);
      }}
      onDone={() => {
        generatedRef.current = true;
        for (const id of generateIds) {
          const move = pendingRef.current.get(id);
          if (move?.phase === "awaiting") commitMove(id, move.to);
        }
        setGenerateIds([]); refreshDetails(); scheduleRefresh();
      }} /> : null}
    {sendMounted ? <SendInvoiceDialog open={Boolean(sendTarget)} onOpenChange={(open) => { if (!open) setSendTarget(null); }} target={sendTarget} onDone={() => { refreshDetails(); scheduleRefresh(); }} /> : null}
  </div>;
}

type ReasonPrompt = { row: ReceivableListRow; to: Exclude<ReceivableStatus, "written_off">; manual: boolean };

/** Asks for the audit reason when a card moves. Every name and colour comes from the company's own board columns. */
function MoveReasonDialog({ prompt, layout, reason, onReasonChange, busy, canSendInstead, onClose, onConfirm, onSendInstead }: {
  prompt: ReasonPrompt | null; layout: BoardLayout; reason: string; onReasonChange: (value: string) => void; busy: boolean; canSendInstead: boolean;
  onClose: () => void; onConfirm: () => void; onSendInstead: () => void;
}) {
  const row = prompt?.row;
  const fromKey = row ? boardColumnFor(row, layout) : null;
  const from = fromKey ? boardColumnConfig(fromKey, layout) : null;
  const to = prompt ? boardColumnConfig(prompt.to as BoardColumnKey, layout) : null;
  const leavingDisputed = row?.status === "disputed";
  const manual = Boolean(prompt?.manual);
  const kind = manual ? "manual" : leavingDisputed ? "disputed" : "move";
  const canSendNow = manual && canSendInstead && Boolean(row?.invoices.some((invoice) => invoice.status !== "void"));
  const toLabel = to?.label ?? "this column";

  return (
    <Dialog open={Boolean(prompt)} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent
        dir="ltr"
        lang="en"
        closeButtonClassName="size-9 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-3.5 md:end-5 md:top-3.5"
        className="md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(36.25rem,calc(100vw-2rem))] max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]"
      >
        <DialogHeader className="shrink-0 gap-1 px-6 pb-0 pt-4 pe-14 md:px-7 md:pt-5">
          <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
          <DialogTitle className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xl font-semibold leading-tight tracking-tight">
            Move to
            {to ? <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-full" style={{ backgroundColor: to.color }} />{toLabel}</span> : null}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {row ? `Move ${row.partyName}, ${row.referenceNo}, from ${from?.label ?? "its column"} to ${toLabel}. A reason is required.` : "Move receivable"}
          </DialogDescription>
        </DialogHeader>

        <div className="scrollbar-hide flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 pb-3 pt-3 md:px-7">
          {row ? (
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2.5">
              <PartyAvatar name={row.partyName} phone={row.contactPhone} className="size-9 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold leading-tight">{row.partyName}</p>
                <p className="mt-0.5 truncate text-xs tabular-nums text-muted-foreground">{row.referenceNo}</p>
              </div>
              <div className="shrink-0 text-end">
                <p className="text-[11px] font-medium text-muted-foreground">Outstanding</p>
                <p className="text-[15px] font-semibold tabular-nums">{pkr(row.outstanding)}</p>
              </div>
            </div>
          ) : null}

          {from && to ? (
            <div className="relative grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-[var(--color-field)]" role="group" aria-label={`Move from ${from.label} to ${to.label}`}>
              <div className="flex min-w-0 items-center justify-center gap-2 py-3 ps-3.5 pe-6">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: from.color }} />
                <span className="truncate text-[13px] font-medium text-muted-foreground">{from.label}</span>
              </div>
              <div className="flex min-w-0 items-center justify-center gap-2 py-3 ps-6 pe-3.5" style={{ backgroundColor: `color-mix(in oklab, ${to.color} 14%, var(--card))` }}>
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: to.color }} />
                <span className="truncate text-[13px] font-semibold text-foreground">{to.label}</span>
              </div>
              <span aria-hidden="true" className="pointer-events-none absolute start-1/2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-card text-foreground shadow-sm ring-1 ring-border ltr:-translate-x-1/2 rtl:translate-x-1/2"><ArrowRight className="size-3.5" strokeWidth={2.4} /></span>
            </div>
          ) : null}

          {kind === "manual" ? (
            <p className="rounded-xl bg-[var(--color-field)] px-3.5 py-2.5 text-[13px] leading-snug text-muted-foreground">
              No email or WhatsApp message goes out.
            </p>
          ) : kind === "disputed" ? (
            <div className="flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3 dark:bg-amber-950/40">
              <Lock className="mt-0.5 size-5 shrink-0 text-amber-800 dark:text-amber-200" strokeWidth={2} aria-hidden="true" />
              <p className="text-[13.5px] leading-relaxed text-amber-950 dark:text-amber-100">Leaving <strong>Disputed</strong> needs an admin and a reason. It is saved in the receivable&apos;s history.</p>
            </div>
          ) : null}

          <div>
            <label htmlFor="board-reason" className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
              Reason
              <span className="text-xs font-semibold text-[#9a3412] dark:text-orange-300">Required</span>
            </label>
            <Textarea
              id="board-reason"
              autoFocus
              rows={2}
              value={reason}
              maxLength={500}
              onChange={(event) => onReasonChange(event.target.value)}
              className="min-h-[72px] rounded-xl border-border bg-[var(--color-field)] px-3.5 py-2.5 text-[14px] shadow-none"
              placeholder="Add a short note for the audit trail"
              disabled={busy}
            />
          </div>
        </div>

        <DialogFooter className="mx-0 mb-0 shrink-0 flex-row flex-nowrap items-center gap-2 rounded-none border-t border-border bg-card px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:px-7 md:pb-4 [&_button]:min-h-11 [&_button]:rounded-xl [&_button]:px-4 [&_button]:text-sm [&_button]:font-semibold">
          {canSendNow ? <Button type="button" variant="ghost" className="me-auto px-2.5 text-muted-foreground" aria-label="Send invoice instead" disabled={busy} onClick={onSendInstead}><Send className="size-4" aria-hidden="true" /><span className="max-sm:sr-only">Send instead</span></Button> : <span className="me-auto" />}
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="button" className={ERP_FOREST_ACTION_BTN} disabled={busy || !reason.trim()} onClick={onConfirm}>
            {busy ? "Saving…" : <>Move to {toLabel}<ArrowRight className="size-[18px]" strokeWidth={2.2} aria-hidden="true" /></>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
