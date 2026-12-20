"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type ChangeEvent, type KeyboardEvent } from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Check, Package, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { lookupHsCodeForItemName } from "@/actions/fbr-hs-lookup";
import { createCatalogItemQuick } from "@/actions/items";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import { catalogItemKey } from "@/lib/catalog-item-utils";
import { ERP_FORM_CHOICE_ON, ERP_FORM_FIELD, ERP_FORM_FOCUS_RING, ErpFormDialog, ErpFormField, ErpFormSummaryRow } from "@/components/ui/erp-form-dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormattedNumberInput } from "@/components/formatted-number-input";
import { cn } from "@/lib/utils";

import { Spinner } from "@/components/ui/spinner";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import { useI18n } from "@/components/language-provider";

type CatalogItem = { id: string; name: string; sku: string };

/** ur-ar: RTL placeholder when empty; LTR for ASCII catalog lines (SKU · name). */
function resolveItemLineComboboxDir(
  locale: string,
  value: string
): "rtl" | "ltr" | "auto" | undefined {
  if (locale !== "ur-ar") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return "rtl";
  if (/\s·\s/.test(trimmed) && /^[\x00-\x7F]+$/.test(trimmed)) return "ltr";
  const hasArabic = /[\u0600-\u06FF\u0750-\u077F]/.test(trimmed);
  const hasLatin = /[A-Za-z]/.test(trimmed);
  if (hasArabic && !hasLatin) return "rtl";
  if (hasLatin && !hasArabic) return "ltr";
  return "auto";
}

export function ItemLineCombobox({
  value,
  items,
  onDescriptionChange,
  onSelectItem,
  onCommit,
  onItemCreated,
  enableQuickAdd = false,
  documentContext,
  defaultTaxRate = 18,
  defaultHsCode = "",
  defaultSaleRate = 0,
  placeholder: placeholderProp,
  "aria-label": ariaLabel,
  className,
  inputClassName,
  prominent = false,
  showLabel = false,
  disabled = false,
  multiline = false,
  loading = false,
}: {
  value: string;
  items: CatalogItem[];
  onDescriptionChange: (value: string) => void;
  onSelectItem: (itemId: string) => void;
  onCommit?: () => void;
  onItemCreated?: (item: CatalogItemRecord) => void;
  enableQuickAdd?: boolean;
  documentContext?: { type: string; id?: string };
  defaultTaxRate?: number;
  defaultHsCode?: string;
  defaultSaleRate?: number;
  placeholder?: string;
  "aria-label"?: string;
  className?: string;
  inputClassName?: string;
  prominent?: boolean;
  showLabel?: false | boolean;
  disabled?: boolean;
  multiline?: boolean;
  /** Catalog is still loading. Keep the menu closed so an empty list is not mistaken for no items. */
  loading?: boolean;
}) {
  const { t, locale } = useI18n();
  const dialogRtl = locale === "ur-ar";
  const textInputDir = locale === "ur-ar" ? "auto" : undefined;
  const placeholder = loading ? t("loading.menu") : (placeholderProp ?? t("invoice.itemPlaceholder"));
  const anchorRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const commitTimerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const [addOpen, setAddOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [newName, setNewName] = useState("");
  const [newSku, setNewSku] = useState("");
  const [newHsCode, setNewHsCode] = useState(defaultHsCode);
  const [newSaleRate, setNewSaleRate] = useState(defaultSaleRate);
  const [newTaxRate, setNewTaxRate] = useState(defaultTaxRate);
  const [newTrackStock, setNewTrackStock] = useState(false);
  const [newShowItemNumber, setNewShowItemNumber] = useState(false);
  /** Item number wording and the show-on-invoice checkbox apply to sales invoices only. */
  const isSalesInvoiceDoc = documentContext?.type === "sale_invoice" || documentContext?.type === "sale_invoice_nontax";
  const [newStockQty, setNewStockQty] = useState(0);
  const [quickHsLookupPending, setQuickHsLookupPending] = useState(false);
  const quickHsManual = useRef(false);
  const quickHsTimerRef = useRef<number | null>(null);
  const quickAddDialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    if (!addOpen) return;
    const name = newName.trim();
    if (name.length < 3 || quickHsManual.current) {
      setQuickHsLookupPending(false);
      return;
    }
    setQuickHsLookupPending(true);
    if (quickHsTimerRef.current) window.clearTimeout(quickHsTimerRef.current);
    quickHsTimerRef.current = window.setTimeout(() => {
      quickHsTimerRef.current = null;
      void (async () => {
        try {
          const result = await lookupHsCodeForItemName(name);
          if (quickHsManual.current || !result?.hsCode) return;
          setNewHsCode((current) => {
            const next = normalizeFbrHsCode(result.hsCode);
            const prev = normalizeFbrHsCode(current);
            return next && next !== prev ? result.hsCode : current;
          });
        } catch {
          /* best-effort */
        } finally {
          setQuickHsLookupPending(false);
        }
      })();
    }, 450);
    return () => {
      if (quickHsTimerRef.current) {
        window.clearTimeout(quickHsTimerRef.current);
        quickHsTimerRef.current = null;
      }
    };
  }, [addOpen, newName]);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!multiline || !textarea) return;
    function resize() {
      if (!textarea) return;
      textarea.style.height = "auto";
      const border = textarea.offsetHeight - textarea.clientHeight;
      textarea.style.height = `${textarea.scrollHeight + border}px`;
    }
    resize();
    let width = textarea.getBoundingClientRect().width;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === width) return;
      width = entry.contentRect.width;
      resize();
    });
    observer.observe(textarea);
    return () => observer.disconnect();
  }, [multiline, query]);

  const uniqueItems = useMemo(() => {
    const seen = new Set<string>();
    return items.filter((it) => {
      const key = catalogItemKey(it);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return uniqueItems.slice(0, 12);
    return uniqueItems
      .filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          it.sku.toLowerCase().includes(q) ||
          `${it.sku} · ${it.name}`.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [uniqueItems, query]);

  const showList = !disabled && !loading && open && (filtered.length > 0 || enableQuickAdd);

  // Match the dropdown to the input's width, but never past the right edge of the invoice card.
  const [popupWidth, setPopupWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!showList || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const card = anchor.closest<HTMLElement>(".invoice-line-container");
    const cardRight = card ? card.getBoundingClientRect().right : window.innerWidth - 16;
    const room = cardRight - rect.left - 8;
    setPopupWidth(Math.max(0, Math.min(rect.width, room)));
  }, [showList]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (anchorRef.current?.contains(target)) return;
      if (popupRef.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  function scheduleCommit() {
    if (commitTimerRef.current) window.clearTimeout(commitTimerRef.current);
    commitTimerRef.current = window.setTimeout(() => {
      commitTimerRef.current = null;
      onCommit?.();
    }, 200);
  }

  function cancelScheduledCommit() {
    if (commitTimerRef.current) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
  }

  function openAddDialog() {
    cancelScheduledCommit();
    const { itemCode, description } = parseTypedLabel(query);
    quickHsManual.current = false;
    setQuickHsLookupPending(false);
    setNewName(description || query.trim());
    setNewSku(itemCode);
    setNewHsCode(defaultHsCode);
    setNewSaleRate(defaultSaleRate);
    setNewTaxRate(defaultTaxRate);
    setNewTrackStock(false);
    setNewShowItemNumber(false);
    setNewStockQty(0);
    setOpen(false);
    setAddOpen(true);
  }

  async function resolveQuickAddHsCode(name: string) {
    if (quickHsManual.current) return newHsCode.trim();
    try {
      const result = await lookupHsCodeForItemName(name);
      if (result?.hsCode) {
        const next = normalizeFbrHsCode(result.hsCode);
        const current = normalizeFbrHsCode(newHsCode);
        if (next && next !== current) setNewHsCode(result.hsCode);
        return result.hsCode;
      }
    } catch {
      /* best-effort */
    }
    return newHsCode.trim();
  }

  function handleSaveNewItem() {
    const name = newName.trim();
    if (!name) {
      toast.error(t("catalog.quickAdd.errorNameRequired"));
      return;
    }
    startTransition(async () => {
      try {
        const hsCode = await resolveQuickAddHsCode(name);
        const item = await createCatalogItemQuick({
          name,
          sku: newSku.trim() || undefined,
          hsCode: hsCode || undefined,
          saleRate: newSaleRate,
          taxRate: newTaxRate,
          qtyPricingEnabled: newTrackStock,
          qtyPricingQty: newTrackStock ? newStockQty : undefined,
          showItemNumberOnInvoice: isSalesInvoiceDoc ? newShowItemNumber : undefined,
        }, documentContext);
        onItemCreated?.(item);
        onSelectItem(item.id);
        setQuery(`${item.sku} · ${item.name}`);
        setAddOpen(false);
        toast.success(t("catalog.quickAdd.successAdded"));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("catalog.quickAdd.errorCreate"));
      }
    });
  }

  function handleQuickAddArrowNavigation(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    const dialog = quickAddDialogRef.current;
    if (!dialog) return;
    const controls = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), button:not([disabled]):not([data-slot="dialog-close"])'
      )
    ).filter((control) => control.getClientRects().length > 0);
    if (!controls.length) return;

    const currentIndex = controls.indexOf(document.activeElement as HTMLElement);
    const direction = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex = currentIndex < 0
      ? direction > 0 ? 0 : controls.length - 1
      : (currentIndex + direction + controls.length) % controls.length;

    event.preventDefault();
    event.stopPropagation();
    controls[nextIndex]?.focus();
  }

  function selectItem(it: CatalogItem) {
    cancelScheduledCommit();
    onSelectItem(it.id);
    setQuery(`${it.sku} · ${it.name}`);
    setOpen(false);
    onCommit?.();
  }

  const comboboxInputDir = resolveItemLineComboboxDir(locale, query);
  const comboboxForceLtr = locale !== "ur-ar";
  const comboboxUrduRtl = locale === "ur-ar" && comboboxInputDir === "rtl";

  const inputProps = {
    disabled,
    readOnly: loading || undefined,
    "aria-busy": loading || undefined,
    value: query,
    role: "combobox",
    "aria-expanded": showList,
    "aria-autocomplete": "list" as const,
    "aria-label": ariaLabel,
    placeholder,
    title: query,
    ...(comboboxInputDir ? { dir: comboboxInputDir } : {}),
    className: cn(
      "item-line-combobox-input",
      "[overflow-wrap:anywhere]",
      multiline
        ? "min-h-11 resize-none overflow-hidden rounded-xl px-3 py-2.5 text-sm leading-6"
        : prominent
          ? "h-11 rounded-xl border-2 border-[var(--color-forest)]/35 bg-[var(--color-field)] px-3 text-sm font-medium shadow-sm placeholder:font-normal placeholder:text-[var(--color-muted-on-field)] focus-visible:border-[var(--color-forest)] focus-visible:ring-4 focus-visible:ring-[var(--color-forest)]/15"
          : "h-8 min-w-0 px-2 text-sm",
      comboboxUrduRtl && "text-right placeholder:text-right",
      loading && "pe-8",
      inputClassName
    ),
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const next = event.target.value;
      setQuery(next);
      onDescriptionChange(next);
      setOpen(true);
    },
    onFocus: () => setOpen(true),
    onBlur: () => scheduleCommit(),
    onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "ArrowDown" && showList && (!multiline || event.altKey)) {
        event.preventDefault();
        listRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    },
  };

  return (
    <>
      <PopoverPrimitive.Root open={showList} onOpenChange={(next, details) => {
        if (details.event.target instanceof Node && anchorRef.current?.contains(details.event.target)) return;
        setOpen(next);
      }}>
      <div ref={anchorRef} className={cn("item-line-combobox relative w-full min-w-0", className)}>
        {showLabel ? (
          <span className="mb-1 block text-xs font-semibold text-[var(--color-ink)]">{t("catalog.quickAdd.itemLabel")}</span>
        ) : null}
        <div className="relative min-w-0">
          {multiline ? (
            <Textarea ref={textareaRef} rows={1} data-ltr={comboboxForceLtr || undefined} {...inputProps} />
          ) : (
            <Input data-ltr={comboboxForceLtr || undefined} {...inputProps} />
          )}
          {loading ? (
            <Spinner className="pointer-events-none absolute end-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          ) : null}
        </div>
      </div>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner anchor={anchorRef} side="bottom" align="start" sideOffset={4} collisionPadding={12} collisionAvoidance={{ side: "none", align: "shift", fallbackAxisSide: "none" }} className="isolate z-[200]">
          <PopoverPrimitive.Popup
            ref={popupRef}
            initialFocus={false}
            finalFocus={false}
            style={popupWidth ? { width: `${Math.min(popupWidth, window.innerWidth - 32)}px` } : undefined}
            className="flex max-h-[min(22rem,var(--available-height))] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg outline-none"
          >
            {/* Same menu as the client picker: a search field, a square plus button beside it, then the list. */}
            <div className="flex shrink-0 items-center gap-2 border-b border-border/70 p-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <input
                  type="text"
                  dir="auto"
                  value={query}
                  placeholder={t("catalog.searchItems")}
                  aria-label={t("catalog.searchItems")}
                  autoComplete="off"
                  disabled={disabled}
                  onChange={(event) => {
                    const next = event.target.value;
                    setQuery(next);
                    onDescriptionChange(next);
                    setOpen(true);
                  }}
                  onFocus={cancelScheduledCommit}
                  onBlur={scheduleCommit}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setOpen(false);
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      listRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
                    }
                  }}
                  className="h-11 w-full rounded-xl border border-border bg-background ps-9 pe-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
                />
              </div>
              {enableQuickAdd ? (
                <button
                  type="button"
                  aria-label={t("catalog.addNewItem")}
                  title={t("catalog.addNewItem")}
                  disabled={disabled}
                  onClick={openAddDialog}
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <ul ref={listRef} role="listbox" aria-label={ariaLabel || t("catalog.itemsListAria")} className="scrollbar-hide min-h-0 flex-1 overflow-y-auto p-1" onMouseDown={(event) => { event.preventDefault(); cancelScheduledCommit(); }} onKeyDown={(event) => {
              if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
              event.preventDefault();
              const buttons = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>("button") || []);
              const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
              buttons[(current + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
            }}>
              {filtered.map((it) => {
                const isSelected = query === `${it.sku} · ${it.name}`;
                return (
                  <li key={it.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      className={cn(
                        "flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 py-2.5 text-start text-sm transition-colors outline-none hover:bg-accent hover:font-bold hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground",
                        isSelected && "bg-accent/80 text-accent-foreground"
                      )}
                      onClick={() => selectItem(it)}
                    >
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        <span className="text-muted-foreground">{it.sku}</span>
                        <span> · {it.name}</span>
                      </span>
                      {isSelected ? <Check className="size-4 shrink-0" aria-hidden="true" /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
            {enableQuickAdd && filtered.length === 0 ? (
              <div role="status" className="px-4 py-4 text-center text-sm text-muted-foreground">{t("catalog.noItemsFound")}</div>
            ) : null}
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>

      {enableQuickAdd ? (
        <ErpFormDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          contentRef={quickAddDialogRef}
          dir={dialogRtl ? "rtl" : undefined}
          onKeyDown={handleQuickAddArrowNavigation}
          title={t("catalog.quickAdd.title")}
          cancelLabel={t("common.cancel")}
          submitLabel={t("catalog.quickAdd.saveAndSelect")}
          busyLabel={t("catalog.quickAdd.saving")}
          busy={pending}
          submitDisabled={!newName.trim()}
          onSubmit={handleSaveNewItem}
          aside={
            <div className="flex flex-col gap-5 md:gap-6">
              <div className="flex items-center gap-3">
                <div aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-[var(--color-lime)] text-[#1d2b24]">
                  <Package className="size-6" strokeWidth={1.9} />
                </div>
                <div className="min-w-0">
                  <p className="break-words text-base font-semibold leading-tight">{newName.trim() || "New item"}</p>
                  <p className="mt-0.5 text-[13px] tabular-nums text-white/80" dir="ltr">{newSku.trim() || "Item number auto-assigned"}</p>
                </div>
              </div>
              <div className="rounded-2xl bg-white/10 px-4 py-1.5 divide-y divide-white/15">
                <ErpFormSummaryRow label="Tax" value={`${newTaxRate || 0}%`} />
                <ErpFormSummaryRow label="HS code" value={newHsCode.trim() || "—"} />
                <ErpFormSummaryRow label="Stock" value={newTrackStock ? newStockQty.toLocaleString("en-US") : "Not tracked"} />
              </div>
              <div className="md:mt-auto">
                <p className="mb-2.5 text-[13px] font-semibold">Default sale rate</p>
                <div className="flex items-baseline gap-2.5 border-b-2 border-white/35 pb-2 focus-within:border-[var(--color-lime)]">
                  <span className="text-base font-semibold text-white/80">PKR</span>
                  <span className="min-w-0 flex-1 break-all text-[30px] font-semibold tracking-tight tabular-nums" dir="ltr">
                    {newSaleRate ? newSaleRate.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "0"}
                  </span>
                </div>
              </div>
            </div>
          }
        >
          <ErpFormField label={t("catalog.quickAdd.nameLabel")} htmlFor="quick-item-name">
            <Input
              id="quick-item-name"
              dir={textInputDir}
              className={ERP_FORM_FIELD}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("catalog.quickAdd.namePlaceholder")}
              autoComplete="off"
              autoFocus
            />
          </ErpFormField>
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <ErpFormField label={isSalesInvoiceDoc ? t("catalog.quickAdd.itemNumberLabel") : t("catalog.quickAdd.skuLabel")} htmlFor="quick-item-sku">
              <Input
                id="quick-item-sku"
                data-ltr
                className={cn(ERP_FORM_FIELD, "invoice-amount-ltr")}
                value={newSku}
                onChange={(e) => setNewSku(e.target.value)}
                placeholder={t("catalog.quickAdd.skuPlaceholder")}
                autoComplete="off"
              />
            </ErpFormField>
            <ErpFormField label={t("invoice.col.hs")} htmlFor="quick-item-hs">
              <div className="relative min-w-0">
                <Input
                  id="quick-item-hs"
                  data-ltr
                  inputMode="decimal"
                  value={newHsCode}
                  onChange={(e) => {
                    quickHsManual.current = true;
                    setNewHsCode(e.target.value.replace(/[^\d.]/g, "").slice(0, 12));
                  }}
                  className={cn(
                    ERP_FORM_FIELD,
                    "invoice-amount-ltr ltr-isolate tabular-nums text-start",
                    quickHsLookupPending && "text-transparent caret-transparent"
                  )}
                  placeholder={quickHsLookupPending ? "" : t("catalog.quickAdd.hsPlaceholder")}
                  aria-busy={quickHsLookupPending || undefined}
                  autoComplete="off"
                />
                {quickHsLookupPending ? (
                  <div
                    className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 rounded-[14px] bg-[var(--color-field)]"
                    aria-hidden
                  >
                    <Spinner className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="text-[12px] text-muted-foreground">{t("invoice.checking")}</span>
                  </div>
                ) : null}
              </div>
            </ErpFormField>
          </div>
          {isSalesInvoiceDoc ? (
            <button
              type="button"
              role="switch"
              aria-checked={newShowItemNumber}
              onClick={() => setNewShowItemNumber((v) => !v)}
              className={cn(
                "flex min-h-[52px] w-full items-center gap-3 rounded-[14px] border px-4 text-start text-sm font-semibold transition-colors",
                ERP_FORM_FOCUS_RING,
                newShowItemNumber ? cn("text-[var(--color-forest)] dark:text-foreground", ERP_FORM_CHOICE_ON) : "border-border bg-card hover:bg-[var(--color-field)]",
              )}
            >
              <span aria-hidden="true" className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", newShowItemNumber ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-[var(--color-on-forest)]" : "border-[#8c938c]")}>
                {newShowItemNumber ? <Check className="size-3" strokeWidth={3} /> : null}
              </span>
              {t("catalog.quickAdd.showItemNumberOnInvoice")}
            </button>
          ) : null}
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <ErpFormField label={t("invoice.col.tax")} htmlFor="quick-item-tax">
              <Input
                id="quick-item-tax"
                data-ltr
                type="number"
                inputMode="decimal"
                value={newTaxRate}
                min={0}
                max={100}
                onChange={(e) => setNewTaxRate(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                className={cn(ERP_FORM_FIELD, "invoice-amount-ltr ltr-isolate tabular-nums text-start")}
                autoComplete="off"
              />
            </ErpFormField>
            <ErpFormField label="Quantity" htmlFor="quick-item-stock" optional>
              <FormattedNumberInput
                id="quick-item-stock"
                value={newStockQty}
                onChange={(value) => { setNewStockQty(value); setNewTrackStock(value > 0); }}
                className={cn(ERP_FORM_FIELD, "invoice-amount-ltr ltr-isolate tabular-nums text-start")}
              />
            </ErpFormField>
          </div>
          <ErpFormField label={t("catalog.quickAdd.defaultSaleRate")} htmlFor="quick-item-rate">
            <FormattedNumberInput
              id="quick-item-rate"
              allowDecimals
              data-ltr
              value={newSaleRate}
              onChange={setNewSaleRate}
              aria-label={t("catalog.quickAdd.defaultSaleRate")}
              className={cn(ERP_FORM_FIELD, "invoice-amount-ltr ltr-isolate tabular-nums text-start")}
            />
          </ErpFormField>
        </ErpFormDialog>
      ) : null}
    </>
  );
}

function parseTypedLabel(value: string) {
  if (value.includes(" · ")) {
    const [code, ...rest] = value.split(" · ");
    return { itemCode: code.trim(), description: rest.join(" · ").trim() };
  }
  return { itemCode: "", description: value.trim() };
}
