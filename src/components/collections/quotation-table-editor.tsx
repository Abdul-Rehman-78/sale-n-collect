"use client";

import { Bold, Plus, Trash2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { quotationAmountColumnIndex, type QuotationTable } from "@/lib/collections/quotation-table";

function formatAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "");
  const [whole = "", ...rest] = cleaned.split(".");
  const grouped = whole.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return rest.length ? `${grouped}.${rest.join("").slice(0, 2)}` : grouped;
}

const FIELD = "min-h-12 rounded-2xl border-0 bg-[var(--color-field)] px-4 text-[15px]";

/** Column chips + one labelled card per line (replaces the spreadsheet grid). */
export function QuotationTableEditor({
  value,
  onChange,
}: {
  value: QuotationTable;
  onChange: (next: QuotationTable) => void;
}) {
  const amountIndex = quotationAmountColumnIndex(value);

  return (
    <div className="min-w-0 space-y-4">
      <div className="space-y-3 rounded-[18px] bg-[var(--color-field)] p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Columns</p>
        <div className="flex flex-wrap items-center gap-2">
          {value.columns.map((column, columnIndex) => (
            <span key={`col-${columnIndex}`} className="inline-flex min-h-11 items-center rounded-full border border-border bg-card pl-4">
              <input
                value={column.name}
                onChange={(event) => onChange({
                  ...value,
                  columns: value.columns.map((item, index) => index === columnIndex ? { ...item, name: event.target.value } : item),
                })}
                style={{ width: `${Math.max(5, column.name.length + 1)}ch` }}
                className={cn("min-w-0 border-0 bg-transparent p-0 text-sm text-foreground outline-none focus-visible:ring-0", column.bold ? "font-bold" : "font-medium")}
                aria-label={`Column ${columnIndex + 1} name`}
              />
              <button
                type="button"
                onClick={() => onChange({
                  ...value,
                  columns: value.columns.map((item, index) => index === columnIndex ? { ...item, bold: !item.bold } : item),
                })}
                aria-pressed={column.bold}
                aria-label={`Bold header for ${column.name || `column ${columnIndex + 1}`}`}
                title="Bold header when printed"
                className={cn("ml-1 flex size-9 items-center justify-center rounded-full", column.bold ? "text-[var(--color-forest)]" : "text-muted-foreground")}
              >
                <Bold className="size-4" />
              </button>
              {value.columns.length > 1 ? (
                <button
                  type="button"
                  onClick={() => onChange({
                    columns: value.columns.filter((_, index) => index !== columnIndex),
                    rows: value.rows.map((row) => row.filter((_, index) => index !== columnIndex)),
                  })}
                  aria-label={`Remove ${column.name || `column ${columnIndex + 1}`}`}
                  className="flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-destructive"
                >
                  <X className="size-4" />
                </button>
              ) : <span className="pr-3" />}
            </span>
          ))}
          {value.columns.length < 6 ? (
            <button
              type="button"
              onClick={() => onChange({
                columns: [...value.columns, { name: `Column ${value.columns.length + 1}`, bold: true }],
                rows: value.rows.map((row) => [...row, ""]),
              })}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-muted-foreground/50 px-4 text-sm font-semibold"
            >
              <Plus className="size-4" />Add column
            </button>
          ) : null}
        </div>
      </div>

      <div className="space-y-3">
        {value.rows.map((row, rowIndex) => (
          <div key={`row-${rowIndex}`} className="space-y-3 rounded-[20px] border border-[var(--color-border-subtle)] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">Line {rowIndex + 1}</span>
              {value.rows.length > 1 ? (
                <button
                  type="button"
                  onClick={() => onChange({ ...value, rows: value.rows.filter((_, index) => index !== rowIndex) })}
                  aria-label={`Remove line ${rowIndex + 1}`}
                  className="-mr-2 -my-2 flex size-11 items-center justify-center rounded-full text-destructive"
                >
                  <Trash2 className="size-[18px]" />
                </button>
              ) : null}
            </div>
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(11rem,1fr))]">
              {value.columns.map((column, columnIndex) => {
                const isAmount = columnIndex === amountIndex;
                return (
                  <label key={`${rowIndex}-${columnIndex}`} className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-foreground/80">
                    {column.name || `Column ${columnIndex + 1}`}
                    <Input
                      value={row[columnIndex] ?? ""}
                      inputMode={isAmount ? "decimal" : "text"}
                      placeholder={isAmount ? "0" : ""}
                      autoComplete="off"
                      onChange={(event) => {
                        const next = isAmount ? formatAmountInput(event.target.value) : event.target.value;
                        onChange({
                          ...value,
                          rows: value.rows.map((currentRow, index) => index === rowIndex
                            ? currentRow.map((cell, cellIndex) => cellIndex === columnIndex ? next : cell)
                            : currentRow),
                        });
                      }}
                      className={cn(FIELD, isAmount && "text-right tabular-nums")}
                    />
                  </label>
                );
              })}
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() => onChange({ ...value, rows: [...value.rows, Array(value.columns.length).fill("")] })}
          className="flex min-h-13 w-full items-center justify-center gap-2 rounded-[18px] border border-dashed border-muted-foreground/50 text-[15px] font-semibold"
        >
          <Plus className="size-4" />Add line
        </button>
      </div>
    </div>
  );
}
