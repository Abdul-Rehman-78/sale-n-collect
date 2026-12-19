"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { formatPrintDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

function parseIso(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y || 2000, (m || 1) - 1, d || 1);
}

function toIsoLocal(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMonthDays(year: number, month: number) {
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const startPad = (first.getDay() + 6) % 7;
  const days: (number | null)[] = [];
  for (let i = 0; i < startPad; i++) days.push(null);
  for (let day = 1; day <= last.getDate(); day++) days.push(day);
  return days;
}

export function DatePickerField({
  id,
  name,
  value,
  defaultValue = "",
  onChange,
  className,
  disabled = false,
  futureYears = 0,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (iso: string) => void;
  className?: string;
  disabled?: boolean;
  /** Financial years can include future periods; invoice pickers retain their defaults. */
  futureYears?: number;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const controlled = value !== undefined;
  const [internal, setInternal] = useState(defaultValue);
  const selected = controlled ? value : internal;
  const [open, setOpen] = useState(false);

  const selectedDate = parseIso(selected || toIsoLocal(new Date()));
  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());

  useEffect(() => {
    if (!selected) return;
    const d = parseIso(selected);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }, [selected]);

  const days = useMemo(() => getMonthDays(viewYear, viewMonth), [viewYear, viewMonth]);
  const years = useMemo(() => {
    const current = new Date().getFullYear();
    const recent = Array.from({ length: 5 + futureYears }, (_, i) => current - 4 + i);
    const selectedYear = selected ? parseIso(selected).getFullYear() : current;
    if (!recent.includes(selectedYear)) {
      return [...recent, selectedYear].sort((a, b) => a - b);
    }
    return recent;
  }, [selected, futureYears]);

  function commit(iso: string) {
    if (!controlled) setInternal(iso);
    onChange?.(iso);
    setOpen(false);
  }

  function shiftMonth(delta: number) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  return (
    <>
      {name ? <input type="hidden" name={name} value={selected} /> : null}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          disabled={disabled}
          id={id}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedBy}
          className={cn(
            "flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-border bg-transparent px-2.5 text-start text-sm transition-colors outline-none hover:bg-muted/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-[var(--color-field)]",
            className
          )}
        >
          <span className={cn("truncate tabular-nums", !selected && "text-muted-foreground")}>
            {selected ? formatPrintDate(selected) : "Select date"}
          </span>
          <CalendarIcon className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(100vw-2rem,18rem)] p-3">
          <div className="mb-3 flex items-center gap-1">
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => shiftMonth(-1)} aria-label="Previous month">
              <ChevronLeft className="size-4" />
            </Button>
            <ErpDropdown
              value={String(viewMonth)}
              aria-label="Month"
              size="sm"
              minMenuWidth={140}
              className="min-w-0 flex-1"
              options={MONTHS.map((label, index) => ({ value: String(index), label }))}
              onChange={(next) => setViewMonth(Number(next))}
            />
            <ErpDropdown
              value={String(viewYear)}
              aria-label="Year"
              size="sm"
              minMenuWidth={88}
              className="w-[5.5rem] shrink-0"
              options={years.map((year) => ({ value: String(year), label: String(year) }))}
              onChange={(next) => setViewYear(Number(next))}
            />
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => shiftMonth(1)} aria-label="Next month">
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted-foreground">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {days.map((day, index) => {
              if (!day) return <div key={`pad-${index}`} />;
              const iso = toIsoLocal(new Date(viewYear, viewMonth, day));
              const isSelected = iso === selected;
              const isToday = iso === toIsoLocal(new Date());
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => commit(iso)}
                  className={cn(
                    "flex h-8 items-center justify-center rounded-md text-sm tabular-nums transition-colors",
                    isSelected
                      ? "bg-primary text-primary-foreground"
                      : isToday
                        ? "border border-border bg-muted/60 hover:bg-muted"
                        : "hover:bg-muted"
                  )}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}

/** Month-only picker (value `YYYY-MM`), styled like DatePickerField. */
export function MonthPickerField({
  id,
  value,
  onChange,
  className,
  disabled = false,
  disabledMonths,
}: {
  id?: string;
  value: string;
  onChange: (yearMonth: string) => void;
  className?: string;
  disabled?: boolean;
  /** Months (YYYY-MM) that cannot be picked, e.g. already billed. */
  disabledMonths?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => (value ? Number(value.split("-")[0]) : new Date().getFullYear()));
  const selectedYear = value ? Number(value.split("-")[0]) : null;
  const selectedMonth = value ? Number(value.split("-")[1]) - 1 : null;

  useEffect(() => {
    if (selectedYear) setYear(selectedYear);
  }, [selectedYear]);

  const years = useMemo(() => {
    const current = new Date().getFullYear();
    const recent = Array.from({ length: 11 }, (_, i) => current - 5 + i);
    if (selectedYear && !recent.includes(selectedYear)) return [...recent, selectedYear].sort((a, b) => a - b);
    return recent;
  }, [selectedYear]);

  const label = value && selectedMonth !== null ? `${MONTHS[selectedMonth]} ${selectedYear}` : "";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        id={id}
        className={cn(
          "flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-border bg-transparent px-2.5 text-start text-sm transition-colors outline-none hover:bg-muted/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-[var(--color-field)]",
          className
        )}
      >
        <span className={cn("truncate tabular-nums", !label && "text-muted-foreground")}>{label || "Select month"}</span>
        <CalendarIcon className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(100vw-2rem,18rem)] p-3">
        <div className="mb-3 flex items-center gap-1">
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => setYear((y) => y - 1)} aria-label="Previous year">
            <ChevronLeft className="size-4" />
          </Button>
          <ErpDropdown
            value={String(year)}
            aria-label="Year"
            size="sm"
            minMenuWidth={88}
            className="min-w-0 flex-1"
            options={years.map((y) => ({ value: String(y), label: String(y) }))}
            onChange={(next) => setYear(Number(next))}
          />
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => setYear((y) => y + 1)} aria-label="Next year">
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {MONTHS.map((name, index) => {
            const isSelected = year === selectedYear && index === selectedMonth;
            const monthValue = `${year}-${String(index + 1).padStart(2, "0")}`;
            const frozen = Boolean(disabledMonths?.includes(monthValue));
            return (
              <button
                key={name}
                type="button"
                disabled={frozen}
                title={frozen ? "Already billed for this customer" : undefined}
                onClick={() => {
                  onChange(monthValue);
                  setOpen(false);
                }}
                className={cn(
                  "flex h-9 items-center justify-center rounded-md text-sm transition-colors",
                  frozen
                    ? "cursor-not-allowed text-muted-foreground/50 line-through hover:bg-transparent"
                    : isSelected
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-muted"
                )}
              >
                {name.slice(0, 3)}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
