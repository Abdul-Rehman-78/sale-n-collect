"use client";


import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export function CsvGridPreview({
  headers,
  rows,
  maxHeight = "min(60vh, 480px)",
  loading,
  loadingLabel,
  error,
  emptyLabel,
  className,
  stackBelowMd = false,
}: {
  headers: string[];
  rows: string[][];
  maxHeight?: string;
  loading?: boolean;
  loadingLabel?: string;
  error?: string | null;
  emptyLabel?: string;
  className?: string;
  /** Phone card rows. Desktop table is unchanged. Other importers leave this off. */
  stackBelowMd?: boolean;
}) {
  if (loading) {
    return (
      <div className="flex min-h-[120px] items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner className="size-4" aria-hidden />
        {loadingLabel}
      </div>
    );
  }

  if (error) {
    return (
      <p className="text-sm text-destructive" role="alert">
        {error}
      </p>
    );
  }

  if (!headers.length) {
    return emptyLabel ? <p className="text-sm text-muted-foreground">{emptyLabel}</p> : null;
  }

  return (
    <>
    {stackBelowMd ? (
      <ul className="max-h-[min(55vh,520px)] space-y-2 overflow-y-auto rounded-xl border border-[var(--color-border-subtle)] md:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {rows.length === 0 ? (
          <li className="px-3 py-4 text-center text-sm text-muted-foreground">—</li>
        ) : rows.map((row, rowIndex) => (
          <li key={`preview-card-${rowIndex}`} className="space-y-1 border-b border-[var(--color-border-subtle)] p-3 last:border-b-0">
            <p className="text-xs font-medium text-muted-foreground">Row {rowIndex + 1}</p>
            {headers.map((header, colIndex) => (
              <p key={`${header}-${colIndex}`} className="min-w-0 break-words text-sm">
                <span className="text-xs text-muted-foreground">{header}: </span>
                <span className="tabular-nums">{row[colIndex] || "—"}</span>
              </p>
            ))}
          </li>
        ))}
      </ul>
    ) : null}
    <div
      className={cn(
        "erp-table-scroll min-h-0 overflow-auto rounded-xl border border-[var(--color-border-subtle)]",
        stackBelowMd && "hidden md:block",
        className,
      )}
      style={{ maxHeight }}
    >
      <table className="w-max min-w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm">
          <tr>
            {headers.map((header) => (
              <th
                key={header}
                className="whitespace-nowrap border-b border-e border-[var(--color-border-subtle)] px-2 py-1.5 text-start font-medium last:border-e-0"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={`preview-${rowIndex}`} className="odd:bg-muted/20">
              {headers.map((header, colIndex) => (
                <td
                  key={`${header}-${colIndex}`}
                  className="max-w-[200px] truncate border-b border-e border-[var(--color-border-subtle)] px-2 py-1 tabular-nums last:border-e-0"
                  title={row[colIndex] ?? ""}
                >
                  {row[colIndex] ?? ""}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className="px-3 py-4 text-center text-muted-foreground">
                —
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
    </>
  );
}
