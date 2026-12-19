import { cn } from "@/lib/utils";

export const COLLECTIONS_TOOLBAR_SEARCH_WRAP = "min-w-0 basis-full lg:min-w-52 lg:flex-1 lg:basis-0";
export const COLLECTIONS_TOOLBAR_SEARCH_INPUT =
  "h-11 min-h-11 rounded-[12px] border-transparent bg-[var(--color-field)] text-base transition-colors hover:bg-[var(--color-field)]/80 focus-visible:border-[var(--color-control-border)] focus-visible:bg-card md:h-10 md:min-h-10 md:text-sm";
export const COLLECTIONS_TOOLBAR_BTN =
  "h-11 min-h-11 shrink-0 rounded-[12px] px-3 text-sm shadow-none md:h-10 md:min-h-10";
export const COLLECTIONS_TOOLBAR_ICON_BTN =
  "relative h-11 min-h-11 w-11 shrink-0 rounded-[12px] p-0 shadow-none md:h-10 md:min-h-10 md:w-10";
export const COLLECTIONS_TOOLBAR_DESTRUCTIVE_BTN = cn(
  COLLECTIONS_TOOLBAR_BTN,
  "gap-1.5 border-[var(--color-border-subtle)] text-destructive hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive focus-visible:border-destructive/50 focus-visible:ring-destructive/25",
);
export const COLLECTIONS_TOOLBAR_DIVIDER = "hidden h-5 w-px shrink-0 bg-[var(--color-border-subtle)] lg:block";

export const COLLECTIONS_TABLE_THEAD = "bg-[var(--color-field)]/60";
export const COLLECTIONS_TABLE_HEAD = "whitespace-nowrap px-3 py-3 text-left text-xs font-medium text-muted-foreground";
export const COLLECTIONS_TABLE_CHECK_HEAD = cn(COLLECTIONS_TABLE_HEAD, "w-10 px-4");
export const COLLECTIONS_TABLE_CELL = "px-3 py-3.5 align-middle";
export const COLLECTIONS_TABLE_CHECK_CELL = "px-4 py-3 align-middle";
export const COLLECTIONS_ROW_FOCUS = "cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Row fill for a selected row: a soft violet wash that sweeps in from the left. */
export function selectFillClass(selected: boolean) {
  return cn(
    "bg-[length:200%_100%] bg-no-repeat transition-[background-position] duration-500 ease-out motion-reduce:transition-none bg-[linear-gradient(90deg,color-mix(in_srgb,var(--color-violet-soft)_35%,transparent)_50%,transparent_50%)]",
    selected ? "bg-[position:0%_0%]" : "bg-[position:100%_0%]",
  );
}

/** Shared collections table row style with hover wash and sweep-in selection highlight. */
export function collectionsTableRowClass(selected: boolean, extra?: string) {
  return cn(
    "border-t border-[var(--color-border-subtle)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-field)]/60",
    selectFillClass(selected),
    extra,
  );
}

/** Human-readable date matching Pending Cash List (e.g. "10 Nov 2026"). */
export function collectionsDisplayDate(value: string | null) {
  if (!value) return "No due date";
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}
