import { createHash } from "node:crypto";
import { parseCsv, parseWesternNumber, stripFormulaGuard } from "@/lib/csv/tabular-file";
import {
  ITEM_CSV_HEADERS,
  LEGACY_ITEM_CSV_HEADERS,
} from "@/lib/item-csv-headers";
import type { ItemInput } from "@/lib/items-workspace";
import type { Item, Location, Uom } from "@/types/database";

export { ITEM_CSV_HEADERS, LEGACY_ITEM_CSV_HEADERS } from "@/lib/item-csv-headers";

export type ItemCsvWrite = {
  row: number;
  action: "create" | "update";
  id?: string;
  input: ItemInput;
};

export type ItemCsvPreviewRow =
  | { row: number; status: "ready"; action: "create" | "update"; name: string; sku: string }
  | { row: number; status: "skipped"; name: string; reason: string; sku: string };

export type ItemCsvParseSuccess = {
  ok: true;
  writes: ItemCsvWrite[];
  previewRows: ItemCsvPreviewRow[];
  createCount: number;
  updateCount: number;
  skipCount: number;
};

export type ItemCsvParseResult = ItemCsvParseSuccess | { ok: false; message: string };

export type ItemCsvContext = {
  items: Item[];
  units: Uom[];
  locations: Location[];
};

export type ItemCsvAccess = {
  canCreate: boolean;
  canUpdate: boolean;
};

/** Add-inventory CSV import: skip existing rows, align create defaults with quick entry. */
export type ItemCsvParseOptions = {
  createOnly?: boolean;
  inventoryCreate?: boolean;
};

export type ItemCsvSource = "inventory";

export type ItemCsvLayout =
  | { kind: "slim"; sku: number; details: number; rate: number }
  | { kind: "legacy_full" };

const SLIM_SKU_ALIASES = new Set(["sku"]);
const SLIM_DETAILS_ALIASES = new Set(["item details", "item name", "name", "description"]);
const SLIM_RATE_ALIASES = new Set(["rate", "sale rate"]);

function normalizeHeader(value: string) {
  return value.trim().toLowerCase();
}

function headersMatchExact(headers: readonly string[], expected: readonly string[]) {
  return (
    headers.length === expected.length &&
    expected.every((label, index) => normalizeHeader(headers[index] ?? "") === normalizeHeader(label))
  );
}

export function headersMatchItemCsv(headers: readonly string[]) {
  return headersMatchExact(headers, ITEM_CSV_HEADERS);
}

function headersMatchLegacyItemCsv(headers: readonly string[]) {
  return headersMatchExact(headers, LEGACY_ITEM_CSV_HEADERS);
}

function resolveSlimLayout(headers: readonly string[]): ItemCsvLayout | null {
  if (headers.length !== 3) return null;
  let sku = -1;
  let details = -1;
  let rate = -1;
  for (let index = 0; index < headers.length; index += 1) {
    const key = normalizeHeader(headers[index] ?? "");
    if (SLIM_SKU_ALIASES.has(key)) {
      if (sku >= 0) return null;
      sku = index;
    } else if (SLIM_DETAILS_ALIASES.has(key)) {
      if (details >= 0) return null;
      details = index;
    } else if (SLIM_RATE_ALIASES.has(key)) {
      if (rate >= 0) return null;
      rate = index;
    } else {
      return null;
    }
  }
  if (sku < 0 || details < 0 || rate < 0) return null;
  return { kind: "slim", sku, details, rate };
}

export function resolveItemCsvLayout(headers: readonly string[]): ItemCsvLayout | null {
  if (headersMatchItemCsv(headers)) {
    return { kind: "slim", sku: 0, details: 1, rate: 2 };
  }
  const slim = resolveSlimLayout(headers);
  if (slim) return slim;
  if (headersMatchLegacyItemCsv(headers)) return { kind: "legacy_full" };
  return null;
}

function canonicalCells(cells: string[], layout: ItemCsvLayout): [string, string, string] {
  if (layout.kind === "legacy_full") {
    return [cells[1] ?? "", cells[0] ?? "", cells[6] ?? ""];
  }
  return [
    cells[layout.sku] ?? "",
    cells[layout.details] ?? "",
    cells[layout.rate] ?? "",
  ];
}

function normalizeSku(value: string) {
  return value.trim().toLowerCase();
}

function normalizeName(value: string) {
  return value.trim().toLowerCase();
}

function isMiscSku(value: string) {
  return normalizeSku(value) === "misc";
}

function isReservedMiscItem(item: Item) {
  return item.sku.trim().toUpperCase() === "MISC";
}

function cleanRow(raw: string[]): string[] {
  return raw.map((cell) => stripFormulaGuard(cell).trim());
}

function defaultUomId(units: Uom[]): string | null {
  const pieces = units.find(
    (unit) =>
      unit.name.trim().toLowerCase() === "pieces" || unit.code.trim().toLowerCase() === "pcs",
  );
  return pieces?.id ?? units[0]?.id ?? null;
}

function resolveNumber(
  cell: string,
  existing: number,
  createDefault: number,
  isCreate: boolean,
): number | null {
  const parsed = parseWesternNumber(cell);
  if (parsed === null) return null;
  if (parsed === undefined) return isCreate ? createDefault : existing;
  return parsed;
}

function matchItem(sku: string, name: string, items: Item[]): Item | undefined {
  const skuKey = normalizeSku(sku);
  if (skuKey && !isMiscSku(skuKey)) {
    return items.find((item) => item.sku.trim().toLowerCase() === skuKey);
  }
  const nameKey = normalizeName(name);
  if (!nameKey) return undefined;
  return items.find(
    (item) => !isReservedMiscItem(item) && item.name.trim().toLowerCase() === nameKey,
  );
}

function fatalDuplicateKeys(
  matrixRows: string[][],
  layout: ItemCsvLayout,
): string | null {
  const skuSeen = new Map<string, number>();
  const nameSeen = new Map<string, number>();
  for (let index = 0; index < matrixRows.length; index += 1) {
    const cells = cleanRow(matrixRows[index]!);
    const [skuCell, nameCell] = canonicalCells(cells, layout);
    const sku = normalizeSku(skuCell);
    const name = normalizeName(nameCell);
    if (sku) {
      if (skuSeen.has(sku)) return "Duplicate SKU in this file.";
      skuSeen.set(sku, index);
    } else if (name) {
      if (nameSeen.has(name)) return "Duplicate item name in this file.";
      nameSeen.set(name, index);
    }
  }
  return null;
}

export function buildItemCsvWrite(
  cells: string[],
  ctx: ItemCsvContext,
  layout: ItemCsvLayout = { kind: "slim", sku: 0, details: 1, rate: 2 },
): { ok: true; write: ItemCsvWrite; name: string } | { ok: false; name: string; reason: string } {
  const [skuCell, nameCell, rateCell] = canonicalCells(cells, layout);
  const name = nameCell.trim();
  if (!name) return { ok: false, name: "", reason: "missing_name" };
  if (name.length > 500 || skuCell.trim().length > 128) {
    return { ok: false, name: name.slice(0, 120), reason: "invalid_field" };
  }

  if (isMiscSku(skuCell)) return { ok: false, name, reason: "misc_sku" };

  const matched = matchItem(skuCell, name, ctx.items);
  if (matched && isReservedMiscItem(matched)) return { ok: false, name, reason: "misc_item" };

  const isCreate = !matched;

  let uomId: string;
  if (isCreate) {
    const fallback = defaultUomId(ctx.units);
    if (!fallback) return { ok: false, name, reason: "missing_unit" };
    uomId = fallback;
  } else {
    uomId = matched!.uomId;
  }

  const taxRate = isCreate ? 18 : matched!.taxRate;

  const saleRate = resolveNumber(rateCell, matched?.saleRate ?? 0, 0, isCreate);
  if (saleRate === null || saleRate < 0) return { ok: false, name, reason: "invalid_sale_rate" };

  const input: ItemInput = {
    itemType: matched?.itemType ?? "product",
    name,
    nameUr: matched?.nameUr ?? "",
    sku: isCreate ? skuCell.trim() : matched!.sku,
    barcode: matched?.barcode ?? "",
    hsCode: matched?.hsCode ?? "",
    uomId,
    taxRate,
    saleRate,
    purchaseRate: matched?.purchaseRate ?? 0,
    reorderLevel: matched?.reorderLevel ?? 0,
    locationId: matched?.locationId ?? null,
    qtyPricingEnabled: matched?.qtyPricingEnabled ?? false,
    qtyPricingQty: matched?.qtyPricingQty ?? 0,
    qtyPricingRate: matched?.qtyPricingRate ?? 0,
  };

  if (isCreate) {
    return { ok: true, name, write: { row: 0, action: "create", input } };
  }
  return { ok: true, name, write: { row: 0, action: "update", id: matched!.id, input } };
}

export function parseItemCsvMatrix(
  headers: string[],
  matrixRows: string[][],
  ctx: ItemCsvContext,
  access: ItemCsvAccess,
  options: ItemCsvParseOptions = {},
): ItemCsvParseResult {
  const layout = resolveItemCsvLayout(headers);
  if (!layout) {
    return {
      ok: false,
      message:
        "CSV header row does not match the item template (SKU, Item details, Rate). Download the template for the required layout.",
    };
  }

  const duplicateMessage = fatalDuplicateKeys(matrixRows, layout);
  if (duplicateMessage) return { ok: false, message: duplicateMessage };

  const minCells = layout.kind === "legacy_full" ? LEGACY_ITEM_CSV_HEADERS.length : 3;

  const writes: ItemCsvWrite[] = [];
  const previewRows: ItemCsvPreviewRow[] = [];
  const createdNamesInBatch = new Set<string>();
  let createCount = 0;
  let updateCount = 0;
  let skipCount = 0;

  for (let index = 0; index < matrixRows.length; index += 1) {
    const rowNumber = index + 1;
    const cells = cleanRow(matrixRows[index]!);
    while (cells.length < minCells) cells.push("");

    const [skuCell] = canonicalCells(cells, layout);
    const built = buildItemCsvWrite(cells, ctx, layout);
    if (!built.ok) {
      skipCount += 1;
      previewRows.push({
        row: rowNumber,
        status: "skipped",
        name: built.name || "(blank)",
        reason: built.reason,
        sku: skuCell.trim(),
      });
      continue;
    }

    const needsCreate = built.write.action === "create";
    if (needsCreate && !access.canCreate) {
      skipCount += 1;
      previewRows.push({
        row: rowNumber,
        status: "skipped",
        name: built.name,
        reason: "permission_denied",
        sku: built.write.input.sku || skuCell.trim(),
      });
      continue;
    }
    if (!needsCreate && options.createOnly) {
      skipCount += 1;
      previewRows.push({
        row: rowNumber,
        status: "skipped",
        name: built.name,
        reason: "already_in_catalog",
        sku: built.write.input.sku || skuCell.trim(),
      });
      continue;
    }

    if (!needsCreate && !access.canUpdate) {
      skipCount += 1;
      previewRows.push({
        row: rowNumber,
        status: "skipped",
        name: built.name,
        reason: "permission_denied",
        sku: built.write.input.sku || skuCell.trim(),
      });
      continue;
    }

    const nameKey = normalizeName(built.name);
    if (
      needsCreate &&
      options.createOnly &&
      !built.write.input.sku.trim() &&
      createdNamesInBatch.has(nameKey)
    ) {
      skipCount += 1;
      previewRows.push({
        row: rowNumber,
        status: "skipped",
        name: built.name,
        reason: "duplicate_name",
        sku: "",
      });
      continue;
    }

    const write = { ...built.write, row: rowNumber };
    if (needsCreate && options.inventoryCreate) {
      write.input = { ...write.input, purchaseRate: write.input.saleRate };
    }
    if (needsCreate && options.createOnly) {
      createdNamesInBatch.add(nameKey);
    }
    writes.push(write);
    previewRows.push({
      row: rowNumber,
      status: "ready",
      action: write.action,
      name: built.name,
      sku: write.input.sku || skuCell.trim(),
    });
    if (needsCreate) createCount += 1;
    else updateCount += 1;
  }

  return { ok: true, writes, previewRows, createCount, updateCount, skipCount };
}

export function parseItemCsvText(
  csvText: string,
  ctx: ItemCsvContext,
  access: ItemCsvAccess,
  options: ItemCsvParseOptions = {},
): ItemCsvParseResult {
  const parsed = parseCsv(csvText);
  if (!parsed.ok) return parsed;
  return parseItemCsvMatrix(parsed.headers, parsed.rows, ctx, access, options);
}

export function hashItemCsvWrites(writes: ItemCsvWrite[]) {
  const canonical = writes.map((write) => ({
    row: write.row,
    action: write.action,
    id: write.id ?? null,
    input: write.input,
  }));
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export type ItemCsvTokenPayload = {
  v: 1;
  kind: "items";
  batchId: string;
  tenantId: string;
  userId: string;
  sha256: string;
  expiresAt: number;
  writes: ItemCsvWrite[];
  source?: ItemCsvSource;
};

export function buildItemCsvTokenPayload(
  writes: ItemCsvWrite[],
  tenantId: string,
  userId: string,
  batchId: string,
  source?: ItemCsvSource,
): ItemCsvTokenPayload {
  return {
    v: 1,
    kind: "items",
    batchId,
    tenantId,
    userId,
    sha256: hashItemCsvWrites(writes),
    expiresAt: Date.now() + 15 * 60_000,
    writes,
    ...(source ? { source } : {}),
  };
}

export type ItemCsvCommitResultRow = {
  row: number;
  status: "created" | "updated" | "failed";
  name: string;
  message?: string;
};

export type ItemCsvCommitResult = {
  created: number;
  updated: number;
  failed: number;
  skipped: number;
  rows: ItemCsvCommitResultRow[];
};
