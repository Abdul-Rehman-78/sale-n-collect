"use client";

import { useEffect, useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { loadAddInventoryCatalogIndex, type AddInventoryHsSuggestion } from "@/actions/add-inventory";
import { isMultiCellInventoryPaste, type InventoryCatalogSuggestion } from "@/lib/add-inventory-grid";
import { catalogItemMatchesQuery, rankCatalogSuggestions } from "@/lib/catalog-search";
import { ITEM_CONTROL } from "@/components/items/workspace-panel";
import { Input } from "@/components/ui/input";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Catalog copy shared by every name field on the page; refreshed in the background after 30 seconds. */
const CATALOG_INDEX_TTL_MS = 30_000;
let catalogIndex: { rows: InventoryCatalogSuggestion[]; at: number } | null = null;
let catalogIndexLoading: Promise<void> | null = null;

function refreshCatalogIndex(): Promise<void> {
  if (!catalogIndexLoading) {
    catalogIndexLoading = loadAddInventoryCatalogIndex()
      .then((rows) => {
        catalogIndex = { rows, at: Date.now() };
      })
      .catch(() => {})
      .finally(() => {
        catalogIndexLoading = null;
      });
  }
  return catalogIndexLoading;
}

function matchCatalogIndex(rows: InventoryCatalogSuggestion[], query: string) {
  const q = query.trim();
  return rankCatalogSuggestions(
    rows.filter((row) => catalogItemMatchesQuery(row, q)),
    q,
  ).slice(0, 4);
}

type SuggestOption =
  | { kind: "catalog"; hit: InventoryCatalogSuggestion }
  | { kind: "hs"; hit: AddInventoryHsSuggestion };

function catalogMeta(hit: InventoryCatalogSuggestion) {
  const stock =
    hit.qtyPricingEnabled && hit.qtyPricingQty > 0 ? `Stock ${formatNumber(hit.qtyPricingQty)}` : "";
  return [hit.sku, stock, hit.hsCode.trim()].filter(Boolean).join(" · ");
}

function isImeKey(event: KeyboardEvent<HTMLElement>) {
  return event.nativeEvent.isComposing || event.keyCode === 229;
}

export function AddInventoryNameField({
  id,
  value,
  disabled,
  onNameChange,
  onCatalogPick,
  onHsPick,
  onPaste,
  onNameCommit,
  inputClassName,
}: {
  id: string;
  value: string;
  disabled?: boolean;
  inputClassName?: string;
  onNameChange: (name: string) => void;
  /** Fired when the name is committed (field loses focus); the HS code lookup runs here. */
  onNameCommit?: () => void;
  onCatalogPick: (hit: InventoryCatalogSuggestion) => void;
  onHsPick: (hit: AddInventoryHsSuggestion) => void;
  onPaste: (event: ClipboardEvent<HTMLInputElement>) => void;
}) {
  const listId = useId();
  const anchorRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const suppressQueryRef = useRef<string | null>(null);
  const pastedGridRef = useRef(false);
  const [focused, setFocused] = useState(false);
  const [closed, setClosed] = useState(false);
  const [catalog, setCatalog] = useState<InventoryCatalogSuggestion[]>([]);
  const [hs, setHs] = useState<AddInventoryHsSuggestion[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);

  const query = value.trim();
  const options: SuggestOption[] = [
    ...catalog.map((hit) => ({ kind: "catalog" as const, hit })),
    ...hs.map((hit) => ({ kind: "hs" as const, hit })),
  ];

  useEffect(() => {
    const node = anchorRef.current;
    if (!node) return;
    const onFocusIn = () => {
      setFocused(true);
    };
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && node.contains(next)) return;
      setFocused(false);
    };
    node.addEventListener("focusin", onFocusIn);
    node.addEventListener("focusout", onFocusOut);
    if (node.contains(document.activeElement)) setFocused(true);
    return () => {
      node.removeEventListener("focusin", onFocusIn);
      node.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // Load the catalog copy as soon as the page has a name field, so the first keystroke already has matches.
  useEffect(() => {
    if (!catalogIndex) void refreshCatalogIndex();
  }, []);

  useEffect(() => {
    setActiveIndex(-1);
    if (pastedGridRef.current) {
      pastedGridRef.current = false;
      suppressQueryRef.current = value;
      setClosed(true);
      return;
    }
    if (suppressQueryRef.current === value) return;
    suppressQueryRef.current = null;
    setClosed(false);
  }, [value]);

  useEffect(() => {
    if (!focused || disabled || query.length < 2 || suppressQueryRef.current === value) {
      setCatalog([]);
      setHs([]);
      return;
    }

    // Catalog matches only while typing; they are matched in the browser, so there is no wait or loader.
    // The HS code is looked up when the name is committed (blur).
    let cancelled = false;
    setHs([]);
    if (catalogIndex) setCatalog(matchCatalogIndex(catalogIndex.rows, query));
    if (!catalogIndex || Date.now() - catalogIndex.at > CATALOG_INDEX_TTL_MS) {
      void refreshCatalogIndex().then(() => {
        if (!cancelled && catalogIndex) setCatalog(matchCatalogIndex(catalogIndex.rows, query));
      });
    }

    return () => {
      cancelled = true;
    };
  }, [disabled, focused, query, value]);

  useEffect(() => {
    if (activeIndex < 0) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-suggest-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const showCatalog = catalog.length > 0;
  const showHs = hs.length > 0;
  const showList = focused && !disabled && !closed && query.length >= 2 && (showCatalog || showHs);
  const activeId = activeIndex >= 0 ? `${listId}-opt-${activeIndex}` : undefined;

  function acceptQuery(nextQuery: string) {
    suppressQueryRef.current = nextQuery;
    setClosed(true);
    setActiveIndex(-1);
  }

  function selectOption(option: SuggestOption) {
    if (option.kind === "catalog") {
      acceptQuery(option.hit.name);
      onCatalogPick(option.hit);
      return;
    }
    acceptQuery(value);
    onHsPick(option.hit);
  }

  function moveActive(key: "ArrowDown" | "ArrowUp") {
    if (options.length === 0) return;
    setActiveIndex((current) => {
      if (current < 0) return key === "ArrowDown" ? 0 : options.length - 1;
      const next = current + (key === "ArrowDown" ? 1 : -1);
      if (next < 0) return options.length - 1;
      if (next >= options.length) return 0;
      return next;
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!showList || isImeKey(event)) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      moveActive(event.key);
      return;
    }

    if (event.key === "Enter") {
      if (event.repeat) return;
      const option = options[activeIndex];
      if (activeIndex >= 0 && option) {
        event.preventDefault();
        event.stopPropagation();
        selectOption(option);
        return;
      }
      setClosed(true);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setClosed(true);
      setActiveIndex(-1);
      return;
    }

    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      setClosed(true);
      setActiveIndex(-1);
    }
  }

  return (
    <PopoverPrimitive.Root
      open={showList}
      onOpenChange={(next) => {
        if (!next) setClosed(true);
      }}
    >
      <div ref={anchorRef} className="relative min-w-0" onKeyDown={onKeyDown}>
        <Input
          id={id}
          data-add-inv-col="name"
          value={value}
          disabled={disabled}
          placeholder="Item description"
          role="combobox"
          aria-expanded={showList}
          aria-autocomplete="list"
          aria-controls={showList ? listId : undefined}
          aria-activedescendant={activeId}
          aria-label="Item name"
          dir="ltr"
          className={cn(`${ITEM_CONTROL} h-10 min-h-10 w-full min-w-0`, inputClassName)}
          onChange={(event) => onNameChange(event.target.value)}
          onBlur={() => onNameCommit?.()}
          onPaste={(event) => {
            const text = event.clipboardData.getData("text");
            if (isMultiCellInventoryPaste(text)) {
              pastedGridRef.current = true;
              setClosed(true);
              const current = value;
              window.setTimeout(() => {
                if (!pastedGridRef.current) return;
                pastedGridRef.current = false;
                suppressQueryRef.current = current;
                setClosed(true);
              }, 0);
            }
            onPaste(event);
          }}
        />
      </div>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          anchor={anchorRef}
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={12}
          collisionAvoidance={{ side: "none", align: "shift", fallbackAxisSide: "none" }}
          className="isolate z-[200]"
        >
          <PopoverPrimitive.Popup
            initialFocus={false}
            finalFocus={false}
            className="w-[max(var(--anchor-width),24rem)] max-w-[calc(100vw-24px)] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-md"
          >
            <div
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label="Item suggestions"
              className="scrollbar-hide max-h-[min(20rem,var(--available-height))] overflow-auto p-1"
              onMouseDown={(event) => event.preventDefault()}
            >
              {showCatalog ? (
                <section>
                  <p className="px-2 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">In your catalog</p>
                  {catalog.map((hit, index) => {
                    const meta = catalogMeta(hit);
                    const active = index === activeIndex;
                    return (
                      <button
                        key={hit.id}
                        id={`${listId}-opt-${index}`}
                        type="button"
                        role="option"
                        data-suggest-index={index}
                        aria-selected={active}
                        className={cn(
                          "flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-start hover:bg-muted hover:font-bold",
                          active && "bg-muted font-bold",
                        )}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => selectOption({ kind: "catalog", hit })}
                      >
                        <span className="flex min-w-0 flex-col items-start">
                          <span className="line-clamp-2 w-full break-words text-sm">{hit.name}</span>
                          {meta ? (
                            <span className="line-clamp-1 w-full break-all text-xs text-muted-foreground tabular-nums">{meta}</span>
                          ) : null}
                        </span>
                        {hit.saleRate > 0 ? (
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-[#1F5B45]">
                            Rs {formatNumber(hit.saleRate)}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </section>
              ) : null}
              {showHs ? (
                <section>
                  <p className="px-2 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">HS codes</p>
                  {hs.map((hit, hsIndex) => {
                    const index = catalog.length + hsIndex;
                    const active = index === activeIndex;
                    return (
                      <button
                        key={`${hit.hsCode}-${hit.description}`}
                        id={`${listId}-opt-${index}`}
                        type="button"
                        role="option"
                        data-suggest-index={index}
                        aria-selected={active}
                        className={cn(
                          "flex min-h-11 w-full items-start gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-muted hover:font-bold",
                          active && "bg-muted font-bold",
                        )}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => selectOption({ kind: "hs", hit })}
                      >
                        <span className="mt-0.5 shrink-0 rounded-md border border-border px-1.5 py-0.5 text-[11px] font-normal tabular-nums text-muted-foreground">
                          {hit.hsCode}
                        </span>
                        <span className="line-clamp-2 text-sm leading-5">{hit.description}</span>
                      </button>
                    );
                  })}
                </section>
              ) : null}
            </div>
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
