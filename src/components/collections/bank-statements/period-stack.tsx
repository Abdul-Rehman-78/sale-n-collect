import type { BankStatementListRow } from "@/actions/bank-statements";

/** Statement period as two aligned, colour-coded rows: From in green, To in red. */
export function PeriodStack({ row }: { row: Pick<BankStatementListRow, "periodFrom" | "periodTo"> }) {
  if (!row.periodFrom && !row.periodTo) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="grid w-fit grid-cols-[auto_auto] items-center gap-x-2 gap-y-1.5 text-xs font-medium tabular-nums whitespace-nowrap">
      <span className="rounded-md bg-emerald-50 px-2 py-1 text-center text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">From</span>
      <span className="rounded-md border border-emerald-200 px-2 py-1 text-emerald-800 dark:border-emerald-900 dark:text-emerald-200">{row.periodFrom ?? "?"}</span>
      <span className="rounded-md bg-red-50 px-2 py-1 text-center text-red-700 dark:bg-red-950/40 dark:text-red-300">To</span>
      <span className="rounded-md border border-red-200 px-2 py-1 text-red-800 dark:border-red-900 dark:text-red-200">{row.periodTo ?? "?"}</span>
    </div>
  );
}
