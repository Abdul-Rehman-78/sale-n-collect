"use client";

import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Item, ItemGroup } from "@/components/ui/item";

export type RankRow = { id: string; name: string; amount: number; amountLabel: string };

type Props = {
  title: string;
  description: string;
  rows: RankRow[];
  /** Period total the shares are measured against (Gross posted or net purchases). */
  total: number;
  tone: "sales" | "purchases";
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  emptyMessage: string;
};

/**
 * Ranked customers or vendors with a share bar. Each row is a button that filters the whole
 * Insights page to that party (same vendorId filter as the filter bar).
 */
export function CategoryRankCard({ title, description, rows, total, tone, selectedId, onSelect, emptyMessage }: Props) {
  const barColor = tone === "sales" ? "var(--color-chart-sales)" : "var(--color-violet-deep)";

  return (
    <Card className="h-full rounded-[var(--radius-card)] border-border shadow-none">
      <CardHeader className="space-y-1 pb-2">
        <CardTitle className="text-base font-medium">{title}</CardTitle>
        <CardDescription className="text-xs leading-relaxed">{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <ItemGroup aria-label={`${title}, ranked`} className="-mx-1">
            {rows.map((row, index) => {
              const share = total > 0 ? Math.min(100, Math.round((row.amount / total) * 100)) : 0;
              const active = selectedId === row.id;
              return (
                <Item key={row.id} className="block p-0">
                  <button
                    type="button"
                    aria-pressed={active}
                    aria-label={`${row.name}, ${row.amountLabel}, ${share}% of total. ${active ? "Clear customer filter" : "Filter this page"}`}
                    onClick={() => onSelect(active ? null : row.id)}
                    className={cn(
                      "group/rank flex min-h-11 w-full min-w-0 cursor-pointer flex-col gap-1.5 rounded-2xl px-3 py-2.5 text-left transition-[background-color,box-shadow] duration-150",
                      "hover:bg-[color-mix(in_oklab,var(--color-ink)_5%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)]",
                      active && "bg-[var(--color-violet-soft)] hover:bg-[var(--color-violet-soft)]"
                    )}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="flex min-w-0 items-start gap-2">
                        <span className="w-5 shrink-0 pt-px text-xs tabular-nums text-[var(--color-ink-3)]">{index + 1}</span>
                        <span className="min-w-0 break-words text-sm font-medium text-[var(--color-ink)]">{row.name}</span>
                      </span>
                      <span className="fin-num shrink-0 text-sm font-medium tabular-nums text-[var(--color-ink)]">{row.amountLabel}</span>
                    </span>
                    <span className="flex items-center gap-2 pl-7">
                      <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--color-field)]" aria-hidden>
                        <span
                          className="block h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none"
                          style={{ width: `${share}%`, backgroundColor: barColor }}
                        />
                      </span>
                      <span className="w-10 shrink-0 text-right text-xs tabular-nums text-[var(--color-ink-2)]">{share}%</span>
                    </span>
                  </button>
                </Item>
              );
            })}
          </ItemGroup>
        ) : (
          <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center">
            <p className="text-sm font-medium text-[var(--color-ink)]">Nothing to rank yet</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{emptyMessage}</p>
          </div>
        )}
        {selectedId ? (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="mt-2 inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-[var(--color-violet-deep)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] sm:min-h-8"
          >
            Clear filter
          </button>
        ) : null}
      </CardContent>
    </Card>
  );
}
