"use client";

import { Bookmark, BookmarkCheck, Plus, X } from "lucide-react";
import { ErpDropdown, type ErpDropdownOption } from "@/components/ui/dropdown-01";
import {
  cleanPreviousBalanceService,
  formatPreviousBalanceMonth,
  isValidPreviousBalanceMonth,
  normalizePreviousBalanceItems,
  PREVIOUS_BALANCE_SERVICE_MAX,
  previousMonthOptions,
  type PreviousBalanceItem,
} from "@/lib/collections/previous-balance";
import { formatGroupedAmount } from "@/lib/collections/recurring/bulk-from-receivables";
import { cn } from "@/lib/utils";

function sanitizeDecimalInput(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, "");
  const dot = cleaned.indexOf(".");
  return dot === -1 ? cleaned : `${cleaned.slice(0, dot + 1)}${cleaned.slice(dot + 1).replace(/\./g, "")}`;
}

export type PreviousBalanceRowDraft = {
  id: string;
  month: string;
  amountInput: string;
  /** Service for this month. Blank means the same service as the current charge. */
  service: string;
};

let draftCounter = 0;
function nextDraftId(): string {
  draftCounter += 1;
  return `prev-${draftCounter}`;
}

export function draftsFromPreviousBalance(
  items: PreviousBalanceItem[] | undefined | null,
  legacyTotal: number | undefined | null,
  referenceMonth: string,
): PreviousBalanceRowDraft[] {
  const normalized = normalizePreviousBalanceItems(items);
  if (normalized.length > 0) {
    return normalized.map((item) => ({
      id: nextDraftId(),
      month: item.month,
      amountInput: String(item.amount),
      service: item.service ?? "",
    }));
  }
  const fallback = Number(legacyTotal) || 0;
  if (fallback > 0) {
    const defaultMonth = previousMonthOptions(referenceMonth, 1)[0]?.value ?? "";
    return [{ id: nextDraftId(), month: defaultMonth, amountInput: String(fallback), service: "" }];
  }
  return [];
}

export function previousBalanceItemsFromDrafts(drafts: PreviousBalanceRowDraft[]): PreviousBalanceItem[] {
  return drafts.map((d) => {
    const service = cleanPreviousBalanceService(d.service);
    return {
      month: d.month,
      amount: Number(d.amountInput.replace(/,/g, "")) || 0,
      ...(service ? { service } : {}),
    };
  });
}

export function sumPreviousBalanceDrafts(drafts: PreviousBalanceRowDraft[]): number {
  return Math.round(
    drafts.reduce((sum, d) => sum + Math.max(0, Number(d.amountInput.replace(/,/g, "")) || 0), 0) * 100,
  ) / 100;
}

/**
 * Multi-month previous balance editor designed for the dark-forest aside panels in
 * both Pending Cash List (Receivable dialog) and Recurring Invoicing (Plan dialog).
 * Excludes the current/reference month and all future months.
 */
export function PreviousBalanceEditor({
  hasPrevious,
  onHasPreviousChange,
  rows,
  onRowsChange,
  referenceMonth,
  error,
  labelId = "previous-balance-label",
  className,
  serviceSuggestions = [],
}: {
  hasPrevious: boolean;
  onHasPreviousChange: (next: boolean) => void;
  rows: PreviousBalanceRowDraft[];
  onRowsChange: (next: PreviousBalanceRowDraft[]) => void;
  /** `YYYY-MM` of the invoice/next billing month; only strictly earlier months are selectable. */
  referenceMonth: string;
  error?: string | null;
  labelId?: string;
  className?: string;
  /** Saved service names offered in each row's "Saved" picker. Typing a custom service always works. */
  serviceSuggestions?: string[];
}) {
  const options = previousMonthOptions(referenceMonth, 24);
  const usedMonths = new Set(rows.map((r) => r.month));
  const total = sumPreviousBalanceDrafts(rows);
  const serviceOptions: ErpDropdownOption[] = Array.from(
    new Set(serviceSuggestions.map((s) => cleanPreviousBalanceService(s)).filter(Boolean)),
  )
    .slice(0, 50)
    .map((s) => ({ value: s, label: s }));

  /** Saved services with the row's current one pinned first (marked "Selected"), so the menu opens on it. */
  function rowServiceOptionsFor(current: string): ErpDropdownOption[] {
    const cleaned = cleanPreviousBalanceService(current);
    const icon = <Bookmark className="size-3.5 text-muted-foreground" aria-hidden="true" />;
    const rest = serviceOptions
      .filter((opt) => opt.value !== cleaned)
      .map((opt) => ({ ...opt, leadingIcon: icon }));
    if (!cleaned) return rest;
    const isSaved = serviceOptions.some((opt) => opt.value === cleaned);
    return [
      {
        value: cleaned,
        label: cleaned,
        description: isSaved ? "Saved service · selected" : "Typed service · selected",
        leadingIcon: <BookmarkCheck className="size-3.5 text-[var(--color-forest)]" aria-hidden="true" />,
      },
      ...rest,
    ];
  }

  function isSavedService(current: string): boolean {
    const cleaned = cleanPreviousBalanceService(current);
    return Boolean(cleaned) && serviceOptions.some((opt) => opt.value === cleaned);
  }

  function pickNextUnusedMonth(): string {
    const unused = options.find((opt) => !usedMonths.has(opt.value));
    return unused?.value ?? options[0]?.value ?? "";
  }

  function handleToggle(next: boolean) {
    onHasPreviousChange(next);
    if (next) {
      if (rows.length === 0) {
        onRowsChange([{ id: nextDraftId(), month: pickNextUnusedMonth(), amountInput: "", service: "" }]);
      }
    } else {
      onRowsChange([]);
    }
  }

  function handleAddRow() {
    const nextMonth = pickNextUnusedMonth();
    if (!nextMonth) return;
    onRowsChange([...rows, { id: nextDraftId(), month: nextMonth, amountInput: "", service: "" }]);
  }

  function handleRemoveRow(id: string) {
    const next = rows.filter((r) => r.id !== id);
    onRowsChange(next);
    if (next.length === 0) onHasPreviousChange(false);
  }

  function handleUpdateRow(id: string, patch: Partial<PreviousBalanceRowDraft>) {
    onRowsChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  const canAddMore = options.some((opt) => !usedMonths.has(opt.value));

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2">
        <p id={labelId} className="text-[13px] font-semibold">
          Previous balance?
        </p>
        <div role="group" aria-labelledby={labelId} className="flex gap-1.5">
          {([["Yes", true], ["No", false]] as const).map(([label, value]) => (
            <button
              key={label}
              type="button"
              aria-pressed={hasPrevious === value}
              onClick={() => handleToggle(value)}
              className={cn(
                "h-8 cursor-pointer rounded-full px-3.5 text-[12.5px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-lime)]",
                hasPrevious === value
                  ? "bg-white text-[var(--color-ink-solid)]"
                  : "bg-white/10 text-white hover:bg-white/20",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {hasPrevious ? (
        <div className="mt-2.5 space-y-2">
          {rows.map((row) => {
            const monthInvalid = Boolean(row.month && !isValidPreviousBalanceMonth(row.month, referenceMonth));
            const rowOptions: ErpDropdownOption[] = [
              ...(monthInvalid
                ? [{ value: row.month, label: `${formatPreviousBalanceMonth(row.month, "short")} (invalid)` }]
                : []),
              ...options
                .filter((opt) => opt.value === row.month || !usedMonths.has(opt.value))
                .map((opt) => ({ value: opt.value, label: opt.shortLabel })),
            ];
            const monthShort = formatPreviousBalanceMonth(row.month, "short");
            return (
              <div key={row.id} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <ErpDropdown
                    value={row.month}
                    options={rowOptions}
                    onChange={(month) => handleUpdateRow(row.id, { month })}
                    aria-label="Previous balance month"
                    size="sm"
                    compact
                    minMenuWidth={152}
                    popupClassName="max-h-60"
                    className={cn(
                      "h-8 w-[108px] shrink-0 rounded-xl border bg-white/12 px-2.5 text-[12px] font-medium text-white shadow-none hover:bg-white/20 hover:text-white focus-visible:ring-[var(--color-lime)] [&_svg]:text-white/80",
                      monthInvalid ? "border-[#ffb4a8]" : "border-white/20",
                    )}
                  />
                  <div className="flex min-w-0 flex-1 items-baseline gap-1.5 border-b border-white/35 pb-0.5 focus-within:border-[var(--color-lime)]">
                    <span className="text-[11px] font-semibold text-white/70">PKR</span>
                    <input
                      aria-label={`Previous balance amount for ${monthShort}`}
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0"
                      value={formatGroupedAmount(row.amountInput)}
                      onChange={(e) => handleUpdateRow(row.id, { amountInput: sanitizeDecimalInput(e.target.value) })}
                      className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] font-semibold tabular-nums text-white outline-none placeholder:text-white/40"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveRow(row.id)}
                    aria-label={`Remove ${monthShort} previous balance`}
                    className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-white/65 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-[var(--color-lime)]"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex min-h-11 items-center gap-1.5 border-b border-white/35 pb-0.5 focus-within:border-[var(--color-lime)] md:min-h-8">
                  <input
                    aria-label={`Service for ${monthShort}`}
                    placeholder="Same as current service"
                    autoComplete="off"
                    maxLength={PREVIOUS_BALANCE_SERVICE_MAX}
                    value={row.service}
                    onChange={(e) => handleUpdateRow(row.id, { service: e.target.value })}
                    className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] font-medium text-white outline-none placeholder:text-white/40"
                  />
                  {isSavedService(row.service) ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--color-lime)] px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#1d2b24]">
                      <BookmarkCheck className="size-3" aria-hidden="true" />
                      Saved
                    </span>
                  ) : null}
                  {serviceOptions.length > 0 ? (
                    <span className="size-7 shrink-0">
                      <ErpDropdown
                        value={cleanPreviousBalanceService(row.service)}
                        options={rowServiceOptionsFor(row.service)}
                        onChange={(service) => handleUpdateRow(row.id, { service })}
                        placeholder="Saved"
                        triggerLabel="Pick saved"
                        iconOnly
                        leadingIcon={<Bookmark className="size-3.5" aria-hidden="true" />}
                        aria-label={`Pick a saved service for ${monthShort}`}
                        size="sm"
                        compact
                        minMenuWidth={240}
                        popupClassName="max-h-60"
                        className="size-7 min-h-7 !grid-cols-1 !gap-0 place-items-center rounded-full border border-white/20 bg-white/12 !p-0 text-white shadow-none hover:bg-white/20 hover:text-white focus-visible:ring-[var(--color-lime)]"
                      />
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}

          <div className="flex items-center justify-between gap-2 pt-0.5">
            {canAddMore ? (
              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11.5px] font-semibold text-white/90 transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-[var(--color-lime)]"
              >
                <Plus className="size-3" aria-hidden="true" />
                Add month
              </button>
            ) : (
              <span />
            )}
            {rows.length > 1 ? (
              <span className="text-[11.5px] font-medium tabular-nums text-white/80">
                Prev: PKR {formatGroupedAmount(String(total)) || "0"}
              </span>
            ) : null}
          </div>

          {error ? (
            <span role="alert" className="block text-[11.5px] font-medium text-[#ffb4a8]">
              {error}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
