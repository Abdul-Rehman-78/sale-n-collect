"use client";

import { AppHeaderSlot } from "@/components/app-header-slot";
import {
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_CHECK_CELL,
  COLLECTIONS_TABLE_CHECK_HEAD,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
} from "@/components/collections/collections-table-classes";
import { PlatformMobileCardList } from "@/components/platform/platform-table";
import { cn } from "@/lib/utils";
import { KpiSkeleton } from "@/components/ui/kpi/kpi-skeleton";

function Bone({ className }: { className?: string }) {
  return <div className={cn("erp-ld-bone", className)} />;
}

function ActionsSkeleton() {
  return (
    <div aria-hidden className="flex items-center gap-2.5">
      <Bone className="h-10 w-24 rounded-xl! max-md:h-11 max-md:w-11" />
      <Bone className="h-10 w-24 rounded-xl! max-md:h-11 max-md:w-11" />
      <Bone className="h-10 w-32 rounded-xl! max-md:h-11 max-md:w-28" />
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-3">
      <KpiSkeleton tone="hero" visual="progress" />
      <KpiSkeleton visual="ring" />
      <KpiSkeleton tone="risk" visual="progress" />
      <KpiSkeleton />
    </div>
  );
}

function ToolbarSkeleton() {
  return (
    <div className="space-y-2.5 rounded-t-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-3 shadow-[0_1px_2px_rgba(19,19,19,0.03)] md:px-4 md:py-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex gap-1 rounded-2xl bg-muted/70 p-1">
          {[0, 1].map((tab) => (
            <div
              key={tab}
              className={cn(
                "flex min-h-10 items-center gap-2 rounded-xl px-4",
                tab === 0 && "bg-card shadow-sm",
              )}
            >
              <Bone className="h-3.5 w-16" />
              <Bone className="h-[22px] w-6 rounded-full!" />
            </div>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2 lg:max-w-md">
          <div className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-[12px] bg-[var(--color-field)] px-3.5 md:h-10">
            <Bone className="size-4 shrink-0 rounded-full!" />
            <Bone className="h-3.5 w-44 max-w-[80%]" />
          </div>
          <Bone className="h-11 w-[94px] shrink-0 rounded-[12px]! md:h-10" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {[68, 114, 128, 148].map((width) => (
          <div
            key={width}
            className="flex min-h-10 items-center rounded-full border border-[var(--color-border-subtle)] px-3.5"
            style={{ width }}
          >
            <Bone className="h-3.5 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

const HEAD_WIDTHS = ["w-12", "w-24", "w-10", "w-20", "w-16", "w-16"];

function DirectorySkeleton({ rows }: { rows: number }) {
  return (
    <section className="min-w-0">
      <ToolbarSkeleton />

      {/* Desktop table shell matching CollectionsTableBodyShell */}
      <div className="hidden overflow-hidden rounded-b-[var(--radius-card)] border border-t-0 border-[var(--color-border-subtle)] bg-card md:block">
        <div className="erp-table-scroll scrollbar-hide overflow-x-auto">
          <table className="w-full min-w-[850px] border-collapse text-sm">
            <thead className={COLLECTIONS_TABLE_THEAD}>
              <tr>
                <th className={COLLECTIONS_TABLE_CHECK_HEAD}>
                  <Bone className="size-4 rounded-sm!" />
                </th>
                {HEAD_WIDTHS.map((width, index) => (
                  <th key={index} className={cn(COLLECTIONS_TABLE_HEAD, index === 0 && "min-w-52")}>
                    <Bone className={cn("h-3.5", width)} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: rows }, (_, row) => (
                <tr key={row} className="border-t border-[var(--color-border-subtle)]">
                  <td className={COLLECTIONS_TABLE_CHECK_CELL}>
                    <Bone className="size-4 rounded-sm!" />
                  </td>
                  <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-72")}>
                    <div className="flex min-h-11 items-center gap-3">
                      <Bone className="size-9 shrink-0 rounded-full!" />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <Bone className={cn("h-3.5", row % 2 === 0 ? "w-4/5" : "w-3/5")} />
                        <Bone className="h-2.5 w-24 max-w-full" />
                      </div>
                    </div>
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <Bone className="h-3.5 w-20" />
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <Bone className="h-3.5 w-20" />
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <Bone className="h-5 w-24 rounded-full!" />
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <Bone className="h-3.5 w-14" />
                  </td>
                  <td className={cn(COLLECTIONS_TABLE_CELL, "min-w-[170px] max-w-[260px]")}>
                    <Bone className={cn("h-3.5", row % 2 === 0 ? "w-4/5" : "w-2/3")} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile stacked cards matching PlatformMobileCardList */}
      <PlatformMobileCardList className="rounded-t-none border-t-0">
        {Array.from({ length: Math.min(rows, 4) }, (_, row) => (
          <div key={row} className="space-y-3 p-4">
            <div className="flex items-start gap-3">
              <div className="flex min-h-11 items-center">
                <Bone className="size-4 rounded-sm!" />
              </div>
              <div className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
                <Bone className="size-9 shrink-0 rounded-full!" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Bone className="h-4 w-4/5" />
                  <Bone className="h-3 w-24" />
                </div>
              </div>
              <Bone className="mt-1 h-5 w-20 shrink-0 rounded-full!" />
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-[var(--color-border-subtle)] pt-2.5">
              {[0, 1, 2].map((field) => (
                <div key={field} className={cn("space-y-1.5", field === 2 && "col-span-2")}>
                  <Bone className="h-2.5 w-14" />
                  <Bone className={cn("h-3", field === 2 ? "w-4/5" : "w-24")} />
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Bone className="h-11 flex-1 rounded-xl!" />
              <Bone className="h-11 flex-1 rounded-xl!" />
            </div>
          </div>
        ))}
      </PlatformMobileCardList>

      {/* Bottom pagination row matching CollectionsTablePagination */}
      <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex flex-1 items-center justify-between gap-3">
          <Bone className="h-4 w-40" />
          <div className="flex items-center gap-2">
            <Bone className="size-11 rounded-xl!" />
            <Bone className="h-4 w-16" />
            <Bone className="size-11 rounded-xl!" />
          </div>
        </div>
        <Bone className="h-11 w-28 self-center rounded-xl!" />
      </div>
    </section>
  );
}

/** Matches PartyWorkspace's zoom, card geometry, shared Collections table shell and md breakpoints. */
export function PartyWorkspaceSkeleton({ label, vendor = false }: { label: string; vendor?: boolean }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-party-workspace-skeleton=""
      className="erp-main-safe-bottom"
    >
      <span className="sr-only">{label}</span>
      <AppHeaderSlot>
        <ActionsSkeleton />
      </AppHeaderSlot>
      <div aria-hidden className="flex min-w-0 flex-col gap-6" style={{ zoom: 0.9 }}>
        <div className="flex justify-end md:hidden">
          <ActionsSkeleton />
        </div>
        <SummarySkeleton />
        <DirectorySkeleton rows={vendor ? 6 : 8} />
      </div>
    </div>
  );
}
