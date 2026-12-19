import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** Shimmer bone, same motion as the Users & Roles skeleton (`erp-ld-bone`). */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("erp-ld-bone", className)} {...props} />;
}

const rise = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

const MODULE_TILES = 11;
const TEAM_ROWS = 4;
const FEATURE_ROWS = 4;

function StatCardSkeleton() {
  return (
    <div className="flex min-w-[140px] flex-1 flex-col gap-2 rounded-[18px] bg-muted/60 px-4 py-3.5 lg:w-[170px] lg:flex-none">
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="h-8 w-20" />
      <Skeleton className="h-1.5 w-full rounded-full" />
    </div>
  );
}

export function AccessControlSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-busy="true" aria-label="Loading access control">
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        {/* team + legend */}
        <aside className="flex flex-col gap-5 xl:w-[300px] xl:shrink-0">
          <section className="erp-dash-rise rounded-3xl bg-card p-3 xl:pt-5" style={rise(0)}>
            <div className="hidden items-center justify-between px-3 pb-3 xl:flex">
              <Skeleton className="h-3.5 w-12" />
              <Skeleton className="h-3.5 w-16" />
            </div>
            <div className="scroll-x-hidden flex gap-1 overflow-x-auto xl:flex-col xl:overflow-visible">
              {Array.from({ length: TEAM_ROWS }).map((_, i) => (
                <div key={i} className="flex min-h-14 shrink-0 items-center gap-3 rounded-[18px] px-3 py-2 xl:w-full">
                  <Skeleton className="size-10 shrink-0 rounded-full" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5 pr-2 xl:pr-0">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-3 w-12" />
                  </div>
                  <Skeleton className="hidden size-10 shrink-0 rounded-full xl:block" />
                </div>
              ))}
            </div>
          </section>

          <section className="erp-dash-rise rounded-3xl bg-card px-6 py-5" style={rise(60)}>
            <Skeleton className="mb-3.5 h-3.5 w-24" />
            <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-1">
              {[
                ["w-16", false],
                ["w-36", true],
                ["w-24", false],
                ["w-28", true],
              ].map(([w, sub], i) => (
                <li key={i} className="flex items-center gap-3">
                  <Skeleton className="size-[26px] shrink-0 rounded-full" />
                  <div className="flex flex-col gap-1.5">
                    <Skeleton className={`h-4 ${w}`} />
                    {sub ? <Skeleton className="h-3 w-44" /> : null}
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 hidden flex-col gap-2 border-t border-[var(--color-border-subtle)] pt-3.5 md:flex">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          </section>
        </aside>

        {/* workspace */}
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {/* profile card */}
          <section className="erp-dash-rise flex flex-col gap-5 rounded-3xl bg-card p-5 md:px-7 md:py-6" style={rise(40)}>
            <div className="flex flex-wrap items-center justify-between gap-5">
              <div className="flex min-w-0 items-center gap-4">
                <Skeleton className="size-14 shrink-0 rounded-full md:size-16" />
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2.5">
                    <Skeleton className="h-7 w-36" />
                    <Skeleton className="h-6 w-14 rounded-full" />
                  </div>
                  <Skeleton className="h-4 w-64 max-w-full" />
                </div>
              </div>
              <div className="flex w-full flex-wrap gap-3 lg:w-auto">
                <StatCardSkeleton />
                <StatCardSkeleton />
                <StatCardSkeleton />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-[var(--color-border-subtle)] pt-5">
              <Skeleton className="h-4 w-24" />
              <div className="flex flex-1 flex-wrap gap-2">
                {["w-28", "w-28", "w-24", "w-24", "w-28", "w-32"].map((w, i) => (
                  <Skeleton key={i} className={`h-12 rounded-full ${w}`} />
                ))}
              </div>
              <Skeleton className="h-12 w-[220px] rounded-full" />
            </div>
          </section>

          {/* module tiles */}
          <nav className="erp-dash-rise rounded-3xl bg-card p-2.5" style={rise(100)} aria-hidden>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
              {Array.from({ length: MODULE_TILES }).map((_, i) => (
                <div key={i} className="flex flex-col gap-3 rounded-[20px] bg-muted/60 px-4 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-3.5 w-8" />
                  </div>
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-1.5 flex-1 rounded-full" />
                    <Skeleton className="h-3 w-9" />
                  </div>
                </div>
              ))}
            </div>
          </nav>

          {/* feature table section */}
          <section className="erp-dash-rise overflow-hidden rounded-3xl bg-card" style={rise(160)} aria-hidden>
            <header className="flex flex-wrap items-center justify-between gap-3 px-5 pb-4 pt-5 md:px-7">
              <div className="flex items-center gap-3">
                <Skeleton className="h-7 w-32" />
                <Skeleton className="h-6 w-16 rounded-full" />
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-11 w-24 rounded-full md:h-10" />
                <Skeleton className="h-11 w-20 rounded-full md:h-10" />
              </div>
            </header>

            <div className="hidden md:block">
              <div className="flex items-center px-7 pb-1.5">
                <div className="w-[260px] shrink-0" />
                <div className="flex gap-1">
                  <Skeleton className="h-[26px] w-[136px] rounded-lg" />
                  <Skeleton className="h-[26px] w-[136px] rounded-lg" />
                  <Skeleton className="h-[26px] w-[136px] rounded-lg" />
                </div>
              </div>
              {Array.from({ length: FEATURE_ROWS }).map((_, i) => (
                <div key={i} className="flex min-h-16 items-center border-t border-[var(--color-border-subtle)] py-1.5 pl-7 pr-4">
                  <div className="flex w-[260px] shrink-0 items-center gap-3.5">
                    <Skeleton className="size-9 shrink-0 rounded-xl" />
                    <div className="flex flex-col gap-1.5">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                  <div className="flex">
                    {Array.from({ length: 6 }).map((__, j) => (
                      <div key={j} className="flex h-16 w-[72px] items-center justify-center">
                        <Skeleton className="size-[26px] rounded-full" />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-3 px-3 pb-3 md:hidden">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex flex-col gap-3.5 rounded-[22px] border border-[var(--color-border-subtle)] bg-background p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex flex-1 flex-col gap-1.5">
                      <Skeleton className="h-4 w-36" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                    <Skeleton className="size-8 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
