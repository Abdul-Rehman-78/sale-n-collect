"use client";

import type { ReactNode } from "react";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { useI18n } from "@/components/language-provider";
import { PlatformMobileCardList, PlatformTableShell } from "@/components/platform/platform-table";
import { cn } from "@/lib/utils";
import { KpiRowSkeleton, KpiSkeleton } from "@/components/ui/kpi/kpi-skeleton";

export function CatalogBone({ className }: { className?: string }) {
  return <div className={cn("erp-ld-bone", className)} />;
}

function LoadingRegion({ label, english = false, children }: { label: string; english?: boolean; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={cn("erp-main-safe-bottom min-w-0", english && "erp-english-only-pane")} dir={english ? "ltr" : undefined} lang={english ? "en" : undefined}>
      <span className="sr-only">{label}</span>
      <div aria-hidden>{children}</div>
    </div>
  );
}

function SearchSkeleton() {
  return (
    <div className="flex h-11 min-w-0 flex-1 items-center gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-card px-3">
      <CatalogBone className="size-4 shrink-0 rounded-full!" />
      <CatalogBone className="h-3.5 w-64 max-w-[80%]" />
    </div>
  );
}

function SegmentSkeleton({ widths, pill = false, className }: { widths: number[]; pill?: boolean; className?: string }) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-1 bg-[var(--color-field)]",
        pill ? "h-11 shrink-0 rounded-full p-0.5" : "rounded-2xl",
        className,
      )}
    >
      {widths.map((width, index) => (
        <div
          key={index}
          className={cn(
            "flex min-w-0 items-center justify-center px-3",
            pill ? "h-10 rounded-full" : "min-h-9 flex-1 rounded-xl py-2",
            index === 0 && "bg-card shadow-sm",
          )}
        >
          <span className="flex min-w-0 items-center" style={{ width }}><CatalogBone className="h-3 w-full" /></span>
        </div>
      ))}
    </div>
  );
}

function FooterSkeleton({ showPageSize = false }: { showPageSize?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3">
        <CatalogBone className="h-4 w-40" />
        <div className="flex items-center gap-1">
          {[0, 1, 2, 3].map((page) => <CatalogBone key={page} className="size-8 rounded-full! max-md:size-11 max-md:rounded-xl!" />)}
        </div>
      </div>
      {showPageSize ? (
        <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
          <CatalogBone className="h-3.5 w-20" />
          <CatalogBone className="h-10 w-24 rounded-xl!" />
        </div>
      ) : null}
    </div>
  );
}

function IdentitySkeleton({ row }: { row: number }) {
  return (
    <div className="flex min-h-11 min-w-0 flex-col justify-center gap-2">
      <CatalogBone className={cn("h-3.5 max-w-full", row % 2 === 0 ? "w-44" : "w-32")} />
      <CatalogBone className="h-3 w-16" />
    </div>
  );
}

function ListSkeleton({ inventory = false }: { inventory?: boolean }) {
  const widths = inventory ? [22, 9, 11, 7, 12, 13, 13, 13] : [4, 28, 12, 10, 8, 12, 12, 9, 5];
  return (
    <>
      <div className="hidden md:block">
        <PlatformTableShell embedded minWidth={inventory ? 1000 : 960} tableClassName="table-fixed">
          <colgroup>{widths.map((width, col) => <col key={col} style={{ width: `${width}%` }} />)}</colgroup>
          <thead className="bg-[var(--color-field)]/60">
            <tr>
              {widths.map((_, col) => (
                <th key={col} className={cn("px-4 py-3", !inventory && "h-11")}>
                  {!inventory && (col === 0 || col === 8) ? (
                    <CatalogBone className="size-4 rounded-sm!" />
                  ) : (
                    <CatalogBone className={cn("h-3.5 max-w-full", col === 1 ? "w-14" : "w-16", col >= (inventory ? 3 : 4) && "ml-auto")} />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 8 }, (_, row) => (
              <tr key={row} className="border-t border-[var(--color-border-subtle)]">
                {widths.map((_, col) => (
                  <td key={col} className={cn("px-4 py-3 align-middle", inventory && col === 0 && "px-3 py-3.5", inventory && col > 0 && "px-2")}>
                    {col === (inventory ? 0 : 1) ? (
                      <IdentitySkeleton row={row} />
                    ) : inventory && col === 7 ? (
                      <div className="flex min-h-9 items-center justify-end gap-3"><CatalogBone className="h-3 w-14" /><CatalogBone className="h-3 w-9" /></div>
                    ) : !inventory && col === 2 && row === 1 ? (
                      <CatalogBone className="h-8 w-28 max-w-full rounded-full!" />
                    ) : (
                      <CatalogBone
                        className={cn(
                          "h-3.5 max-w-full",
                          !inventory && (col === 0 || col === 8) ? "size-4 rounded-sm!" : col === 4 ? "w-8" : col === 7 ? "w-8" : "w-16",
                          col >= (inventory ? 3 : 4) && col !== 8 && "ml-auto",
                          !inventory && col === 8 && "mx-auto",
                          inventory && col === 6 && "h-7 w-24 rounded-full!",
                        )}
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </PlatformTableShell>
      </div>
      <PlatformMobileCardList className="rounded-none border-0 bg-transparent">
        {Array.from({ length: 5 }, (_, row) => (
          <div key={row} className={inventory ? "px-3 py-3" : "p-4"}>
            {inventory ? <>
              <div className="flex min-w-0 items-start justify-between gap-2">
                <div className="min-w-0 flex-1"><IdentitySkeleton row={row} /></div>
                <CatalogBone className="h-7 w-20 shrink-0 rounded-full!" />
              </div>
              <div className="mt-1 flex h-11 items-center gap-3"><CatalogBone className="h-3 w-16" /><CatalogBone className="h-3 w-12" /></div>
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-[var(--color-border-subtle)] pt-2.5">
                {[0, 1, 2, 3].map((field) => <div key={field} className="min-w-0 space-y-1.5"><CatalogBone className="h-2.5 w-16 max-w-full" /><CatalogBone className="h-3.5 w-12" /></div>)}
              </div>
            </> : (
              <div className="flex items-start gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center"><CatalogBone className="size-4 rounded-sm!" /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1"><IdentitySkeleton row={row} /></div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5 pt-1">
                      <CatalogBone className="h-4 w-16" />
                      {row % 2 === 0 ? <CatalogBone className="h-3 w-14" /> : null}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <CatalogBone className="h-3 w-16" />
                    <CatalogBone className="h-3 w-14" />
                    <CatalogBone className="h-3 w-12" />
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </PlatformMobileCardList>
    </>
  );
}

function CatalogHealthSkeleton() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[var(--radius-card)] bg-card px-4 py-3 md:px-5">
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
        <div className="relative flex size-12 shrink-0 items-center justify-center rounded-full border-[5px] border-[var(--color-field)]">
          <CatalogBone className="h-3 w-6" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <CatalogBone className="h-4 w-56 max-w-full" />
          <CatalogBone className="h-3 w-80 max-w-full" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 max-md:w-full">
        <CatalogBone className="h-9 w-28 rounded-full!" />
        <CatalogBone className="h-9 w-24 rounded-full!" />
        <CatalogBone className="h-9 w-24 rounded-full!" />
        <CatalogBone className="h-11 w-32 rounded-xl! max-md:w-full" />
      </div>
    </div>
  );
}

export function ItemsWorkspaceSkeleton() {
  const { t } = useI18n();
  return (
    <LoadingRegion label={t("common.loadingWorkspace")}>
      <div data-items-workspace-skeleton="" className="flex min-w-0 flex-col gap-5 pb-20 md:pb-8">
        <div className="min-w-0 space-y-4">
          <CatalogBone className="h-11 w-full rounded-xl! md:hidden" />
          <CatalogHealthSkeleton />
          <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card shadow-sm">
            <div className="space-y-4 p-4 md:p-5">
              <div className="flex min-w-0 flex-col gap-2 lg:flex-row lg:items-center">
                <SearchSkeleton />
                <div className="flex min-w-0 flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
                  <SegmentSkeleton widths={[68, 68]} pill />
                  <CatalogBone className="h-11 w-[88px] shrink-0 rounded-xl!" />
                  <CatalogBone className="size-11 shrink-0 rounded-xl! md:h-10 md:w-24" />
                  <CatalogBone className="size-11 shrink-0 rounded-xl! md:h-10 md:w-24" />
                  <CatalogBone className="hidden h-11 w-28 shrink-0 rounded-xl! md:block" />
                </div>
              </div>
              <ListSkeleton />
              <div className="border-t border-[var(--color-border-subtle)] pt-4">
                <FooterSkeleton showPageSize />
              </div>
            </div>
          </section>
        </div>
      </div>
    </LoadingRegion>
  );
}

function InventoryHeaderSkeleton() {
  return (
    <div aria-hidden className="flex items-center gap-3">
      <div className="hidden h-10 items-center gap-0.5 rounded-xl bg-card p-0.5 md:inline-flex md:me-3">
        {[
          { width: "w-16", active: true },
          { width: "w-24", active: false },
          { width: "w-20", active: false },
        ].map((tab, index) => (
          <div
            key={index}
            className={cn(
              "flex h-9 items-center gap-2 rounded-lg px-4",
              tab.active && "bg-[var(--color-violet-soft)]",
            )}
          >
            <CatalogBone className="size-4 shrink-0" />
            <CatalogBone className={cn("h-3.5", tab.width)} />
          </div>
        ))}
      </div>
      <CatalogBone className="h-10 w-24 shrink-0 rounded-xl!" />
    </div>
  );
}

function InventoryHealthCardsSkeleton() {
  return (
    <KpiRowSkeleton at="md">
      <KpiSkeleton visual="progress" />
      <KpiSkeleton />
      <KpiSkeleton tone="warn" />
      <KpiSkeleton tone="warn" />
    </KpiRowSkeleton>
  );
}

function InventoryTableSkeleton() {
  const columns = [
    { width: "20%", header: "w-10", align: "left" },
    { width: "7%", header: "w-9", align: "left" },
    { width: "10%", header: "w-14", align: "left" },
    { width: "5%", header: "w-7", align: "right" },
    { width: "10%", header: "w-20", align: "right" },
    { width: "11%", header: "w-20", align: "right" },
    { width: "7%", header: "w-12", align: "right" },
    { width: "14%", header: "w-11", align: "right" },
    { width: "16%", header: "w-14", align: "right" },
  ] as const;

  return (
    <>
      <div className="hidden md:block">
        <PlatformTableShell embedded minWidth={0} tableClassName="table-fixed">
          <colgroup>
            {columns.map((col, idx) => (
              <col key={idx} style={{ width: col.width }} />
            ))}
          </colgroup>
          <thead className="bg-[var(--color-field)]/75">
            <tr className="border-b border-[var(--color-border-subtle)]">
              {columns.map((col, idx) => (
                <th key={idx} className={cn("px-3 py-3", idx > 0 && idx < 7 && "px-2")}>
                  <CatalogBone className={cn("h-3 max-w-full", col.header, col.align === "right" && "ml-auto")} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 8 }, (_, row) => (
              <tr key={row} className="border-t border-[var(--color-border-subtle)]">
                <td className="min-w-0 px-3 py-3.5 align-middle">
                  <IdentitySkeleton row={row} />
                </td>
                <td className="px-2 py-3 align-middle">
                  <div className="space-y-1.5">
                    <CatalogBone className="h-3 w-7" />
                    <CatalogBone className="h-3 w-10" />
                  </div>
                </td>
                <td className="px-2 py-3 align-middle">
                  {row === 1 ? (
                    <div className="inline-flex h-7 items-center rounded-full bg-[var(--color-warning-tint)] px-2.5">
                      <CatalogBone className="h-3 w-14" />
                    </div>
                  ) : (
                    <CatalogBone className="h-3.5 w-16 max-w-full" />
                  )}
                </td>
                <td className="px-2 py-3 text-right align-middle">
                  <CatalogBone className="ml-auto h-3.5 w-8" />
                </td>
                <td className="px-2 py-3 text-right align-middle">
                  <CatalogBone className="ml-auto h-3.5 w-12" />
                </td>
                <td className="px-2 py-3 text-right align-middle">
                  <CatalogBone className={cn("ml-auto h-3.5", row === 1 || row === 2 ? "w-10" : "w-16")} />
                </td>
                <td className="px-2 py-3 text-right align-middle">
                  <CatalogBone className="ml-auto h-3.5 w-7" />
                </td>
                <td className="px-3 py-3 text-right align-middle">
                  <CatalogBone className="ml-auto h-7 w-20 rounded-full!" />
                </td>
                <td className="px-3 py-3 align-middle">
                  <div className="flex min-h-9 items-center justify-end gap-3">
                    <CatalogBone className="h-3.5 w-12" />
                    <CatalogBone className="h-3.5 w-10" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </PlatformTableShell>
      </div>
      <PlatformMobileCardList className="rounded-none border-0 bg-transparent md:hidden">
        {Array.from({ length: 5 }, (_, row) => (
          <div key={row} className="px-3 py-3">
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <IdentitySkeleton row={row} />
              </div>
              <CatalogBone className="h-7 w-20 shrink-0 rounded-full!" />
            </div>
            <div className="mt-1 flex h-11 items-center gap-3">
              <CatalogBone className="h-3.5 w-14" />
              <CatalogBone className="h-3.5 w-10" />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-[var(--color-border-subtle)] pt-2.5">
              {[0, 1, 2, 3].map((field) => (
                <div key={field} className="min-w-0 space-y-1.5">
                  <CatalogBone className="h-2.5 w-16 max-w-full" />
                  <CatalogBone className="h-3.5 w-12" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </PlatformMobileCardList>
    </>
  );
}

export function InventoryWorkspaceSkeleton({ label }: { label?: string }) {
  const { t } = useI18n();
  const resolvedLabel = label ?? t("common.loadingWorkspace");
  return (
    <LoadingRegion label={resolvedLabel} english>
      <AppHeaderSlot><InventoryHeaderSkeleton /></AppHeaderSlot>
      <div data-inventory-workspace-skeleton="" className="space-y-5 md:space-y-6">
        <div className="flex flex-col gap-3 md:hidden">
          <div className="grid w-full grid-cols-3 gap-1 rounded-2xl bg-card p-1">
            {[0, 1, 2].map((tab) => (
              <div
                key={tab}
                className={cn(
                  "flex h-11 items-center justify-center gap-2 rounded-xl px-3",
                  tab === 0 && "bg-[var(--color-violet-soft)]",
                )}
              >
                <CatalogBone className="hidden size-4 shrink-0 sm:block" />
                <CatalogBone className="h-3.5 w-16 max-w-full" />
              </div>
            ))}
          </div>
        </div>
        <section className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card shadow-sm">
          <div className="space-y-4 p-4 md:p-5">
            <InventoryHealthCardsSkeleton />
            <div className="flex min-w-0 flex-wrap items-center gap-2 max-md:grid max-md:grid-cols-2 max-md:items-center max-md:gap-x-2 max-md:gap-y-2 xl:flex-nowrap">
              <div className="flex h-11 min-w-0 flex-1 items-center gap-3 rounded-full bg-[var(--color-field)] px-3.5 max-md:col-span-2">
                <CatalogBone className="size-4 shrink-0 rounded-full!" />
                <CatalogBone className="h-3.5 w-52 max-w-[80%]" />
              </div>
              <div className="flex h-11 w-[6.75rem] shrink-0 items-center justify-between rounded-full bg-[var(--color-field)] px-3.5 max-md:justify-self-start">
                <CatalogBone className="h-3.5 w-14" />
                <CatalogBone className="size-3.5 shrink-0 rounded-full!" />
              </div>
              <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 max-md:col-span-2 md:flex-nowrap">
                <SegmentSkeleton widths={[64, 68]} pill />
                <div className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-[var(--color-field)] p-0.5">
                  {[56, 48, 68].map((width, index) => (
                    <div
                      key={index}
                      className={cn(
                        "inline-flex h-8 items-center justify-center rounded-full px-3",
                        index === 0 && "bg-card shadow-sm",
                      )}
                    >
                      <span className="flex items-center" style={{ width }}>
                        <CatalogBone className="h-3 w-full" />
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex h-8 w-16 shrink-0 items-center justify-center rounded-lg bg-[var(--color-field)] px-2.5">
                  <CatalogBone className="h-3 w-11" />
                </div>
              </div>
            </div>
            <InventoryTableSkeleton />
            <div className="border-t border-[var(--color-border-subtle)] pt-4">
              <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
                <CatalogBone className="h-4 w-36 max-sm:mx-auto" />
                <div className="flex justify-center gap-1">
                  {[0, 1, 2, 3].map((page) => (
                    <CatalogBone key={page} className="size-8 rounded-full! sm:size-9" />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </LoadingRegion>
  );
}
