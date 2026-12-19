"use client";

import { PlatformMobileCardList } from "@/components/platform/platform-table";
import {
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_CHECK_CELL,
  COLLECTIONS_TABLE_CHECK_HEAD,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
  CollectionsTableBodyShell,
} from "@/components/collections/collections-table";
import { cn } from "@/lib/utils";
import { KpiRowSkeleton, KpiSkeleton } from "@/components/ui/kpi/kpi-skeleton";

export type RecurringTabKind = "due" | "upcoming" | "plans" | "invoices";

function Bone({ className }: { className?: string }) {
  return <div className={cn("erp-ld-bone", className)} />;
}

const ROW_WIDTHS = [
  { name: "w-36", sub: "w-28", service: "w-48", amount: "w-20", date: "w-24" },
  { name: "w-32", sub: "w-24", service: "w-44", amount: "w-24", date: "w-20" },
  { name: "w-28", sub: "w-32", service: "w-40", amount: "w-20", date: "w-24" },
  { name: "w-44", sub: "w-28", service: "w-48", amount: "w-24", date: "w-24" },
  { name: "w-40", sub: "w-24", service: "w-36", amount: "w-20", date: "w-20" },
  { name: "w-36", sub: "w-28", service: "w-44", amount: "w-24", date: "w-24" },
] as const;

const TABLE_HEADERS: Record<RecurringTabKind, readonly { width: string; align?: "right" }[]> = {
  due: [
    { width: "w-16" },
    { width: "w-16" },
    { width: "w-10" },
    { width: "w-16" },
    { width: "w-16" },
    { width: "w-24", align: "right" },
    { width: "w-14", align: "right" },
  ],
  upcoming: [
    { width: "w-16" },
    { width: "w-16" },
    { width: "w-10" },
    { width: "w-20" },
    { width: "w-16" },
    { width: "w-24", align: "right" },
    { width: "w-14", align: "right" },
  ],
  plans: [
    { width: "w-16" },
    { width: "w-16" },
    { width: "w-10" },
    { width: "w-24", align: "right" },
    { width: "w-24" },
    { width: "w-12" },
    { width: "w-14", align: "right" },
  ],
  invoices: [
    { width: "w-16" },
    { width: "w-24" },
    { width: "w-10" },
    { width: "w-20", align: "right" },
    { width: "w-16" },
    { width: "w-10", align: "right" },
  ],
};

function TableSkeletonContent({ variant, rows }: { variant: RecurringTabKind; rows: number }) {
  const headers = TABLE_HEADERS[variant];
  const rowList = Array.from({ length: rows }, (_, i) => ROW_WIDTHS[i % ROW_WIDTHS.length]!);

  return (
    <>
      <CollectionsTableBodyShell minWidth={850} ariaLabel="Loading recurring table">
        <thead className={COLLECTIONS_TABLE_THEAD}>
          <tr>
            {variant === "due" ? (
              <th className={COLLECTIONS_TABLE_CHECK_HEAD}>
                <Bone className="size-4 rounded-sm!" />
              </th>
            ) : null}
            {headers.map((header, idx) => (
              <th
                key={idx}
                className={cn(
                  COLLECTIONS_TABLE_HEAD,
                  idx === 0 && variant !== "due" && "px-4",
                  header.align === "right" && "text-right",
                )}
              >
                <Bone className={cn("h-3", header.width, header.align === "right" && "ml-auto")} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rowList.map((spec, idx) => (
            <tr key={idx} className="border-t border-[var(--color-border-subtle)]">
              {variant === "due" ? (
                <td className={COLLECTIONS_TABLE_CHECK_CELL}>
                  <Bone className="size-4 rounded-sm!" />
                </td>
              ) : null}
              <td className={cn(COLLECTIONS_TABLE_CELL, variant !== "due" && "px-4")}>
                <div className="flex items-center gap-3">
                  <Bone className="size-9 shrink-0 rounded-full!" />
                  <div className="min-w-0 space-y-1.5">
                    <Bone className={cn("h-3.5 max-w-full", spec.name)} />
                    <Bone className={cn("h-2.5 max-w-full", spec.sub)} />
                  </div>
                </div>
              </td>
              {variant === "invoices" ? (
                <>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <div className="space-y-1.5">
                      <Bone className="h-3.5 w-24" />
                      <Bone className="h-2.5 w-16" />
                    </div>
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <Bone className={cn("h-3.5", spec.date)} />
                  </td>
                  <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>
                    <Bone className={cn("ml-auto h-3.5", spec.amount)} />
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <div className="flex gap-1.5">
                      <Bone className="h-5 w-20 rounded-full!" />
                      <Bone className="h-5 w-24 rounded-full!" />
                    </div>
                  </td>
                  <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>
                    <Bone className="ml-auto h-8 w-16 rounded-xl!" />
                  </td>
                </>
              ) : variant === "plans" ? (
                <>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <Bone className={cn("h-3.5 max-w-full", spec.service)} />
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <Bone className="h-5 w-24 rounded-full!" />
                  </td>
                  <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>
                    <Bone className={cn("ml-auto h-3.5", spec.amount)} />
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <Bone className={cn("h-3.5", spec.date)} />
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <Bone className="h-5 w-16 rounded-full!" />
                  </td>
                  <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>
                    <Bone className="ml-auto size-8 rounded-xl!" />
                  </td>
                </>
              ) : (
                <>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <Bone className={cn("h-3.5 max-w-full", spec.service)} />
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <Bone className="h-5 w-24 rounded-full!" />
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <div className="space-y-1.5">
                      <Bone className={cn("h-3.5", spec.date)} />
                      <Bone className="h-2.5 w-16" />
                    </div>
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <div className="flex gap-1">
                      <Bone className="h-5 w-10 rounded-md!" />
                      <Bone className="h-5 w-10 rounded-md!" />
                    </div>
                  </td>
                  <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>
                    <Bone className={cn("ml-auto h-3.5", spec.amount)} />
                  </td>
                  <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>
                    <div className="flex items-center justify-end gap-2">
                      <Bone className="h-8 w-24 rounded-xl!" />
                      <Bone className="size-8 rounded-xl!" />
                    </div>
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </CollectionsTableBodyShell>

      <PlatformMobileCardList className="rounded-t-none border-t-0">
        {rowList.slice(0, 4).map((spec, idx) => (
          <div key={idx} className="space-y-2.5 p-4 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                {variant === "due" ? <Bone className="size-4 shrink-0 rounded-sm!" /> : null}
                <Bone className="size-9 shrink-0 rounded-full!" />
                <div className="min-w-0 space-y-1.5">
                  <Bone className={cn("h-4 max-w-full", spec.name)} />
                  <Bone className={cn("h-3 max-w-full", spec.sub)} />
                </div>
              </div>
              <Bone className={cn("h-4 shrink-0", spec.amount)} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <Bone className="h-5 w-20 rounded-full!" />
                <Bone className="h-3 w-20" />
              </div>
              <div className="flex gap-1.5">
                <Bone className="h-9 w-16 rounded-xl!" />
                <Bone className="h-9 w-14 rounded-xl!" />
              </div>
            </div>
          </div>
        ))}
      </PlatformMobileCardList>
    </>
  );
}

/** Layout-accurate table & mobile card skeleton used both in the page skeleton and when switching tabs. */
export function RecurringTableSkeleton({
  variant = "plans",
  rows = 6,
  label = "Loading recurring records",
  nested = false,
}: {
  variant?: RecurringTabKind;
  rows?: number;
  label?: string;
  nested?: boolean;
}) {
  if (nested) {
    return <TableSkeletonContent variant={variant} rows={rows} />;
  }

  return (
    <div role="status" aria-busy="true" aria-label={label} data-recurring-table-skeleton="">
      <span className="sr-only">{label}</span>
      <div aria-hidden>
        <TableSkeletonContent variant={variant} rows={rows} />
      </div>
    </div>
  );
}

/** Matches RecurringInvoicingWorkspace's 4 KPI cards, 4-tab bar, filter bar, and table/card list. */
export function RecurringInvoicingSkeleton({
  label = "Loading recurring invoicing",
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-recurring-invoicing-skeleton=""
      className="erp-english-only-pane erp-main-safe-bottom min-w-0 space-y-4"
      dir="ltr"
      lang="en"
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden className="space-y-4">
        {/* 4 KPI cards */}
        <KpiRowSkeleton>
          <KpiSkeleton />
          <KpiSkeleton tone="info" />
          <KpiSkeleton />
          <KpiSkeleton tone="risk" />
        </KpiRowSkeleton>

        {/* Tabs + Primary CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="gap-1 rounded-2xl bg-card p-1 max-md:grid max-md:w-full max-md:grid-cols-4 md:inline-flex md:w-fit">
            {[0, 1, 2, 3].map((tab) => (
              <div
                key={tab}
                className={cn(
                  "inline-flex h-11 min-h-11 items-center justify-center gap-2 rounded-xl px-5 max-md:gap-1 max-md:px-1.5",
                  tab === 2 && "bg-[var(--color-violet-soft)]",
                )}
              >
                <Bone className={cn("size-4 shrink-0 rounded-sm! max-md:hidden", tab === 2 && "erp-ld-bone-ink")} />
                <Bone className={cn("h-3.5", tab === 2 ? "erp-ld-bone-ink w-28 max-md:w-12" : "w-20 max-md:w-10")} />
                {tab < 3 ? (
                  <Bone className={cn("h-5 w-6 rounded-full! max-md:hidden", tab === 2 && "erp-ld-bone-ink")} />
                ) : null}
              </div>
            ))}
          </div>
          <Bone className="h-11 w-44 rounded-xl! max-md:w-full md:h-10" />
        </div>

        {/* Connected Filter Toolbar + Table + Mobile Cards */}
        <div className="min-w-0">
          <div className="rounded-t-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-3 md:px-4 md:py-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-11 min-w-0 basis-full items-center gap-2.5 rounded-[12px] bg-[var(--color-field)] px-3 md:h-10 lg:min-w-52 lg:flex-1 lg:basis-0">
                <Bone className="size-4 shrink-0 rounded-full!" />
                <Bone className="h-3.5 w-44 max-w-[75%]" />
              </div>
              <Bone className="h-11 w-28 rounded-[12px]! md:h-10" />
              <Bone className="h-11 w-28 rounded-[12px]! md:h-10" />
              <Bone className="h-11 w-28 rounded-[12px]! md:h-10" />
              <Bone className="h-11 w-40 rounded-[12px]! md:h-10" />
              <span aria-hidden className="hidden h-5 w-px shrink-0 bg-[var(--color-border-subtle)] lg:block" />
              <Bone className="size-11 rounded-[12px]! md:size-10" />
            </div>
          </div>
          <RecurringTableSkeleton variant="plans" rows={6} nested />
        </div>
      </div>
    </div>
  );
}
