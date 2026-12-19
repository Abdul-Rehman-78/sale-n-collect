"use client";

import { CalendarRange } from "lucide-react";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { todayIso } from "@/lib/format";
import type {
  FinanceCompareMode,
  FinanceFilters,
  FinancePeriodKind,
  FinanceTrendType,
  PartyFilterOption,
} from "@/lib/insights/finance/types";
import { ERP_SEGMENT_STRIP, ERP_TOOLBAR_CONTROL, erpSegmentButtonClass } from "@/lib/erp-pill-styles";
import { cn } from "@/lib/utils";

export const PERIOD_OPTIONS: { value: FinancePeriodKind; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "ytd", label: "YTD" },
  { value: "custom", label: "Custom" },
];

/** Period change patch; a custom range without dates defaults to month-to-date. */
export function buildPeriodPatch(
  period: FinancePeriodKind,
  current: Pick<FinanceFilters, "from" | "to">,
  today: string
): Partial<FinanceFilters> {
  if (period === "custom" && (!current.from || !current.to)) {
    return { period, from: current.from ?? `${today.slice(0, 8)}01`, to: current.to ?? today };
  }
  return { period };
}

export const COMPARE_OPTIONS: { value: FinanceCompareMode; label: string }[] = [
  { value: "prior_period", label: "Prior period" },
  { value: "prior_year", label: "Last year" },
];

const SCOPE_OPTIONS: { value: FinanceTrendType; label: string }[] = [
  { value: "sales", label: "Sales" },
  { value: "purchases", label: "Purchases" },
];

const PARTY_ALL = "";

const dropdownClass = cn(ERP_TOOLBAR_CONTROL, "w-auto shrink-0");

const inputClass =
  "h-11 rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 text-sm text-[var(--color-ink)] outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-[var(--color-violet-deep)] focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)]/30 sm:h-9";

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <span className="text-xs font-medium text-[var(--color-ink-3)]">{label}</span>
      <div
        role="group"
        aria-label={label}
        className={cn(ERP_SEGMENT_STRIP, "scrollbar-hide inline-flex max-w-full overflow-x-auto")}
      >
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option.value)}
              className={erpSegmentButtonClass(selected, "shrink-0 px-3 text-sm md:text-xs")}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Props = {
  filters: FinanceFilters;
  fyId: string;
  financialYearOptions: { value: string; label: string }[];
  partyOptions: PartyFilterOption[];
  onChange: (patch: Partial<FinanceFilters>) => void;
  className?: string;
};

export function FinanceInsightsFilterBar({
  filters,
  fyId,
  financialYearOptions,
  partyOptions,
  onChange,
  className,
}: Props) {
  const isSales = filters.trendType === "sales";
  const today = todayIso();

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[color-mix(in_oklab,var(--color-ink)_3%,var(--card))] p-3 sm:p-2.5",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <SegmentedControl
          label="Scope"
          options={SCOPE_OPTIONS}
          value={filters.trendType}
          onChange={(trendType) =>
            onChange({
              trendType,
              vendorId: null,
              detailTab: trendType === "sales" ? "invoices" : "pos",
              agingBucket: null,
              selectedMonth: null,
            })
          }
        />
        {/* Desktop shows the period pill in the app header; keep it here on phones. */}
        <div className="md:hidden">
          <SegmentedControl
            label="Period"
            options={PERIOD_OPTIONS}
            value={filters.period}
            onChange={(period) => onChange(buildPeriodPatch(period, filters, today))}
          />
        </div>
        <SegmentedControl
          label="Compare"
          options={COMPARE_OPTIONS}
          value={filters.compare}
          onChange={(compare) => onChange({ compare })}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {financialYearOptions.length ? (
          <ErpDropdown
            aria-label="Financial year"
            size="sm"
            compact
            truncateLabel
            className={dropdownClass}
            value={fyId}
            options={financialYearOptions}
            onChange={(v) => onChange({ fyId: v, selectedMonth: null })}
          />
        ) : null}
        <ErpDropdown
          aria-label={isSales ? "Customer" : "Vendor"}
          size="sm"
          compact
          truncateLabel
          className={cn(dropdownClass, "max-w-full sm:max-w-[14rem]")}
          value={filters.vendorId ?? PARTY_ALL}
          options={[
            { value: PARTY_ALL, label: isSales ? "All customers" : "All vendors" },
            ...partyOptions.map((p) => ({ value: p.id, label: p.name })),
          ]}
          onChange={(v) => onChange({ vendorId: v === PARTY_ALL ? null : v })}
        />

        {filters.period === "month" ? (
          <label className="flex items-center gap-2 text-sm text-[var(--color-ink-2)]">
            <CalendarRange className="size-4 shrink-0" aria-hidden />
            <span className="sr-only sm:not-sr-only">Month</span>
            <input
              type="month"
              aria-label="Month"
              className={inputClass}
              value={filters.month ?? today.slice(0, 7)}
              max={today.slice(0, 7)}
              onChange={(e) => e.target.value && onChange({ month: e.target.value })}
            />
          </label>
        ) : null}

        {filters.period === "custom" ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--color-ink-2)]">
            <CalendarRange className="size-4 shrink-0" aria-hidden />
            <label className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-[var(--color-ink-3)]">From</span>
              <input
                type="date"
                aria-label="From date"
                className={inputClass}
                value={filters.from ?? ""}
                max={filters.to ?? today}
                onChange={(e) => e.target.value && onChange({ from: e.target.value })}
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-[var(--color-ink-3)]">To</span>
              <input
                type="date"
                aria-label="To date"
                className={inputClass}
                value={filters.to ?? ""}
                min={filters.from ?? undefined}
                max={today}
                onChange={(e) => e.target.value && onChange({ to: e.target.value })}
              />
            </label>
          </div>
        ) : null}
      </div>
    </div>
  );
}
