"use client";

import type { CSSProperties } from "react";
import { AppHeaderSlot } from "@/components/app-header-slot";
import type { CompanyUsageTabId } from "@/components/company-usage/company-usage-view";
import { cn } from "@/lib/utils";
import { KpiSkeleton } from "@/components/ui/kpi/kpi-skeleton";

function Bone({
  className,
  style,
  tone = "default",
}: {
  className?: string;
  style?: CSSProperties;
  tone?: "default" | "ink" | "light";
}) {
  return (
    <div
      style={style}
      className={cn(
        "erp-ld-bone",
        tone === "ink" && "erp-ld-bone-ink",
        tone === "light" && "erp-ld-bone-light",
        className,
      )}
    />
  );
}

function SwitcherSkeleton({ active }: { active: CompanyUsageTabId }) {
  return (
    <div className="grid w-full grid-cols-2 gap-1 rounded-2xl bg-card p-1 md:inline-flex md:w-fit">
      {(["storage", "activity"] as const).map((tab) => {
        const isActive = active === tab;
        const tone = isActive ? "ink" : "default";
        return (
          <div
            key={tab}
            className={cn(
              "flex h-11 min-w-0 items-center justify-center gap-2 rounded-xl px-3 md:h-9 md:w-[116px] md:flex-none md:px-5",
              isActive && "bg-[var(--color-violet-soft)]",
            )}
          >
            <Bone tone={tone} className="size-4 shrink-0 rounded-sm!" />
            <Bone tone={tone} className="h-3.5 w-14 max-w-full" />
          </div>
        );
      })}
    </div>
  );
}

function StorageTabSkeleton() {
  return (
    <>
      {/* Storage summary */}
      <section className="flex flex-col gap-5 rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="hidden size-11 items-center justify-center rounded-2xl bg-[var(--color-violet-soft)] md:inline-flex">
              <Bone tone="ink" className="size-5 rounded-md!" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <Bone className="h-5 w-20" />
                <Bone className="h-6 w-20 rounded-full!" />
              </div>
              <Bone className="hidden h-3.5 w-44 md:block" />
            </div>
          </div>
          <Bone className="h-3.5 w-44" />
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <Bone className="h-10 w-32 md:h-11 md:w-36" />
            <Bone className="h-4 w-24 md:w-28" />
          </div>
        </div>

        <div className="flex flex-col gap-3.5">
          <Bone className="h-3 w-full rounded-full!" />
          <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:gap-3.5">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl bg-[var(--color-field)] px-2.5 py-3 md:flex-[1_1_220px] md:flex-row md:items-start md:gap-3 md:px-4 md:py-3.5"
              >
                <Bone className="mt-1.5 hidden size-2.5 shrink-0 rounded-[3px]! md:block" />
                <div className="flex flex-col items-center gap-1.5 md:items-start">
                  <Bone className="h-3 w-16 md:w-24" />
                  <Bone className="h-4 w-16 md:w-20" />
                  <Bone className="h-3 w-14 md:w-16" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl bg-[var(--color-violet-soft)]/40 p-3.5 md:px-4">
          <Bone tone="ink" className="mt-0.5 size-[18px] shrink-0 rounded-full!" />
          <Bone tone="ink" className="h-4 w-[480px] max-w-full" />
        </div>
      </section>

      {/* Breakdown + largest tables in two columns */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
        <section className="flex min-w-0 flex-col gap-[22px] rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:p-6">
          <div className="space-y-1.5">
            <Bone className="h-5 w-44" />
            <Bone className="h-3.5 w-72 max-w-full" />
          </div>

          <div className="flex flex-col gap-4">
            {[136, 128, 168, 112, 120].map((w, i) => (
              <div key={i} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <Bone className="h-3.5" style={{ width: w }} />
                  <div className="flex items-baseline gap-2">
                    <Bone className="h-3.5 w-14" />
                    <Bone className="h-3 w-8" />
                  </div>
                </div>
                <Bone className="h-2 w-full rounded-full!" />
              </div>
            ))}
          </div>
        </section>

        <section className="flex min-w-0 flex-col gap-4 rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="space-y-1.5">
              <Bone className="h-5 w-48" />
              <Bone className="h-3.5 w-56 max-w-full" />
            </div>
            <Bone className="hidden h-[34px] w-24 rounded-full! md:block" />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="hidden grid-cols-[minmax(0,1.7fr)_72px_76px_minmax(60px,0.85fr)] gap-3 px-1 py-1.5 md:grid">
              <Bone className="h-3 w-12" />
              <Bone className="h-3 w-8 justify-self-end" />
              <Bone className="h-3 w-10 justify-self-end" />
              <Bone className="h-3 w-12" />
            </div>
            {[152, 168, 108, 148, 96].map((w, i) => (
              <div
                key={i}
                className="flex items-baseline justify-between gap-2.5 border-t border-[var(--color-border-subtle)] py-2.5 md:grid md:grid-cols-[minmax(0,1.7fr)_72px_76px_minmax(60px,0.85fr)] md:items-center md:gap-3 md:px-1"
              >
                <Bone className="h-3.5 max-w-full" style={{ width: w }} />
                <Bone className="h-3.5 w-14 shrink-0 md:justify-self-end" />
                <Bone className="hidden h-3.5 w-12 md:block md:justify-self-end" />
                <Bone className="hidden h-1.5 w-full rounded-full! md:block" />
              </div>
            ))}
            <Bone className="mt-2 h-11 w-full rounded-[14px]! md:hidden" />
          </div>
        </section>
      </div>
    </>
  );
}

function ActivityTabSkeleton() {
  const barHeights = [20, 42, 34, 64, 38, 18, 56];

  return (
    <>
      {/* Filters */}
      <section className="flex flex-col gap-3.5 md:flex-row md:flex-wrap md:items-center md:justify-between md:rounded-[var(--radius-card)] md:bg-card md:px-6 md:py-[18px]">
        <div className="space-y-1.5 max-md:hidden">
          <Bone className="h-5 w-36" />
          <Bone className="h-3.5 w-60" />
        </div>

        <div className="flex items-center justify-between gap-3 md:hidden">
          <Bone className="h-5 w-36" />
          <div className="flex size-11 items-center justify-center rounded-[14px] border border-[var(--color-control-border)] bg-card">
            <Bone className="size-4 rounded-sm!" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 md:justify-end">
          <div className="flex gap-1.5 overflow-hidden max-md:w-full md:gap-1 md:rounded-full md:bg-[var(--color-field)] md:p-1">
            {[64, 84, 96, 100].map((w, i) => (
              <div
                key={i}
                className={cn(
                  "flex h-11 shrink-0 items-center justify-center rounded-xl px-4 md:h-9 md:rounded-full",
                  i === 2 ? "bg-[var(--color-ink-solid)]" : "bg-card md:bg-transparent",
                )}
                style={{ width: w }}
              >
                <Bone tone={i === 2 ? "light" : "default"} className="h-3 w-full" />
              </div>
            ))}
          </div>
          <div className="hidden h-10 w-28 items-center justify-center rounded-full border border-[var(--color-control-border)] bg-card px-4 md:flex">
            <Bone className="h-3.5 w-20" />
          </div>
        </div>

        <Bone className="h-3.5 w-52 max-w-full md:hidden" />
      </section>

      {/* 3 KPI cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <KpiSkeleton tone="hero" className="col-span-2 md:col-span-1" />
        <KpiSkeleton tone="info" />
        <KpiSkeleton />
      </div>

      {/* Daily active hours chart */}
      <section className="flex min-w-0 flex-col gap-[18px] rounded-[22px] bg-card px-4 pt-[18px] pb-3.5 md:rounded-[var(--radius-card)] md:px-6 md:pt-[22px] md:pb-[18px]">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="space-y-1.5">
            <Bone className="h-5 w-36" />
            <Bone className="h-3.5 w-52 max-w-full" />
          </div>
          <Bone className="hidden h-3.5 w-16 md:block" />
        </div>

        <div className="flex gap-2 md:gap-3">
          <div className="flex h-40 w-7 shrink-0 flex-col items-end justify-between md:h-56 md:w-[34px]">
            <Bone className="h-3 w-5" />
            <Bone className="h-3 w-5" />
            <Bone className="h-3 w-5" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="relative flex h-40 items-end gap-[3px] border-b border-[var(--color-control-border)] md:h-56 md:gap-1">
              {barHeights.map((pct, i) => (
                <div key={i} className="flex h-full min-w-0 flex-1 items-end justify-center">
                  <Bone
                    className="w-[66%] max-w-14 rounded-t-md! rounded-b-sm! md:w-[72%]"
                    style={{ height: `${pct}%` }}
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-[3px] md:gap-1">
              {barHeights.map((_, i) => (
                <div key={i} className="flex min-w-0 flex-1 justify-center">
                  <Bone className="h-3 w-10 max-w-full" />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t border-[var(--color-border-subtle)] pt-3">
          <Bone className="h-4 w-44" />
        </div>
      </section>

      {/* Per-user activity */}
      <section className="flex flex-col gap-3.5 rounded-[22px] bg-card px-4 pt-[18px] pb-4 md:rounded-[var(--radius-card)] md:px-6 md:pt-[22px] md:pb-[18px]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Bone className="h-5 w-36" />
            <Bone className="hidden h-3.5 w-44 md:block" />
          </div>

          <div className="flex w-full flex-wrap items-center gap-2.5 md:w-auto">
            <div className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-[var(--color-field)] px-3.5 md:h-10 md:w-[300px] md:flex-initial">
              <Bone className="size-4 shrink-0 rounded-full!" />
              <Bone className="h-3.5 w-36 max-w-[80%]" />
            </div>
            <div className="flex items-center gap-[3px] rounded-xl bg-[var(--color-field)] p-[3px] md:h-10 md:gap-1 md:rounded-full md:p-1">
              <div className="flex h-10 w-20 items-center justify-center rounded-[10px] bg-[var(--color-ink-solid)] px-3 md:h-8 md:w-24 md:rounded-full">
                <Bone tone="light" className="h-3 w-14" />
              </div>
              <div className="flex h-10 w-16 items-center justify-center rounded-[10px] px-3 md:h-8 md:w-20 md:rounded-full">
                <Bone className="h-3 w-12" />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col">
          <div className="hidden grid-cols-[minmax(200px,2.2fr)_minmax(150px,1.8fr)_56px_80px_76px_120px] gap-3.5 px-3 py-2 md:grid">
            <Bone className="h-3 w-14" />
            <Bone className="h-3 w-20" />
            <Bone className="h-3 w-10 justify-self-end" />
            <Bone className="h-3 w-14 justify-self-end" />
            <Bone className="h-3 w-14 justify-self-end" />
            <Bone className="h-3 w-16 justify-self-end" />
          </div>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="border-t border-[var(--color-border-subtle)]">
              <div className="flex flex-col gap-2.5 py-3.5 md:hidden">
                <div className="flex items-center gap-3">
                  <Bone className="size-10 shrink-0 rounded-full!" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Bone className="h-4 w-36 max-w-full" />
                    <Bone className="h-3 w-44 max-w-full" />
                  </div>
                  <Bone className="h-4 w-10 shrink-0" />
                </div>
                <Bone className="h-1.5 w-full rounded-full!" />
                <div className="flex justify-between">
                  <Bone className="h-3 w-28" />
                  <Bone className="h-3 w-28" />
                </div>
              </div>
              <div className="hidden grid-cols-[minmax(200px,2.2fr)_minmax(150px,1.8fr)_56px_80px_76px_120px] items-center gap-3.5 p-3 md:grid">
                <div className="flex min-w-0 items-center gap-3">
                  <Bone className="size-9 shrink-0 rounded-full!" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Bone className="h-3.5 w-36 max-w-full" />
                    <Bone className="h-3 w-44 max-w-full" />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Bone className="h-3.5 w-12" />
                  <Bone className="h-1.5 w-full rounded-full!" />
                </div>
                <Bone className="h-3.5 w-6 justify-self-end" />
                <Bone className="h-3.5 w-10 justify-self-end" />
                <Bone className="h-3.5 w-6 justify-self-end" />
                <Bone className="h-3.5 w-20 justify-self-end" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

/** Matches CompanyUsageView's zoom, card geometry, tab switcher, and md/lg breakpoints. */
export function CompanyUsagePageSkeleton({
  tab = "storage",
  label = "Loading usage analytics",
}: {
  tab?: CompanyUsageTabId;
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-company-usage-page-skeleton=""
      className="erp-main-safe-bottom"
    >
      <span className="sr-only">{label}</span>
      <AppHeaderSlot>
        <SwitcherSkeleton active={tab} />
      </AppHeaderSlot>
      <div aria-hidden className="flex min-w-0 flex-col gap-5 md:[zoom:0.95]">
        <div className="md:hidden">
          <SwitcherSkeleton active={tab} />
        </div>
        {tab === "activity" ? <ActivityTabSkeleton /> : <StorageTabSkeleton />}
      </div>
    </div>
  );
}
