"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { FinanceDetailTab, FinanceOverviewResponse, FinanceTableRow } from "@/lib/insights/finance/types";
import { cn } from "@/lib/utils";

type Props = {
  data: FinanceOverviewResponse;
  salesMode?: boolean;
  onTabChange: (tab: FinanceDetailTab) => void;
  /** Optional: the workspace may render the active-filter chips above the panel instead. */
  onClearFilters?: () => void;
  onRemoveChip?: (key: keyof FinanceOverviewResponse["filters"]) => void;
  selectedRow: FinanceTableRow | null;
  onRowSelect: (row: FinanceTableRow | null) => void;
};

type ChipProps = {
  data: FinanceOverviewResponse;
  onRemoveChip: (key: keyof FinanceOverviewResponse["filters"]) => void;
  onClearFilters: () => void;
};

export function FinanceFilterChips({ data, onRemoveChip, onClearFilters }: ChipProps) {
  const f = data.filters;
  const chips: { key: keyof typeof f; label: string }[] = [];
  if (f.vendorId) {
    const name =
      data.partyFilterOptions?.find((p) => p.id === f.vendorId)?.name ??
      data.vendors.find((v) => v.id === f.vendorId)?.name ??
      "Party";
    const prefix = data.filters.trendType === "sales" ? "Customer" : "Vendor";
    chips.push({ key: "vendorId", label: `${prefix}: ${name}` });
  }
  if (f.selectedMonth) chips.push({ key: "selectedMonth", label: `Month: ${f.selectedMonth}` });
  if (f.agingBucket) chips.push({ key: "agingBucket", label: `Aging: ${f.agingBucket}` });
  if (f.fyId && data.fy) chips.push({ key: "fyId", label: data.fy.name });

  if (!chips.length) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <button
          key={String(c.key)}
          type="button"
          className="fin-badge fin-badge--info inline-flex items-center gap-1"
          onClick={() => onRemoveChip(c.key)}
        >
          {c.label}
          <X className="size-3" aria-hidden />
        </button>
      ))}
      <Button type="button" variant="ghost" size="sm" onClick={onClearFilters}>
        Clear all
      </Button>
    </div>
  );
}

export function FinanceDetailPanel({
  data,
  salesMode = false,
  onTabChange,
  onClearFilters,
  onRemoveChip,
  selectedRow,
  onRowSelect,
}: Props) {
  const tab = salesMode ? "invoices" : data.filters.detailTab;
  const tabs: { id: FinanceDetailTab; label: string }[] = salesMode
    ? [{ id: "invoices", label: "Sale invoices" }]
    : [
        { id: "pos", label: "POs" },
        { id: "invoices", label: "Invoices" },
        { id: "payments", label: "Payments" },
      ];

  return (
    <>
      <Card className="rounded-[var(--radius-card)] border-border shadow-none">
        <CardHeader className="space-y-3 pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base font-medium">Detail</CardTitle>
            <div
              className="inline-flex max-w-full overflow-x-auto rounded-xl border border-border bg-card p-1 scrollbar-hide"
              role="tablist"
            >
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  className={cn(
                    "shrink-0 rounded-lg px-3 py-2 text-sm font-medium max-md:min-h-11",
                    tab === t.id ? "bg-[var(--color-violet-soft)]" : "text-muted-foreground"
                  )}
                  onClick={() => onTabChange(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <FinanceFilterChips
            data={data}
            onRemoveChip={onRemoveChip ?? (() => {})}
            onClearFilters={onClearFilters ?? (() => {})}
          />
        </CardHeader>
        <CardContent className="min-w-0 md:overflow-x-auto">
          {tab === "payments" && !salesMode ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Payment rows will appear when cash allocations are linked to bills. Use{" "}
              <Link href="/cash/payments" className="underline-offset-2 hover:underline">Payments (Cash / Bank)</Link>.
            </p>
          ) : data.tableRows.length ? (
            <>
              <ul className="divide-y divide-border md:hidden">
                {data.tableRows.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className="flex w-full min-h-11 flex-col gap-1 py-3 text-left transition-colors hover:bg-muted/40"
                      onClick={() => onRowSelect(row)}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium text-[var(--color-ink)]">{row.number}</span>
                        <span className="fin-num shrink-0 text-sm font-medium tabular-nums">{row.amountLabel}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <span className="tabular-nums">{row.date}</span>
                        <span aria-hidden>·</span>
                        <span className="min-w-0 truncate">{row.partyName}</span>
                        <span aria-hidden>·</span>
                        <span className="capitalize">{row.status}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
              <table className="hidden w-full min-w-[520px] text-sm md:table">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="pb-2 pr-3 font-medium">Number</th>
                    <th className="pb-2 pr-3 font-medium">Date</th>
                    <th className="pb-2 pr-3 font-medium">Party</th>
                    <th className="pb-2 pr-3 text-right font-medium">Amount</th>
                    <th className="pb-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.tableRows.map((row) => (
                    <tr
                      key={row.id}
                      className="cursor-pointer border-b border-border/60 hover:bg-muted/40"
                      onClick={() => onRowSelect(row)}
                    >
                      <td className="py-2.5 pr-3 font-medium">{row.number}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{row.date}</td>
                      <td className="py-2.5 pr-3">{row.partyName}</td>
                      <td className="py-2.5 pr-3 fin-num font-medium tabular-nums">{row.amountLabel}</td>
                      <td className="py-2.5 capitalize">{row.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">No rows for the active filters.</p>
          )}
        </CardContent>
      </Card>

      <Sheet open={!!selectedRow} onOpenChange={(open) => !open && onRowSelect(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          {selectedRow ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedRow.number}</SheetTitle>
              </SheetHeader>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Date</dt>
                  <dd className="tabular-nums">{selectedRow.date}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Party</dt>
                  <dd>{selectedRow.partyName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Amount</dt>
                  <dd className="fin-num font-medium">{selectedRow.amountLabel}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Status</dt>
                  <dd className="capitalize">{selectedRow.status}</dd>
                </div>
              </dl>
              <Link href={selectedRow.href} className={buttonVariants({ className: "mt-6 w-full" })}>
                Open document
              </Link>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
