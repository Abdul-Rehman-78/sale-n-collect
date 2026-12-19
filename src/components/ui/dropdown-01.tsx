"use client";

import { useId, useState, type ReactNode } from "react";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Command as CommandPrimitive } from "cmdk";
import { Check, ChevronDown, Plus, Search } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export type ErpDropdownOption = {
  value: string;
  label: string;
  description?: string;
  /** Right column in LTR bilingual rows (e.g. Urdu beside English province name). */
  endLabel?: string;
  /** Optional trigger text shown below md only; the menu and md+ trigger keep `label`. */
  shortLabel?: string;
  /** Optional leading visual in the menu row (e.g. a user avatar). */
  leadingIcon?: ReactNode;
};

function dedupeDropdownOptions(options: ErpDropdownOption[]) {
  const seen = new Set<string>();
  return options.filter((option) => {
    if (seen.has(option.value)) return false;
    seen.add(option.value);
    return true;
  });
}

export type ErpDropdownProps = {
  value: string;
  options: ErpDropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  id?: string;
  minMenuWidth?: number;
  /** Opt-in: menu width equals the trigger width (Base UI `--anchor-width`). Other dropdowns are unchanged. */
  matchTriggerWidth?: boolean;
  size?: keyof typeof SIZE;
  disabled?: boolean;
  className?: string;
  truncateLabel?: boolean;
  /** Tighter trigger padding (e.g. data-table toolbars). */
  compact?: boolean;
  /** Mobile only: keep label and chevron together (centered) instead of spreading them apart. md+ unchanged. */
  centerLabelBelowMd?: boolean;
  triggerDir?: "ltr" | "rtl";
  triggerLabel?: string;
  /** Optional leading icon for compact filter controls. */
  leadingIcon?: ReactNode;
  /** Icon-only trigger for compact filter menus. Provide an accessible label. */
  iconOnly?: boolean;
  popupClassName?: string;
  loading?: boolean;
  loadingLabel?: string;
  /** Replaces the menu contents with an accessible searchable picker. */
  searchable?: boolean;
  /** Server-side search: the parent filters `options` from this query, so the local filter is skipped. */
  onSearchChange?: (query: string) => void;
  /** A server search is in flight. Shows a spinner row in the menu, not in the trigger. */
  searching?: boolean;
  searchPlaceholder?: string;
  noResultsLabel?: string;
  /** Optional pinned action shown beside the search field. */
  addAction?: { label: string; onClick: () => void };
};

function BilingualRow({
  label,
  endLabel,
  bold,
}: {
  label: string;
  endLabel: string;
  bold?: boolean;
}) {
  return (
    <div dir="ltr" className="flex min-w-0 flex-1 items-center justify-between gap-3">
      <span
        className={cn(
          "min-w-0 text-left leading-snug [overflow-wrap:anywhere]",
          bold ? "font-bold" : "font-normal"
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          "shrink-0 text-right leading-snug text-muted-foreground",
          bold && "font-semibold text-accent-foreground"
        )}
      >
        {endLabel}
      </span>
    </div>
  );
}

const SIZE = {
  sm: {
    trigger: "min-h-7 grid-cols-[minmax(0,1fr)_0.75rem] gap-0.5 px-1.5 py-1.5 text-xs rounded-xl",
    item: "gap-2 px-3 py-2 text-xs",
    chevron: "size-3",
    check: "size-3.5",
  },
  md: {
    trigger: "min-h-8 gap-1 px-2.5 py-1.5 text-sm rounded-xl",
    item: "gap-2 px-4 py-2.5 text-sm",
    chevron: "size-3.5",
    check: "size-4",
  },
  lg: {
    trigger: "min-h-11 gap-1.5 px-4 py-3 text-sm rounded-xl",
    item: "gap-3 px-6 py-4 text-sm",
    chevron: "size-5",
    check: "size-5",
  },
} as const;

export function ErpDropdown(props: ErpDropdownProps) {
  return props.searchable ? <SearchableErpDropdown {...props} /> : <StandardErpDropdown {...props} />;
}

function StandardErpDropdown({
  value,
  options,
  onChange,
  placeholder = "Select",
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  id,
  minMenuWidth = 120,
  size = "md",
  disabled = false,
  className,
  truncateLabel = false,
  compact = false,
  centerLabelBelowMd = false,
  matchTriggerWidth = false,
  /** Opt-in RTL trigger (e.g. print template inside an LTR reference grid in ur-ar). */
  triggerDir,
  /** When set, shown on the trigger instead of the selected option label. */
  triggerLabel,
  leadingIcon,
  iconOnly = false,
  /** Extra classes on the portaled menu panel (e.g. marketing theme). */
  popupClassName,
  /** Lookup data is still in flight. Show a loading row instead of an empty option list. */
  loading = false,
  loadingLabel,
  noResultsLabel,
}: ErpDropdownProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const uniqueOptions = dedupeDropdownOptions(options);
  const selected = uniqueOptions.find((o) => o.value === value);
  const busyLabel = loadingLabel ?? t("loading.menu");
  const emptyLabel = noResultsLabel ?? t("dropdown.noOptions");
  const displayLabel = loading ? busyLabel : (triggerLabel ?? selected?.label ?? placeholder);
  const bilingualMenu = uniqueOptions.some((o) => Boolean(o.endLabel));
  const styles = SIZE[size];

  return (
    <MenuPrimitive.Root open={open} onOpenChange={setOpen} disabled={disabled}>
      <MenuPrimitive.Trigger
        id={id}
        dir={triggerDir}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        aria-busy={loading || undefined}
        disabled={disabled}
        suppressHydrationWarning
        className={cn(
          "w-full max-w-full min-w-0 items-center border border-border bg-background font-medium text-foreground shadow-none outline-none transition-colors duration-200",
          "hover:bg-muted/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
          "disabled:cursor-not-allowed disabled:opacity-50",
          "data-popup-open:bg-muted/20",
          (loading || !value) && "text-muted-foreground",
          "grid items-center",
          iconOnly ? "grid-cols-1 place-items-center" : leadingIcon ? "grid-cols-[auto_minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_auto]",
          size === "sm" && !iconOnly && (leadingIcon ? "grid-cols-[auto_minmax(0,1fr)_0.75rem]" : "grid-cols-[minmax(0,1fr)_0.75rem]"),
          centerLabelBelowMd && !leadingIcon && !iconOnly && "max-md:grid-cols-[minmax(0,auto)_auto] max-md:justify-center",
          styles.trigger,
          compact &&
            size === "md" &&
            "h-[calc(2rem*1.03)] min-h-[calc(2rem*1.03)] gap-0.5 border px-1.5 py-0.5 text-xs",
          className
        )}
      >
        {leadingIcon ? <span className={cn("flex shrink-0 items-center justify-center text-muted-foreground", iconOnly && "text-current")}>{leadingIcon}</span> : null}
        {!iconOnly ? <span
          key={displayLabel}
          className={cn(
            "erp-dropdown-label min-w-0 leading-snug",
            loading
              ? "inline-flex items-center overflow-visible whitespace-normal"
              : truncateLabel || compact
                ? "truncate"
                : "line-clamp-2 [overflow-wrap:anywhere]",
            size === "sm" ? "text-center" : "text-start"
          )}
          title={displayLabel}
        >
          {loading ? (
            <span className="inline-flex min-w-0 items-center gap-2">
              <Spinner className="size-3.5" />
              <span className="truncate">{busyLabel}</span>
            </span>
          ) : !triggerLabel && selected?.shortLabel ? (
            <>
              <span className="md:hidden">{selected.shortLabel}</span>
              <span className="max-md:hidden">{displayLabel}</span>
            </>
          ) : !triggerLabel && selected?.endLabel ? (
            <BilingualRow label={selected.label} endLabel={selected.endLabel} />
          ) : (
            displayLabel
          )}
        </span> : null}
        {!iconOnly ? <span
          className={cn(
            "flex shrink-0 items-center justify-center text-muted-foreground transition-transform duration-200",
            open && "rotate-180"
          )}
        >
          <ChevronDown className={cn(styles.chevron, compact && size === "md" && "size-3")} />
        </span> : null}
      </MenuPrimitive.Trigger>

      <MenuPrimitive.Portal>
        <MenuPrimitive.Positioner
          side="bottom"
          align={triggerDir === "rtl" ? "end" : "start"}
          sideOffset={8}
          className="isolate z-[60] outline-none"
        >
          <MenuPrimitive.Popup
            role="listbox"
            aria-label={ariaLabel}
            dir={bilingualMenu ? "ltr" : triggerDir}
            className={cn(
              "erp-dropdown-popup scrollbar-hide max-h-72 origin-(--transform-origin) overflow-y-auto rounded-xl border border-border bg-popover text-popover-foreground shadow-lg outline-none data-[side=bottom]:slide-in-from-top-1 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
              popupClassName
            )}
            style={
              matchTriggerWidth
                ? { width: "var(--anchor-width)", minWidth: "var(--anchor-width)" }
                : { minWidth: Math.max(minMenuWidth, 120) }
            }
          >
            {loading ? (
              <div role="status" className={cn("flex items-center gap-2 text-muted-foreground", styles.item)}>
                <Spinner className="size-3.5" />
                <span>{busyLabel}</span>
              </div>
            ) : uniqueOptions.length === 0 ? (
              <div role="status" className={cn("text-muted-foreground", styles.item)}>
                {emptyLabel}
              </div>
            ) : uniqueOptions.map((option, index) => {
              const isSelected = option.value === value;
              return (
                <MenuPrimitive.Item
                  key={option.value || `__empty-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHoveredIndex(index)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full cursor-default items-center justify-between text-start transition-colors duration-200 outline-none",
                    option.endLabel ? "gap-2" : option.leadingIcon ? "items-center" : "items-start",
                    "hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground",
                    isSelected && "bg-accent/80 text-accent-foreground",
                    index !== options.length - 1 && "border-b border-border/60",
                    styles.item
                  )}
                >
                  {option.endLabel ? (
                    <BilingualRow
                      label={option.label}
                      endLabel={option.endLabel}
                      bold={hoveredIndex === index || isSelected}
                    />
                  ) : (
                    <div className={cn("flex min-w-0 flex-1 items-center", option.leadingIcon ? "gap-3" : "")}>
                      {option.leadingIcon ? <span className="flex shrink-0 items-center">{option.leadingIcon}</span> : null}
                      <div className="min-w-0 flex-1">
                        <div
                          className={cn(
                            "leading-snug [overflow-wrap:anywhere] transition-[font-weight] duration-100",
                            hoveredIndex === index ? "font-bold" : isSelected ? "font-semibold" : "font-normal"
                          )}
                        >
                          {option.label}
                        </div>
                        {option.description ? (
                          <div
                            className={cn(
                              "mt-0.5 leading-snug text-muted-foreground",
                              hoveredIndex === index && "font-semibold text-accent-foreground"
                            )}
                          >
                            {option.description}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )}
                  {isSelected ? (
                    <span className="ms-2 shrink-0">
                      <Check className={styles.check} />
                    </span>
                  ) : null}
                </MenuPrimitive.Item>
              );
            })}
          </MenuPrimitive.Popup>
        </MenuPrimitive.Positioner>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}

function SearchableErpDropdown({
  value,
  options,
  onChange,
  placeholder = "Select",
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  id,
  size = "md",
  disabled = false,
  className,
  truncateLabel = false,
  compact = false,
  centerLabelBelowMd = false,
  triggerDir,
  triggerLabel,
  popupClassName,
  loading = false,
  loadingLabel,
  searchPlaceholder = "Search…",
  noResultsLabel = "No results found.",
  addAction,
  onSearchChange,
  searching = false,
}: ErpDropdownProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const uniqueOptions = dedupeDropdownOptions(options);
  const selected = uniqueOptions.find((option) => option.value === value);
  const busyLabel = loadingLabel ?? t("loading.menu");
  const displayLabel = loading ? busyLabel : (triggerLabel ?? selected?.label ?? placeholder);
  const bilingualMenu = uniqueOptions.some((option) => Boolean(option.endLabel));
  const styles = SIZE[size];
  const normalizedQuery = normalizeSearchText(query);
  const visibleOptions = onSearchChange
    ? uniqueOptions
    : uniqueOptions.filter((option) => {
        if (!normalizedQuery) return true;
        if (!option.value) return false;
        return normalizeSearchText([option.label, option.endLabel, option.description].filter(Boolean).join(" ")).includes(normalizedQuery);
      });

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setQuery("");
      setHoveredIndex(null);
      onSearchChange?.("");
    }
  }

  function handleAddAction() {
    if (disabled) return;
    handleOpenChange(false);
    addAction?.onClick();
  }

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <PopoverPrimitive.Trigger
        id={id}
        dir={triggerDir}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        aria-busy={loading || undefined}
        disabled={disabled}
        suppressHydrationWarning
        className={cn(
          "w-full max-w-full min-w-0 items-center border border-border bg-background font-medium text-foreground shadow-none outline-none transition-colors duration-200",
          "hover:bg-muted/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
          "disabled:cursor-not-allowed disabled:opacity-50",
          "data-popup-open:bg-muted/20",
          (loading || !value) && "text-muted-foreground",
          "grid grid-cols-[minmax(0,1fr)_auto] items-center",
          size === "sm" && "grid-cols-[minmax(0,1fr)_0.75rem]",
          centerLabelBelowMd && "max-md:grid-cols-[minmax(0,auto)_auto] max-md:justify-center",
          styles.trigger,
          compact && size === "md" && "h-[calc(2rem*1.03)] min-h-[calc(2rem*1.03)] gap-0.5 border px-1.5 py-0.5 text-xs",
          className
        )}
      >
        <span
          key={displayLabel}
          className={cn(
            "erp-dropdown-label min-w-0 leading-snug",
            loading
              ? "inline-flex items-center overflow-visible whitespace-normal"
              : truncateLabel || compact
                ? "truncate"
                : "line-clamp-2 [overflow-wrap:anywhere]",
            size === "sm" ? "text-center" : "text-start"
          )}
          title={displayLabel}
        >
          {loading ? (
            <span className="inline-flex min-w-0 items-center gap-2">
              <Spinner className="size-3.5" />
              <span className="truncate">{busyLabel}</span>
            </span>
          ) : !triggerLabel && selected?.shortLabel ? (
            <>
              <span className="md:hidden">{selected.shortLabel}</span>
              <span className="max-md:hidden">{displayLabel}</span>
            </>
          ) : !triggerLabel && selected?.endLabel ? (
            <BilingualRow label={selected.label} endLabel={selected.endLabel} />
          ) : (
            displayLabel
          )}
        </span>
        <span className={cn("flex shrink-0 items-center justify-center text-muted-foreground transition-transform duration-200", open && "rotate-180")}>
          <ChevronDown className={cn(styles.chevron, compact && size === "md" && "size-3")} />
        </span>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          side="bottom"
          align={triggerDir === "rtl" ? "end" : "start"}
          sideOffset={8}
          className="isolate z-[60] max-w-[calc(100vw-2rem)] outline-none"
        >
          <PopoverPrimitive.Popup
            role="dialog"
            aria-label={ariaLabel}
            dir={bilingualMenu ? "ltr" : triggerDir}
            initialFocus
            className={cn(
              "erp-dropdown-popup max-h-[min(20rem,calc(100dvh-1rem))] w-[min(24rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg outline-none data-[side=bottom]:slide-in-from-top-1 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
              popupClassName
            )}
          >
            <CommandPrimitive shouldFilter={false} className="flex max-h-full min-h-0 flex-col overflow-hidden bg-transparent p-0">
              <div className="flex shrink-0 items-center gap-2 border-b border-border/70 p-2">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <CommandPrimitive.Input
                    aria-label={searchPlaceholder}
                    dir="auto"
                    placeholder={searchPlaceholder}
                    value={query}
                    onValueChange={(next) => {
                      setQuery(next);
                      setHoveredIndex(null);
                      onSearchChange?.(next);
                    }}
                    className="h-11 w-full rounded-xl border border-border bg-background ps-9 pe-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
                  />
                </div>
                {addAction ? (
                  <button
                    type="button"
                    aria-label={addAction.label}
                    title={addAction.label}
                    disabled={disabled}
                    onClick={handleAddAction}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              <CommandPrimitive.List className="max-h-60 min-h-0 flex-1 overflow-y-auto p-0 outline-none scrollbar-hide">
                {loading || (searching && !visibleOptions.length) ? (
                  <div role="status" className={cn("flex items-center gap-2 text-muted-foreground", styles.item)}>
                    <Spinner className="size-3.5" />
                    <span>{busyLabel}</span>
                  </div>
                ) : visibleOptions.length ? (
                  visibleOptions.map((option, index) => {
                    const isSelected = option.value === value;
                    return (
                      <CommandPrimitive.Item
                        key={option.value || `__empty-${index}`}
                        value={option.value || `__empty-${index}`}
                        onSelect={() => {
                          onChange(option.value);
                          handleOpenChange(false);
                        }}
                        onMouseEnter={() => setHoveredIndex(index)}
                        onMouseLeave={() => setHoveredIndex(null)}
                        className={cn(
                          "flex min-h-11 w-full cursor-default items-center justify-between border-b border-border/60 text-start text-sm outline-none transition-colors last:border-b-0",
                          option.endLabel ? "gap-2" : "items-start",
                          "data-[selected=true]:bg-accent/60 data-[selected=true]:text-accent-foreground hover:bg-accent hover:text-accent-foreground",
                          isSelected && "bg-accent/80 text-accent-foreground",
                          styles.item
                        )}
                      >
                        {option.endLabel ? (
                          <BilingualRow label={option.label} endLabel={option.endLabel} bold={hoveredIndex === index || isSelected} />
                        ) : (
                          <div className="min-w-0 flex-1">
                            <div className={cn("leading-snug transition-[font-weight] duration-100", hoveredIndex === index ? "font-bold" : isSelected ? "font-semibold" : "font-normal")}>
                              {option.label}
                            </div>
                            {option.description ? <div className="mt-0.5 leading-snug text-muted-foreground">{option.description}</div> : null}
                          </div>
                        )}
                        {isSelected ? <Check className={cn("ms-2 shrink-0", styles.check)} aria-hidden="true" /> : null}
                      </CommandPrimitive.Item>
                    );
                  })
                ) : (
                  <div role="status" className="px-4 py-4 text-center text-sm text-muted-foreground">{noResultsLabel}</div>
                )}
              </CommandPrimitive.List>
            </CommandPrimitive>
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

function normalizeSearchText(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

/** Form-friendly wrapper: hidden input for server actions + ErpDropdown UI. */
export function FormDropdown({
  name,
  id,
  defaultValue = "",
  value: controlledValue,
  onChange,
  options,
  placeholder,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  minMenuWidth,
  size = "md",
  disabled,
  required,
  className,
  triggerDir,
}: {
  name?: string;
  id?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  options: ErpDropdownOption[];
  placeholder?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  minMenuWidth?: number;
  size?: keyof typeof SIZE;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  triggerDir?: "ltr" | "rtl";
}) {
  const [internal, setInternal] = useState(defaultValue);
  const value = controlledValue ?? internal;
  const hiddenId = useId();

  function handleChange(next: string) {
    setInternal(next);
    onChange?.(next);
  }

  return (
    <>
      {name ? (
        <input
          id={name ? undefined : hiddenId}
          type="hidden"
          name={name}
          value={value}
          required={required}
        />
      ) : null}
      <ErpDropdown
        id={id}
        value={value}
        options={options}
        onChange={handleChange}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        minMenuWidth={minMenuWidth}
        size={size}
        disabled={disabled}
        className={className}
        triggerDir={triggerDir}
      />
    </>
  );
}
