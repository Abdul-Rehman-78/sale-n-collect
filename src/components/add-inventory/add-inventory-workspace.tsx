"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, ClipboardPaste, PackagePlus, Plus, Trash2 } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import {
  bulkAddInventoryItems,
  type AddInventoryHsSuggestion,
  type BulkAddInventoryRowResult,
} from "@/actions/add-inventory";
import { lookupHsCodeForItemName, lookupHsCodesForItemNames } from "@/actions/fbr-hs-lookup";
import { AddInventoryNameField } from "@/components/add-inventory/add-inventory-name-field";
import {
  ADD_INVENTORY_HS_DEBOUNCE_MS,
  ADD_INVENTORY_INITIAL_ROWS,
  ADD_INVENTORY_MAX_ROWS,
  DebouncedRowHsLookup,
  applyCatalogSuggestion,
  applyHsColumnPaste,
  applyHsSuggestion,
  applyNameColumnPaste,
  applyRateColumnPaste,
  catalogSuggestionHint,
  emptyAddInventoryGridDraft,
  gridRowHasContent,
  isMultiCellInventoryPaste,
  nextStockToggle,
  splitInventoryPasteLines,
  type InventoryCatalogSuggestion,
} from "@/lib/add-inventory-grid";
import { Button } from "@/components/ui/button";
import { HsCodeInput } from "@/components/hs-code/hs-code-input";
import { CatalogDecimalInput } from "@/components/items/decimal-input";
import { ITEM_ACTION, ITEM_CONTROL } from "@/components/items/workspace-panel";
import { PlatformTableShell } from "@/components/platform/platform-table";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

type RowStatus = "idle" | "hs-loading" | "ready" | "saved" | "skipped" | "failed";

type DraftRow = {
  id: string;
  name: string;
  saleRate: number;
  qtyPricingEnabled: boolean;
  qtyPricingQty: number;
  hsCode: string;
  hsManual: boolean;
  catalogMatchName?: string;
  catalogMatchSku?: string;
  status: RowStatus;
  message?: string;
};

type PasteColumn = "name" | "rate";

const INITIAL_ROW_COUNT = ADD_INVENTORY_INITIAL_ROWS;
const MAX_ROWS = ADD_INVENTORY_MAX_ROWS;
/** Matches the ERP desktop breakpoint (`md`). Phones keep normal field editing. */
const DESKTOP_GRID_QUERY = "(min-width: 768px)";
const COLUMN_ORDER = ["name", "rate", "stock", "qty", "hs"] as const;

type GridColumnName = (typeof COLUMN_ORDER)[number];

function enabledColumn(row: HTMLTableRowElement, column: string) {
  const el = row.querySelector<HTMLElement>(`[data-add-inv-col="${column}"]`);
  if (!el || isDisabledControl(el)) return null;
  return el;
}

function focusMarkedCell(rowId: string, column: GridColumnName) {
  const row = document.querySelector<HTMLTableRowElement>(`tr[data-add-inv-row="${CSS.escape(rowId)}"]`);
  if (!row) return;
  const el = enabledColumn(row, column) ?? (column === "qty" ? enabledColumn(row, "stock") : null);
  if (el) focusGridColumn(el);
}

function focusVertical(current: HTMLTableRowElement, column: string, direction: 1 | -1) {
  let row: Element | null = current;
  while (row) {
    row = direction > 0 ? row.nextElementSibling : row.previousElementSibling;
    if (!(row instanceof HTMLTableRowElement) || row.parentElement !== current.parentElement) return false;
    const target = enabledColumn(row, column) ?? (column === "qty" ? enabledColumn(row, "stock") : null);
    if (target) {
      focusGridColumn(target);
      return true;
    }
  }
  return false;
}

function gridControl(event: ReactKeyboardEvent<HTMLTableRowElement>) {
  const origin = event.nativeEvent.composedPath()[0];
  if (!(origin instanceof Element)) return null;
  const control = origin.closest("[data-add-inv-col]");
  if (!(control instanceof HTMLElement) || control.closest("tr") !== event.currentTarget) return null;
  return control;
}

function isImeKey(event: { nativeEvent: KeyboardEvent; keyCode: number }) {
  return event.nativeEvent.isComposing || event.keyCode === 229;
}

function isDisabledControl(el: HTMLElement) {
  if (el instanceof HTMLInputElement || el instanceof HTMLButtonElement) return el.disabled;
  return el.getAttribute("aria-disabled") === "true" || el.hasAttribute("data-disabled");
}

function rowColumns(row: HTMLTableRowElement) {
  const columns: HTMLElement[] = [];
  for (const col of COLUMN_ORDER) {
    const el = row.querySelector<HTMLElement>(`[data-add-inv-col="${col}"]`);
    if (el && !isDisabledControl(el)) columns.push(el);
  }
  return columns;
}

/** Left/Right change columns at the field edges. A caret in the middle of the text still moves inside it. */
function caretLeavesField(input: HTMLInputElement, key: "ArrowLeft" | "ArrowRight") {
  const start = input.selectionStart;
  const end = input.selectionEnd;
  if (start == null || end == null) return false;
  const length = input.value.length;
  if (start === 0 && end === length) return true;
  if (key === "ArrowLeft") return start === 0 && end === 0;
  return start === length && end === length;
}

function focusGridColumn(el: HTMLElement) {
  el.focus();
  el.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (el instanceof HTMLInputElement && el.type !== "checkbox") el.select();
}

function emptyRowFields(): Omit<DraftRow, "id"> {
  return { ...emptyAddInventoryGridDraft(), status: "idle" };
}

function rowHasContent(row: DraftRow) {
  return gridRowHasContent(row);
}

function rowShouldSubmit(row: DraftRow) {
  if (row.status === "saved") return false;
  return rowHasContent(row);
}

export function AddInventoryWorkspace({
  canSave,
  headerActive = true,
  actionsTarget = null,
}: {
  canSave: boolean;
  headerActive?: boolean;
  /** Tab-row slot where the Save to catalog button renders (portal). */
  actionsTarget?: HTMLElement | null;
}) {
  const router = useRouter();
  const rowIdSeq = useRef(INITIAL_ROW_COUNT);
  const makeRow = useCallback((): DraftRow => {
    rowIdSeq.current += 1;
    return { id: `add-inv-${rowIdSeq.current}`, ...emptyRowFields() };
  }, []);
  const [rows, setRows] = useState<DraftRow[]>(() =>
    Array.from({ length: INITIAL_ROW_COUNT }, (_, index) => ({
      id: `add-inv-${index}`,
      ...emptyRowFields(),
    })),
  );
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const [pending, start] = useTransition();
  const hsManual = useRef(new Set<string>());
  const hsTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const hsGate = useRef(new DebouncedRowHsLookup(ADD_INVENTORY_HS_DEBOUNCE_MS));
  const focusCellRef = useRef<{ rowId: string; column: GridColumnName } | null>(null);

  const filledCount = useMemo(
    () => rows.filter((row) => row.name.trim().length > 0).length,
    [rows],
  );

  const submitCount = useMemo(() => rows.filter(rowShouldSubmit).length, [rows]);

  const updateRow = useCallback((id: string, patch: Partial<DraftRow>) => {
    setRows((previous) =>
      previous.map((row) => {
        if (row.id !== id) return row;
        const next: DraftRow = { ...row, ...patch };
        if (!("status" in patch)) next.status = "idle";
        if (!("message" in patch)) next.message = undefined;
        return next;
      }),
    );
  }, []);

  const clearHsTimer = useCallback((id: string) => {
    const existing = hsTimers.current.get(id);
    if (existing) clearTimeout(existing);
    hsTimers.current.delete(id);
  }, []);

  const cancelHsLookup = useCallback((id: string) => {
    clearHsTimer(id);
    hsGate.current.cancel(id);
  }, [clearHsTimer]);

  const scheduleHsLookup = useCallback(
    (id: string, name: string) => {
      const plan = hsGate.current.schedule(id, name, hsManual.current.has(id));
      if (plan.action === "ignored") return;
      if (plan.action === "cleared") {
        clearHsTimer(id);
        setRows((previous) =>
          previous.map((row) =>
            row.id === id && (row.status === "idle" || row.status === "hs-loading" || row.status === "ready")
              ? { ...row, hsCode: row.hsManual ? row.hsCode : "", status: "idle" }
              : row,
          ),
        );
        return;
      }

      updateRow(id, { status: "hs-loading" });
      clearHsTimer(id);
      const { version, name: trimmed, delayMs } = plan;

      hsTimers.current.set(
        id,
        setTimeout(async () => {
          hsTimers.current.delete(id);
          try {
            const result = await lookupHsCodeForItemName(trimmed);
            if (!hsGate.current.accepts(id, version, hsManual.current.has(id))) return;
            const hsCode = result?.hsCode ?? "";
            setRows((previous) =>
              previous.map((row) =>
                row.id === id && (row.status === "idle" || row.status === "hs-loading")
                  ? { ...row, hsCode, status: hsCode ? "ready" : "idle", message: undefined }
                  : row,
              ),
            );
          } catch {
            if (hsGate.current.accepts(id, version, hsManual.current.has(id))) {
              setRows((previous) =>
                previous.map((row) =>
                  row.id === id && row.status === "hs-loading" ? { ...row, status: "idle" } : row,
                ),
              );
            }
          }
        }, delayMs),
      );
    },
    [clearHsTimer, updateRow],
  );

  const scheduleHsForPastedRows = useCallback(
    (pastedRows: Array<{ id: string; name: string }>) => {
      const candidates = pastedRows.filter((entry) => entry.name.trim().length >= 3 && !hsManual.current.has(entry.id));
      if (candidates.length === 0) return;
      if (candidates.length === 1) {
        scheduleHsLookup(candidates[0]!.id, candidates[0]!.name);
        return;
      }

      const planned: Array<{ id: string; name: string; version: number }> = [];
      for (const entry of candidates) {
        clearHsTimer(entry.id);
        const plan = hsGate.current.schedule(entry.id, entry.name, hsManual.current.has(entry.id));
        if (plan.action === "schedule") {
          planned.push({ id: entry.id, name: plan.name, version: plan.version });
        }
      }
      if (!planned.length) return;

      const loadingIds = new Set(planned.map((entry) => entry.id));
      setRows((previous) =>
        previous.map((row) =>
          loadingIds.has(row.id) ? { ...row, status: "hs-loading", message: undefined } : row,
        ),
      );

      void (async () => {
        try {
          const resolvedCodes = new Map<string, string>();
          for (let offset = 0; offset < planned.length; offset += 100) {
            const chunk = planned.slice(offset, offset + 100);
            const results = await lookupHsCodesForItemNames(chunk.map((entry) => entry.name));
            chunk.forEach((entry, index) => {
              const hsCode = results[index]?.hsCode ?? "";
              resolvedCodes.set(entry.id, hsCode);
            });
          }

          const accepted = new Map<string, string>();
          for (const entry of planned) {
            if (hsGate.current.accepts(entry.id, entry.version, hsManual.current.has(entry.id))) {
              accepted.set(entry.id, resolvedCodes.get(entry.id) ?? "");
            }
          }
          if (!accepted.size) return;

          setRows((previous) =>
            previous.map((row) => {
              if (!accepted.has(row.id)) return row;
              if (row.status !== "idle" && row.status !== "hs-loading") return row;
              const hsCode = accepted.get(row.id) ?? "";
              return { ...row, hsCode, status: hsCode ? "ready" : "idle", message: undefined };
            }),
          );
        } catch {
          const resetIds = new Set(
            planned
              .filter((entry) => hsGate.current.accepts(entry.id, entry.version, hsManual.current.has(entry.id)))
              .map((entry) => entry.id),
          );
          if (!resetIds.size) return;
          setRows((previous) =>
            previous.map((row) =>
              resetIds.has(row.id) && row.status === "hs-loading" ? { ...row, status: "idle" } : row,
            ),
          );
        }
      })();
    },
    [clearHsTimer, scheduleHsLookup],
  );

  useEffect(() => {
    const timers = hsTimers.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const target = focusCellRef.current;
    if (!target) return;
    focusCellRef.current = null;
    if (window.matchMedia(DESKTOP_GRID_QUERY).matches) {
      focusMarkedCell(target.rowId, target.column);
    } else {
      document.getElementById(`add-inv-mobile-name-${target.rowId}`)?.focus();
    }
  }, [rows]);

  function addRows(count = 1) {
    const current = rowsRef.current;
    const room = MAX_ROWS - current.length;
    if (room <= 0) return;
    const created: DraftRow[] = [];
    for (let i = 0; i < Math.min(count, room); i += 1) {
      created.push(makeRow());
    }
    const lastId = created.at(-1)?.id;
    if (lastId) focusCellRef.current = { rowId: lastId, column: "name" };
    setRows((previous) => {
      if (previous.length >= MAX_ROWS) return previous;
      return [...previous, ...created].slice(0, MAX_ROWS);
    });
  }

  function insertRowAfter(rowIndex: number) {
    if (rowsRef.current.length >= MAX_ROWS) return;
    const row = makeRow();
    focusCellRef.current = { rowId: row.id, column: "name" };
    setRows((previous) => {
      if (previous.length >= MAX_ROWS) return previous;
      const next = previous.slice();
      next.splice(Math.min(rowIndex + 1, next.length), 0, row);
      return next;
    });
  }

  function toggleStock(row: DraftRow) {
    if (pending || row.status === "saved") return;
    const enabled = !row.qtyPricingEnabled;
    focusCellRef.current = { rowId: row.id, column: "stock" };
    updateRow(row.id, {
      qtyPricingEnabled: enabled,
      qtyPricingQty: enabled && row.qtyPricingQty > 0 ? row.qtyPricingQty : 0,
    });
  }

  function handleDesktopRowKeyDown(event: ReactKeyboardEvent<HTMLTableRowElement>, rowIndex: number) {
    if (isImeKey(event)) return;
    if (!window.matchMedia(DESKTOP_GRID_QUERY).matches) return;

    if (event.key === "Enter") {
      if (event.shiftKey || event.repeat) return;
      const control = gridControl(event);
      if (control?.getAttribute("data-add-inv-col") === "stock") {
        event.preventDefault();
        const row = rows[rowIndex];
        if (row) toggleStock(row);
        return;
      }
      const target = event.target;
      if (!(target instanceof HTMLInputElement) || target.type === "checkbox" || target.disabled) return;
      event.preventDefault();
      if (pending || rows.length >= MAX_ROWS) return;
      insertRowAfter(rowIndex);
      return;
    }

    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      const control = gridControl(event);
      const column = control?.getAttribute("data-add-inv-col");
      if (!control || !column) return;
      const moved = focusVertical(event.currentTarget, column, event.key === "ArrowDown" ? 1 : -1);
      if (!moved) return;
      event.preventDefault();
      return;
    }

    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const control = gridControl(event);
    if (!control) return;
    if (
      control instanceof HTMLInputElement &&
      control.type !== "checkbox" &&
      !caretLeavesField(control, event.key)
    ) {
      return;
    }

    const columns = rowColumns(event.currentTarget);
    const index = columns.indexOf(control);
    if (index < 0) return;
    const next = columns[index + (event.key === "ArrowRight" ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    focusGridColumn(next);
  }

  function removeRow(id: string) {
    cancelHsLookup(id);
    hsManual.current.delete(id);
    const replacement = rowsRef.current.length <= 1 ? makeRow() : null;
    setRows((previous) => {
      const filtered = previous.filter((row) => row.id !== id);
      return filtered.length ? filtered : [replacement ?? makeRow()];
    });
  }

  function applyGridPaste(text: string, startRowIndex: number, column: PasteColumn) {
    const lines = splitInventoryPasteLines(text);
    if (!lines.length) return;

    const next = [...rowsRef.current];
    const pastedRows: Array<{ id: string; name: string }> = [];
    let rowIndex = startRowIndex;

    for (const line of lines) {
      const cells = line.split("\t");
      while (rowIndex >= next.length && next.length < MAX_ROWS) {
        next.push(makeRow());
      }
      if (rowIndex >= next.length) break;

      const current = next[rowIndex]!;
      const id = current.id;
      const pasted = column === "name" ? applyNameColumnPaste(current, cells) : applyRateColumnPaste(current, cells);
      if (column === "name") {
        hsManual.current.delete(id);
        cancelHsLookup(id);
      }
      const updatedRow: DraftRow = {
        ...current,
        ...pasted,
        ...(column === "name" ? { catalogMatchName: undefined, catalogMatchSku: undefined } : {}),
        status: "idle",
        message: undefined,
      };
      next[rowIndex] = updatedRow;
      if (column === "name") pastedRows.push({ id, name: updatedRow.name });
      rowIndex += 1;
    }

    setRows(next);
    if (column === "name") scheduleHsForPastedRows(pastedRows);
  }

  function applyHsPaste(text: string, startRowIndex: number) {
    const lines = splitInventoryPasteLines(text);
    if (!lines.length) return;

    const next = [...rowsRef.current];
    let rowIndex = startRowIndex;

    for (const line of lines) {
      while (rowIndex >= next.length && next.length < MAX_ROWS) {
        next.push(makeRow());
      }
      if (rowIndex >= next.length) break;

      const id = next[rowIndex]!.id;
      cancelHsLookup(id);
      hsManual.current.add(id);
      next[rowIndex] = {
        ...next[rowIndex]!,
        ...applyHsColumnPaste(next[rowIndex]!, line),
        status: "ready",
        message: undefined,
      };
      rowIndex += 1;
    }

    setRows(next);
  }

  function pickCatalog(id: string, hit: InventoryCatalogSuggestion) {
    const current = rows.find((row) => row.id === id);
    if (!current || current.status === "saved") return;
    const next = applyCatalogSuggestion(current, hit);
    if (next.hsManual) {
      hsManual.current.add(id);
      cancelHsLookup(id);
    } else {
      hsManual.current.delete(id);
    }
    updateRow(id, { ...next, status: "idle", message: undefined });
    if (!next.hsManual) scheduleHsLookup(id, next.name);
  }

  function pickHs(id: string, hit: AddInventoryHsSuggestion) {
    const current = rows.find((row) => row.id === id);
    if (!current || current.status === "saved") return;
    hsManual.current.add(id);
    cancelHsLookup(id);
    updateRow(id, { ...applyHsSuggestion(current, hit), status: "ready", message: undefined });
  }

  function handleSave() {
    const submittedRows = rows
      .map((row, rowIndex) => ({ row, rowIndex }))
      .filter(({ row }) => rowShouldSubmit(row));

    const payload = submittedRows.map(({ row, rowIndex }) => ({
      rowIndex,
      name: row.name.trim(),
      saleRate: row.saleRate > 0 ? row.saleRate : undefined,
      qtyPricingEnabled: row.qtyPricingEnabled,
      qtyPricingQty: row.qtyPricingEnabled ? row.qtyPricingQty : undefined,
      hsCode: row.hsCode.trim() || undefined,
      hsManual: row.hsManual,
    }));

    if (!payload.length) {
      toast.error("Enter at least one item name.");
      return;
    }

    // Cancel any in-flight HS lookups for submitted rows so delayed responses cannot clear save results.
    for (const { row } of submittedRows) cancelHsLookup(row.id);

    start(async () => {
      const result = await bulkAddInventoryItems(payload);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }

      const byIndex = new Map<number, BulkAddInventoryRowResult>();
      for (const row of result.results) byIndex.set(row.rowIndex, row);

      setRows((previous) =>
        previous.map((row, rowIndex) => {
          const outcome = byIndex.get(rowIndex);
          if (!outcome) return row;
          if (outcome.status === "created") {
            hsManual.current.delete(row.id);
            cancelHsLookup(row.id);
            return {
              ...row,
              name: row.name.trim(),
              hsManual: false,
              status: "saved",
              message: `Saved as ${outcome.sku}`,
            };
          }
          return {
            ...row,
            status: outcome.status === "skipped" ? "skipped" : "failed",
            message: outcome.message,
          };
        }),
      );

      if (result.created > 0) {
        toast.success(
          `${result.created.toLocaleString()} item${result.created === 1 ? "" : "s"} added to catalog.`,
        );
        router.refresh();
      } else {
        toast.message("No new items were added.", {
          description: "Existing names were skipped or rows need correction.",
        });
      }
    });
  }

  /** Pill on the last row: collapsed to an icon until rows are ready, then expands to show the label. */
  const reduceMotion = useReducedMotion();
  const saveExpanded = pending || submitCount > 0;
  const saveButton = (
    <motion.button
      layout
      type="button"
      aria-label={pending ? "Saving" : "Save to catalog"}
      disabled={pending || !canSave || submitCount === 0}
      onClick={handleSave}
      transition={{ layout: { duration: reduceMotion ? 0 : 0.32, ease: [0.2, 0.8, 0.2, 1] } }}
      className={cn(
        ITEM_ACTION,
        "inline-flex h-11 shrink-0 items-center justify-center overflow-hidden rounded-full px-3.5 text-sm font-semibold disabled:opacity-60",
      )}
    >
      {pending ? <Spinner className="size-4 shrink-0" /> : <PackagePlus className="size-4 shrink-0" />}
      <AnimatePresence initial={false}>
        {saveExpanded ? (
          <motion.span
            key="save-label"
            initial={reduceMotion ? false : { opacity: 0, width: 0 }}
            animate={{ opacity: 1, width: "auto" }}
            exit={{ opacity: 0, width: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.2, 0.8, 0.2, 1] }}
            className="ml-2 inline-block overflow-hidden whitespace-nowrap"
          >
            {pending ? "Saving…" : "Save to catalog"}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </motion.button>
  );

  const skippedCount = rows.filter((row) => row.status === "skipped").length;
  const failedCount = rows.filter((row) => row.status === "failed").length;
  const trackedCount = rows.filter((row) => row.qtyPricingEnabled && rowHasContent(row)).length;

  return (
    <div
      className="erp-english-only-pane add-inventory-workspace flex flex-col gap-4 md:gap-6 xl:flex-row xl:items-start"
      dir="ltr"
      lang="en"
    >
      <div className="min-w-0 flex-1 rounded-3xl border border-[var(--color-border-subtle)] bg-card p-4 shadow-sm md:p-6">
        <div className="mb-4">
          <h1 className="text-lg font-semibold tracking-tight md:text-xl">Add inventory</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Type or paste up to {MAX_ROWS} items. Only the name is needed; everything else can be added later.
          </p>
        </div>

        <div className="mb-4 hidden items-center gap-4 rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)]/50 px-4 py-3.5 md:flex">
          <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--color-lime)] text-[var(--color-ink-solid)]">
            <ClipboardPaste className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">Paste from Excel or Google Sheets</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Copy cells in this order: Name, Sale rate. Then paste into the first cell.</p>
          </div>
        </div>

        {!canSave ? (
          <p className="mb-4 rounded-xl bg-[var(--color-field)] p-3 text-sm text-muted-foreground">
            You can prepare rows, but saving new catalog items requires Add Inventory save access.
          </p>
        ) : null}

        <div className="hidden md:block">
          <PlatformTableShell
            embedded
            className="erp-table-scroll overflow-auto"
            tableClassName="min-w-[600px] table-fixed"
            aria-label="Add inventory rows"
          >
            <colgroup>
              <col className="w-9" />
              <col />
              <col className="w-[9.5rem] sm:w-[10.25rem]" />
              <col className="w-12" />
              <col className="w-[5.5rem] sm:w-[6rem]" />
              <col className="w-[9rem] sm:w-[10rem]" />
              <col className="w-11" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm">
              <tr className="text-left text-xs font-medium text-muted-foreground">
                <th className="border-b border-[var(--color-border-subtle)] px-2 py-2.5 text-center">#</th>
                <th className="border-b border-[var(--color-border-subtle)] px-2 py-2.5">
                  Item name
                </th>
                <th className="border-b border-[var(--color-border-subtle)] px-2 py-2.5">
                  Sale rate (PKR)
                </th>
                <th className="border-b border-[var(--color-border-subtle)] px-1 py-2.5 text-center" title="Optional default stock quantity">
                  Stock
                </th>
                <th className="border-b border-[var(--color-border-subtle)] px-2 py-2.5">
                  Stock qty
                </th>
                <th className="border-b border-[var(--color-border-subtle)] px-2 py-2.5">
                  HS code
                </th>
                <th className="border-b border-[var(--color-border-subtle)] px-1 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr
                  key={row.id}
                  data-add-inv-row={row.id}
                  onKeyDown={(event) => handleDesktopRowKeyDown(event, index)}
                  className={cn(
                    "border-b border-[var(--color-border-subtle)] last:border-b-0",
                    row.status === "saved" && "bg-emerald-500/5",
                    row.status === "skipped" && "bg-amber-500/5",
                    row.status === "failed" && "bg-destructive/5",
                  )}
                >
                  <td className="px-2 py-1.5 align-middle text-center text-xs tabular-nums text-muted-foreground">
                    <span className="inline-flex h-10 min-h-10 w-full items-center justify-center">
                      {index + 1}
                    </span>
                  </td>
                  <td className="min-w-0 px-2 py-1.5">
                    <AddInventoryNameField
                      id={`add-inv-name-${row.id}`}
                      value={row.name}
                      disabled={pending || row.status === "saved"}
                      onNameChange={(name) => {
                        updateRow(row.id, { name, hsCode: row.hsManual ? row.hsCode : "" });
                      }}
                      onNameCommit={() => scheduleHsLookup(row.id, row.name)}
                      onCatalogPick={(hit) => pickCatalog(row.id, hit)}
                      onHsPick={(hit) => pickHs(row.id, hit)}
                      onPaste={(event) => {
                        const text = event.clipboardData.getData("text");
                        if (!isMultiCellInventoryPaste(text)) return;
                        event.preventDefault();
                        applyGridPaste(text, index, "name");
                      }}
                    />
                    {row.message || catalogSuggestionHint(row) ? (
                      <p className="mt-1 text-xs text-muted-foreground">{row.message || catalogSuggestionHint(row)}</p>
                    ) : null}
                  </td>
                  <td className="px-1.5 py-1.5 sm:px-2">
                    <CatalogDecimalInput
                      id={`add-inv-sale-rate-${row.id}`}
                      column="rate"
                      label="Sale rate"
                      value={row.saleRate}
                      blankWhenZero
                      disabled={pending || row.status === "saved"}
                      onChange={(value) => updateRow(row.id, { saleRate: value })}
                      onPaste={(event) => {
                        const text = event.clipboardData.getData("text");
                        if (!isMultiCellInventoryPaste(text)) return;
                        event.preventDefault();
                        applyGridPaste(text, index, "rate");
                      }}
                    />
                  </td>
                  <td className="px-1 py-1.5 text-center align-middle">
                    <Checkbox
                      data-add-inv-col="stock"
                      checked={row.qtyPricingEnabled}
                      disabled={pending || row.status === "saved"}
                      aria-label="Enable default stock quantity"
                      onCheckedChange={(checked) =>
                        updateRow(row.id, nextStockToggle(row, checked === true))
                      }
                    />
                  </td>
                  <td className="px-1.5 py-1.5 sm:px-2">
                    {row.qtyPricingEnabled ? (
                      <CatalogDecimalInput
                        id={`add-inv-stock-qty-${row.id}`}
                        column="qty"
                        label="Stock quantity"
                        value={row.qtyPricingQty}
                        blankWhenZero
                        disabled={pending || row.status === "saved"}
                        onChange={(value) => updateRow(row.id, { qtyPricingQty: value > 0 ? value : 0 })}
                      />
                    ) : (
                      <span className="inline-flex h-10 min-h-10 items-center text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-1.5 py-1.5 sm:px-2">
                    <div className="relative min-w-0">
                      <HsCodeInput
                        id={`add-inv-hs-${row.id}`}
                        itemName={row.name}
                        onPickOption={(option) => pickHs(row.id, option)}
                        data-add-inv-col="hs"
                        value={row.hsCode}
                        disabled={pending || row.status === "saved"}
                        placeholder="Auto"
                        className={`${ITEM_CONTROL} h-10 min-h-10 w-full min-w-0 pe-10 text-[13px] tabular-nums`}
                        onChange={(event) => {
                          hsManual.current.add(row.id);
                          cancelHsLookup(row.id);
                          updateRow(row.id, {
                            hsCode: event.target.value,
                            hsManual: true,
                            status: "ready",
                          });
                        }}
                        onPaste={(event) => {
                          const text = event.clipboardData.getData("text");
                          if (!isMultiCellInventoryPaste(text)) return;
                          event.preventDefault();
                          applyHsPaste(text, index);
                        }}
                      />
                      {row.status === "hs-loading" ? (
                        <Spinner
             className="pointer-events-none absolute end-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
             aria-hidden
            />
                      ) : row.hsCode ? (
                        <Check
                          className="pointer-events-none absolute end-2 top-1/2 size-4 -translate-y-1/2 text-emerald-600"
                          aria-hidden
                        />
                      ) : null}
                    </div>
                  </td>
                  <td className="px-1 py-1.5 text-center">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-10 rounded-xl"
                      disabled={pending || (rows.length <= 1 && !rowHasContent(row))}
                      aria-label="Remove row"
                      onClick={() => removeRow(row.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td
                  colSpan={7}
                  className="border-t border-[var(--color-border-subtle)] bg-muted/30 px-2 py-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <Button
                      type="button"
                      variant="secondary"
                      className={`${ITEM_ACTION} gap-2`}
                      disabled={pending || rows.length >= MAX_ROWS}
                      onClick={() => addRows(1)}
                    >
                      <Plus className="size-4" />
                      Add row
                    </Button>
                    <span className="md:hidden">{saveButton}</span>
                  </div>
                </td>
              </tr>
            </tfoot>
          </PlatformTableShell>
        </div>

        <div className="md:hidden" aria-label="Add inventory rows">
          <div className="overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-card">
            <div className="divide-y divide-[var(--color-border-subtle)]">
              {rows.map((row, index) => (
                <section
                  key={row.id}
                  data-add-inv-mobile-row={row.id}
                  aria-label={`Inventory row ${index + 1}`}
                  className={cn(
                    "min-w-0 space-y-3 p-3",
                    row.status === "saved" && "bg-emerald-500/5",
                    row.status === "skipped" && "bg-amber-500/5",
                    row.status === "failed" && "bg-destructive/5",
                  )}
                >
                  <div className="flex min-h-11 items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-semibold tabular-nums text-muted-foreground">
                        {index + 1}
                      </span>
                      <span className="truncate text-sm font-medium">Item details</span>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-11 shrink-0 rounded-xl text-muted-foreground"
                      disabled={pending || (rows.length <= 1 && !rowHasContent(row))}
                      aria-label={`Remove row ${index + 1}`}
                      onClick={() => removeRow(row.id)}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <label htmlFor={`add-inv-mobile-name-${row.id}`} className="text-xs font-medium text-muted-foreground">
                      Item name
                    </label>
                    <AddInventoryNameField
                      id={`add-inv-mobile-name-${row.id}`}
                      value={row.name}
                      disabled={pending || row.status === "saved"}
                      inputClassName="h-11 min-h-11"
                      onNameChange={(name) => {
                        updateRow(row.id, { name, hsCode: row.hsManual ? row.hsCode : "" });
                      }}
                      onNameCommit={() => scheduleHsLookup(row.id, row.name)}
                      onCatalogPick={(hit) => pickCatalog(row.id, hit)}
                      onHsPick={(hit) => pickHs(row.id, hit)}
                      onPaste={(event) => {
                        const text = event.clipboardData.getData("text");
                        if (!isMultiCellInventoryPaste(text)) return;
                        event.preventDefault();
                        applyGridPaste(text, index, "name");
                      }}
                    />
                    {row.message || catalogSuggestionHint(row) ? (
                      <p className="text-xs leading-5 text-muted-foreground">{row.message || catalogSuggestionHint(row)}</p>
                    ) : null}
                  </div>

                  <div className="grid min-w-0 gap-3 min-[360px]:grid-cols-2">
                    <div className="min-w-0 space-y-1.5">
                      <label htmlFor={`add-inv-mobile-sale-rate-${row.id}`} className="text-xs font-medium text-muted-foreground">
                        Sale rate (PKR)
                      </label>
                      <CatalogDecimalInput
                        id={`add-inv-mobile-sale-rate-${row.id}`}
                        label="Sale rate"
                        value={row.saleRate}
                        blankWhenZero
                        disabled={pending || row.status === "saved"}
                        onChange={(value) => updateRow(row.id, { saleRate: value})}
                        onPaste={(event) => {
                          const text = event.clipboardData.getData("text");
                          if (!isMultiCellInventoryPaste(text)) return;
                          event.preventDefault();
                          applyGridPaste(text, index, "rate");
                        }}
                      />
                    </div>

                    <div className="min-w-0 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-field)]/45 p-2.5">
                      <label
                        htmlFor={`add-inv-mobile-stock-${row.id}`}
                        className="flex min-h-11 cursor-pointer items-center justify-between gap-2"
                      >
                        <span className="min-w-0 text-sm font-medium">Track stock</span>
                        <Checkbox
                          id={`add-inv-mobile-stock-${row.id}`}
                          checked={row.qtyPricingEnabled}
                          disabled={pending || row.status === "saved"}
                          onCheckedChange={(checked) =>
                            updateRow(row.id, nextStockToggle(row, checked === true))
                          }
                        />
                      </label>
                      {row.qtyPricingEnabled ? (
                        <div className="mt-2 space-y-1.5">
                          <label htmlFor={`add-inv-mobile-stock-qty-${row.id}`} className="text-xs font-medium text-muted-foreground">
                            Stock quantity
                          </label>
                          <CatalogDecimalInput
                            id={`add-inv-mobile-stock-qty-${row.id}`}
                            label="Stock quantity"
                            value={row.qtyPricingQty}
                            blankWhenZero
                            disabled={pending || row.status === "saved"}
                            onChange={(value) => updateRow(row.id, { qtyPricingQty: value > 0 ? value : 0 })}
                          />
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <label htmlFor={`add-inv-mobile-hs-${row.id}`} className="text-xs font-medium text-muted-foreground">
                      HS code
                    </label>
                    <div className="relative min-w-0">
                      <HsCodeInput
                        id={`add-inv-mobile-hs-${row.id}`}
                        itemName={row.name}
                        onPickOption={(option) => pickHs(row.id, option)}
                        value={row.hsCode}
                        disabled={pending || row.status === "saved"}
                        placeholder="Auto"
                        className={`${ITEM_CONTROL} h-11 min-h-11 w-full min-w-0 pe-10 tabular-nums`}
                        onChange={(event) => {
                          hsManual.current.add(row.id);
                          cancelHsLookup(row.id);
                          updateRow(row.id, {
                            hsCode: event.target.value,
                            hsManual: true,
                            status: "ready",
                          });
                        }}
                        onPaste={(event) => {
                          const text = event.clipboardData.getData("text");
                          if (!isMultiCellInventoryPaste(text)) return;
                          event.preventDefault();
                          applyHsPaste(text, index);
                        }}
                      />
                      {row.status === "hs-loading" ? (
                        <Spinner className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      ) : row.hsCode ? (
                        <Check className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-emerald-600" aria-hidden />
                      ) : null}
                    </div>
                  </div>
                </section>
              ))}
            </div>
            <div className="border-t border-[var(--color-border-subtle)] bg-muted/20 p-3">
              <div className="flex items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  className={`${ITEM_ACTION} gap-2`}
                  disabled={pending || rows.length >= MAX_ROWS}
                  onClick={() => addRows(1)}
                >
                  <Plus className="size-4" />
                  Add row
                </Button>
                {saveButton}
              </div>
            </div>
          </div>
        </div>

        <p className="mt-3 text-xs text-muted-foreground">
          Saved items appear in sale and purchase line item dropdowns immediately.
        </p>
      </div>

      <aside aria-label="Save summary" className="hidden w-full shrink-0 space-y-4 md:block xl:sticky xl:top-4 xl:w-80">
        <div className="space-y-5 rounded-3xl bg-[#16201b] p-6 text-white">
          <div>
            <p className="text-xs font-medium text-white/70">Ready to save</p>
            <p className="mt-1 text-5xl font-bold tabular-nums tracking-tight">{submitCount.toLocaleString()}</p>
            <p className="mt-0.5 text-xs text-white/70">
              {submitCount === 0 ? "Type a name to start" : submitCount === 1 ? "new item will be created" : "new items will be created"}
            </p>
          </div>
          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-white/70">Rows filled</dt><dd className="font-semibold tabular-nums">{filledCount}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-white/70">Already in catalog (skipped)</dt><dd className="font-semibold text-amber-200 tabular-nums">{skippedCount}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-white/70">Needs correction</dt><dd className="font-semibold text-red-200 tabular-nums">{failedCount}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-white/70">Stock tracked</dt><dd className="font-semibold tabular-nums">{trackedCount}</dd></div>
          </dl>
          <button
            type="button"
            disabled={pending || !canSave || submitCount === 0}
            onClick={handleSave}
            className="inline-flex h-13 w-full items-center justify-center gap-2.5 rounded-2xl bg-[var(--color-lime)] text-[15px] font-bold text-[var(--color-ink-solid)] transition-[filter] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-white/50"
          >
            {pending ? <Spinner className="size-4" /> : null}
            {pending ? "Saving…" : `Save ${submitCount.toLocaleString()} to catalog`}
            {pending ? null : <ArrowRight className="size-4" aria-hidden />}
          </button>
          <p className="text-xs leading-5 text-white/70">Saved items appear in sale and purchase line dropdowns right away.</p>
        </div>
        <div className="hidden rounded-3xl border border-[var(--color-border-subtle)] bg-card p-5 text-sm xl:block">
          <p className="mb-3 font-semibold">Keyboard shortcuts</p>
          <ul className="space-y-2.5 text-xs text-muted-foreground">
            <li className="flex items-center justify-between gap-3"><span>Add a row and tick Stock</span><kbd className="rounded-md bg-[var(--color-field)] px-2 py-1 font-semibold text-foreground">Enter</kbd></li>
            <li className="flex items-center justify-between gap-3"><span>Move between rows</span><kbd className="rounded-md bg-[var(--color-field)] px-2 py-1 font-semibold text-foreground">↑ ↓</kbd></li>
            <li className="flex items-center justify-between gap-3"><span>Move between cells</span><kbd className="rounded-md bg-[var(--color-field)] px-2 py-1 font-semibold text-foreground">← →</kbd></li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
