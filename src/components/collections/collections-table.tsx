"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { PlatformListFooter } from "@/components/platform/platform-list-footer";
import { PLATFORM_PAGE_SIZE_OPTIONS, PLATFORM_TOOLBAR_CONTROL } from "@/components/platform/platform-list-toolbar";
import { PlatformTableShell } from "@/components/platform/platform-table";
import { ERP_FOREST_DROPDOWN, RECEIVABLE_WORKSPACE_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import {
  COLLECTIONS_ROW_FOCUS,
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_CHECK_CELL,
  COLLECTIONS_TABLE_CHECK_HEAD,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
  COLLECTIONS_TOOLBAR_BTN,
  COLLECTIONS_TOOLBAR_DESTRUCTIVE_BTN,
  COLLECTIONS_TOOLBAR_DIVIDER,
  COLLECTIONS_TOOLBAR_ICON_BTN,
  COLLECTIONS_TOOLBAR_SEARCH_INPUT,
  COLLECTIONS_TOOLBAR_SEARCH_WRAP,
  collectionsDisplayDate,
  collectionsTableRowClass,
  selectFillClass,
} from "@/components/collections/collections-table-classes";
import { cn } from "@/lib/utils";

export {
  COLLECTIONS_ROW_FOCUS,
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_CHECK_CELL,
  COLLECTIONS_TABLE_CHECK_HEAD,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
  COLLECTIONS_TOOLBAR_BTN,
  COLLECTIONS_TOOLBAR_DESTRUCTIVE_BTN,
  COLLECTIONS_TOOLBAR_DIVIDER,
  COLLECTIONS_TOOLBAR_ICON_BTN,
  COLLECTIONS_TOOLBAR_SEARCH_INPUT,
  COLLECTIONS_TOOLBAR_SEARCH_WRAP,
  collectionsDisplayDate,
  collectionsTableRowClass,
  selectFillClass,
};

/** Checkbox pop when a row flips: a quick overshoot up on select, a dip on deselect. */
const POP_ON = { scale: [0.8, 1.18, 1] };
const POP_OFF = { scale: [1, 0.88, 1] };
const POP_TRANSITION = { duration: 0.34, ease: "easeOut" as const };

export const COLLECTIONS_TOOLBAR_CONTROL = cn(
  PLATFORM_TOOLBAR_CONTROL,
  "h-11 min-h-11 gap-2 rounded-[12px] px-3 text-sm shadow-none md:h-10 md:min-h-10",
  ERP_FOREST_DROPDOWN,
);

export const COLLECTIONS_SELECTION_CLEAR_BTN =
  "h-10 min-h-10 shrink-0 rounded-[12px] px-3 text-sm font-medium text-foreground/80 shadow-none hover:bg-card/60 hover:text-foreground";
export const COLLECTIONS_SELECTION_SECONDARY_BTN =
  "h-10 min-h-10 gap-1.5 rounded-[12px] border-[var(--color-border-subtle)] bg-card px-3.5 text-sm font-medium text-foreground shadow-none hover:bg-card/85";
export const COLLECTIONS_SELECTION_PRIMARY_BTN = cn(
  "h-10 min-h-10 gap-1.5 rounded-[12px] px-3.5 text-sm font-medium shadow-none",
  RECEIVABLE_WORKSPACE_ACTION_BTN,
);

/** Checkbox pop when a row flips: a quick overshoot on select, a dip on deselect. */
export function SelectPop({ selected, children }: { selected: boolean; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.span
      className="inline-flex"
      initial={false}
      animate={selected ? POP_ON : POP_OFF}
      transition={reduceMotion ? { duration: 0 } : POP_TRANSITION}
    >
      {children}
    </motion.span>
  );
}

/** Sticky top card header housing toolbar controls, filter chips, and selection actions. */
export function CollectionsTableStickyBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="sticky top-[calc(var(--topbar-height-mobile)-4rem)] z-10 bg-[var(--color-canvas)] md:top-[var(--erp-sticky-top,-1.5rem)]">
      <div className={cn("space-y-2.5 rounded-t-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-3 shadow-[0_1px_2px_rgba(19,19,19,0.03)] md:px-4 md:py-3", className)}>
        {children}
      </div>
    </div>
  );
}

/** Inline bulk-selection bar placed inside CollectionsTableStickyBar. */
export function CollectionsSelectionBar({
  children,
  className,
  "aria-label": ariaLabel,
}: {
  children: ReactNode;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
      className={cn("rounded-[14px] bg-[var(--color-violet-soft)]/50 px-3 py-2.5 dark:bg-[var(--color-violet-deep)]/15", className)}
    >
      {children}
    </div>
  );
}

/** Compact single-line selection summary ("3 selected · Rs 15,000") shared across collections tables. */
export function CollectionsSelectionSummary({ count, total, large = false }: { count: number; total: string; large?: boolean }) {
  return (
    <div className="flex items-baseline gap-2.5 ps-1">
      <span className={cn("font-semibold tabular-nums text-foreground", large ? "text-base" : "text-sm")}>
        {count.toLocaleString("en-PK")} selected
      </span>
      <span aria-hidden className="text-muted-foreground/50">·</span>
      <span className={cn("font-medium tabular-nums text-foreground/85", large ? "text-base" : "text-sm")}>{total}</span>
    </div>
  );
}

/** Connected bottom desktop table shell matching Pending Cash List. */
export function CollectionsTableBodyShell({
  children,
  dragging = false,
  minWidth = 850,
  ariaLabel,
  className,
}: {
  children: ReactNode;
  dragging?: boolean;
  minWidth?: number;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "hidden overflow-hidden rounded-b-[var(--radius-card)] border border-t-0 border-[var(--color-border-subtle)] bg-card md:block",
        dragging && "select-none",
        className,
      )}
    >
      <PlatformTableShell embedded minWidth={minWidth} className="scrollbar-hide" aria-label={ariaLabel}>
        {children}
      </PlatformTableShell>
    </div>
  );
}

/** Connected bottom container for empty, error, or unavailable table states. */
export function CollectionsTableStateBox({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-b-[var(--radius-card)] border border-t-0 border-[var(--color-border-subtle)] bg-card", className)}>
      {children}
    </div>
  );
}

/** Pagination footer sitting below the table card, matching Pending Cash List. */
export function CollectionsTablePagination({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
  disabled,
  note,
  pageSizeLabel = "Rows per page",
  selectClassName,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  onPageSize: (size: string) => void;
  disabled?: boolean;
  note?: string;
  pageSizeLabel?: string;
  /** Extra classes for the rows-per-page trigger. */
  selectClassName?: string;
}) {
  return (
    <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center">
      <div className="flex-1 [&_nav_button]:min-h-11 [&_nav_button]:min-w-11">
        <PlatformListFooter page={page} pageSize={pageSize} total={total} onPage={onPage} />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 md:justify-end">
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
        <ErpDropdown
          value={String(pageSize)}
          options={[...PLATFORM_PAGE_SIZE_OPTIONS]}
          onChange={onPageSize}
          aria-label={pageSizeLabel}
          className={cn("min-h-11 w-28 self-center rounded-xl", selectClassName)}
          compact
          matchTriggerWidth
          disabled={disabled}
        />
      </div>
    </div>
  );
}

export type CollectionsStatusTone = "success" | "warning" | "info" | "violet" | "danger" | "muted";

const STATUS_TONE_CLASS: Record<CollectionsStatusTone, string> = {
  success: "text-[var(--color-success-ink)] bg-[var(--color-success-ink)]/10",
  warning: "text-[var(--color-warning-ink)] bg-[var(--color-warning-ink)]/10",
  info: "text-blue-700 bg-blue-50 dark:text-blue-300 dark:bg-blue-950/40",
  violet: "text-violet-700 bg-violet-50 dark:text-violet-300 dark:bg-violet-950/40",
  danger: "text-destructive bg-destructive/10",
  muted: "text-muted-foreground bg-[var(--color-field)]",
};

/** Pill status badge with dot — matches Pending Cash List workspace status pills. */
export function CollectionsStatusPill({
  label,
  tone,
  className,
}: {
  label: string;
  tone: CollectionsStatusTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
        STATUS_TONE_CLASS[tone],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {label}
    </span>
  );
}

/** Due date cell with overdue/due-today indicator, matching Pending Cash List. */
export function CollectionsDueCell({
  dueDate,
  overdue,
  overdueDays,
  dueToday = false,
}: {
  dueDate: string | null;
  overdue: boolean;
  overdueDays: number;
  dueToday?: boolean;
}) {
  return (
    <div className="space-y-1 whitespace-nowrap text-xs">
      <p className={cn("text-sm tabular-nums", overdue && "text-destructive")}>{collectionsDisplayDate(dueDate)}</p>
      {overdue && overdueDays > 0 ? (
        <p className="tabular-nums text-destructive">
          {overdueDays.toLocaleString("en-PK")} {overdueDays === 1 ? "day" : "days"} overdue
        </p>
      ) : dueToday ? (
        <p className="font-medium text-[var(--color-warning-ink)]">Due today</p>
      ) : null}
    </div>
  );
}
