"use client";

import type { CSSProperties } from "react";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { cn } from "@/lib/utils";
import { KpiSkeleton } from "@/components/ui/kpi/kpi-skeleton";

function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div className={cn("erp-ld-bone", className)} style={style} />;
}

function HeaderActionSkeleton() {
  return (
    <div aria-hidden>
      <Bone className="h-11 w-[162px] rounded-full!" />
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))]">
      <KpiSkeleton tone="hero" />
      <KpiSkeleton />
      <KpiSkeleton />
      <KpiSkeleton tone="info" />
    </div>
  );
}

const TAB_WIDTHS = ["w-6", "w-11", "w-[88px]", "w-12", "w-8"] as const;

function ToolbarSkeleton() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex max-w-full gap-1 overflow-x-auto rounded-full bg-card p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TAB_WIDTHS.map((width, index) => (
          <div
            key={width}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4",
              index === 0 && "bg-foreground",
            )}
          >
            <Bone className={cn("h-3.5", width, index === 0 && "erp-ld-bone-light bg-background/30!")} />
            <Bone className={cn("h-5 w-6 rounded-full!", index === 0 && "erp-ld-bone-light bg-background/30!")} />
          </div>
        ))}
      </div>
      <div className="flex h-[52px] min-w-[12.5rem] flex-1 basis-60 items-center gap-3 rounded-full bg-card pl-[18px] pr-5">
        <Bone className="size-[18px] shrink-0 rounded-full!" />
        <Bone className="h-3.5 w-48 max-w-[75%]" />
      </div>
    </div>
  );
}

const ROW_SPECS = [
  { name: "w-32", meta: "w-44", left: "w-20", bar: "28%", amount: "w-28" },
  { name: "w-40", meta: "w-40", left: "w-24", bar: "64%", amount: "w-24" },
  { name: "w-36", meta: "w-48", left: "w-20", bar: "42%", amount: "w-32" },
  { name: "w-28", meta: "w-40", left: "w-24", bar: "82%", amount: "w-24" },
  { name: "w-44", meta: "w-44", left: "w-20", bar: "100%", amount: "w-28" },
] as const;

function QuotationListSkeleton() {
  return (
    <div className="min-w-0 space-y-2.5">
      {ROW_SPECS.map((spec, row) => (
        <div
          key={row}
          className={cn(
            "flex w-full flex-wrap items-center gap-x-5 gap-y-3.5 rounded-[22px] border-2 bg-card px-5 py-4",
            row === 0 ? "border-violet-400 bg-violet-50 dark:bg-violet-500/10" : "border-transparent",
            row >= 3 && "hidden md:flex",
          )}
        >
          <div className="flex min-w-[13rem] flex-1 items-center gap-3.5">
            <Bone className="size-[46px] shrink-0 rounded-full!" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex h-6 items-center">
                <Bone className={cn("h-4 max-w-full", spec.name)} />
              </div>
              <div className="flex h-[19.5px] items-center">
                <Bone className={cn("h-3 max-w-full", spec.meta)} />
              </div>
            </div>
          </div>

          <div className="flex min-w-[9.5rem] flex-1 basis-44 flex-col gap-[7px]">
            <div className="flex h-[19.5px] items-center">
              <Bone className={cn("h-3", spec.left)} />
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <Bone className="h-full rounded-full!" style={{ width: spec.bar }} />
            </div>
            <div className="flex h-4 items-center">
              <Bone className="h-3 w-32 max-w-full" />
            </div>
          </div>

          <div className="ml-auto flex items-center gap-4">
            <div className="flex h-7 items-center">
              <Bone className={cn("h-5", spec.amount)} />
            </div>
            <Bone className="h-6 w-[62px] rounded-full!" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PreviewSkeleton() {
  return (
    <aside className="xl:sticky xl:top-4">
      <div className="space-y-4 rounded-[var(--radius-card)] bg-card p-5">
        <div className="flex items-center justify-between">
          <Bone className="h-3 w-16" />
          <Bone className="h-6 w-[62px] rounded-full!" />
        </div>

        <div className="space-y-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-field)] p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bone className="size-[26px] shrink-0 rounded-lg!" />
              <Bone className="h-3.5 w-16" />
            </div>
            <Bone className="h-3 w-20" />
          </div>

          <div>
            <div className="flex h-[33px] items-center">
              <Bone className="h-6 w-28" />
            </div>
            <div className="mt-0.5 flex h-[19.5px] items-center">
              <Bone className="h-3 w-40 max-w-full" />
            </div>
          </div>

          <div className="flex gap-5">
            <div>
              <div className="flex h-[16.5px] items-center">
                <Bone className="h-2.5 w-11" />
              </div>
              <div className="mt-0.5 flex h-[19.5px] items-center">
                <Bone className="h-3.5 w-20" />
              </div>
            </div>
            <div>
              <div className="flex h-[16.5px] items-center">
                <Bone className="h-2.5 w-16" />
              </div>
              <div className="mt-0.5 flex h-[19.5px] items-center">
                <Bone className="h-3.5 w-20" />
              </div>
            </div>
          </div>

          <div className="space-y-[7px]">
            <Bone className="h-2 w-full rounded-full!" />
            <Bone className="h-2 w-[82%] rounded-full!" />
            <Bone className="h-2 w-[64%] rounded-full!" />
          </div>

          <div className="border-t border-[var(--color-border-subtle)] pt-3">
            <div className="flex h-7 items-center justify-between gap-3">
              <Bone className="h-3 w-11" />
              <Bone className="h-5 w-28" />
            </div>
            <div className="mt-1 flex h-4 items-center">
              <Bone className="h-3 w-36 max-w-full" />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Bone className="h-12 flex-1 basis-32 rounded-full!" />
          <Bone className="h-12 flex-1 basis-32 rounded-full!" />
        </div>

        <div className="flex items-center justify-between">
          <div className="flex min-h-11 items-center px-1">
            <Bone className="h-3.5 w-20" />
          </div>
          <div className="flex min-h-11 items-center px-1">
            <Bone className="h-3.5 w-28" />
          </div>
        </div>
      </div>
    </aside>
  );
}

/** Matches CollectionQuotationWorkspace's zoom, KPI cards, filter pill bar, list rows and preview rail. */
export function CollectionQuotationWorkspaceSkeleton({ label = "Loading quotations" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-collection-quotations-skeleton=""
      dir="ltr"
      lang="en"
      className="erp-english-only-pane erp-main-safe-bottom"
    >
      <span className="sr-only">{label}</span>
      <AppHeaderSlot><HeaderActionSkeleton /></AppHeaderSlot>
      <div aria-hidden className="min-w-0 space-y-6 pb-8 [zoom:0.9]">
        <Bone className="h-12 w-full rounded-full! md:hidden" />
        <SummarySkeleton />
        <ToolbarSkeleton />
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
          <QuotationListSkeleton />
          <PreviewSkeleton />
        </div>
      </div>
    </div>
  );
}
