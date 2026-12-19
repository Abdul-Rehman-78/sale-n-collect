"use client";

import { useEffect, useState } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { InvoiceInputValue } from "@/lib/invoice-templates/fields";
import { PENDING_HISTORY_MAX_ROWS } from "@/lib/invoice-templates/utility-bill/pending-history";
import type { UtilityBillResolution } from "@/lib/invoice-templates/utility-bill/resolve";

/** Manifest inputs of the history table are `history.<row>.<column>`; the card shows them as one table. */
export function isBillHistoryKey(key: string): boolean {
  return key.startsWith("history.");
}

const COLUMNS = [
  { key: "month", label: "Month - year", numeric: false },
  { key: "pending", label: "Pending (PKR)", numeric: true },
  { key: "units", label: "Units (kWh)", numeric: true },
] as const;

const ITEM_VALUE = "history";

/**
 * One editable table cell. While focused it keeps the typed text locally, so clearing the cell does
 * not snap back to the system value mid-edit. Leaving it empty hands the value back to the system.
 */
function HistoryCell({
  label,
  value,
  disabled,
  numeric,
  onCommit,
}: {
  label: string;
  value: string;
  disabled: boolean;
  numeric: boolean;
  onCommit: (value: InvoiceInputValue) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(value);
  return (
    <Input
      type="text"
      aria-label={label}
      value={focused ? text : value}
      disabled={disabled}
      data-ltr
      inputMode={numeric ? "decimal" : undefined}
      onFocus={() => {
        setFocused(true);
        setText(value);
      }}
      onChange={(event) => {
        setText(event.target.value);
        onCommit(event.target.value);
      }}
      onBlur={() => {
        setFocused(false);
        if (text.trim() === "") onCommit(null);
      }}
      className={`invoice-control h-9 ${numeric ? "text-end tabular-nums" : "text-start"}`}
    />
  );
}

/**
 * Collapsible card with the customer's earlier unpaid bills. Rows fill in from the system when the
 * customer is chosen; a cell can still be edited, and a cleared cell goes back to the system value.
 * With nothing pending the table has no rows.
 */
export function BillHistoryCard({
  resolution,
  onChange,
  disabled = false,
}: {
  resolution: UtilityBillResolution;
  onChange: (key: string, value: InvoiceInputValue) => void;
  disabled?: boolean;
}) {
  const rows = Array.from({ length: PENDING_HISTORY_MAX_ROWS }, (_, index) => index)
    .map((index) => ({
      index,
      values: COLUMNS.map((column) => resolution.effective(`history.${index}.${column.key}`)),
    }))
    .filter((row) => row.values.some((value) => value.trim() !== ""));

  const [open, setOpen] = useState(rows.length > 0);
  // Opens by itself when pending bills arrive for the chosen customer.
  useEffect(() => {
    if (rows.length > 0) setOpen(true);
  }, [rows.length]);

  const summary = rows.length === 0 ? "No pending bills" : `${rows.length} pending ${rows.length === 1 ? "bill" : "bills"}`;

  return (
    <Accordion
      value={open ? [ITEM_VALUE] : []}
      onValueChange={(value) => setOpen(value.includes(ITEM_VALUE))}
      className="mt-5"
    >
      <AccordionItem value={ITEM_VALUE} className="rounded-2xl border border-border bg-card px-4" data-invoice-field="history">
        <AccordionTrigger className="items-center py-3 hover:no-underline">
          <span className="flex min-w-0 flex-1 items-center justify-between gap-3">
            <span>History</span>
            {open ? null : <span className="text-xs font-normal text-muted-foreground">{summary}</span>}
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <div className="pb-3">
            <Table>
              <TableHeader>
                <TableRow>
                  {COLUMNS.map((column) => (
                    <TableHead key={column.key} className={column.numeric ? "text-end" : "text-start"}>
                      {column.label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={COLUMNS.length} className="py-4 text-center text-muted-foreground">
                      No pending bills for this customer
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row) => (
                    <TableRow key={row.index}>
                      {COLUMNS.map((column, columnIndex) => (
                        <TableCell key={column.key} className="p-1.5">
                          <HistoryCell
                            label={`History ${row.index + 1} ${column.label}`}
                            value={row.values[columnIndex]}
                            disabled={disabled}
                            numeric={column.numeric}
                            onCommit={(next) => onChange(`history.${row.index}.${column.key}`, next)}
                          />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
