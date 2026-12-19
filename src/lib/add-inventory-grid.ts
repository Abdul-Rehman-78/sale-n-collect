/** Quick entry grid rules shared by the page and the SQA harness. */

export const ADD_INVENTORY_INITIAL_ROWS = 5;
export const ADD_INVENTORY_MAX_ROWS = 200;
export const ADD_INVENTORY_HS_DEBOUNCE_MS = 450;

export type AddInventoryGridDraft = {
  name: string;
  saleRate: number;
  qtyPricingEnabled: boolean;
  qtyPricingQty: number;
  hsCode: string;
  hsManual: boolean;
};

export function emptyAddInventoryGridDraft(): AddInventoryGridDraft {
  return {
    name: "",
    saleRate: 0,
    qtyPricingEnabled: false,
    qtyPricingQty: 0,
    hsCode: "",
    hsManual: false,
  };
}

export function gridRowHasContent(row: AddInventoryGridDraft): boolean {
  return (
    row.name.trim().length > 0 ||
    row.saleRate > 0 ||
    row.hsCode.trim().length > 0 ||
    (row.qtyPricingEnabled && row.qtyPricingQty > 0)
  );
}

export function gridReadyNameCount(rows: ReadonlyArray<Pick<AddInventoryGridDraft, "name">>): number {
  return rows.filter((row) => row.name.trim().length > 0).length;
}

export function parsePastedInventoryNumber(cell: string | undefined): number {
  const rateRaw = (cell ?? "").replace(/,/g, "").trim();
  if (!rateRaw) return 0;
  if (!/^\d*\.?\d*$/.test(rateRaw)) return 0;
  const rate = Number(rateRaw);
  return Number.isFinite(rate) ? rate : 0;
}

export function parseOptionalStockColumn(
  cell: string | undefined,
): { qtyPricingEnabled: boolean; qtyPricingQty: number } | null {
  if (cell === undefined) return null;
  const qty = parsePastedInventoryNumber(cell);
  if (qty <= 0) return { qtyPricingEnabled: false, qtyPricingQty: 0 };
  return { qtyPricingEnabled: true, qtyPricingQty: qty };
}

export function isMultiCellInventoryPaste(text: string): boolean {
  return text.includes("\t") || text.includes("\n");
}

export function splitInventoryPasteLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);
}

/** Name-column paste. A missing rate cell keeps the previous rate. */
export function applyNameColumnPaste(current: AddInventoryGridDraft, cells: string[]): AddInventoryGridDraft {
  const stock = cells.length > 2 ? parseOptionalStockColumn(cells[2]) : null;
  return {
    ...current,
    name: (cells[0] ?? "").trim(),
    ...(cells.length > 1 ? { saleRate: parsePastedInventoryNumber(cells[1]) } : {}),
    hsCode: "",
    hsManual: false,
    ...(stock ?? {}),
  };
}

export function applyRateColumnPaste(current: AddInventoryGridDraft, cells: string[]): AddInventoryGridDraft {
  const stock = cells.length > 1 ? parseOptionalStockColumn(cells[1]) : null;
  return {
    ...current,
    saleRate: parsePastedInventoryNumber(cells[0]),
    ...(stock ?? {}),
  };
}

export function applyHsColumnPaste(current: AddInventoryGridDraft, line: string): AddInventoryGridDraft {
  const hsCell = line.split("\t")[0] ?? line;
  return {
    ...current,
    hsCode: hsCell.trim(),
    hsManual: true,
  };
}

export function pasteInventoryGrid(
  rows: AddInventoryGridDraft[],
  text: string,
  startRowIndex: number,
  column: "name" | "rate" | "hs",
): AddInventoryGridDraft[] {
  const lines = splitInventoryPasteLines(text);
  const next = rows.map((row) => ({ ...row }));
  let rowIndex = startRowIndex;
  for (const line of lines) {
    while (rowIndex >= next.length && next.length < ADD_INVENTORY_MAX_ROWS) {
      next.push(emptyAddInventoryGridDraft());
    }
    if (rowIndex >= next.length) break;
    const current = next[rowIndex]!;
    if (column === "hs") next[rowIndex] = applyHsColumnPaste(current, line);
    else if (column === "rate") next[rowIndex] = applyRateColumnPaste(current, line.split("\t"));
    else next[rowIndex] = applyNameColumnPaste(current, line.split("\t"));
    rowIndex += 1;
  }
  return next;
}

export type InventoryCatalogSuggestion = {
  id: string;
  name: string;
  sku: string;
  hsCode: string;
  saleRate: number;
  qtyPricingEnabled: boolean;
  qtyPricingQty: number;
};

export type InventoryCatalogMatch = {
  catalogMatchName: string;
  catalogMatchSku: string;
};

export function applyCatalogSuggestion(
  current: AddInventoryGridDraft,
  hit: InventoryCatalogSuggestion,
): AddInventoryGridDraft & InventoryCatalogMatch {
  const hsCode = hit.hsCode.trim();
  const stockOn = hit.qtyPricingEnabled && hit.qtyPricingQty > 0;
  return {
    ...current,
    name: hit.name,
    saleRate: Number.isFinite(hit.saleRate) && hit.saleRate > 0 ? hit.saleRate : 0,
    qtyPricingEnabled: stockOn,
    qtyPricingQty: stockOn ? hit.qtyPricingQty : 0,
    hsCode,
    hsManual: hsCode.length > 0,
    catalogMatchName: hit.name,
    catalogMatchSku: hit.sku,
  };
}

export function catalogSuggestionHint(
  row: Pick<AddInventoryGridDraft, "name"> & Partial<InventoryCatalogMatch>,
): string | undefined {
  const sku = row.catalogMatchSku?.trim();
  const catalogName = row.catalogMatchName?.trim();
  if (!sku || !catalogName) return undefined;
  if (catalogName.toLowerCase() !== row.name.trim().toLowerCase()) return undefined;
  return `Already in catalog as ${sku}. Save skips this row.`;
}

export function applyHsSuggestion(
  current: AddInventoryGridDraft,
  hit: { hsCode: string },
): AddInventoryGridDraft {
  return {
    ...current,
    name: current.name,
    hsCode: hit.hsCode,
    hsManual: true,
  };
}

export function nextStockToggle(
  row: AddInventoryGridDraft,
  enabled: boolean,
): Pick<AddInventoryGridDraft, "qtyPricingEnabled" | "qtyPricingQty"> {
  return {
    qtyPricingEnabled: enabled,
    qtyPricingQty: row.qtyPricingQty > 0 ? row.qtyPricingQty : 0,
  };
}

export type HsLookupPlan =
  | { action: "ignored" }
  | { action: "cleared" }
  | { action: "schedule"; version: number; name: string; delayMs: number };

/**
 * Row-local HS lookup clock. The Quick entry page waits `delayMs` and then
 * applies a result only when `accepts` is still true.
 */
export class DebouncedRowHsLookup {
  private versions = new Map<string, number>();
  private dueAt = new Map<string, { version: number; name: string; due: number }>();

  constructor(
    private readonly delayMs = ADD_INVENTORY_HS_DEBOUNCE_MS,
    private readonly now: () => number = () => Date.now(),
  ) {}

  current(id: string): number {
    return this.versions.get(id) ?? 0;
  }

  cancel(id: string): void {
    this.dueAt.delete(id);
    this.versions.set(id, this.current(id) + 1);
  }

  schedule(id: string, name: string, manual: boolean): HsLookupPlan {
    if (manual) return { action: "ignored" };
    const trimmed = name.trim();
    if (trimmed.length < 3) {
      this.cancel(id);
      return { action: "cleared" };
    }
    const version = this.current(id) + 1;
    this.versions.set(id, version);
    this.dueAt.set(id, { version, name: trimmed, due: this.now() + this.delayMs });
    return { action: "schedule", version, name: trimmed, delayMs: this.delayMs };
  }

  /** Test clock: a lookup is due only after the full debounce. */
  takeDue(id: string): { version: number; name: string } | null {
    const pending = this.dueAt.get(id);
    if (!pending || pending.due > this.now()) return null;
    this.dueAt.delete(id);
    return { version: pending.version, name: pending.name };
  }

  accepts(id: string, version: number, manual: boolean): boolean {
    return !manual && this.versions.get(id) === version;
  }
}
