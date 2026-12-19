"use client";

import { AppHeaderSlot } from "@/components/app-header-slot";
import { cn } from "@/lib/utils";
import { KpiSkeleton } from "@/components/ui/kpi/kpi-skeleton";

function Bone({ className }: { className?: string }) {
  return <div className={cn("erp-ld-bone", className)} />;
}

function HeaderActionsSkeleton() {
  return (
    <div aria-hidden className="flex items-center gap-2">
      <Bone className="h-11 w-[136px] rounded-full!" />
      <Bone className="h-11 w-[142px] rounded-full!" />
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))]">
      <KpiSkeleton tone="hero" />
      <KpiSkeleton />
      <KpiSkeleton visual="progress" />
      <KpiSkeleton tone="warn" />
    </div>
  );
}

const ROUTE_MEMBERS = ["w-32", "w-40"] as const;

const DETAIL_MEMBERS = [
  { name: "w-32", meta: "w-48" },
  { name: "w-40", meta: "w-52" },
] as const;

function DetailPaneSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 md:gap-4">
        <Bone className="size-12 shrink-0 rounded-full! md:size-14" />
        <div className="min-w-0 flex-1 basis-48">
          <div className="flex h-7 items-center md:h-[33px]">
            <Bone className="h-5 w-48 max-w-[85%] md:h-[22px]" />
          </div>
          <div className="flex h-5 items-center">
            <Bone className="h-3.5 w-36 max-w-[65%]" />
          </div>
        </div>
        <div className="flex gap-2">
          <Bone className="h-11 w-[68px] rounded-full!" />
          <Bone className="size-11 rounded-full!" />
        </div>
      </div>

      <div className="space-y-4 rounded-[20px] bg-[var(--color-field)] p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex h-4 items-center">
            <Bone className="h-3 w-28" />
          </div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-5 items-center">
              <Bone className="h-3.5 w-32" />
            </div>
            <Bone className="h-[30px] w-[52px] shrink-0 rounded-full!" />
          </div>
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:items-stretch md:gap-0">
          <div className="flex min-w-48 flex-col gap-1 self-start rounded-[20px] bg-[var(--color-forest)] px-5 py-4 md:self-center">
            <div className="flex h-4 items-center gap-2">
              <Bone className="erp-ld-bone-light size-4 shrink-0 rounded-full!" />
              <Bone className="erp-ld-bone-light h-3 w-24" />
            </div>
            <div className="flex h-7 items-center md:h-[33px]">
              <Bone className="erp-ld-bone-light h-5 w-36 md:h-[22px]" />
            </div>
          </div>

          <div className="hidden w-7 shrink-0 self-center border-t-2 border-[var(--color-forest)]/25 md:block" />
          <div className="my-8 hidden w-5 shrink-0 rounded-r-2xl border-2 border-l-0 border-[var(--color-forest)]/25 md:block" />

          <ul className="min-w-0 flex-1 space-y-2.5">
            {ROUTE_MEMBERS.map((width, index) => (
              <li key={index} className="flex h-16 items-center gap-3 rounded-2xl bg-card px-4">
                <Bone className="size-9 shrink-0 rounded-full!" />
                <div className="min-w-0 flex-1">
                  <Bone className={cn("h-3.5 max-w-full", width)} />
                </div>
                <Bone className="hidden h-6 w-[86px] shrink-0 rounded-full! sm:block" />
              </li>
            ))}
          </ul>
        </div>

        <div className="flex h-[22.75px] items-center">
          <Bone className="h-3.5 w-4/5 max-w-[420px]" />
        </div>
      </div>

      <div>
        <div className="mb-2.5 flex h-4 items-center">
          <Bone className="h-3 w-16" />
        </div>
        <div className="space-y-2">
          {DETAIL_MEMBERS.map((member, index) => (
            <div
              key={index}
              className="flex min-h-11 items-center gap-3 rounded-2xl border border-[var(--color-border-subtle)] px-3 py-2"
            >
              <Bone className="size-9 shrink-0 rounded-full!" />
              <div className="min-w-0 flex-1">
                <div className="flex h-5 items-center">
                  <Bone className={cn("h-3.5 max-w-full", member.name)} />
                </div>
                <div className="flex h-4 items-center">
                  <Bone className={cn("h-3 max-w-full", member.meta)} />
                </div>
              </div>
              <Bone className="h-10 w-[70px] shrink-0 rounded-full!" />
            </div>
          ))}
          <div className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-[var(--color-border-subtle)]">
            <Bone className="size-4 rounded-full!" />
            <Bone className="h-3.5 w-24" />
          </div>
        </div>
      </div>
    </div>
  );
}

const GROUP_ROWS = [
  { name: "w-36", meta: "w-20" },
  { name: "w-28", meta: "w-20" },
  { name: "w-32", meta: "w-16" },
  { name: "w-44", meta: "w-20" },
  { name: "w-32", meta: "w-20" },
  { name: "w-40", meta: "w-20" },
] as const;

function GroupListSkeleton() {
  return (
    <aside className="w-full min-w-0 space-y-3.5 rounded-[var(--radius-card)] bg-card p-3.5 md:p-4 lg:w-[26rem] lg:shrink-0">
      <div className="flex h-11 items-center gap-2.5 rounded-full bg-[var(--color-field)] px-4">
        <Bone className="size-4 shrink-0 rounded-full!" />
        <Bone className="h-3.5 w-36 max-w-[70%]" />
      </div>

      <div className="no-scrollbar -mx-0.5 flex gap-2 overflow-x-auto px-0.5">
        <div className="flex h-9 shrink-0 items-center rounded-full bg-[var(--color-ink-solid)] px-3.5">
          <Bone className="erp-ld-bone-light h-3 w-8" />
        </div>
        <div className="flex h-9 shrink-0 items-center rounded-full bg-[var(--color-field)] px-3.5">
          <Bone className="h-3 w-[74px]" />
        </div>
        <div className="flex h-9 shrink-0 items-center rounded-full bg-[var(--color-field)] px-3.5">
          <Bone className="h-3 w-[92px]" />
        </div>
      </div>

      <ul className="space-y-1.5">
        {GROUP_ROWS.map((spec, index) => {
          const active = index === 0;
          const activeBone = active ? "erp-ld-bone-ink dark:bg-black/12!" : "";
          return (
            <li key={index} className={index >= 4 ? "hidden lg:block" : undefined}>
              <div
                className={cn(
                  "flex min-h-16 w-full items-center gap-3 rounded-[18px] px-3.5 py-3",
                  active && "bg-[var(--color-violet-soft)]",
                )}
              >
                <Bone className={cn("size-10 shrink-0 rounded-full!", activeBone)} />
                <div className="min-w-0 flex-1">
                  <div className="flex h-[22.5px] items-center">
                    <Bone className={cn("h-3.5 max-w-full", spec.name, activeBone)} />
                  </div>
                  <div className="flex h-4 items-center">
                    <Bone className={cn("h-2.5 max-w-full", spec.meta, activeBone)} />
                  </div>
                </div>
                <Bone className={cn("h-6 shrink-0 rounded-full!", active ? "w-[84px]" : "w-[78px]", activeBone)} />
                <Bone className={cn("size-4 shrink-0 rounded-full! lg:hidden", activeBone)} />
              </div>
              {active ? (
                <div className="px-1 pt-4 pb-2 lg:hidden">
                  <DetailPaneSkeleton />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

/** Matches CollectionParentsWorkspace's zoom, KPI tiles, master-detail split, and mobile inline detail. */
export function CollectionParentsWorkspaceSkeleton({ label = "Loading parent groups" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-collection-parents-skeleton=""
      dir="ltr"
      lang="en"
      className="erp-english-only-pane erp-main-safe-bottom"
    >
      <span className="sr-only">{label}</span>
      <AppHeaderSlot><HeaderActionsSkeleton /></AppHeaderSlot>
      <div aria-hidden className="w-full min-w-0 space-y-6 pb-8 [zoom:0.9]">
        <div className="flex gap-2 md:hidden">
          <Bone className="h-12 w-[50px] shrink-0 rounded-full!" />
          <Bone className="h-12 flex-1 rounded-full!" />
        </div>
        <SummarySkeleton />
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <GroupListSkeleton />
          <section className="hidden min-w-0 flex-1 rounded-[var(--radius-card)] bg-card p-6 lg:block">
            <DetailPaneSkeleton />
          </section>
        </div>
      </div>
    </div>
  );
}
