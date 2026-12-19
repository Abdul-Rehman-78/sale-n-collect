"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowDownLeft, ArrowUpDown, ArrowUpRight } from "lucide-react";
import { motion } from "framer-motion";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { useDragSelect } from "@/components/collections/use-drag-select";
import { amountText } from "@/components/collections/bank-statements/review/review-summary";
import { channelCode, channelLabel, dayLabelCell, dayLabelLong, decodeEntities, type DayGroup } from "@/lib/bank-statement/review-model";
import { cn } from "@/lib/utils";
import type { BankStatementTransaction } from "@/types/database";
import {
  POP_OFF as SHARED_POP_OFF,
  POP_ON as SHARED_POP_ON,
  POP_TRANSITION as SHARED_POP_TRANSITION,
  ROW_SLIDE_CSS,
  rowSelectStyle,
} from "@/components/ui/row-select-motion";

type Row = BankStatementTransaction;

/** A ticked row's highlight slides in from the left: the background band grows from 0% to full width. */
const ROW_SELECT_STYLE: CSSProperties = rowSelectStyle("#F4F1FF");
export { ROW_SLIDE_CSS };
const POP_ON = SHARED_POP_ON;
const POP_OFF = SHARED_POP_OFF;
const POP_TRANSITION = SHARED_POP_TRANSITION;


export const FLAG_LABEL: Record<string, string> = {
  bad_date: "Date",
  bad_amount: "Amount",
  both_amounts: "Debit & credit",
  no_amount: "No amount",
  duplicate: "Duplicate",
};

/** Flags are stored as a comma-separated string on each row. */
export const flagList = (row: Pick<BankStatementTransaction, "flags">) => (row.flags ? row.flags.split(",").filter(Boolean) : []);

const CELL = "border-b border-r border-[var(--color-border-subtle)] px-3";
const HEAD = "border-b-2 border-r border-[#C9C6BC] px-3 text-[11px] font-bold uppercase tracking-[0.05em] dark:border-[#525252]";

type DragSelect = ReturnType<typeof useDragSelect>;

export function ReviewGrid({
  groups,
  activeId,
  selectedIds,
  pageAllSelected,
  reduceMotion,
  dragSelect,
  onActivate,
  onToggleRow,
  onTogglePage,
  renderClient,
  renderBalance,
  fill = false,
}: {
  /** Fill the height of the parent (full-screen view) instead of capping the height. */
  fill?: boolean;
  groups: DayGroup<Row>[];
  activeId: string | null;
  selectedIds: ReadonlySet<string>;
  pageAllSelected: boolean;
  reduceMotion: boolean | null;
  dragSelect: DragSelect;
  onActivate: (id: string) => void;
  onToggleRow: (id: string) => void;
  onTogglePage: () => void;
  renderClient: (row: Row) => ReactNode;
  /** Replaces the statement balance cell for rows that return content (null keeps the statement balance). */
  renderBalance?: (row: Row) => ReactNode | null;
}) {
  return (
    <div className={cn(fill ? "h-full min-h-0" : "-mx-3 max-h-[min(640px,72vh)] sm:-mx-5", "overflow-auto border-y border-[#DAD7CD] bg-card dark:border-[#383838]")}>
      <table className="w-full min-w-[960px] table-fixed border-collapse text-sm">
        <colgroup>
          <col style={{ width: 38 }} />
          <col style={{ width: 46 }} />
          <col style={{ width: 96 }} />
          <col />
          <col style={{ width: 102 }} />
          <col style={{ width: 120 }} />
          <col style={{ width: 120 }} />
          <col style={{ width: 120 }} />
          <col style={{ width: 214 }} />
        </colgroup>
        <thead className="sticky top-0 z-[3] bg-[#EFEDE6] text-[#4A4943] dark:bg-[#242424] dark:text-foreground">
          <tr className="h-[42px]">
            <th className={cn(HEAD, "px-0 text-center")}>
              <span className="flex justify-center">
                <Checkbox checked={pageAllSelected} onCheckedChange={onTogglePage} aria-label="Select all rows on this page" />
              </span>
            </th>
            <th className={cn(HEAD, "px-0 text-center")}>#</th>
            <th className={cn(HEAD, "text-left")}>
              <span className="inline-flex items-center gap-1.5">
                Date <ArrowUpDown className="size-3" aria-hidden />
              </span>
            </th>
            <th className={cn(HEAD, "text-left")}>Description</th>
            <th className={cn(HEAD, "text-left")}>Reference</th>
            <th className={cn(HEAD, "bg-emerald-100/80 text-right text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300")}>
              <span className="inline-flex items-center gap-1.5">
                <ArrowDownLeft className="size-3" aria-hidden /> Collected (Cr)
              </span>
            </th>
            <th className={cn(HEAD, "bg-rose-100/80 text-right text-rose-800 dark:bg-rose-950/50 dark:text-rose-300")}>
              <span className="inline-flex items-center gap-1.5">
                <ArrowUpRight className="size-3" aria-hidden /> Paid out (Dr)
              </span>
            </th>
            <th className={cn(HEAD, "text-right")}>Balance</th>
            <th className={cn(HEAD, "border-r-0 text-left")}>Client</th>
          </tr>
        </thead>
        <tbody>
          {groups.length === 0 ? (
            <tr>
              <td colSpan={9} className="px-4 py-14 text-center text-sm text-muted-foreground">
                No rows match. Try another tab or clear the day filter.
              </td>
            </tr>
          ) : null}
          {groups.map((group, index) => (
            <DayBlock
              key={`${group.date ?? "no-date"}-${group.rows[0]?.id ?? index}`}
              group={group}
              activeId={activeId}
              selectedIds={selectedIds}
              reduceMotion={reduceMotion}
              dragSelect={dragSelect}
              onActivate={onActivate}
              onToggleRow={onToggleRow}
              renderClient={renderClient}
              renderBalance={renderBalance}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DayBlock({
  group,
  activeId,
  selectedIds,
  reduceMotion,
  dragSelect,
  onActivate,
  onToggleRow,
  renderClient,
  renderBalance,
}: {
  group: DayGroup<Row>;
  activeId: string | null;
  selectedIds: ReadonlySet<string>;
  reduceMotion: boolean | null;
  dragSelect: DragSelect;
  onActivate: (id: string) => void;
  onToggleRow: (id: string) => void;
  renderClient: (row: Row) => ReactNode;
  renderBalance?: (row: Row) => ReactNode | null;
}) {
  const band = "h-9 border-b border-r border-[#D2CFC4] bg-[#EFEDE6] px-3 dark:border-[#383838] dark:bg-[#202020]";
  return (
    <>
      <tr>
        <td colSpan={5} className={band}>
          <span className="inline-flex items-baseline gap-3">
            <span className="text-[13px] font-semibold text-[var(--color-ink)]">{dayLabelLong(group.date)}</span>
            <span className="text-xs text-muted-foreground">
              {group.rows.length} {group.rows.length === 1 ? "transaction" : "transactions"}
            </span>
          </span>
        </td>
        <td className={cn(band, "text-right text-[12.5px] font-semibold tabular-nums text-emerald-800 dark:text-emerald-300")}>{group.credits ? amountText(group.credits) : ""}</td>
        <td className={cn(band, "text-right text-[12.5px] font-semibold tabular-nums text-rose-700 dark:text-rose-300")}>{group.debits ? amountText(group.debits) : ""}</td>
        <td colSpan={2} className={cn(band, "border-r-0")} />
      </tr>
      {group.rows.map((row) => (
        <GridRow
          key={row.id}
          row={row}
          active={activeId === row.id}
          checked={selectedIds.has(row.id)}
          reduceMotion={reduceMotion}
          dragSelect={dragSelect}
          onActivate={onActivate}
          onToggleRow={onToggleRow}
          client={renderClient(row)}
          balance={renderBalance?.(row) ?? null}
        />
      ))}
    </>
  );
}

function GridRow({
  row,
  active,
  checked,
  reduceMotion,
  dragSelect,
  onActivate,
  onToggleRow,
  client,
  balance,
}: {
  row: Row;
  active: boolean;
  checked: boolean;
  reduceMotion: boolean | null;
  dragSelect: DragSelect;
  onActivate: (id: string) => void;
  onToggleRow: (id: string) => void;
  client: ReactNode;
  balance: ReactNode;
}) {
  const isCredit = Number(row.credit) > 0;
  const isDebit = Number(row.debit) > 0;
  const flags = flagList(row);
  const flagged = flags.length > 0 && !row.ignored;
  const code = channelCode(row.description);
  const name = row.clientName || (isCredit ? channelLabel(code) : isDebit ? "Money out" : channelLabel(code));
  const raw = decodeEntities(row.description);
  const balanceNegative = row.balance !== null && Number(row.balance) < 0;
  // A click opens the full text, but only when the one-line preview is actually cut off.
  const [fullOpen, setFullOpen] = useState(false);
  const previewRef = useRef<HTMLSpanElement>(null);
  const isCut = () => {
    const el = previewRef.current;
    return Boolean(el && el.scrollWidth > el.clientWidth);
  };

  return (
    <tr
      data-row-id={row.id}
      onClick={() => onActivate(row.id)}
      style={checked && !active ? ROW_SELECT_STYLE : undefined}
      className={cn(
        "group transition-colors duration-200",
        isCredit ? "h-[58px]" : "h-[42px]",
        active ? "bg-[var(--color-lavender-soft)]" : checked ? "" : "bg-card hover:bg-[var(--color-field)]/60",
        row.ignored && "text-muted-foreground",
      )}
    >
      <td className={cn(CELL, "bg-inherit px-0 text-center")} {...dragSelect.bindCheckboxCell(row.id)}>
        <motion.span className="inline-flex" initial={false} animate={checked ? POP_ON : POP_OFF} transition={reduceMotion ? { duration: 0 } : POP_TRANSITION}>
          <Checkbox
            checked={checked}
            onCheckedChange={() => {
              if (dragSelect.consumeClick()) return;
              onToggleRow(row.id);
            }}
            aria-label={`Select row ${row.rowIndex}`}
          />
        </motion.span>
      </td>
      <td
        className={cn(
          CELL,
          "sticky left-0 z-[1] px-0 text-center text-xs font-semibold tabular-nums",
          active ? "bg-[var(--color-forest)] text-white" : "bg-[#F6F5F1] text-muted-foreground dark:bg-[#202020]",
        )}
      >
        {row.rowIndex}
      </td>
      <td className={cn(CELL, "whitespace-nowrap text-[12.5px] text-[var(--color-ink-2)]")}>{dayLabelCell(row.txnDate)}</td>
      <td className={cn(CELL, "min-w-0", flagged && !active && "bg-amber-50 dark:bg-amber-950/20")}>
        <Popover open={fullOpen} onOpenChange={(next) => setFullOpen(next && isCut())}>
          <PopoverTrigger
            type="button"
            onClick={() => onActivate(row.id)}
            aria-label={`Open row ${row.rowIndex}`}
            aria-pressed={active}
            className="flex w-full min-w-0 flex-col gap-0.5 bg-transparent p-0 text-left"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-[13px] font-semibold text-[var(--color-ink)]">{name}</span>
              <span className="shrink-0 rounded-full bg-[var(--color-field)] px-1.5 py-px font-mono text-[10.5px] font-medium text-[var(--color-ink-2)]">{code}</span>
              {flagged ? (
                <span className="shrink-0 rounded-full bg-amber-200 px-1.5 py-px text-[10.5px] font-bold text-amber-950 dark:bg-amber-900/60 dark:text-amber-100">
                  {flags.map((flag) => FLAG_LABEL[flag] ?? flag).join(", ")}
                </span>
              ) : null}
            </span>
            {isCredit ? (
              <span ref={previewRef} className="block truncate font-mono text-[11.5px] text-muted-foreground">{raw}</span>
            ) : null}
          </PopoverTrigger>
          <PopoverContent side="top" align="start" sideOffset={6} className="w-[min(26rem,calc(100vw-2rem))] gap-1.5 p-3.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.05em] text-muted-foreground">Full description</span>
            <p className="break-words font-mono text-xs leading-relaxed text-[var(--color-ink)]">{raw}</p>
          </PopoverContent>
        </Popover>
      </td>
      <td className={cn(CELL, "truncate font-mono text-xs text-muted-foreground")} title={row.reference}>{row.reference}</td>
      <td className={cn(CELL, "text-right font-semibold tabular-nums text-emerald-800 dark:text-emerald-300", isCredit && "bg-emerald-50/80 dark:bg-emerald-950/20")}>{isCredit ? amountText(Number(row.credit)) : ""}</td>
      <td className={cn(CELL, "text-right font-semibold tabular-nums text-rose-700 dark:text-rose-300", isDebit && "bg-rose-50/80 dark:bg-rose-950/20")}>{isDebit ? amountText(Number(row.debit)) : ""}</td>
      <td className={cn(CELL, "text-right tabular-nums", balance === null && balanceNegative ? "text-rose-700 dark:text-rose-300" : "text-[var(--color-ink-2)]")}>{balance ?? (row.balance === null ? "" : amountText(Number(row.balance)) || "0.00")}</td>
      <td className={cn(CELL, "border-r-0 py-1.5")}>{client}</td>
    </tr>
  );
}
