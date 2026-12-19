import { cn } from "@/lib/utils";

/**
 * Toolbar search + filter dropdowns (Items/Products filter row is the reference).
 */
export const ERP_TOOLBAR_CONTROL =
  "h-11 min-h-11 rounded-xl border border-[var(--color-border-subtle)]! bg-card! px-3 py-0 text-xs shadow-none hover:bg-card! data-popup-open:bg-card! md:h-10 md:min-h-10 md:text-sm dark:border-[var(--color-border-subtle)]! dark:bg-card! dark:hover:bg-card!";

/** Segmented strip container (Catalog / Daily·Weekly·Monthly / status filters). */
export const ERP_SEGMENT_STRIP = "flex min-w-0 gap-1 rounded-2xl bg-card";

export function erpSegmentButtonClass(active: boolean, extra?: string) {
  return cn(
    "inline-flex h-11 min-h-11 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-transparent bg-clip-padding px-2 text-xs font-medium leading-none transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:px-3",
    active
      ? "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]"
      : "text-muted-foreground hover:bg-muted hover:text-foreground",
    extra
  );
}
