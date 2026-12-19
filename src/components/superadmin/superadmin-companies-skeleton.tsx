"use client";

import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Mirrors `CELL_GRID` in `superadmin-companies-list.tsx`. */
const CELL_GRID =
  "grid grid-cols-[minmax(220px,1.8fr)_160px_64px_130px_100px_100px_132px] gap-4";

const ROW_COUNT = 6;
const CARD_COUNT = 4;
/** Skeleton shapes on the forest hero card. */
const ON_FOREST = "bg-white/15";

function HeroSkeleton() {
  return (
    <div className="flex min-w-0 flex-[1.7_1_420px] flex-col gap-5 rounded-[24px] bg-[var(--color-forest)] p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <Skeleton className={cn("h-4 w-40", ON_FOREST)} />
          <div className="flex items-baseline gap-2.5">
            <Skeleton className={cn("h-[52px] w-12 sm:h-[60px] sm:w-14", ON_FOREST)} />
            <Skeleton className={cn("h-4 w-44", ON_FOREST)} />
          </div>
        </div>
        <Skeleton className={cn("hidden h-4 w-44 sm:block", ON_FOREST)} />
      </div>

      <div className="flex h-4 gap-1 sm:h-5">
        <Skeleton className={cn("flex-[5_1_0px] rounded-[10px]", ON_FOREST)} />
        <Skeleton className={cn("w-3 rounded-[10px]", ON_FOREST)} />
        <Skeleton className={cn("flex-[1_1_0px] rounded-[10px]", ON_FOREST)} />
        <Skeleton className={cn("flex-[1_1_0px] rounded-[10px]", ON_FOREST)} />
      </div>

      <div className="-mx-2 -mb-2 grid grid-cols-4 gap-1 sm:gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex min-w-0 flex-col gap-1 px-2 py-2.5 sm:px-3">
            <div className="flex items-center gap-2">
              <Skeleton className={cn("size-2 flex-none rounded-full", ON_FOREST)} />
              <Skeleton className={cn("h-3.5 w-3/4", ON_FOREST)} />
            </div>
            <Skeleton className={cn("h-7 w-8 sm:h-[34px]", ON_FOREST)} />
          </div>
        ))}
      </div>
    </div>
  );
}

function StatCardsSkeleton() {
  return (
    <div className="flex min-w-0 flex-[1.2_1_340px] flex-col gap-4">
      <div className="flex flex-wrap gap-4">
        <div className="flex min-w-0 flex-[1_1_150px] flex-col gap-1.5 rounded-[24px] bg-card p-5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-10 w-20" />
          <Skeleton className="mt-1.5 h-2 w-full rounded" />
          <Skeleton className="h-4 w-32" />
        </div>
        <div className="flex min-w-0 flex-[1_1_150px] flex-col gap-1.5 rounded-[24px] bg-card p-5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-10 w-14" />
          <Skeleton className="mt-3.5 h-4 w-40 max-w-full" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 rounded-[24px] bg-[var(--color-lime)]/60 px-5 py-5">
        <Skeleton className="size-11 flex-none rounded-[14px] bg-[#14130F]/15" />
        <div className="flex min-w-[160px] flex-1 flex-col gap-1.5">
          <Skeleton className="h-4 w-48 max-w-full bg-[#14130F]/15" />
          <Skeleton className="h-[13px] w-56 max-w-full bg-[#14130F]/10" />
        </div>
        <Skeleton className="h-10 w-[6.75rem] rounded-full bg-[#14130F]/15" />
      </div>
    </div>
  );
}

function ToolbarSkeleton() {
  return (
    <section aria-hidden className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        {/* mobile search */}
        <Skeleton className="h-12 min-w-0 flex-[1_1_260px] rounded-[14px] md:hidden" />

        {/* stage chips */}
        <div className="flex gap-1.5 overflow-hidden max-md:order-last max-md:w-full">
          {[68, 128, 96, 142, 76].map((w, i) => (
            <Skeleton
              key={i}
              style={{ width: w }}
              className="h-11 flex-none rounded-[14px] md:h-10 md:rounded-full"
            />
          ))}
        </div>

        <div className="hidden flex-1 md:block" />

        {/* Filters / Sort / view toggle (desktop) */}
        <Skeleton className="hidden h-12 w-[6.375rem] rounded-full md:block" />
        <Skeleton className="hidden h-12 w-[9.25rem] rounded-full md:block" />
        <Skeleton className="hidden h-12 w-[5.625rem] rounded-full md:block" />
      </div>
    </section>
  );
}

function ListRowSkeleton({ last }: { last: boolean }) {
  return (
    <div className={cn(!last && "border-b border-[var(--color-border-subtle)]")}>
      <div className={cn(CELL_GRID, "items-center px-6 py-3.5")}>
        {/* company */}
        <div className="flex min-w-0 items-center gap-3.5">
          <Skeleton className="size-11 flex-none rounded-[14px]" />
          <div className="flex min-w-0 flex-col gap-2">
            <Skeleton className="h-[15px] w-32" />
            <Skeleton className="h-[13px] w-28" />
          </div>
          <Skeleton className="size-4 flex-none rounded-full" />
        </div>
        {/* onboarding */}
        <div className="flex flex-col items-start gap-2">
          <Skeleton className="h-[26px] w-[104px] rounded-full" />
          <div className="flex w-24 gap-[3px]">
            {[0, 1, 2].map((n) => (
              <Skeleton key={n} className="h-[5px] flex-1 rounded-[3px]" />
            ))}
          </div>
        </div>
        {/* team */}
        <div className="flex flex-col gap-2">
          <Skeleton className="h-[15px] w-4" />
          <Skeleton className="h-[13px] w-12" />
        </div>
        {/* documents */}
        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-[15px] w-28" />
          <Skeleton className="h-[5px] w-full rounded-[3px]" />
        </div>
        {/* fbr */}
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-[13px] w-14" />
        </div>
        {/* last active */}
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-[13px] w-[4.5rem]" />
        </div>
        {/* enter */}
        <div className="flex justify-end">
          <Skeleton className="h-10 w-[6.75rem] rounded-full" />
        </div>
      </div>
    </div>
  );
}

function ListSkeleton() {
  return (
    <section aria-hidden className="hidden overflow-hidden rounded-[24px] bg-card md:block">
      <div className="min-w-[980px]">
        <div
          className={cn(
            CELL_GRID,
            "items-center border-b border-[var(--color-border-subtle)] px-6 pt-[18px] pb-3",
          )}
        >
          {[72, 84, 36, 84, 28, 76].map((w, i) => (
            <Skeleton key={i} style={{ width: w }} className="h-3 rounded" />
          ))}
          <span />
        </div>
        {Array.from({ length: ROW_COUNT }).map((_, i) => (
          <ListRowSkeleton key={i} last={i === ROW_COUNT - 1} />
        ))}
      </div>
    </section>
  );
}

function CardSkeleton() {
  return (
    <article className="flex min-w-0 flex-col gap-3.5 rounded-[22px] bg-card p-4 sm:gap-[18px] sm:rounded-3xl sm:p-[22px]">
      <div className="flex items-center gap-3">
        <Skeleton className="size-11 flex-none rounded-[14px]" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-36 max-w-full" />
          <Skeleton className="h-[13px] w-28" />
        </div>
      </div>
      <div className="flex items-center justify-between gap-2.5">
        <Skeleton className="h-[26px] w-[104px] rounded-full" />
        <div className="flex w-[84px] gap-[3px]">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} className="h-[5px] flex-1 rounded-[3px]" />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 rounded-[14px] bg-background/70 px-3 py-2.5">
        {[0, 1, 2].map((n) => (
          <div key={n} className="flex flex-col items-center gap-1.5">
            <Skeleton className="h-[18px] w-6" />
            <Skeleton className="h-[11px] w-12" />
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="h-[13px] flex-1" />
        <Skeleton className="h-11 w-20 rounded-xl" />
        <Skeleton className="h-11 w-24 rounded-xl" />
      </div>
    </article>
  );
}

function CardsSkeleton() {
  return (
    <section
      aria-hidden
      className="grid grid-cols-1 gap-3 md:hidden sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] sm:gap-4"
    >
      {Array.from({ length: CARD_COUNT }).map((_, i) => (
        <CardSkeleton key={i} />
      ))}
    </section>
  );
}

/** Layout-matched loading state for `/superadmin/companies`. */
export function SuperadminCompaniesSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Loading companies">
      <h1 className="sr-only">Companies</h1>

      <SuperadminHeaderActions>
        <Skeleton className="hidden h-10 w-[300px] rounded-full md:block" />
        <Skeleton className="h-10 w-[9.75rem] rounded-full" />
      </SuperadminHeaderActions>

      <section aria-hidden className="flex flex-wrap gap-4">
        <HeroSkeleton />
        <StatCardsSkeleton />
      </section>

      <ToolbarSkeleton />
      <ListSkeleton />
      <CardsSkeleton />

      <div className="flex justify-center sm:justify-start" aria-hidden>
        <Skeleton className="h-4 w-36" />
      </div>
    </div>
  );
}
