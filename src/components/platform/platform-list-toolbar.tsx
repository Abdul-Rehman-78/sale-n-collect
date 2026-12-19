"use client";

import type { ReactNode } from "react";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { ERP_TOOLBAR_CONTROL } from "@/lib/erp-pill-styles";
import { cn } from "@/lib/utils";

export const PLATFORM_DEFAULT_PAGE_SIZE = "25";

export const PLATFORM_PAGE_SIZE_OPTIONS = [
  { value: "15", label: "15 rows" },
  { value: "25", label: "25 rows" },
  { value: "50", label: "50 rows" },
  { value: "100", label: "100 rows" },
] as const;

/** @see ERP_TOOLBAR_CONTROL — Items/Products filter row styling */
export const PLATFORM_TOOLBAR_CONTROL = ERP_TOOLBAR_CONTROL;

/** @deprecated Use `PlatformSearchField` from `@/components/platform/platform-search-field`. */
export { PlatformSearchField as PlatformListSearchField } from "@/components/platform/platform-search-field";

export function PlatformListToolbar({
  query,
  onQueryChange,
  pageSize = PLATFORM_DEFAULT_PAGE_SIZE,
  onPageSizeChange,
  placeholder = "Search",
  searchLabel = "Search",
  placement = "inline",
  controlClassName,
  hidePageSizeBelowMd = false,
  hidePageSize = false,
  filters,
  headerSingleRow = false,
  headerSubrow = false,
  className,
  children,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  pageSize?: string;
  onPageSizeChange: (value: string) => void;
  placeholder?: string;
  searchLabel?: string;
  /** Optional size adjustment when this toolbar shares a row with taller controls. */
  controlClassName?: string;
  /** `header` sits in the sticky shell row; search stays a short field. */
  placement?: "inline" | "header";
  /** Mobile only: hide the rows select here so a parent can render it in another row (md+ unchanged). */
  hidePageSizeBelowMd?: boolean;
  /** Hide the rows select entirely when the page renders it elsewhere (e.g. beside the footer). */
  hidePageSize?: boolean;
  /** Extra filter controls between search and rows (e.g. superadmin companies). */
  filters?: ReactNode;
  /** Keep search, filters, rows, and actions on one scrollable row in the shell header. */
  headerSingleRow?: boolean;
  /** Full-width row under the top bar (e.g. superadmin Companies). */
  headerSubrow?: boolean;
  /** Extra classes on the toolbar row for page-specific responsive layout. */
  className?: string;
  children?: ReactNode;
}) {
  const inHeader = placement === "header";
  const singleRowHeader = inHeader && headerSingleRow;
  const subrowToolbar = inHeader && headerSubrow;

  return (
    <div
      className={cn(
        "flex min-w-0 gap-1.5 sm:gap-2",
        inHeader
          ? subrowToolbar
            ? "w-full min-w-0 flex-wrap items-center gap-2 max-md:[&>:first-child]:basis-full md:flex-nowrap md:gap-3"
            : singleRowHeader
              ? "scrollbar-hide min-w-0 w-full max-w-full flex-nowrap items-center gap-2 overflow-x-auto md:gap-3"
              : "w-full flex-wrap items-center max-md:[&>:first-child]:basis-full @min-[44rem]/platform-topbar:w-auto @min-[44rem]/platform-topbar:shrink-0 @min-[44rem]/platform-topbar:flex-nowrap md:w-auto md:shrink-0 md:flex-nowrap"
          : "w-full flex-wrap items-center sm:flex-nowrap",
        className
      )}
    >
      <div
        className={cn(
          "relative min-w-0",
          inHeader
            ? subrowToolbar
              ? "min-w-[12rem] flex-1 max-w-md"
              : singleRowHeader
                ? "w-[min(100%,13rem)] shrink-0 sm:w-52"
                : "flex-1 @min-[44rem]/platform-topbar:w-56 @min-[44rem]/platform-topbar:flex-none md:w-56 md:flex-none"
            : "flex-1"
        )}
      >
        <PlatformSearchField
          value={query}
          onChange={onQueryChange}
          placeholder={placeholder}
          aria-label={searchLabel}
          inputClassName={cn(
            PLATFORM_TOOLBAR_CONTROL,
            "h-11 min-h-11 rounded-[12px] border-transparent bg-[var(--color-field)] text-base transition-colors hover:bg-[var(--color-field)]/80 focus-visible:border-[var(--color-control-border)] focus-visible:bg-card md:h-10 md:min-h-10 md:text-sm",
            controlClassName,
          )}
        />
      </div>
      {filters ? (
        <div
          className={cn(
            "flex min-w-0 items-center gap-1.5 sm:gap-2",
            (singleRowHeader || subrowToolbar) && "shrink-0 flex-nowrap"
          )}
        >
          {filters}
        </div>
      ) : null}
      <div
        className={cn(
          "w-[7.5rem] shrink-0",
          hidePageSizeBelowMd && "max-md:hidden",
          hidePageSize && "hidden"
        )}
      >
        <ErpDropdown
          value={pageSize}
          aria-label="Rows per page"
          options={PLATFORM_PAGE_SIZE_OPTIONS.map((option) => ({
            value: option.value,
            label: option.label,
          }))}
          onChange={onPageSizeChange}
          className={cn(
            PLATFORM_TOOLBAR_CONTROL,
            "h-11 min-h-11 w-full rounded-[12px] px-3 md:h-10 md:min-h-10",
            controlClassName,
          )}
          size="md"
          compact={singleRowHeader || subrowToolbar}
          truncateLabel={singleRowHeader || subrowToolbar}
        />
      </div>
      {children ? (
        <div
          className={cn(
            "flex shrink-0 items-center justify-end gap-2",
            singleRowHeader ? "flex-nowrap" : "flex-wrap max-md:basis-full"
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
