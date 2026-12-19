import type { CSSProperties } from "react";
import { SkeletonField } from "@/components/loading/erp-skeletons";
import { cn } from "@/lib/utils";
import { KpiRowSkeleton, KpiSkeleton } from "@/components/ui/kpi/kpi-skeleton";

/**
 * Skeletons for the company Users & Roles page (`/maintain/users`).
 * Mirrors the real layout: seat stats, the toolbar, the teammates table (stacked cards below `md`)
 * and the Onboard teammate card. Shape only, so the page keeps its size while data loads.
 */

const CARD = "rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";
const BONE = "erp-ld-bone";
const rise = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

/** Desktop columns: teammate, role, status, modules, actions. */
const TABLE_COLUMNS: CSSProperties = {
  gridTemplateColumns: "minmax(0,2.4fr) minmax(0,1.3fr) minmax(0,1fr) minmax(0,1.6fr) 2.5rem",
};

/** Seat stats: four cards in one row from `md`, the first one lime like the real Seats card. */
function StatCardsSkeleton() {
  return (
    <KpiRowSkeleton at="md">
      <KpiSkeleton tone="hero" visual="progress" />
      <KpiSkeleton />
      <KpiSkeleton />
      <KpiSkeleton tone="info" />
    </KpiRowSkeleton>
  );
}

/** Search on its own row; on desktop the status tabs, rows-per-page and Invitations button sit beside it. */
function ToolbarSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center">
      <div className="flex h-11 w-full min-w-0 items-center gap-2.5 rounded-[14px] bg-[var(--color-field)] px-3.5 md:flex-1">
        <div className={cn(BONE, "size-4 shrink-0 rounded-full")} />
        <div className={cn(BONE, "h-2.5 w-40 max-w-[60%]")} />
      </div>
      <div className="flex flex-wrap items-center gap-2 md:shrink-0">
        <div className="flex gap-1 rounded-[14px] border border-[var(--color-border-subtle)] bg-card p-1">
          {[0, 1, 2].map((index) => (
            <div key={index} className={cn(BONE, "h-9 w-20 rounded-[10px]")} />
          ))}
        </div>
        <div className="flex h-10 w-32 items-center rounded-xl border border-[var(--color-border-subtle)] bg-card px-3">
          <div className={cn(BONE, "h-2.5 w-16")} />
        </div>
        <div className={cn(BONE, "h-10 w-28 rounded-xl")} />
      </div>
    </div>
  );
}

/** Teammates table body: desktop grid from `md`, stacked rows with avatar, role and status below. */
export function CompanyUsersTableBodySkeleton({ rows = 3, delay = 240 }: { rows?: number; delay?: number }) {
  return (
    <div aria-hidden className="erp-dash-rise" style={rise(delay)}>
      <div
        className="hidden gap-4 border-b border-[var(--color-border-subtle)] px-6 py-3.5 md:grid"
        style={TABLE_COLUMNS}
      >
        <div className={cn(BONE, "h-2.5 w-20")} />
        <div className={cn(BONE, "h-2.5 w-12")} />
        <div className={cn(BONE, "h-2.5 w-14")} />
        <div className={cn(BONE, "h-2.5 w-16")} />
        <span />
      </div>

      <div className="hidden md:block">
        {Array.from({ length: rows }, (_, row) => (
          <div
            key={row}
            className="grid items-center gap-4 border-b border-[#f1f0ec] px-6 py-4 last:border-b-0"
            style={TABLE_COLUMNS}
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className={cn(BONE, "size-9 shrink-0 rounded-full")} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className={cn(BONE, "h-2.5 w-28 max-w-full")} />
                <div className={cn(BONE, "h-2 w-44 max-w-full")} />
              </div>
            </div>
            <div className={cn(BONE, "h-10 w-full max-w-40 rounded-xl")} />
            <div className="flex items-center gap-2">
              <div className={cn(BONE, "size-2 shrink-0 rounded-full")} />
              <div className={cn(BONE, "h-2.5 w-14")} />
            </div>
            <div className={cn(BONE, "h-8 w-28 rounded-[var(--radius-field)]")} />
            <div className={cn(BONE, "size-10 rounded-full")} />
          </div>
        ))}
      </div>

      <div className="divide-y divide-[#f1f0ec] md:hidden">
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="space-y-3 px-4 py-4">
            <div className="flex items-center gap-3">
              <div className={cn(BONE, "size-10 shrink-0 rounded-full")} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className={cn(BONE, "h-2.5 w-3/5")} />
                <div className={cn(BONE, "h-2 w-4/5")} />
              </div>
              <div className={cn(BONE, "size-10 shrink-0 rounded-full")} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className={cn(BONE, "h-10 w-36 rounded-xl")} />
              <div className={cn(BONE, "h-6 w-20 rounded-full")} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TableFooterSkeleton() {
  return (
    <div aria-hidden className="flex items-center justify-between gap-3 px-4 py-3 md:px-6">
      <div className={cn(BONE, "h-2.5 w-36")} />
      <div className="flex items-center gap-2">
        <div className={cn(BONE, "size-9 rounded-xl")} />
        <div className={cn(BONE, "size-9 rounded-xl")} />
      </div>
    </div>
  );
}

const MODULE_CHIP_WIDTHS = ["w-24", "w-20", "w-28", "w-24", "w-20"] as const;

/** Onboard teammate card: avatar preview on the left, form on the right (stacked below `md`). */
export function CompanyOnboardCardSkeleton({ delay = 360 }: { delay?: number }) {
  return (
    <section
      aria-hidden
      className={cn("erp-dash-rise grid gap-6 p-5 md:grid-cols-[200px_minmax(0,1fr)] md:gap-8 md:p-7", CARD)}
      style={rise(delay)}
    >
      <div className="flex flex-col items-center gap-3">
        <div className={cn(BONE, "size-28 rounded-full")} />
        <div className={cn(BONE, "h-3 w-28")} />
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className={cn(BONE, "h-4 w-40")} />
          <div className="inline-grid grid-cols-2 gap-1 rounded-[14px] bg-muted/60 p-1">
            <div className={cn(BONE, "h-9 w-24 rounded-[10px]")} />
            <div className={cn(BONE, "h-9 w-24 rounded-[10px]")} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => (
            <SkeletonField key={index} delay={delay + 60 + index * 40} />
          ))}
        </div>

        <div className="flex flex-col gap-3">
          <div className={cn(BONE, "h-2.5 w-14")} />
          <div className="flex items-center gap-3">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className={cn(BONE, "size-14 rounded-full")} />
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className={cn(BONE, "h-2.5 w-12")} />
          <div className="inline-grid grid-cols-2 gap-1 self-start rounded-[14px] bg-muted/60 p-1">
            <div className={cn(BONE, "h-9 w-24 rounded-[10px]")} />
            <div className={cn(BONE, "h-9 w-24 rounded-[10px]")} />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className={cn(BONE, "h-2.5 w-28")} />
          <div className="flex flex-wrap gap-2">
            {MODULE_CHIP_WIDTHS.map((width, index) => (
              <div key={index} className={cn(BONE, width, "h-9 rounded-full")} />
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--color-border-subtle)] pt-4">
          <div className={cn(BONE, "h-11 w-24 rounded-xl")} />
          <div className={cn(BONE, "h-11 w-40 rounded-xl")} />
        </div>
      </div>
    </section>
  );
}

/** Full Users & Roles page: seat stats, toolbar, teammates table, then the onboard card. */
export function CompanyUsersPageSkeleton({ label = "Loading users" }: { label?: string }) {
  return (
    <div className="erp-main-safe-bottom" role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}…</span>
      <div aria-hidden className="flex min-w-0 flex-col gap-5 sm:gap-6">
        <StatCardsSkeleton />
        <div className={cn("min-w-0 overflow-hidden", CARD)}>
          <ToolbarSkeleton />
          <section className="border-t border-[var(--color-border-subtle)]">
            <CompanyUsersTableBodySkeleton rows={3} />
            <TableFooterSkeleton />
          </section>
        </div>
        <CompanyOnboardCardSkeleton />
      </div>
    </div>
  );
}
