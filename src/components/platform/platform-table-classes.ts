export const PLATFORM_TABLE_HEAD =
  "whitespace-nowrap px-4 py-3 text-left text-xs font-medium text-muted-foreground";

export const PLATFORM_TABLE_CELL = "px-4 py-3.5 align-middle";

export const PLATFORM_TABLE_ROW =
  "border-t border-[var(--color-border-subtle)] transition-colors hover:bg-[var(--color-field)]/60";

export const PLATFORM_TABLE_SHELL =
  "erp-table-scroll overflow-x-auto rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";

/** Stacked list for narrow viewports; pair with `hidden md:block` on the table shell. */
export const PLATFORM_MOBILE_CARD_LIST =
  "divide-y divide-[var(--color-border-subtle)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card md:hidden";
