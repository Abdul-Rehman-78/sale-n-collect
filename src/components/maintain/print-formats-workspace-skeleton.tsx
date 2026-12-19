"use client";

import { cn } from "@/lib/utils";

function Bone({ className }: { className?: string }) {
  return <div className={cn("erp-ld-bone", className)} />;
}

const RAIL_SECTIONS = [
  ["w-28", "w-20"],
  ["w-24", "w-16"],
  ["w-24", "w-16"],
  ["w-20", "w-24"],
  ["w-16", "w-28"],
  ["w-24", "w-16"],
] as const;

function TabsSkeleton() {
  return (
    <div className="inline-flex max-w-full items-center gap-1 overflow-hidden rounded-2xl bg-black/[0.04] p-1 dark:bg-white/5">
      <div className="flex min-h-10 items-center rounded-xl bg-[var(--color-violet-soft)] px-3">
        <Bone className="h-3.5 w-32" />
      </div>
      <div className="flex min-h-10 items-center rounded-xl px-3">
        <Bone className="h-3.5 w-40" />
      </div>
      <div className="flex min-h-10 items-center rounded-xl px-3">
        <Bone className="h-3.5 w-24" />
      </div>
    </div>
  );
}

/** Status, Discard and Save sit in the main header on desktop; inside the card below md. */
function ActionsSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("ml-auto flex items-center gap-2", className)}>
      <Bone className="h-3.5 w-28" />
      <Bone className="h-10 w-24 rounded-full!" />
      <Bone className="h-10 w-32 rounded-full!" />
    </div>
  );
}

function RailSkeleton() {
  return (
    <div className="flex min-h-0 flex-col overflow-hidden border-b lg:border-b-0 lg:border-r">
      <div className="flex flex-col gap-2 border-b p-4">
        <Bone className="h-3 w-20" />
        <div className="flex gap-2">
          <Bone className="h-10 flex-1 rounded-full!" />
          <Bone className="h-10 w-20 rounded-full!" />
        </div>
      </div>
      {RAIL_SECTIONS.map(([title, summary], index) => (
        <div key={index} className="flex items-center justify-between gap-3 border-b px-4 py-3.5 last:border-b-0">
          <div className="flex flex-col gap-2">
            <Bone className={cn("h-3.5", title)} />
            <Bone className={cn("h-2.5", summary)} />
          </div>
          <Bone className="size-4 rounded-sm!" />
        </div>
      ))}
    </div>
  );
}

function PartyTableSkeleton() {
  return (
    <div className="overflow-hidden rounded-sm border border-border/60">
      <div className="border-b border-border/60 bg-muted/30 px-2.5 py-1.5">
        <Bone className="h-3 w-36" />
      </div>
      {[0, 1, 2, 3].map((row) => (
        <div
          key={row}
          className="grid grid-cols-[96px_1fr] items-center gap-2 border-b border-border/60 px-2.5 py-1.5 last:border-b-0"
        >
          <Bone className="h-2.5 w-16" />
          <Bone className={cn("h-2.5", row === 3 ? "w-4/5" : "w-3/5")} />
        </div>
      ))}
    </div>
  );
}

function InvoiceSheetSkeleton() {
  return (
    <section className="hidden min-h-0 min-w-0 flex-col bg-[#E9E7E1] dark:bg-muted/40 lg:flex">
      <div className="flex flex-wrap items-center gap-2 border-b bg-card/60 px-3 py-2">
        <Bone className="h-3 w-24" />
        {[0, 1, 2, 3].map((chip) => (
          <Bone key={chip} className="hidden h-7 w-16 rounded-full! xl:block" />
        ))}
        <Bone className="ml-auto h-8 w-44 rounded-lg!" />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden p-4">
        <div className="mx-auto flex w-full max-w-[794px] flex-col gap-5 rounded-sm border border-border/50 bg-card p-5 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <Bone className="size-12 shrink-0 rounded-lg!" />
              <div className="flex flex-col gap-2">
                <Bone className="h-5 w-28" />
                <Bone className="h-3 w-24" />
              </div>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <div className="flex items-center gap-2">
                <Bone className="size-14 rounded-md!" />
                <Bone className="size-14 rounded-md!" />
              </div>
              <Bone className="h-2.5 w-28" />
            </div>
          </div>

          <Bone className="mx-auto h-4 w-36" />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <PartyTableSkeleton />
            <PartyTableSkeleton />
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-sm border border-border/60 px-2.5 py-2 sm:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="flex items-center gap-2">
                <Bone className="h-2.5 w-12" />
                <Bone className="h-2.5 w-14" />
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-sm border border-border/60">
            <div className="grid grid-cols-[1.2fr_2fr_1fr_0.7fr_0.7fr_1fr_0.7fr_1fr] gap-2 border-b border-border/60 bg-muted/30 px-2.5 py-2">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((col) => (
                <Bone key={col} className="h-2.5 w-full" />
              ))}
            </div>
            {[0, 1].map((row) => (
              <div
                key={row}
                className="grid grid-cols-[1.2fr_2fr_1fr_0.7fr_0.7fr_1fr_0.7fr_1fr] gap-2 border-b border-border/60 px-2.5 py-2.5 last:border-b-0"
              >
                {[0, 1, 2, 3, 4, 5, 6, 7].map((col) => (
                  <Bone key={col} className={cn("h-3", col === 1 ? "w-5/6" : "w-3/4")} />
                ))}
              </div>
            ))}
          </div>

          <div className="ml-auto w-full max-w-[340px] overflow-hidden rounded-sm border border-border/60">
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-4 border-b border-border/60 px-2.5 py-1.5 last:border-b-0"
              >
                <Bone className={cn("h-2.5", row === 3 ? "w-36" : "w-24")} />
                <Bone className={cn("h-2.5", row === 3 ? "w-20" : "w-14")} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Matches the settings rail + live preview editor (PrintEditorShell) and its single card. */
export function PrintFormatsWorkspaceSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-print-formats-workspace-skeleton=""
      className="erp-main-safe-bottom"
    >
      <span className="sr-only">{label}</span>
      <div
        aria-hidden
        className="flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card lg:-mt-4 lg:h-[calc(100dvh-var(--erp-header-h)-1.28rem)]"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b px-3 py-2.5 sm:px-4">
          <TabsSkeleton />
          <ActionsSkeleton className="md:hidden" />
        </div>
        <div className="border-b p-2 lg:hidden">
          <Bone className="h-12 w-full rounded-xl!" />
        </div>
        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] lg:min-h-[420px] lg:flex-1 lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
          <RailSkeleton />
          <InvoiceSheetSkeleton />
        </div>
      </div>
    </div>
  );
}
