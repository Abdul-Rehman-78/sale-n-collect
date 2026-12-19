import { Fragment } from "react";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { CollectionsBone as Bone } from "@/components/collections/collections-route-skeleton";
import { cn } from "@/lib/utils";

const card = "rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";
const cell = "border-b border-r border-[var(--color-border-subtle)] px-3";
const dayBarHeights = [14, 16, 20, 15, 18, 15, 30, 19, 20, 28, 20, 44, 16, 18, 20, 16, 56, 36];

/** Follows StatementSummary, MatchingOverview and ReviewGrid at their own breakpoints. */
export function BankStatementReviewSkeleton() {
  return (
    <div
      className="erp-english-only-pane erp-main-safe-bottom -mt-3 min-w-0 space-y-4 pb-6"
      dir="ltr"
      lang="en"
      role="status"
      aria-label="Loading bank statement"
      aria-busy="true"
    >
      <span className="sr-only">Loading bank statement</span>
      <AppHeaderSlot>
        <div aria-hidden="true"><Bone className="h-10 w-36 rounded-full!" /></div>
      </AppHeaderSlot>
      <div aria-hidden="true" className="min-w-0 space-y-4">
        <SummarySkeleton />
        <MatchingSkeleton />
        <TransactionsSkeleton />
        <div className="pointer-events-none sticky bottom-6 z-40 flex justify-center pt-2">
          <div className="flex h-11 max-w-[calc(100vw-2rem)] items-center gap-2 overflow-hidden rounded-[28px] bg-[#141413] px-4 shadow-[0_12px_32px_rgba(20,20,19,0.22)]">
            <Bone light className="h-3 w-24 shrink-0" />
            <Bone light className="h-4 w-7 shrink-0" />
            <div className="h-4 w-px shrink-0 bg-white/30" />
            <Bone light className="h-3 w-28 shrink-0" />
          </div>
        </div>
      </div>
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className={cn(card, "space-y-5 p-4 sm:p-6")}>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex size-[52px] shrink-0 items-center justify-center rounded-2xl bg-[#E4F1EA] dark:bg-emerald-950/40">
          <Bone className="h-7 w-5 rounded!" />
        </div>
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex h-[30px] items-center"><Bone className="h-6 w-60 max-w-[90%]" /></div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <div className="flex h-5 items-center"><Bone className="h-3 w-[104px]" /></div>
            <div className="flex h-5 items-center"><Bone className="h-3 w-[170px] max-w-full" /></div>
            <Bone className="h-5 w-[100px] rounded-full!" />
          </div>
        </div>
        <div className="flex min-h-11 w-[84px] items-center justify-center gap-2">
          <Bone className="size-4 rounded!" /><Bone className="h-3 w-10" />
        </div>
      </div>

      <div className="flex flex-wrap items-stretch gap-2.5">
        {[0, 1, 2, 3].map((index) => (
          <Fragment key={index}>
            {index > 0 ? (
              <div className="flex size-8 shrink-0 items-center justify-center self-center rounded-full border border-[var(--color-border-subtle)] bg-card">
                <Bone className="size-3 rounded!" />
              </div>
            ) : null}
            <div className={cn(
              "flex min-w-0 flex-col gap-1.5 rounded-[18px] px-5 py-4",
              index === 1 || index === 2 ? "min-w-[12rem] flex-[1.4] basis-56" : "min-w-[10rem] flex-1 basis-44",
              index === 1 ? "bg-emerald-50 dark:bg-emerald-950/30" : index === 2 ? "bg-rose-50 dark:bg-rose-950/30" : "bg-[var(--color-field)]",
            )}>
              <div className="flex h-4 items-center"><Bone className="h-3 w-24 max-w-full" /></div>
              <div className="flex h-[32.5px] items-center"><Bone className={cn("h-[26px] max-w-full", index === 1 || index === 2 ? "w-48" : "w-16")} /></div>
              <div className="flex h-4 items-center px-0.5"><Bone className="h-3 w-28 max-w-full" /></div>
            </div>
          </Fragment>
        ))}
      </div>

      <div className="flex flex-wrap items-stretch gap-2.5">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex min-h-[74px] min-w-0 flex-1 basis-72 items-center gap-3 rounded-2xl bg-amber-50 py-2.5 pl-3.5 pr-2.5 dark:bg-amber-950/30">
            <Bone className="size-[18px] shrink-0 rounded!" />
            <div className="min-w-0 flex-1 space-y-2">
              <Bone className="h-3 w-[94%]" /><Bone className="h-3 w-4/5" />
              {index > 0 ? <Bone className="h-3 w-3/5" /> : null}
            </div>
          </div>
        ))}
        <div className="flex shrink-0 items-center gap-2 px-1.5">
          <Bone className="size-[18px] rounded-full!" /><Bone className="h-3 w-[104px]" />
        </div>
      </div>
    </div>
  );
}

function MatchingSkeleton() {
  return (
    <div className={cn(card, "flex min-w-0 flex-col gap-5 p-4 sm:p-6")}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Bone className="h-3 w-[120px]" />
        <div className="flex h-8 items-baseline gap-2"><Bone className="h-8 w-5" /><Bone className="h-3.5 w-[106px]" /></div>
        <Bone className="h-2.5 min-w-32 flex-1 basis-40 rounded-full!" />
        <div className="flex flex-wrap gap-2">
          {[98, 108, 118].map((width) => (
            <div key={width} style={{ width }}><Bone className="h-8 w-full rounded-full!" /></div>
          ))}
        </div>
        <Bone className="h-9 w-[162px] rounded-full!" />
      </div>
      <div className="relative flex h-[190px] min-w-0 flex-col rounded-2xl bg-[var(--color-field)]/60 px-4 pb-3 pt-3">
        <Bone className="absolute start-4 top-3 h-3 w-[350px] max-w-[calc(100%-2rem)]" />
        <div className="mt-10 flex min-h-0 flex-1 items-end gap-2.5 overflow-hidden">
          {dayBarHeights.map((height, index) => (
            <div key={index} className="flex h-full min-w-[3.25rem] flex-1 flex-col items-center justify-end gap-1.5">
              <Bone className="h-3 w-9" />
              <div className="w-full" style={{ height }}><Bone className="h-full w-full rounded-t-xl! rounded-b-md!" /></div>
              <div className="flex h-4 items-center"><Bone className="h-3 w-8" /></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function TransactionsSkeleton() {
  return (
    <div className={cn(card, "min-w-0 space-y-3.5 p-3 sm:p-5")}>
      <div className="flex flex-wrap items-center gap-2.5">
        <Bone className="h-11 w-full rounded-full! md:w-80 md:shrink-0" />
        <div className="flex min-w-0 max-w-full gap-1.5 overflow-hidden">
          {[98, 164, 144, 120].map((width) => (
            <div key={width} className="shrink-0" style={{ width }}><Bone className="h-11 w-full rounded-full!" /></div>
          ))}
        </div>
      </div>
      <div className="hidden space-y-3.5 md:block">
        <GroupedTableSkeleton />
        <div className="flex flex-wrap items-center gap-6 rounded-2xl bg-[var(--color-field)] px-[18px] py-2">
          <Bone className="h-3 w-44" />
          <div className="ms-auto flex items-center gap-3"><Bone className="h-8 w-40 rounded-full!" /><Bone className="h-9 w-32 rounded-lg!" /></div>
        </div>
      </div>
      <div className="space-y-3.5 md:hidden">
        <MobileTransactionsSkeleton />
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Bone className="h-3 w-44" /><Bone className="h-9 w-48 rounded-full!" /><Bone className="h-9 w-32 rounded-lg!" />
        </div>
      </div>
    </div>
  );
}

function GroupedTableSkeleton() {
  return (
    <div className="-mx-3 max-h-[min(640px,72vh)] overflow-hidden border-y border-[#DAD7CD] sm:-mx-5 dark:border-[#383838]">
      <table className="w-full min-w-[1224px] table-fixed border-collapse">
        <colgroup>
          {[40, 52, 108, undefined, 112, 136, 136, 136, 224].map((width, index) => <col key={index} style={width ? { width } : undefined} />)}
        </colgroup>
        <thead className="bg-[#EFEDE6] dark:bg-[#242424]">
          <tr className="h-[42px]">
            {Array.from({ length: 9 }, (_, index) => (
              <th key={index} className={cn(cell, "border-b-2 border-[#C9C6BC] dark:border-[#525252]", index === 5 && "bg-emerald-100/80 dark:bg-emerald-950/50", index === 6 && "bg-rose-100/80 dark:bg-rose-950/50", index === 8 && "border-r-0")}>
                <Bone className={cn("h-3 w-4/5", index < 2 && "mx-auto w-3", index >= 5 && index < 8 && "ms-auto")} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[2, 3, 4].map((rows) => (
            <Fragment key={rows}>
              <tr className="h-9 bg-[#EFEDE6] dark:bg-[#202020]">
                <td colSpan={5} className={cell}><div className="flex gap-3"><Bone className="h-3.5 w-24" /><Bone className="h-3 w-20" /></div></td>
                {[0, 1].map((index) => <td key={index} className={cell}><Bone className="ms-auto h-3.5 w-20" /></td>)}
                <td colSpan={2} className={cn(cell, "border-r-0")} />
              </tr>
              {Array.from({ length: rows }, (_, index) => (
                <TransactionRowSkeleton key={index} debit={index === rows - 1} />
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TransactionRowSkeleton({ debit }: { debit: boolean }) {
  return (
    <tr className={debit ? "h-[42px]" : "h-[58px]"}>
      <td className={cell}><Bone className="mx-auto size-4 rounded!" /></td>
      <td className={cn(cell, "bg-[#F6F5F1] dark:bg-[#202020]")}><Bone className="mx-auto h-3 w-3" /></td>
      <td className={cell}><Bone className="h-3 w-20" /></td>
      <td className={cell}>
        <div className="space-y-2"><div className="flex items-center gap-2"><Bone className="h-3.5 w-3/5" /><Bone className="h-4 w-10 rounded-full!" /></div>{!debit ? <Bone className="h-3 w-[95%]" /> : null}</div>
      </td>
      <td className={cell}>{!debit ? <Bone className="h-3 w-16" /> : null}</td>
      <td className={cn(cell, !debit && "bg-emerald-50/80 dark:bg-emerald-950/20")}>{!debit ? <Bone className="ms-auto h-3.5 w-24" /> : null}</td>
      <td className={cn(cell, debit && "bg-rose-50/80 dark:bg-rose-950/20")}>{debit ? <Bone className="ms-auto h-3.5 w-24" /> : null}</td>
      <td className={cell}><Bone className="ms-auto h-3.5 w-24" /></td>
      <td className={cn(cell, "border-r-0 py-1.5")}>
        {debit ? <Bone className="h-3 w-16" /> : <div className="space-y-1.5"><Bone className="h-8 w-full rounded-full!" /><Bone className="h-2.5 w-28" /></div>}
      </td>
    </tr>
  );
}

function MobileTransactionsSkeleton() {
  return (
    <div className="space-y-3">
      {[0, 1].map((group) => (
        <div key={group} className="space-y-2.5">
          <div className="flex items-center justify-between gap-3 px-1 pt-1.5"><Bone className="h-4 w-28" /><Bone className="h-3 w-24" /></div>
          {[0, 1].map((row) => (
            <div key={row} className="space-y-3 rounded-[22px] border border-[var(--color-border-subtle)] bg-card p-4">
              <div className="flex items-start gap-3">
                <Bone className="size-10 shrink-0 rounded-[14px]!" />
                <div className="min-w-0 flex-1 space-y-2"><Bone className="h-4 w-full" /><Bone className="h-3 w-4/5" /></div>
                <div className="w-20 shrink-0 space-y-2"><Bone className="h-4 w-full" /><Bone className="ms-auto h-3 w-3/4" /></div>
              </div>
              <Bone className="h-4 w-full" /><Bone className="h-12 w-full rounded-full!" />
            </div>
          ))}
          <div className="flex items-center gap-3 rounded-[18px] border border-[var(--color-border-subtle)] px-3.5 py-2.5">
            <Bone className="size-7 shrink-0 rounded-[10px]!" /><Bone className="h-3 min-w-0 flex-1" /><Bone className="h-3.5 w-20 shrink-0" />
          </div>
        </div>
      ))}
    </div>
  );
}
