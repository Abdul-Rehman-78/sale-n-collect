import { CatalogBone } from "@/components/loading/catalog-skeletons";

/** Shared 5-step CSV wizard card skeleton used by Maintain and Collections import loading states. */
export function InventoryCsvImportCardSkeleton() {
  return (
    <section
      aria-hidden
      data-inventory-csv-skeleton=""
      className="w-full space-y-7 rounded-[24px] bg-card p-5 shadow-none sm:p-8 lg:px-10 lg:py-9"
    >
      <div className="space-y-7">
        <CatalogBone className="h-8 w-44" />
        <div className="grid grid-cols-5 gap-2 sm:gap-2.5">
          {[0, 1, 2, 3, 4].map((step) => (
            <div key={step} className="flex flex-col gap-2.5">
              <CatalogBone className="h-1.5 w-full rounded-full!" />
              <CatalogBone className="h-4 w-16 max-w-full" />
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-stretch gap-6">
        <div className="flex min-h-[18rem] min-w-0 flex-[1.4_1_360px] flex-col items-center justify-center gap-3 rounded-[22px] border-2 border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)]/40 px-6 py-8 md:min-h-[23rem]">
          <CatalogBone className="size-[76px] shrink-0 rounded-[22px]!" />
          <CatalogBone className="h-6 w-52 max-w-full" />
          <CatalogBone className="h-4 w-32 max-w-full" />
          <CatalogBone className="mt-1 h-11 w-40 rounded-[14px]!" />
        </div>

        <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-4 rounded-[22px] bg-[var(--color-field)]/60 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <CatalogBone className="h-5 w-48" />
            <CatalogBone className="h-10 w-28 rounded-[14px]!" />
          </div>
          <CatalogBone className="h-44 w-full rounded-2xl!" />
          <div className="space-y-2.5">
            <CatalogBone className="h-4 w-5/6" />
            <CatalogBone className="h-4 w-4/5" />
            <CatalogBone className="h-4 w-3/4" />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-6">
        <CatalogBone className="h-4 w-36" />
        <CatalogBone className="h-12 w-36 rounded-[14px]!" />
      </div>
    </section>
  );
}

/** Initial Items CSV wizard: matches the redesigned 5-step Import items layout. */
export function InventoryCsvImportSkeleton({
  label = "Loading CSV import",
}: {
  label?: string;
} = {}) {
  return (
    <div
      className="erp-main-safe-bottom erp-english-only-pane min-w-0"
      dir="ltr"
      lang="en"
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      <span className="sr-only">{label}</span>
      <InventoryCsvImportCardSkeleton />
    </div>
  );
}
