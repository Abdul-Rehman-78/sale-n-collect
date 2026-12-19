"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, ChevronDown, GripVertical } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { amountText } from "@/components/collections/bank-statements/review/review-summary";
import { BILL_KIND_LABEL, type OpenBill } from "@/lib/bank-statement/bill-allocation";
import { cn } from "@/lib/utils";

/** A bill already on the credit. `paid` bills are locked: they can be seen but not changed. */
type Allocation = { receivableId: string; amount: number; paid?: boolean; label?: string };
type Draft = Record<string, string>;

/** 2026-05-25 → 25 May 2026. Parsed as a local date so the day does not shift. */
function formatInvoiceDate(date: string | null) {
  if (!date) return "No date";
  const parsed = new Date(`${date.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

const toNumber = (value: string | undefined) => Number((value ?? "").replace(/,/g, "")) || 0;
const round2 = (value: number) => Math.round(value * 100) / 100;
/** Keeps digits and one decimal point; anything else typed is dropped. */
const cleanAmount = (value: string) => {
  const stripped = value.replace(/[^\d.]/g, "");
  const [whole = "", ...rest] = stripped.split(".");
  return rest.length ? `${whole}.${rest.join("")}` : whole;
};

/**
 * Splits one credit across the client's open bills. Ticking a bill fills it with the most it can take
 * from what is left of the credit. Partial splits can be saved; the rest stays unassigned. Paid bills are locked.
 */
export function BillAllocationControl({
  credit,
  bills,
  current,
  disabled,
  clientSelected = true,
  onSave,
}: {
  credit: number;
  /** The open bills of the selected client only. */
  bills: OpenBill[];
  current: Allocation[];
  disabled?: boolean;
  /** False until a client is chosen: the button then shows, disabled, with a hint. */
  clientSelected?: boolean;
  onSave: (allocations: Allocation[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({});
  // The popup stays where it opens, even as rows expand. The user moves it by its drag handle.
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);

  const paidAllocations = current.filter((item) => item.paid);
  const paidTotal = round2(paidAllocations.reduce((sum, item) => sum + Number(item.amount), 0));
  const hasPaid = paidAllocations.length > 0;

  const sumOf = (source: Draft) => round2(bills.reduce((total, bill) => total + (bill.receivableId in source ? toNumber(source[bill.receivableId]) : 0), 0));
  const picked = bills.filter((bill) => bill.receivableId in draft);
  const assigned = round2(paidTotal + sumOf(draft));
  const remaining = round2(credit - assigned);
  const amountsValid = picked.every((bill) => {
    const value = toNumber(draft[bill.receivableId]);
    return value > 0 && value <= bill.outstanding + 0.005;
  });
  // Partial is fine. Only more than the credit, or an invalid amount, blocks Save.
  const canSave = picked.length > 0 && amountsValid && remaining >= -0.005;
  const currentTotal = round2(current.reduce((sum, item) => sum + Number(item.amount), 0));

  function openWith(next: boolean) {
    if (next) {
      setDraft(Object.fromEntries(current.filter((item) => !item.paid).map((item) => [item.receivableId, String(Number(item.amount))])));
      setOffset({ x: 0, y: 0 });
    }
    setOpen(next);
  }

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { startX: event.clientX, startY: event.clientY, originX: offset.x, originY: offset.y };
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    setOffset({ x: drag.originX + event.clientX - drag.startX, y: drag.originY + event.clientY - drag.startY });
  }

  function endDrag() {
    dragRef.current = null;
  }

  /** The most a bill can take now: its due amount, or what is left of the credit if that is less. */
  function maxFor(bill: OpenBill, source: Draft, own: number) {
    const left = round2(credit - paidTotal - sumOf(source) + own);
    return round2(Math.max(0, Math.min(bill.outstanding, left)));
  }

  function toggle(bill: OpenBill, on: boolean) {
    setDraft((prev) => {
      const next = { ...prev };
      if (on) next[bill.receivableId] = String(maxFor(bill, prev, 0));
      else delete next[bill.receivableId];
      return next;
    });
  }

  function fillRest(bill: OpenBill) {
    setDraft((prev) => ({ ...prev, [bill.receivableId]: String(maxFor(bill, prev, toNumber(prev[bill.receivableId]))) }));
  }

  function save() {
    if (!canSave) return;
    // Paid bills go back unchanged, so the server can check they were kept.
    onSave([
      ...paidAllocations,
      ...picked.map((bill) => ({ receivableId: bill.receivableId, amount: toNumber(draft[bill.receivableId]) })),
    ]);
    setOpen(false);
  }

  function clear() {
    onSave([]);
    setOpen(false);
  }

  if (!clientSelected) {
    return (
      <button
        type="button"
        disabled
        title="Choose a client first, then link their electricity or monthly rental bills"
        className="inline-flex min-h-8 w-full min-w-0 items-center justify-between gap-1 rounded-lg border border-dashed border-[#9B8CE6] bg-[var(--color-lavender-soft)] px-2 text-left text-[12px] font-semibold text-[#2F2377] opacity-60 dark:text-[#CFC6FF]"
      >
        <span className="truncate">Link bills</span>
      </button>
    );
  }

  if (bills.length === 0 && current.length === 0) {
    return (
      <span
        title="This client has no posted electricity or monthly rental bill that is still open"
        className="block truncate text-[11px] text-muted-foreground"
      >
        No open bills for this client
      </span>
    );
  }

  const summary = current.length
    ? `${current.length} bill${current.length > 1 ? "s" : ""} · Rs ${amountText(currentTotal)}`
    : "Link bills";

  const remainingTone = Math.abs(remaining) < 0.005 ? "ok" : remaining > 0 ? "todo" : "over";

  return (
    <Popover open={open} onOpenChange={openWith}>
      <PopoverTrigger
        type="button"
        disabled={disabled}
        onClick={(event) => event.stopPropagation()}
        aria-label="Link this credit to bills"
        className="inline-flex min-h-8 w-full min-w-0 items-center justify-between gap-1 rounded-lg border border-dashed border-[#9B8CE6] bg-[var(--color-lavender-soft)] px-2 text-left text-[12px] font-semibold text-[#2F2377] disabled:opacity-60 dark:text-[#CFC6FF]"
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="size-3.5 shrink-0" aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionAvoidance={{ side: "flip", align: "shift" }}
        className="w-[min(100vw-2rem,24rem)] p-0"
        style={{ translate: `${offset.x}px ${offset.y}px` }}
        onClick={(event) => event.stopPropagation()}
      >
        {/* Drag handle: the only way the popup moves */}
        <div
          role="separator"
          aria-label="Drag to move this window"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="flex touch-none cursor-grab select-none items-center justify-center gap-1 border-b border-[#DAD7CD] py-1.5 text-[11px] font-medium text-muted-foreground active:cursor-grabbing dark:border-[#383838]"
        >
          <GripVertical className="size-3.5" aria-hidden />
          Drag to move
        </div>
        {/* Credit, assigned and remaining, always visible */}
        <div className="grid grid-cols-3 gap-px overflow-hidden rounded-t-[inherit] border-b border-[#DAD7CD] bg-[#DAD7CD] text-center dark:border-[#383838] dark:bg-[#383838]">
          <Stat label="Credit" value={`Rs ${amountText(credit)}`} />
          <Stat label="Assigned" value={`Rs ${amountText(assigned)}`} />
          <Stat
            label={remainingTone === "over" ? "Too much" : "Remaining"}
            value={`Rs ${amountText(Math.abs(remaining))}`}
            tone={remainingTone}
          />
        </div>

        <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto p-3">
          {paidAllocations.map((item) => (
            <li key={`paid-${item.receivableId}`} className="flex min-h-11 items-center gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50/60 p-2.5 dark:border-emerald-800 dark:bg-emerald-950/30">
              <div className="min-w-0 flex-1 text-left">
                <p className="truncate text-[13px] font-semibold">{item.label ?? "Paid bill"}</p>
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300">Paid · Rs {amountText(Number(item.amount))}</p>
              </div>
            </li>
          ))}
          {bills.map((bill) => {
            const on = bill.receivableId in draft;
            const value = draft[bill.receivableId] ?? "";
            const amount = toNumber(value);
            const over = on && amount > bill.outstanding + 0.005;
            return (
              <li
                key={bill.receivableId}
                className={cn(
                  "rounded-xl border p-2.5 transition-colors",
                  on ? "border-[#9B8CE6] bg-[var(--color-lavender-soft)]/60" : "border-[#DAD7CD] dark:border-[#383838]",
                )}
              >
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
                  <Checkbox checked={on} onCheckedChange={(checked) => toggle(bill, Boolean(checked))} aria-label={`Use bill ${bill.referenceNo}`} />
                  <div className="min-w-0 flex-1 text-left">
                    <p className="truncate text-[13px] font-semibold">
                      {BILL_KIND_LABEL[bill.kind]} · Invoice {bill.invoiceNo || "—"}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {formatInvoiceDate(bill.invoiceDate)} · Rs {amountText(bill.total)}
                      {bill.paid > 0.005 ? ` · Remaining Rs ${amountText(bill.outstanding)}` : ""}
                    </p>
                  </div>
                </label>
                {on ? (
                  <div className="mt-2 flex items-center gap-2 pl-7">
                    <div
                      className={cn(
                        "flex h-9 min-w-0 flex-1 items-center rounded-lg border bg-card px-2.5 focus-within:ring-2 focus-within:ring-[#9B8CE6]/40",
                        over ? "border-rose-500" : "border-[#C9C6BC] dark:border-[#525252]",
                      )}
                    >
                      <span className="mr-1.5 text-[11px] font-semibold text-muted-foreground">Rs</span>
                      <input
                        inputMode="decimal"
                        aria-label={`Amount for ${bill.referenceNo}`}
                        value={value}
                        onChange={(event) => setDraft((prev) => ({ ...prev, [bill.receivableId]: cleanAmount(event.target.value) }))}
                        className="min-w-0 flex-1 bg-transparent text-left text-[14px] font-semibold tabular-nums outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => fillRest(bill)}
                      className="min-h-9 shrink-0 rounded-lg border border-[#9B8CE6] px-2.5 text-[12px] font-semibold text-[#2F2377] hover:bg-[var(--color-lavender-soft)] dark:text-[#CFC6FF]"
                    >
                      Fill rest
                    </button>
                  </div>
                ) : null}
                {on ? (
                  <p className={cn("mt-1 pl-7 text-[11px]", over ? "font-semibold text-rose-600" : "text-muted-foreground")}>
                    {over ? `More than the Rs ${amountText(bill.outstanding)} due` : `Max Rs ${amountText(bill.outstanding)}`}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>

        <div className="flex items-center justify-between gap-2 border-t border-[#DAD7CD] p-3 dark:border-[#383838]">
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-[12px] font-semibold",
              remainingTone === "ok" && "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
              remainingTone === "todo" && "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
              remainingTone === "over" && "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300",
            )}
          >
            {remainingTone === "ok"
              ? "Fully assigned"
              : remainingTone === "todo"
                ? `Rs ${amountText(remaining)} not assigned yet`
                : `Remove Rs ${amountText(Math.abs(remaining))}`}
          </span>
          <div className="flex items-center gap-1.5">
            {current.length > 0 && !hasPaid ? (
              <button type="button" onClick={clear} className="min-h-9 rounded-lg px-2 text-[13px] font-semibold text-destructive hover:bg-muted">
                Clear
              </button>
            ) : null}
            <button
              type="button"
              onClick={save}
              disabled={!canSave}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[var(--color-forest)] px-3.5 text-[13px] font-semibold text-white disabled:opacity-50"
            >
              <Check className="size-3.5" aria-hidden /> Save
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "todo" | "over" }) {
  return (
    <div className="bg-card px-2 py-2">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">{label}</p>
      <p
        className={cn(
          "truncate text-[13px] font-bold tabular-nums",
          tone === "ok" && "text-emerald-700 dark:text-emerald-300",
          tone === "todo" && "text-amber-700 dark:text-amber-300",
          tone === "over" && "text-rose-700 dark:text-rose-300",
        )}
      >
        {value}
      </p>
    </div>
  );
}
