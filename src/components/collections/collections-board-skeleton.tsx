"use client";

import { AppHeaderSlot } from "@/components/app-header-slot";
import { CollectionsBone, CollectionsRouteSkeleton } from "@/components/collections/collections-route-skeleton";
import { boardColumnsFor, DEFAULT_BOARD_LAYOUT } from "@/lib/collections/board";
import { cn } from "@/lib/utils";

const BOARD_SKELETON_COLUMNS = boardColumnsFor(DEFAULT_BOARD_LAYOUT);
const DEFAULT_COLLAPSED = new Set(["disputed", "monthly"]);
const SHARE_WIDTHS = [62, 48, 28, 22, 18, 0, 0, 12];
const CARD_COUNTS = [3, 4, 4, 3, 4, 4, 2, 2];

function BoardToolbarSkeleton({ mobile = false }: { mobile?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 md:min-h-10 md:w-64 md:flex-none">
        <CollectionsBone className="size-4 shrink-0 rounded-full!" />
        <CollectionsBone className="h-3 w-32 max-w-[75%]" />
      </div>
      <div className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 md:min-h-10">
        <CollectionsBone className="size-4 shrink-0 rounded-sm!" />
        <CollectionsBone className="hidden h-3 w-10 sm:block" />
      </div>
      <div
        className={cn(
          "ms-auto flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 md:min-h-10",
          mobile && "max-md:ms-auto",
        )}
      >
        <CollectionsBone className="size-4 shrink-0 rounded-sm!" />
        <CollectionsBone className="hidden h-3 w-11 sm:block" />
      </div>
      <div className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 md:min-h-10">
        <CollectionsBone className="size-4 shrink-0 rounded-sm!" />
        <CollectionsBone className="hidden h-3 w-20 sm:block" />
      </div>
      {!mobile ? (
        <div className="hidden shrink-0 items-center gap-1.5 md:flex">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card">
            <CollectionsBone className="size-4 rounded-sm!" />
          </div>
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card">
            <CollectionsBone className="size-4 rounded-sm!" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function BoardCardSkeleton({ index, isPaid }: { index: number; isPaid: boolean }) {
  return (
    <div className="relative shrink-0 rounded-2xl border border-[var(--color-border-subtle)] bg-[color-mix(in_oklab,var(--color-field)_55%,var(--card))]">
      <div className="px-3 pt-2.5 pb-0.5">
        <div className="flex items-center gap-2 pe-6">
          <CollectionsBone className="size-[30px] shrink-0 rounded-full!" />
          <CollectionsBone className={cn("h-3.5", index % 2 === 0 ? "w-3/4" : "w-3/5")} />
        </div>
        <CollectionsBone className="mt-1.5 h-3 w-28" />
        <div className="mt-2.5 flex items-end justify-between gap-2">
          <div className="space-y-1.5">
            <CollectionsBone className="h-2.5 w-14" />
            <CollectionsBone className="h-4 w-20" />
          </div>
          {isPaid ? (
            <CollectionsBone className="h-6 w-20 rounded-lg!" />
          ) : (
            <div className="flex items-center gap-1.5 pb-0.5">
              <div className="flex gap-0.5">
                {[0, 1, 2, 3].map((tick) => (
                  <CollectionsBone key={tick} className="h-1 w-3 rounded-full!" />
                ))}
              </div>
              <CollectionsBone className="h-2.5 w-12" />
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 px-2.5 pb-2 pt-1">
        <div className="flex min-h-11 flex-1 items-center justify-between rounded-xl bg-[color-mix(in_oklab,var(--color-forest)_10%,var(--card))] px-3 md:min-h-9">
          <CollectionsBone className="h-3 w-24" />
          <CollectionsBone className="size-3.5 rounded-sm!" />
        </div>
        <div className="flex min-h-11 min-w-11 items-center justify-center rounded-xl md:min-h-9 md:min-w-9">
          <CollectionsBone className="h-1 w-4 rounded-full!" />
        </div>
      </div>
    </div>
  );
}

/** Matches CollectionsBoardWorkspace's header-slot toolbar, mobile stage chips, collapsed rails and card layout. */
export function CollectionsBoardSkeleton({ label = "Loading collection board" }: { label?: string }) {
  return (
    <CollectionsRouteSkeleton label={label} fill className="collections-board min-w-0 gap-2 overflow-hidden">
      <div data-collections-board-skeleton="" className="contents">
        <AppHeaderSlot>
          <BoardToolbarSkeleton />
        </AppHeaderSlot>
        <div className="shrink-0 md:hidden">
          <BoardToolbarSkeleton mobile />
        </div>
        <div className="scrollbar-hide -mx-1 flex shrink-0 items-center gap-1.5 overflow-x-hidden px-1 md:hidden">
          {[88, 112, 68, 116, 68].map((width, index) => (
            <div
              key={index}
              className={cn(
                "flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5",
                index === 0 ? "border-foreground bg-foreground" : "border-[var(--color-border-subtle)] bg-card",
              )}
              style={{ width }}
            >
              <CollectionsBone light={index === 0} className="h-3 flex-1" />
              <CollectionsBone light={index === 0} className="h-3 w-4 rounded-full!" />
            </div>
          ))}
        </div>
        <div className="collections-board-scroll relative flex min-h-0 flex-1 snap-x snap-mandatory items-stretch gap-3 overflow-x-auto overflow-y-hidden pb-0 md:-mx-5 md:snap-none md:px-5">
          {BOARD_SKELETON_COLUMNS.map((column, colIndex) => {
            const collapsed = DEFAULT_COLLAPSED.has(column.key);
            const shareWidth = SHARE_WIDTHS[colIndex] ?? 24;
            const cardCount = CARD_COUNTS[colIndex] ?? 3;
            const isPaid = column.key === "paid";

            return (
              <section
                key={column.key}
                className={cn(
                  "collections-board-column flex min-h-0 shrink-0 snap-start flex-col self-stretch overflow-hidden rounded-3xl border border-[var(--color-border-subtle)] bg-card shadow-[0_1px_2px_rgb(27_31_29/0.04)]",
                  collapsed ? "w-14" : "w-[calc(100%-2.5rem)] max-w-[22rem] md:w-[274px] md:max-w-none",
                )}
              >
                {collapsed ? (
                  <div
                    className="flex min-h-0 flex-1 flex-col items-center gap-3.5 px-0 py-4"
                    style={{
                      background: `linear-gradient(180deg, color-mix(in oklab, ${column.color} 24%, transparent), color-mix(in oklab, ${column.color} 3%, transparent) 70%, transparent)`,
                    }}
                  >
                    <CollectionsBone className="h-5 w-7 rounded-full!" />
                    <CollectionsBone className="h-20 w-3" />
                    <CollectionsBone className="mt-auto h-14 w-3" />
                    <CollectionsBone className="size-4 rounded-sm!" />
                  </div>
                ) : (
                  <>
                    <header
                      className="shrink-0 px-3.5 pt-2.5 pb-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.7)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.1)]"
                      style={{
                        background: `linear-gradient(180deg, color-mix(in oklab, ${column.color} 24%, transparent), color-mix(in oklab, ${column.color} 3%, transparent) 85%, transparent)`,
                      }}
                    >
                      <div className="flex items-center gap-1.5">
                        <CollectionsBone className="h-2.5 w-4 shrink-0" />
                        <CollectionsBone className="h-4 flex-1 max-w-[55%]" />
                        <div className="ms-auto flex items-center rounded-full bg-[var(--color-field)] px-1.5 py-1">
                          <CollectionsBone className="h-2.5 w-5" />
                        </div>
                        <div className="-me-1 grid size-7 shrink-0 place-items-center rounded-lg max-md:size-11">
                          <CollectionsBone className="size-3.5 rounded-sm!" />
                        </div>
                      </div>
                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <CollectionsBone className="h-2.5 w-16" />
                        <CollectionsBone className="h-4 w-24" />
                      </div>
                      {!isPaid && shareWidth > 0 ? (
                        <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-[var(--color-border-subtle)]">
                          <div className="h-full rounded-full bg-foreground/20" style={{ width: `${shareWidth}%` }} />
                        </div>
                      ) : null}
                    </header>
                    <div className="scrollbar-hide flex min-h-0 flex-1 flex-col gap-2 overflow-hidden px-2.5 pt-1 pb-8 [mask-image:linear-gradient(#000_calc(100%-28px),transparent)]">
                      {Array.from({ length: cardCount }, (_, index) => (
                        <BoardCardSkeleton key={index} index={index} isPaid={isPaid} />
                      ))}
                    </div>
                  </>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </CollectionsRouteSkeleton>
  );
}
