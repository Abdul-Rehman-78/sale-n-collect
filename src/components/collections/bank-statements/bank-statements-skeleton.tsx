import { AppHeaderSlot } from "@/components/app-header-slot";
import { CollectionsBone as Bone } from "@/components/collections/collections-route-skeleton";
import { cn } from "@/lib/utils";

const card = "min-w-0 rounded-[24px] bg-card";
const split = "grid min-w-0 grid-cols-1 items-stretch gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]";

/** Mirrors BankStatementsHub, including its content zoom and responsive breakpoints. */
export function BankStatementsSkeleton() {
  return (
    <div
      className="erp-english-only-pane erp-main-safe-bottom mx-auto -mt-3 w-full min-w-0 max-w-[1240px]"
      style={{ zoom: 0.9 }}
      dir="ltr"
      lang="en"
      role="status"
      aria-label="Loading bank statements"
      aria-busy="true"
    >
      <span className="sr-only">Loading bank statements</span>
      <AppHeaderSlot><CreditsSkeleton /></AppHeaderSlot>
      <div aria-hidden="true" className="flex min-w-0 flex-col gap-4 md:gap-5">
        <div className="flex justify-end md:hidden"><CreditsSkeleton /></div>
        <UploadAndPipelineSkeleton />
        <KpisSkeleton />
        <div className={split}>
          <div className="flex min-w-0 flex-col gap-4">
            <FlowChartSkeleton />
            <CoverageSkeleton />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <AttentionSkeleton />
            <TopClientsSkeleton />
          </div>
        </div>
        <div className={split}>
          <StatementsSkeleton />
          <ActivitySkeleton />
        </div>
      </div>
    </div>
  );
}

function CreditsSkeleton() {
  return (
    <div aria-hidden="true" className="flex min-h-9 items-center gap-2 rounded-lg bg-card px-3 shadow-sm">
      <Bone className="h-3 w-16" />
      <Bone className="h-6 w-9 rounded-md!" />
    </div>
  );
}

function UploadAndPipelineSkeleton() {
  return (
    <div className={cn(card, "flex flex-wrap items-stretch gap-4 p-4 md:gap-6 md:p-5")}>
      <div className="flex min-w-0 flex-[1_1_420px] flex-wrap items-center gap-4 rounded-[18px] border-[1.5px] border-dashed border-[#C9C6BB] bg-[#FAF9F6] p-4 md:px-[22px] md:py-5 dark:border-[#383838] dark:bg-[var(--color-field)]">
        <Bone className="hidden size-14 shrink-0 rounded-[18px]! md:block" />
        <div className="min-w-0 flex-[1_1_220px]">
          <div className="flex h-[25.5px] items-center"><Bone className="h-[17px] w-44 max-w-full" /></div>
          <div className="mt-1 flex h-[42px] flex-col justify-center gap-2">
            <Bone className="h-3 w-full" />
            <Bone className="h-3 w-2/5" />
          </div>
        </div>
        <div className="flex w-full flex-wrap gap-2.5 md:w-auto">
          <Bone className="h-11 min-w-0 flex-1 rounded-full! md:w-[116px] md:flex-none" />
          <Bone className="h-11 min-w-0 flex-1 rounded-full! md:w-[184px] md:flex-none" />
        </div>
      </div>
      <div className="flex min-w-0 flex-[1.2_1_460px] flex-col justify-center gap-3">
        <div className="flex h-4 items-center"><Bone className="h-3 w-52 max-w-full" /></div>
        <div className="flex items-start">
          {[0, 1, 2, 3].map((step) => (
            <div key={step} className={cn("flex flex-col gap-2", step === 3 ? "min-w-0 shrink-0 md:min-w-24" : "min-w-0 flex-1")}>
              <div className="flex items-center">
                <Bone className="size-[34px] shrink-0 rounded-full!" />
                {step < 3 ? <Bone className="mx-1.5 h-[3px] flex-1 rounded-full!" /> : null}
              </div>
              <div className="flex h-5 items-center"><Bone className="h-3 w-16 max-w-[90%]" /></div>
              <div className="flex h-4 items-center"><Bone className="h-2.5 w-20 max-w-[90%]" /></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function KpisSkeleton() {
  return (
    <div className="grid min-w-0 grid-cols-3 gap-2.5 md:grid-cols-2 md:gap-4 xl:grid-cols-4">
      <div className="col-span-3 flex min-w-0 flex-col gap-2.5 rounded-[22px] bg-[#DDEBC0] p-5 md:col-span-1 md:min-h-[178px] md:gap-3.5 md:rounded-3xl md:px-6 md:py-[22px] dark:bg-[#2c3a1c]">
        <div className="flex h-7 items-center justify-between md:h-8">
          <Bone className="h-3.5 w-24" />
          <Bone className="h-7 w-20 rounded-full! md:size-8" />
        </div>
        <Bone className="h-[34px] w-[78%] md:h-7" />
        <div className="mt-auto hidden h-7 items-center gap-2.5 md:flex">
          <Bone className="h-7 w-[42%] rounded-full!" />
          <Bone className="h-3 w-[52%]" />
        </div>
      </div>
      {[0, 1, 2].map((index) => (
        <div key={index} className={cn(card, "flex flex-col items-center gap-1.5 p-2 py-3.5 md:min-h-[178px] md:items-stretch md:gap-3.5 md:px-6 md:py-[22px]")}>
          <div className="flex h-[17px] w-full items-center justify-center md:h-8 md:justify-between">
            <Bone className="h-3 w-3/5 md:h-3.5" />
            <Bone className="hidden size-8 shrink-0 rounded-full! md:block" />
          </div>
          <div className="flex h-[22.5px] w-full items-center justify-center md:h-7 md:justify-start">
            <Bone className={cn("h-[15px] md:h-7", index === 1 ? "w-1/3" : "w-4/5")} />
          </div>
          <div className="mt-auto flex w-full items-center justify-center gap-3 md:justify-start">
            {index === 2 ? <div className="hidden size-10 shrink-0 rounded-full border-[6px] border-[var(--color-field)] md:block" /> : null}
            <div className="flex min-w-0 flex-1 flex-col items-center gap-2 md:items-stretch">
              {index === 0 ? <Bone className="hidden h-2 w-full rounded-full! md:block" /> : null}
              <Bone className="h-2.5 w-4/5 md:h-3 md:w-full" />
              {index === 2 ? <Bone className="hidden h-3 w-2/3 md:block" /> : null}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function FlowChartSkeleton() {
  return (
    <div className={cn(card, "px-4 pb-4 pt-5 md:px-[26px] md:pb-5 md:pt-6")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex h-7 items-center"><Bone className="h-[18px] w-44" /></div>
        <div className="flex h-5 items-center gap-4">
          {[0, 1].map((item) => <div key={item} className="flex items-center gap-1.5"><Bone className="size-3 rounded!" /><Bone className="h-3 w-14" /></div>)}
        </div>
      </div>
      <svg viewBox="0 0 720 290" width="100%" className="mt-2.5 block" fill="color-mix(in oklab, var(--color-ink) 8%, transparent)">
        {[60, 105, 150, 195, 240].map((y) => (
          <g key={y}>
            <rect x="2" y={y - 4} width="42" height="8" rx="4" />
            <path d={`M56 ${y}H708`} stroke="var(--color-border-subtle)" />
          </g>
        ))}
        {[219, 545].map((x) => (
          <g key={x}>
            <rect x={x - 68} y="108" width="64" height="132" rx="8" />
            <rect x={x + 4} y="108" width="64" height="132" rx="8" />
            <rect x={x - 32} y="258" width="64" height="10" rx="5" />
            <rect x={x - 25} y="278" width="50" height="8" rx="4" />
          </g>
        ))}
      </svg>
    </div>
  );
}

function CoverageSkeleton() {
  return (
    <div className={cn(card, "flex-1 p-4 md:px-[26px] md:py-6")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Bone className="h-[18px] w-40" /><Bone className="h-8 w-44 rounded-full!" />
      </div>
      <Bone className="mt-5 h-9 w-full rounded-xl! md:mt-6 md:h-11 md:rounded-[14px]!" />
      <div className="mt-2 flex justify-between pb-3"><Bone className="h-2.5 w-12" /><Bone className="h-2.5 w-20" /></div>
    </div>
  );
}

function AttentionSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-3xl bg-[var(--color-violet-soft)] p-5 md:p-6 dark:bg-[var(--color-violet-deep)]/25">
      <div className="flex h-4 items-center gap-2"><Bone className="size-2 rounded-full!" /><Bone className="h-3 w-40" /></div>
      <div>
        <div className="flex h-[50px] flex-col justify-center gap-2 md:h-[60px]"><Bone className="h-5 w-full" /><Bone className="h-5 w-3/4" /></div>
        <div className="mt-1.5 flex h-[42px] flex-col justify-center gap-2 md:h-[45.5px]"><Bone className="h-3 w-full" /><Bone className="h-3 w-4/5" /></div>
      </div>
      <div className="hidden flex-col gap-2.5 md:flex">
        {[0, 1].map((row) => <div key={row} className="flex h-[19.5px] items-center gap-2.5"><Bone className="size-[18px] shrink-0 rounded-full!" /><Bone className="h-3 w-4/5" /></div>)}
      </div>
      <Bone className="h-11 w-full rounded-full!" />
    </div>
  );
}

function TopClientsSkeleton() {
  return (
    <div className={cn(card, "flex flex-1 flex-col gap-4 p-5 md:p-6")}>
      <div className="flex h-7 items-center"><Bone className="h-[18px] w-28" /></div>
      {[90, 75, 60, 45].map((width) => (
        <div key={width} className="space-y-2">
          <div className="flex items-center gap-2.5"><Bone className="size-8 shrink-0 rounded-full!" /><Bone className="h-3 w-2/5" /><Bone className="ms-auto h-3 w-16" /></div>
          <div className="ps-[42px]"><div style={{ width: `${width}%` }}><Bone className="h-1.5 w-full rounded-full!" /></div></div>
        </div>
      ))}
      <Bone className="mt-auto h-14 w-full rounded-2xl!" />
    </div>
  );
}

function StatementsSkeleton() {
  return (
    <div className={cn(card, "flex flex-col gap-4 p-4 md:px-[26px] md:py-6")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Bone className="h-[18px] w-28" />
        <div className="flex gap-2">{[56, 104, 80].map((width) => <div key={width} style={{ width }}><Bone className="h-9 w-full rounded-full!" /></div>)}</div>
      </div>
      {[0, 1].map((row) => (
        <div key={row} className="flex flex-wrap items-center gap-4 rounded-[20px] border border-[var(--color-border-subtle)] p-4 md:px-5 md:py-[18px]">
          <Bone className="size-11 shrink-0 rounded-[14px]!" />
          <div className="min-w-0 flex-[1_1_160px] space-y-2"><Bone className="h-3.5 w-4/5" /><Bone className="h-3 w-3/5" /></div>
          <div className="min-w-0 flex-[1.4_1_180px] space-y-2"><Bone className="h-2 w-full" /><Bone className="h-2 w-4/5" /></div>
          <Bone className="h-8 w-24 rounded-full!" />
          <Bone className="h-10 w-full rounded-full! md:w-20" />
          <Bone className="h-2 w-full" />
        </div>
      ))}
    </div>
  );
}

function ActivitySkeleton() {
  return (
    <div className={cn(card, "flex flex-col gap-4 p-5 md:p-6")}>
      <div className="flex h-7 items-center"><Bone className="h-[18px] w-32" /></div>
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex gap-3.5">
          <div className="flex flex-col items-center"><Bone className="mt-1 size-3 shrink-0 rounded-full!" />{row < 2 ? <Bone className="mt-1.5 w-0.5 flex-1" /> : null}</div>
          <div className="min-w-0 flex-1 space-y-2 pb-[18px]"><Bone className="h-3.5 w-4/5" /><Bone className="h-3 w-full" /></div>
        </div>
      ))}
    </div>
  );
}
