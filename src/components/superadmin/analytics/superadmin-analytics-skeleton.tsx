"use client";

import type { CSSProperties, ReactNode } from "react";
import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import { cn } from "@/lib/utils";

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

function SwitcherSkeleton({ active }: { active: "storage" | "activity" }) {
  return (
    <div className="flex w-full gap-1 rounded-2xl bg-card p-1 md:inline-flex md:w-fit md:rounded-full">
      <div
        className={cn(
          "flex h-11 flex-1 items-center justify-center rounded-xl px-[18px] md:h-10 md:w-[164px] md:flex-none md:rounded-full",
          active === "storage" && "bg-[var(--color-ink-solid)]",
        )}
      >
        <Bone tone={active === "storage" ? "light" : "default"} className="h-3.5 w-28 max-w-full" />
      </div>
      <div
        className={cn(
          "flex h-11 flex-1 items-center justify-center rounded-xl px-[18px] md:h-10 md:w-[132px] md:flex-none md:rounded-full",
          active === "activity" && "bg-[var(--color-ink-solid)]",
        )}
      >
        <Bone tone={active === "activity" ? "light" : "default"} className="h-3.5 w-20 max-w-full" />
      </div>
    </div>
  );
}

function StorageHeaderActionsSkeleton() {
  return (
    <div className="flex flex-wrap items-center gap-2.5 max-md:w-full md:flex-nowrap">
      <Bone className="h-3.5 w-28 max-md:w-full max-xl:md:hidden" />
      <div className="flex size-11 items-center justify-center rounded-[14px] border border-[var(--color-control-border)] bg-card md:h-10 md:w-28 md:rounded-full">
        <Bone className="size-4 rounded-sm! md:w-20" />
      </div>
      <div className="order-first flex h-11 flex-1 items-center justify-center rounded-[14px] bg-[var(--color-ink-solid)] px-[18px] md:order-none md:h-10 md:w-36 md:flex-none md:rounded-full">
        <Bone tone="light" className="h-3.5 w-24" />
      </div>
    </div>
  );
}

function StorageOverviewSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-5 md:[zoom:0.95]">
      <SuperadminHeaderActions>
        <div className="hidden items-center gap-3 md:flex">
          <StorageHeaderActionsSkeleton />
          <SwitcherSkeleton active="storage" />
        </div>
      </SuperadminHeaderActions>
      <div className="flex flex-wrap items-center justify-between gap-3 md:hidden">
        <SwitcherSkeleton active="storage" />
        <StorageHeaderActionsSkeleton />
      </div>

      {/* Overview row: Lime storage card + Capacity health + Needs attention */}
      <div className="flex flex-wrap items-stretch gap-4">
        <section className="flex min-w-0 flex-[5_1_340px] flex-col gap-[18px] rounded-[var(--radius-card)] bg-[var(--color-lime)] p-5 md:p-6">
          <div className="flex items-center justify-between gap-3">
            <Bone tone="ink" className="h-4 w-28" />
            <div className="hidden size-9 items-center justify-center rounded-full bg-white/60 md:inline-flex">
              <Bone tone="ink" className="size-4 rounded-sm!" />
            </div>
            <Bone tone="ink" className="h-3.5 w-20 md:hidden" />
          </div>
          <div>
            <Bone tone="ink" className="h-11 w-40" />
            <Bone tone="ink" className="mt-2 hidden h-3.5 w-48 md:block" />
          </div>
          <div className="flex flex-col gap-3">
            <Bone tone="ink" className="h-3.5 w-full rounded-full! max-md:h-3" />
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <Bone tone="ink" className="h-3.5 w-32" />
              <Bone tone="ink" className="h-3.5 w-28" />
            </div>
          </div>
          <div className="mt-auto flex flex-col gap-1.5 rounded-[14px] bg-white/55 px-3 py-2.5">
            <Bone tone="ink" className="h-3 w-full" />
            <Bone tone="ink" className="h-3 w-3/4" />
          </div>
        </section>

        <section className="hidden min-w-0 flex-[4_1_280px] flex-col gap-[18px] rounded-[var(--radius-card)] bg-card p-6 md:flex">
          <div className="flex items-baseline justify-between gap-3">
            <Bone className="h-4 w-28" />
            <Bone className="h-3.5 w-20" />
          </div>
          <Bone className="h-3.5 w-full rounded-full!" />
          <div className="flex flex-col gap-0.5">
            {[84, 72, 96, 68, 64].map((w, i) => (
              <div key={i} className="flex min-h-10 items-center gap-2.5 px-2.5 py-1">
                <Bone className="size-2.5 shrink-0 rounded-[3px]!" />
                <Bone className="h-3.5" style={{ width: w }} />
                <Bone className="ml-auto h-3.5 w-5" />
              </div>
            ))}
          </div>
        </section>

        <section className="hidden min-w-0 flex-[3_1_250px] flex-col gap-3.5 rounded-[var(--radius-card)] bg-[var(--color-ink-solid)] p-6 md:flex">
          <div className="flex items-center justify-between gap-3">
            <Bone tone="light" className="h-4 w-28" />
            <div className="inline-flex size-9 items-center justify-center rounded-full bg-white/12">
              <Bone tone="light" className="size-4 rounded-sm!" />
            </div>
          </div>
          <div className="flex items-baseline gap-2.5">
            <Bone tone="light" className="h-11 w-10" />
            <Bone tone="light" className="h-3.5 w-36" />
          </div>
          <Bone tone="light" className="mt-1 h-3.5 w-48 max-w-full" />
        </section>

        {/* Mobile: three compact stats */}
        <div className="flex w-full gap-2.5 md:hidden">
          <div className="flex flex-1 flex-col items-center gap-1.5 rounded-[20px] bg-[var(--color-ink-solid)] px-2 py-3.5">
            <Bone tone="light" className="h-7 w-8" />
            <Bone tone="light" className="h-3 w-20" />
          </div>
          <div className="flex flex-1 flex-col items-center gap-1.5 rounded-[20px] bg-card px-2 py-3.5">
            <Bone className="h-7 w-8" />
            <Bone className="h-3 w-14" />
          </div>
          <div className="flex flex-1 flex-col items-center gap-1.5 rounded-[20px] bg-[var(--color-violet-soft)] px-2 py-3.5">
            <Bone tone="ink" className="h-7 w-8" />
            <Bone tone="ink" className="h-3 w-14" />
          </div>
        </div>
      </div>

      {/* Companies list */}
      <section className="flex min-w-0 flex-col gap-3.5 rounded-[var(--radius-card)] bg-card p-3 sm:p-5 max-md:bg-transparent max-md:p-0">
        <div className="flex flex-col gap-3.5 md:flex-row md:items-center md:gap-3">
          <div className="flex h-11 items-center gap-3 rounded-[14px] bg-card px-3.5 md:h-10 md:w-64 md:rounded-full md:bg-[var(--color-field)]">
            <Bone className="size-4 shrink-0 rounded-full!" />
            <Bone className="h-3.5 w-40 max-w-[80%]" />
          </div>
          <div className="flex min-w-0 items-center justify-between gap-3 md:flex-1">
            <div className="flex min-w-0 gap-2 overflow-hidden">
              {[68, 128, 88, 84].map((w, i) => (
                <div
                  key={i}
                  className={cn(
                    "flex h-10 shrink-0 items-center rounded-xl px-3.5 md:h-9 md:rounded-full",
                    i === 0 ? "bg-[var(--color-ink-solid)]" : "bg-card md:bg-[var(--color-field)]",
                  )}
                  style={{ width: w }}
                >
                  <Bone tone={i === 0 ? "light" : "default"} className="h-3 w-full" />
                </div>
              ))}
            </div>
            <div className="hidden h-10 w-44 shrink-0 items-center rounded-full border border-[var(--color-control-border)] bg-card px-4 md:flex">
              <Bone className="h-3.5 w-28" />
            </div>
          </div>
        </div>

        <div className="flex flex-col max-md:gap-2.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex w-full flex-wrap items-center gap-x-5 gap-y-3 p-4 max-md:rounded-[20px] max-md:bg-card md:border-t md:border-[var(--color-border-subtle)] md:px-3.5"
            >
              <div className="flex min-w-0 flex-[1_1_170px] flex-col gap-1.5 max-md:order-1 max-md:flex-[1_1_60%]">
                <Bone className={cn("h-4", i % 2 === 0 ? "w-48 max-w-full" : "w-36 max-w-full")} />
                <Bone className="hidden h-3 w-32 md:block" />
                <Bone className="h-3 w-28" />
              </div>
              <div className="flex min-w-0 flex-[2_1_240px] flex-col gap-2 max-md:order-3 max-md:flex-[1_1_100%]">
                <div className="flex items-baseline justify-between gap-2.5">
                  <Bone className="h-4 w-28" />
                </div>
                <Bone className="h-2 w-full rounded-full!" />
                <div className="flex items-center justify-between gap-2">
                  <Bone className="h-3 w-36" />
                  <Bone className="h-3 w-14" />
                </div>
              </div>
              <div className="flex items-center gap-2 max-md:order-2">
                <Bone className="h-7 w-16 rounded-full!" />
                <Bone className="size-4 rounded-sm!" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function ActivitySectionSkeleton({
  locked = false,
  switcher,
}: {
  locked?: boolean;
  switcher?: ReactNode;
}) {
  const kpiTones: Array<{ wrap: string; tone: "default" | "ink" | "light" }> = [
    { wrap: "col-span-3 gap-2.5 p-5 bg-[var(--color-lime)]", tone: "ink" },
    { wrap: "items-center gap-1.5 px-1.5 py-3.5 bg-card", tone: "default" },
    { wrap: "items-center gap-1.5 px-1.5 py-3.5 bg-[var(--color-violet-soft)]", tone: "ink" },
    { wrap: "items-center gap-1.5 px-1.5 py-3.5 bg-[var(--color-ink-solid)]", tone: "light" },
  ];

  return (
    <div className={cn("flex min-w-0 flex-col gap-5", !locked && "md:[zoom:0.95]")}>
      {switcher ? (
        <>
          <SuperadminHeaderActions>
            <div className="hidden items-center gap-3 md:flex">
              <Bone className="hidden h-3.5 w-60 xl:block" />
              {switcher}
            </div>
          </SuperadminHeaderActions>
          <div className="md:hidden">{switcher}</div>
        </>
      ) : null}

      {/* Filters */}
      <section
        className={cn(
          "flex flex-col gap-3.5 md:rounded-[var(--radius-card)] md:bg-card md:px-5 md:py-4",
          locked && "md:flex-row md:flex-wrap md:items-center md:justify-between md:px-6 md:py-[18px]",
        )}
      >
        {locked ? (
          <div className="space-y-1.5 max-md:hidden">
            <Bone className="h-5 w-36" />
            <Bone className="h-3.5 w-56" />
          </div>
        ) : null}
        {locked ? <Bone className="h-5 w-36 md:hidden" /> : null}
        <div className={cn("flex flex-wrap items-center justify-between gap-3", locked && "md:justify-end")}>
          <div className="flex w-full gap-1 overflow-hidden rounded-2xl bg-card p-1 md:w-fit md:rounded-full md:bg-[var(--color-field)]">
            {[60, 76, 88, 92, 64].map((w, i) => (
              <div
                key={i}
                className={cn(
                  "flex h-10 shrink-0 items-center justify-center rounded-xl px-3 md:h-9 md:rounded-full",
                  i === 2 && "bg-[var(--color-ink-solid)]",
                )}
                style={{ width: w }}
              >
                <Bone tone={i === 2 ? "light" : "default"} className="h-3 w-full" />
              </div>
            ))}
          </div>
          <div className="flex min-w-0 max-w-full items-center gap-2.5 max-md:w-full">
            {!locked ? (
              <div className="flex h-11 min-w-0 flex-1 items-center rounded-[14px] border border-[var(--color-control-border)] bg-card px-4 md:h-10 md:w-56 md:flex-none md:rounded-full">
                <Bone className="h-3.5 w-28" />
              </div>
            ) : null}
            <div className="flex size-11 items-center justify-center rounded-[14px] border border-[var(--color-control-border)] bg-card md:h-10 md:w-28 md:rounded-full">
              <Bone className="size-4 rounded-sm! md:w-20" />
            </div>
          </div>
        </div>
        {!locked ? <Bone className="h-3.5 w-64 max-w-full" /> : <Bone className="h-3 w-48 md:hidden" />}
      </section>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-3 gap-2.5 md:flex md:flex-wrap md:gap-4">
        {kpiTones.map((k, i) => (
          <section
            key={i}
            className={cn(
              "flex min-w-0 flex-col rounded-[22px] md:flex-[1_1_230px] md:items-stretch md:gap-3 md:rounded-[var(--radius-card)] md:px-[22px] md:py-5",
              k.wrap,
            )}
          >
            <div className={cn("flex items-center justify-between gap-2.5", i > 0 && "order-2 md:order-none")}>
              <Bone tone={k.tone} className="h-3.5 w-20 md:w-28" />
              {!locked ? (
                <div className="hidden size-[34px] items-center justify-center rounded-full bg-black/10 md:inline-flex">
                  <Bone tone={k.tone} className="size-4 rounded-sm!" />
                </div>
              ) : null}
            </div>
            <Bone
              tone={k.tone}
              className={cn(
                i === 0 ? "h-10 w-24" : "order-1 h-7 w-12 md:order-none md:h-9 md:w-16",
              )}
            />
            <div className={cn("items-center gap-2", i === 0 ? "flex" : "hidden md:flex")}>
              <Bone tone={k.tone} className="h-5 w-12 rounded-full!" />
              <Bone tone={k.tone} className="h-3 w-28" />
            </div>
          </section>
        ))}
      </div>

      {/* Chart + Highlights */}
      <div className="flex flex-wrap items-stretch gap-4">
        <section className="flex min-w-0 flex-[2_1_520px] flex-col gap-[18px] rounded-[22px] bg-card px-4 pt-[18px] pb-3.5 md:rounded-[var(--radius-card)] md:px-6 md:pt-[22px] md:pb-[18px]">
          <div className="flex items-start justify-between gap-2.5">
            <div className="space-y-2">
              <Bone className="h-4 w-36" />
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
              <div className="flex h-40 items-end gap-2 border-b border-[var(--color-control-border)] px-2 pb-1 md:h-56">
                {[38, 62, 48, 82, 55, 24, 68].map((pct, i) => (
                  <div key={i} className="flex flex-1 justify-center">
                    <Bone className="w-[66%] max-w-14 rounded-t-md! rounded-b-sm! md:w-[72%]" style={{ height: `${pct}%` }} />
                  </div>
                ))}
              </div>
              <div className="flex gap-2 px-2">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div key={i} className="flex flex-1 justify-center">
                    <Bone className="h-3 w-8" />
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="border-t border-[var(--color-border-subtle)] pt-3">
            <Bone className="h-3.5 w-44" />
          </div>
        </section>

        {!locked ? (
          <section className="flex min-w-0 flex-[1_1_280px] flex-col gap-4 rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:px-6 md:py-[22px]">
            <div className="space-y-1.5">
              <Bone className="h-4 w-24" />
              <Bone className="h-3 w-28" />
            </div>
            <div className="grid grid-cols-2 gap-2.5 md:flex md:flex-col md:gap-0">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="flex flex-col gap-1.5 rounded-2xl bg-[var(--color-field)] p-3 md:rounded-none md:border-t md:border-[var(--color-border-subtle)] md:bg-transparent md:px-0 md:py-[13px]"
                >
                  <Bone className="h-3 w-24" />
                  <Bone className="h-4 w-28" />
                  <Bone className="h-3 w-20" />
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {/* People / Companies table */}
      <section className="flex flex-col gap-3.5 rounded-[22px] bg-card px-4 pt-[18px] pb-4 md:rounded-[var(--radius-card)] md:px-6 md:pt-[22px] md:pb-[18px]">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Bone className="h-4 w-28" />
            <Bone className="hidden h-3 w-40 md:block" />
          </div>
          <Bone className="h-9 w-40 rounded-full!" />
        </div>
        <div className="flex flex-col">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-3 border-t border-[var(--color-border-subtle)] py-3"
            >
              <Bone className="size-9 shrink-0 rounded-full!" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Bone className="h-3.5 w-36 max-w-full" />
                <Bone className="h-3 w-24" />
              </div>
              <Bone className="hidden h-1.5 w-32 rounded-full! md:block" />
              <Bone className="h-4 w-16 shrink-0" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Matches `SuperadminAnalyticsWorkspace` layout, zoom, cards, and breakpoints. */
export function SuperadminAnalyticsSkeleton({
  tab = "storage",
  label = "Loading platform analytics",
}: {
  tab?: "storage" | "activity";
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-superadmin-analytics-skeleton=""
      className="flex flex-col gap-5 sm:gap-6"
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden>
        {tab === "activity" ? (
          <ActivitySectionSkeleton switcher={<SwitcherSkeleton active="activity" />} />
        ) : (
          <StorageOverviewSkeleton />
        )}
      </div>
    </div>
  );
}
