import { AppHeaderSlot } from "@/components/app-header-slot";
import { CollectionsBone, CollectionsRouteSkeleton, CollectionsSkeletonCard } from "@/components/collections/collections-route-skeleton";
import { COLLECTIONS_TOOLBAR_DIVIDER } from "@/components/collections/collections-table-classes";
import { InventoryCsvImportCardSkeleton } from "@/components/import/inventory-csv-import-skeleton";
import { KpiRowSkeleton, KpiSkeleton } from "@/components/ui/kpi/kpi-skeleton";

export function CollectionsReceivablesPageSkeleton() {
  return (
    <CollectionsRouteSkeleton label="Loading pending cash" className="flex flex-col gap-4 pb-8">
      <AppHeaderSlot>
        <div
          dir="ltr"
          lang="en"
          className="erp-english-only-pane flex w-full min-w-0 items-center justify-end gap-3 xl:w-auto xl:gap-4"
        >
          <div className="h-10 w-36 shrink-0 rounded-full bg-[var(--color-ink-solid)]/85 motion-safe:animate-pulse max-md:h-11 max-md:rounded-[14px] dark:bg-[var(--color-lime)]/85" />
        </div>
      </AppHeaderSlot>

      <div className="grid gap-3 md:hidden">
        <KpiSkeleton tone="hero" />
        <div className="grid grid-cols-3 gap-2.5">
          <KpiSkeleton tone="risk" size="sm" />
          <KpiSkeleton size="sm" />
          <KpiSkeleton tone="info" size="sm" />
        </div>
      </div>
      <KpiRowSkeleton className="max-md:hidden">
        <KpiSkeleton tone="hero" visual="trend" />
        <KpiSkeleton tone="risk" visual="progress" />
        <KpiSkeleton visual="progress" />
        <KpiSkeleton tone="info" />
      </KpiRowSkeleton>

      <div className="h-11 w-full rounded-xl bg-[var(--color-chart-sales)]/85 motion-safe:animate-pulse dark:bg-[var(--color-lime)]/85 md:hidden" />

      <section className="min-w-0">
        <div className="rounded-t-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-3 shadow-[0_1px_2px_rgba(19,19,19,0.03)] md:px-4 md:py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-11 min-w-0 basis-full items-center gap-2.5 rounded-[12px] bg-[var(--color-field)] px-3 md:h-10 lg:min-w-52 lg:flex-1 lg:basis-0">
              <CollectionsBone className="size-4 shrink-0 rounded-full!" />
              <CollectionsBone className="h-3 w-48 max-w-[75%]" />
            </div>
            <CollectionsBone className="h-11 min-w-32 flex-1 rounded-[12px]! md:h-10 md:flex-none" />
            <CollectionsBone className="h-11 w-20 shrink-0 rounded-[12px]! md:h-10" />
            <CollectionsBone className="h-11 w-32 shrink-0 rounded-[12px]! md:h-10" />
            <CollectionsBone className="h-11 w-36 shrink-0 rounded-[12px]! md:h-10" />
            <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
            <CollectionsBone className="h-11 w-11 shrink-0 rounded-[12px]! md:h-10 md:w-24" />
            <CollectionsBone className="h-11 w-11 shrink-0 rounded-[12px]! md:h-10 md:w-24" />
            <CollectionsBone className="size-11 shrink-0 rounded-[12px]! md:size-10" />
          </div>
        </div>

        <div className="hidden overflow-hidden rounded-b-[var(--radius-card)] border border-t-0 border-[var(--color-border-subtle)] bg-card md:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] border-collapse">
              <thead className="bg-[var(--color-field)]/60">
                <tr>
                  <th scope="col" className="w-10 px-4 py-3"><CollectionsBone className="size-4 rounded" /></th>
                  <th scope="col" className="min-w-48 px-3 py-3 text-left"><CollectionsBone className="h-3 w-12" /></th>
                  <th scope="col" className="hidden px-3 py-3 text-left xl:table-cell"><CollectionsBone className="h-3 w-14" /></th>
                  <th scope="col" className="px-3 py-3"><CollectionsBone className="ml-auto h-3 w-14" /></th>
                  <th scope="col" className="px-3 py-3 text-left"><CollectionsBone className="h-3 w-10" /></th>
                  <th scope="col" className="px-3 py-3 text-left"><CollectionsBone className="h-3 w-12" /></th>
                  <th scope="col" className="px-3 py-3 text-left"><CollectionsBone className="h-3 w-16" /></th>
                  <th scope="col" className="px-3 py-3"><CollectionsBone className="ml-auto h-3 w-14" /></th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 8 }, (_, index) => (
                  <tr key={index} className="border-t border-[var(--color-border-subtle)]">
                    <td className="px-4 py-3.5"><CollectionsBone className="size-4 rounded" /></td>
                    <td className="px-3 py-3.5">
                      <div className="flex items-center gap-3">
                        <CollectionsBone className="size-9 shrink-0 rounded-full" />
                        <div className="space-y-1.5">
                          <CollectionsBone className="h-3.5 w-28" />
                          <CollectionsBone className="h-2.5 w-32" />
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-3 py-3.5 xl:table-cell">
                      <div className="space-y-1.5">
                        <CollectionsBone className="h-3 w-44" />
                        <CollectionsBone className="h-3 w-16" />
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex flex-col items-end gap-1.5">
                        <CollectionsBone className="h-3.5 w-20" />
                        <CollectionsBone className="h-2.5 w-16" />
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="space-y-1.5">
                        <CollectionsBone className="h-3.5 w-22" />
                        <CollectionsBone className="h-2.5 w-24" />
                      </div>
                    </td>
                    <td className="px-3 py-3.5"><CollectionsBone className="h-6 w-16 rounded-full" /></td>
                    <td className="px-3 py-3.5">
                      <div className="space-y-1.5">
                        <CollectionsBone className="h-3 w-12" />
                        <CollectionsBone className="h-2.5 w-10" />
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex items-center justify-end gap-2">
                        <CollectionsBone className="h-9 w-28 rounded-full" />
                        <CollectionsBone className="size-8 rounded-lg" />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <ul className="overflow-hidden rounded-b-[var(--radius-card)] border border-t-0 border-[var(--color-border-subtle)] bg-card md:hidden">
          {Array.from({ length: 4 }, (_, index) => (
            <li key={index} className="space-y-3 border-t border-[var(--color-border-subtle)] p-4 first:border-t-0">
              <div className="flex items-center gap-3">
                <CollectionsBone className="size-4 shrink-0 rounded" />
                <CollectionsBone className="size-9 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <CollectionsBone className="h-3.5 w-2/3" />
                  <CollectionsBone className="h-2.5 w-24" />
                </div>
              </div>
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <CollectionsBone className="h-2.5 w-16" />
                  <CollectionsBone className="h-5 w-24" />
                  <CollectionsBone className="h-2.5 w-20" />
                </div>
                <div className="space-y-1.5 text-right">
                  <CollectionsBone className="ml-auto h-3.5 w-20" />
                  <CollectionsBone className="ml-auto h-2.5 w-24" />
                </div>
              </div>
              <CollectionsBone className="h-3 w-4/5" />
              <div className="flex items-center justify-between gap-2">
                <CollectionsBone className="h-6 w-16 rounded-full" />
                <CollectionsBone className="h-4 w-20" />
              </div>
              <CollectionsBone className="h-10 w-full rounded-xl" />
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex-1"><CollectionsBone className="h-10 w-64 rounded-xl" /></div>
          <CollectionsBone className="h-11 w-28 self-center rounded-xl" />
        </div>
      </section>
    </CollectionsRouteSkeleton>
  );
}

const TEMPLATE_LAYOUT_WIDTHS = ["w-28", "w-32", "w-40", "w-44", "w-20", "w-24", "w-40"];

export function CollectionsTemplatesPageSkeleton() {
  return (
    <CollectionsRouteSkeleton label="Loading invoice templates" className="min-w-0 space-y-5 pb-8">
      <div className="flex max-w-full gap-1 self-start overflow-x-auto rounded-full border border-[var(--color-border-subtle)] bg-card p-1 [scrollbar-width:none] md:inline-flex">
        <div className="flex min-h-11 shrink-0 items-center rounded-full bg-[var(--color-violet-soft)] px-4 md:px-5">
          <CollectionsBone className="h-3.5 w-20" />
        </div>
        <div className="flex min-h-11 shrink-0 items-center px-4 md:px-5">
          <CollectionsBone className="h-3.5 w-16" />
        </div>
        <div className="flex min-h-11 shrink-0 items-center px-4 md:px-5">
          <CollectionsBone className="h-3.5 w-36" />
        </div>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-3">
          <CollectionsSkeletonCard className="flex items-center gap-3 p-3.5">
            <CollectionsBone className="size-11 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <CollectionsBone className="h-3.5 w-32" />
              <CollectionsBone className="h-3 w-44 max-w-full" />
            </div>
            <CollectionsBone className="h-4 w-8 shrink-0" />
          </CollectionsSkeletonCard>

          <CollectionsSkeletonCard className="space-y-1 p-2">
            <div className="px-3 pb-1 pt-2"><CollectionsBone className="h-3 w-16" /></div>
            <ul className="space-y-1">
              {TEMPLATE_LAYOUT_WIDTHS.map((width, index) => (
                <li
                  key={index}
                  className={`flex min-h-16 items-center gap-3 rounded-2xl px-3 py-2 ${index === 0 ? "bg-[var(--color-violet-soft)]" : ""}`}
                >
                  <CollectionsBone className="h-14 w-11 shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <CollectionsBone className={`h-3.5 ${width}`} />
                    <CollectionsBone className="h-2.5 w-full" />
                    <CollectionsBone className="h-2.5 w-3/4" />
                  </div>
                </li>
              ))}
            </ul>
          </CollectionsSkeletonCard>
        </div>

        <CollectionsSkeletonCard className="min-w-0 space-y-4 p-4 md:p-5">
          <div className="space-y-2">
            <CollectionsBone className="h-5 w-36" />
            <CollectionsBone className="h-3.5 w-80 max-w-full" />
          </div>

          <div className="space-y-6 rounded-xl border border-[var(--color-border-subtle)] bg-background p-5 md:p-8">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2.5">
                <CollectionsBone className="h-10 w-24 rounded-lg" />
                <CollectionsBone className="h-4 w-48" />
                <CollectionsBone className="h-3 w-40" />
                <CollectionsBone className="h-3 w-64 max-w-full" />
              </div>
              <CollectionsBone className="h-6 w-28" />
            </div>

            <div className="grid grid-cols-2 gap-6 sm:max-w-md">
              <div className="space-y-1.5">
                <CollectionsBone className="h-2.5 w-16" />
                <CollectionsBone className="h-3.5 w-28" />
                <CollectionsBone className="h-3 w-20" />
              </div>
              <div className="space-y-1.5">
                <CollectionsBone className="h-2.5 w-16" />
                <CollectionsBone className="h-3.5 w-24" />
              </div>
            </div>

            <div className="space-y-3">
              <div className="h-8 w-full rounded-md bg-[var(--color-forest)]/80 motion-safe:animate-pulse" />
              <div className="flex items-center justify-between gap-4 border-b border-[var(--color-border-subtle)] pb-2.5">
                <CollectionsBone className="h-3 w-36" />
                <CollectionsBone className="h-3 w-16" />
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-[var(--color-border-subtle)] pb-2.5">
                <CollectionsBone className="h-3 w-28" />
                <CollectionsBone className="h-3 w-16" />
              </div>
              <div className="ml-auto w-48 space-y-2 pt-2">
                <div className="flex justify-between">
                  <CollectionsBone className="h-3 w-14" />
                  <CollectionsBone className="h-3 w-16" />
                </div>
                <div className="flex justify-between">
                  <CollectionsBone className="h-4 w-12" />
                  <CollectionsBone className="h-4 w-20" />
                </div>
              </div>
              <CollectionsBone className="mx-auto h-3 w-72 max-w-full" />
            </div>
          </div>
        </CollectionsSkeletonCard>
      </div>
    </CollectionsRouteSkeleton>
  );
}

export function CollectionsImportPageSkeleton() {
  return (
    <CollectionsRouteSkeleton label="Loading import" className="space-y-6 pb-8">
      <AppHeaderSlot>
        <div className="hidden h-10 items-center gap-0.5 rounded-xl bg-card p-0.5 md:inline-flex md:me-3">
          <div className="flex h-9 items-center gap-2 rounded-lg bg-[var(--color-violet-soft)] px-3.5">
            <CollectionsBone className="size-4 shrink-0" />
            <CollectionsBone className="h-3.5 w-24" />
          </div>
          <div className="flex h-9 items-center gap-2 rounded-lg px-3.5">
            <CollectionsBone className="size-4 shrink-0" />
            <CollectionsBone className="h-3.5 w-14" />
          </div>
          <div className="flex h-9 items-center gap-2 rounded-lg px-3.5">
            <CollectionsBone className="size-4 shrink-0" />
            <CollectionsBone className="h-3.5 w-24" />
          </div>
        </div>
      </AppHeaderSlot>

      <div className="flex w-max min-w-full gap-1 rounded-2xl bg-card p-1 md:hidden">
        <div className="flex h-11 items-center justify-center rounded-xl bg-[var(--color-violet-soft)] px-3.5">
          <CollectionsBone className="h-3.5 w-24" />
        </div>
        <div className="flex h-11 items-center justify-center rounded-xl px-3.5">
          <CollectionsBone className="h-3.5 w-14" />
        </div>
        <div className="flex h-11 items-center justify-center rounded-xl px-3.5">
          <CollectionsBone className="h-3.5 w-24" />
        </div>
      </div>

      <InventoryCsvImportCardSkeleton />

      <CollectionsSkeletonCard className="space-y-3 rounded-[24px] border-0 p-5 shadow-none sm:p-6 lg:px-8">
        <CollectionsBone className="h-5 w-36" />
        <ul className="overflow-hidden rounded-xl border border-[var(--color-border-subtle)]">
          {Array.from({ length: 3 }, (_, index) => (
            <li key={index} className="flex items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] px-4 py-3 last:border-b-0">
              <CollectionsBone className="h-3 min-w-0 flex-1" />
              <CollectionsBone className="h-8 w-24 rounded-lg" />
            </li>
          ))}
        </ul>
      </CollectionsSkeletonCard>
    </CollectionsRouteSkeleton>
  );
}
