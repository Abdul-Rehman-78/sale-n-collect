"use client";

import { AppHeaderSlot } from "@/components/app-header-slot";
import type { CompanyTab } from "@/components/company/company-workspace";
import { cn } from "@/lib/utils";

function Bone({ className }: { className?: string }) {
  return <div className={cn("erp-ld-bone", className)} />;
}

function CardHeaderSkeleton({
  titleWidth,
  subtitleWidth,
  action = "edit",
}: {
  titleWidth: string;
  subtitleWidth?: string;
  action?: "edit" | "button" | "badge" | "none";
}) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--color-violet-soft)]/60">
        <Bone className="size-5 rounded-md!" />
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <Bone className={cn("h-4 max-w-full", titleWidth)} />
        {subtitleWidth ? <Bone className={cn("h-3 max-w-full", subtitleWidth)} /> : null}
      </div>
      {action === "edit" ? (
        <div className="flex size-11 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-subtle)] md:size-10">
          <Bone className="size-4 rounded-sm!" />
        </div>
      ) : action === "button" ? (
        <Bone className="h-11 w-28 shrink-0 rounded-full! md:h-10" />
      ) : action === "badge" ? (
        <Bone className="h-7 w-24 shrink-0 rounded-full!" />
      ) : null}
    </div>
  );
}

function TabStripSkeleton({ active }: { active: CompanyTab }) {
  const items: Array<{ id: CompanyTab; width: string }> = [
    { id: "details", width: "w-16" },
    { id: "accounting", width: "w-32 sm:w-36" },
    { id: "whatsapp", width: "w-20" },
    { id: "storage", width: "w-16" },
  ];
  return (
    <div className="flex w-full min-w-0 max-w-full justify-start gap-1 overflow-x-auto rounded-2xl bg-card p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:h-10 md:w-fit md:justify-center md:gap-0.5 md:overflow-visible md:rounded-xl md:p-0.5">
      {items.map(({ id, width }) => (
        <div
          key={id}
          className={cn(
            "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-3 md:h-9 md:rounded-lg md:px-4",
            active === id && "bg-[var(--color-violet-soft)]",
          )}
        >
          <Bone className="hidden size-4 shrink-0 rounded-sm! sm:block" />
          <Bone className={cn("h-3.5", width)} />
        </div>
      ))}
    </div>
  );
}

function TabsSkeleton({ active }: { active: CompanyTab }) {
  return (
    <>
      <div className="md:hidden">
        <TabStripSkeleton active={active} />
      </div>
      <AppHeaderSlot>
        <div className="hidden md:block md:pe-3">
          <TabStripSkeleton active={active} />
        </div>
      </AppHeaderSlot>
    </>
  );
}

function CompactHeaderSkeleton() {
  return (
    <div className="flex min-w-0 items-center gap-4 px-1">
      <div className="flex size-14 shrink-0 items-center justify-center rounded-[18px] border border-[var(--color-border-subtle)] bg-card">
        <Bone className="size-6 rounded-md!" />
      </div>
      <Bone className="h-7 w-36 max-w-[60%]" />
    </div>
  );
}

function DetailsTabSkeleton() {
  const checklistWidths = ["w-20", "w-20", "w-24", "w-16", "w-22", "w-28", "w-16", "w-18"];
  return (
    <>
      <section className="min-w-0 rounded-[var(--radius-card)] bg-card p-4 sm:p-7">
        <div className="flex flex-row items-center gap-3.5 sm:gap-7">
          <div className="flex size-16 shrink-0 flex-col items-center justify-center gap-1.5 rounded-[18px] border-2 border-dashed border-[var(--color-border)] bg-[var(--color-field)] sm:size-28 sm:gap-2 sm:rounded-[26px]">
            <Bone className="size-5 rounded-md! sm:size-6" />
            <Bone className="h-2.5 w-10 sm:h-3 sm:w-12" />
          </div>
          <div className="min-w-0 flex-1">
            <Bone className="h-6 w-36 max-w-full sm:h-9 sm:w-48" />
            <div className="mt-2 flex flex-wrap gap-1.5 sm:mt-3 sm:gap-2">
              <Bone className="h-7 w-24 rounded-full! sm:h-8 sm:w-28" />
              <Bone className="h-7 w-16 rounded-full! sm:h-8 sm:w-20" />
              <Bone className="h-7 w-28 rounded-full! sm:h-8 sm:w-32" />
            </div>
          </div>
        </div>
        <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-3.5 sm:mt-6 sm:pt-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap sm:gap-4">
            <Bone className="h-3.5 w-32 shrink-0 sm:h-4 sm:w-36" />
            <div className="h-2 min-w-[4rem] flex-1 overflow-hidden rounded-full bg-muted">
              <Bone className="h-full w-3/4 rounded-full!" />
            </div>
            <Bone className="h-3 w-10 shrink-0" />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5 sm:mt-4 sm:gap-2">
            {checklistWidths.map((width, index) => (
              <Bone key={index} className={cn("h-7 rounded-full! sm:h-9", width)} />
            ))}
          </div>
        </div>
      </section>

      <TabsSkeleton active="details" />

      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-[var(--radius-card)] bg-card p-4 sm:p-6">
          <CardHeaderSkeleton titleWidth="w-32" subtitleWidth="w-48" action="edit" />
          <div className="grid grid-cols-2 gap-x-6 gap-y-5">
            <div className="col-span-2 space-y-2">
              <Bone className="h-3 w-20" />
              <Bone className="h-4 w-36" />
            </div>
            <div className="space-y-2">
              <Bone className="h-3 w-20" />
              <Bone className="h-4 w-24" />
            </div>
            <div className="space-y-2">
              <Bone className="h-3 w-12" />
              <Bone className="h-8 w-28 rounded-full!" />
            </div>
            <div className="col-span-2 space-y-2">
              <Bone className="h-3 w-28" />
              <Bone className="h-4 w-full max-w-md" />
            </div>
            <div className="col-span-2 space-y-2">
              <Bone className="h-3 w-16" />
              <Bone className="h-4 w-20" />
            </div>
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-4">
          <section className="min-w-0 rounded-[var(--radius-card)] bg-card p-4 sm:p-6">
            <CardHeaderSkeleton titleWidth="w-20" action="edit" />
            <div className="divide-y divide-[var(--color-border-subtle)]">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex min-h-14 items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <Bone className="size-[18px] shrink-0 rounded-sm!" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Bone className="h-3 w-14" />
                    {row < 2 ? <Bone className={cn("h-4 max-w-full", row === 0 ? "w-52" : "w-32")} /> : null}
                  </div>
                  {row === 2 ? <Bone className="h-8 w-16 shrink-0 rounded-full!" /> : null}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[var(--radius-card)] bg-card p-5 sm:p-6">
            <CardHeaderSkeleton titleWidth="w-24" action="edit" />
            <div className="space-y-3 rounded-[20px] bg-[var(--color-forest)] p-5">
              <Bone className="erp-ld-bone-light h-5 w-40" />
              <Bone className="erp-ld-bone-light h-3.5 w-32" />
              <div className="flex items-center gap-2 pt-1">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Bone className="erp-ld-bone-light h-3 w-24" />
                  <Bone className="erp-ld-bone-light h-4 w-48 max-w-full" />
                </div>
                <Bone className="erp-ld-bone-light size-9 shrink-0 rounded-full!" />
              </div>
            </div>
          </section>
        </div>
      </div>

      <div className="flex min-h-[4.5rem] items-center gap-3.5 rounded-[var(--radius-card)] bg-card px-5">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--color-violet-soft)]/60">
          <Bone className="size-5 rounded-md!" />
        </div>
        <Bone className="h-4 w-28" />
        <Bone className="ml-auto size-5 rounded-sm!" />
      </div>
    </>
  );
}

function AccountingTabSkeleton() {
  return (
    <>
      <CompactHeaderSkeleton />
      <TabsSkeleton active="accounting" />
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-[var(--radius-card)] bg-card p-4 sm:p-6">
          <CardHeaderSkeleton titleWidth="w-32" subtitleWidth="w-48" action="button" />
          <div className="mb-4 rounded-2xl bg-muted p-4">
            <Bone className="h-4 w-72 max-w-full" />
          </div>
          <Bone className="my-5 h-3.5 w-80 max-w-full" />
        </section>

        <section className="min-w-0 rounded-[var(--radius-card)] bg-card p-4 sm:p-6">
          <CardHeaderSkeleton titleWidth="w-32" subtitleWidth="w-44" action="none" />
          <ul>
            {[0, 1].map((row) => (
              <li
                key={row}
                className="flex min-h-14 items-center justify-between gap-4 border-t border-[var(--color-border-subtle)] py-3 first:border-t-0"
              >
                <Bone className={cn("h-4 max-w-full", row === 0 ? "w-28" : "w-40")} />
                <Bone className="h-[30px] w-[52px] shrink-0 rounded-full!" />
              </li>
            ))}
          </ul>
          <div className="mt-2 space-y-1.5 rounded-2xl bg-[var(--color-field)] p-3.5">
            <Bone className="h-3 w-full" />
            <Bone className="h-3 w-3/4" />
          </div>
        </section>
      </div>

      <section className="min-w-0 rounded-[var(--radius-card)] bg-card p-4 sm:p-6">
        <CardHeaderSkeleton titleWidth="w-32" action="badge" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {[0, 1, 2, 3, 4].map((rule) => (
            <div key={rule} className="flex min-w-0 flex-col gap-2 rounded-[18px] bg-[var(--color-field)] p-3.5 sm:p-4">
              <Bone className="h-3 w-16 max-w-full" />
              <Bone className="h-6 w-20 max-w-full" />
              <Bone className="h-3 w-24 max-w-full" />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function WhatsAppTabSkeleton() {
  return (
    <>
      <CompactHeaderSkeleton />
      <TabsSkeleton active="whatsapp" />
      <section className="min-w-0 rounded-[var(--radius-card)] bg-card p-4 sm:p-7">
        <div className="flex flex-wrap items-center gap-4 sm:gap-5">
          <div className="flex size-16 shrink-0 items-center justify-center rounded-full bg-[var(--color-forest)]">
            <Bone className="erp-ld-bone-light size-7 rounded-full!" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <Bone className="h-7 w-32 rounded-full!" />
            <Bone className="h-6 w-64 max-w-full" />
            <Bone className="h-3 w-28" />
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-[var(--color-border-subtle)] pt-5">
          <div className="min-w-0 flex-1 space-y-1.5 sm:min-w-56">
            <Bone className="h-4 w-24" />
            <Bone className="h-3 w-64 max-w-full" />
          </div>
          <div className="flex w-full gap-1 rounded-full bg-muted p-1 sm:inline-flex sm:w-auto">
            <Bone className="h-10 flex-1 rounded-full! sm:w-36 sm:flex-initial" />
            <Bone className="h-10 flex-1 rounded-full! sm:w-36 sm:flex-initial" />
          </div>
        </div>
      </section>
    </>
  );
}

function StorageTabSkeleton() {
  return (
    <>
      <CompactHeaderSkeleton />
      <TabsSkeleton active="storage" />
      <section className="min-w-0 rounded-[var(--radius-card)] bg-card p-4 sm:p-6">
        <CardHeaderSkeleton titleWidth="w-36" subtitleWidth="w-64" action="badge" />
        <div className="mb-4 space-y-3 rounded-2xl bg-[var(--color-field)] p-4">
          <Bone className="h-6 w-52 max-w-full" />
          <Bone className="h-3 w-full rounded-full!" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Bone className="h-14 rounded-xl!" />
            <Bone className="h-14 rounded-xl!" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Bone key={i} className="h-24 rounded-2xl!" />
          ))}
        </div>
      </section>
    </>
  );
}

/** Matches CompanyWorkspace's zoom, max-width, card geometry, tabs, and lg/xl breakpoints. */
export function CompanyWorkspaceSkeleton({ label, tab = "details" }: { label: string; tab?: CompanyTab }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} data-company-workspace-skeleton="" className="erp-main-safe-bottom">
      <span className="sr-only">{label}</span>
      <div aria-hidden className="mx-auto flex w-full min-w-0 max-w-[80rem] flex-col gap-4" style={{ zoom: 0.9 }}>
        {tab === "accounting" ? (
          <AccountingTabSkeleton />
        ) : tab === "whatsapp" ? (
          <WhatsAppTabSkeleton />
        ) : tab === "storage" ? (
          <StorageTabSkeleton />
        ) : (
          <DetailsTabSkeleton />
        )}
      </div>
    </div>
  );
}
