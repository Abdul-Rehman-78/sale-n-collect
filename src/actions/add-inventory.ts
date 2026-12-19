"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  buildBulkAddQtyPricingFields,
  resolveBulkRowHsCode,
  validateBulkAddInventoryInputRow,
  type BulkAddInventoryRowOutcome,
} from "@/lib/add-inventory-bulk";
import type { InventoryCatalogSuggestion } from "@/lib/add-inventory-grid";
import { db } from "@/lib/db";
import { nextCatalogSku } from "@/lib/catalog-sku";
import { reserveCatalogSkuRange } from "@/lib/catalog-sku-batch";
import { withCatalogWriteLock } from "@/lib/catalog-write-lock";
import { dedupeCatalogItems } from "@/lib/catalog-item-utils";
import { catalogItemMatchesQuery, rankCatalogSuggestions } from "@/lib/catalog-search";
import { findHsSuggestions, resolveHsCodeForItemName } from "@/lib/fbr-hs-lookup";
import { loadFbrHsReferenceRows } from "@/lib/fbr-hs-reference";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import { defaultItemInput, validateItemInput, type ItemInput } from "@/lib/items-workspace";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { listTenantRecords, searchTenantItems } from "@/lib/tenant-records";
import type { Item } from "@/types/database";

const payloadSchema = z.object({
  rows: z.array(z.unknown()).min(1).max(200),
});

export type BulkAddInventoryRowResult = BulkAddInventoryRowOutcome;

export type BulkAddInventoryResult =
  | { ok: true; results: BulkAddInventoryRowResult[]; created: number }
  | { ok: false; message: string };

export type AddInventoryHsSuggestion = {
  hsCode: string;
  description: string;
};

export type AddInventorySuggestions = {
  catalog: InventoryCatalogSuggestion[];
  hs: AddInventoryHsSuggestion[];
};

const EMPTY_SUGGESTIONS: AddInventorySuggestions = { catalog: [], hs: [] };

function toCatalogSuggestion(item: Awaited<ReturnType<typeof searchTenantItems>>[number]): InventoryCatalogSuggestion {
  return {
    id: item.id,
    name: item.name,
    sku: item.sku,
    hsCode: item.hsCode?.trim() ?? "",
    saleRate: Number(item.saleRate) || 0,
    qtyPricingEnabled: Boolean(item.qtyPricingEnabled),
    qtyPricingQty: Number(item.qtyPricingQty) || 0,
  };
}

/** Whole catalog for the name field, loaded once per page and matched in the browser (no per-keystroke wait). */
export async function loadAddInventoryCatalogIndex(): Promise<InventoryCatalogSuggestion[]> {
  return meterCpu("action:add-inventory.catalogIndex", async () => {
    const { permissions } = await requireSessionPermissions();
    guardPermission("inventory.add.view" as PermissionKey, permissions);
    const items = dedupeCatalogItems(await listTenantRecords("Item"));
    return items.map(toCatalogSuggestion);
  });
}

async function suggestCatalogImpl(query: string): Promise<InventoryCatalogSuggestion[]> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("inventory.add.view" as PermissionKey, permissions);

  const q = query.trim();
  if (q.length < 2) return [];

  // Filtered in the database, so a keystroke no longer re-reads the whole catalog.
  const items = dedupeCatalogItems(await searchTenantItems(q));
  return rankCatalogSuggestions(
    items.filter((item) => catalogItemMatchesQuery(item, q)),
    q,
  )
    .slice(0, 4)
    .map(toCatalogSuggestion);
}

async function suggestHsImpl(query: string): Promise<AddInventoryHsSuggestion[]> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("inventory.add.view" as PermissionKey, permissions);

  const q = query.trim();
  if (q.length < 3) return [];

  const suggestions = findHsSuggestions(q, await loadFbrHsReferenceRows(), 4);
  const seen = new Set<string>();
  const hs: AddInventoryHsSuggestion[] = [];
  for (const row of suggestions) {
    const hsCode = normalizeFbrHsCode(row.hsCode);
    if (!hsCode || seen.has(hsCode)) continue;
    seen.add(hsCode);
    hs.push({ hsCode, description: row.description });
  }
  return hs;
}

async function suggestAddInventoryImpl(query: string): Promise<AddInventorySuggestions> {
  if (query.trim().length < 2) return EMPTY_SUGGESTIONS;
  const [catalog, hs] = await Promise.all([suggestCatalogImpl(query), suggestHsImpl(query)]);
  return { catalog, hs };
}

/** Catalog matches only, so they can show while HS codes are still loading. */
export async function suggestAddInventoryCatalog(query: string): Promise<InventoryCatalogSuggestion[]> {
  return meterCpu("action:add-inventory.suggestCatalog", () => suggestCatalogImpl(query));
}

/** HS code matches only, so they can show independently of the catalog lookup. */
export async function suggestAddInventoryHs(query: string): Promise<AddInventoryHsSuggestion[]> {
  return meterCpu("action:add-inventory.suggestHs", () => suggestHsImpl(query));
}

function refreshCatalog() {
  revalidatePath("/maintain/items");
  revalidatePath("/add-inventory");
  revalidatePath("/add-inventory/add");
  revalidatePath("/add-inventory/view");
}

async function insertCatalogBatch(
  entries: Array<{
    order: number;
    rowIndex: number;
    name: string;
    payload: ItemInput & { sku: string };
  }>,
): Promise<Array<{ order: number; outcome: BulkAddInventoryRowResult }>> {
  if (!entries.length) return [];
  const repo = db.item as unknown as {
    createMany?: (opts: { data: Array<ItemInput & { sku: string }> }) => Promise<Item[]>;
    create: (opts: { data: ItemInput & { sku: string } }) => Promise<Item>;
  };

  const results: Array<{ order: number; outcome: BulkAddInventoryRowResult }> = [];
  const insertOneByOne = async (slice: typeof entries) => {
    for (const entry of slice) {
      try {
        const created = await repo.create({ data: entry.payload });
        results.push({
          order: entry.order,
          outcome: {
            rowIndex: entry.rowIndex,
            name: entry.name,
            status: "created",
            sku: created.sku,
          },
        });
      } catch (error) {
        results.push({
          order: entry.order,
          outcome: {
            rowIndex: entry.rowIndex,
            name: entry.name,
            status: "failed",
            message: error instanceof Error ? error.message : "Could not save this item.",
          },
        });
      }
    }
  };

  if (typeof repo.createMany === "function") {
    for (let offset = 0; offset < entries.length; offset += 100) {
      const chunk = entries.slice(offset, offset + 100);
      try {
        await repo.createMany({ data: chunk.map((entry) => entry.payload) });
        for (const entry of chunk) {
          results.push({
            order: entry.order,
            outcome: {
              rowIndex: entry.rowIndex,
              name: entry.name,
              status: "created",
              sku: entry.payload.sku,
            },
          });
        }
      } catch {
        await insertOneByOne(chunk);
      }
    }
    return results;
  }

  await insertOneByOne(entries);
  return results;
}

async function bulkAddInventoryItemsImpl(
  rows: {
    rowIndex: number;
    name: string;
    saleRate?: number;
    qtyPricingEnabled?: boolean;
    qtyPricingQty?: number;
    hsCode?: string;
    hsManual?: boolean;
  }[],
): Promise<BulkAddInventoryResult> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("inventory.add.view" as PermissionKey, permissions);
  guardPermission("inventory.add.create" as PermissionKey, permissions);

  const parsed = payloadSchema.safeParse({ rows });
  if (!parsed.success) {
    return { ok: false, message: "Add at least one item (max 200 per save)." };
  }

  const preResults: Array<{ order: number; outcome: BulkAddInventoryRowResult }> = [];
  const candidates: Array<{
    order: number;
    rowIndex: number;
    name: string;
    saleRate?: number;
    qtyPricingEnabled?: boolean;
    qtyPricingQty?: number;
    hsCode?: string;
    hsManual?: boolean;
  }> = [];

  for (let order = 0; order < parsed.data.rows.length; order += 1) {
    const raw = parsed.data.rows[order];
    const validatedRow = validateBulkAddInventoryInputRow(raw);
    if (!validatedRow.ok) {
      const rowIndex =
        typeof raw === "object" && raw !== null && "rowIndex" in raw && typeof raw.rowIndex === "number"
          ? raw.rowIndex
          : preResults.length + candidates.length;
      if (validatedRow.message === "Empty row.") continue;
      preResults.push({
        order,
        outcome: {
          rowIndex,
          name: typeof raw === "object" && raw !== null && "name" in raw ? String(raw.name).trim() : "",
          status: "failed",
          message: validatedRow.message,
        },
      });
      continue;
    }

    const row = validatedRow.row;
    const qtyFields = buildBulkAddQtyPricingFields(row);
    if (qtyFields.stockError) {
      preResults.push({
        order,
        outcome: {
          rowIndex: row.rowIndex,
          name: row.name,
          status: "failed",
          message: qtyFields.stockError,
        },
      });
      continue;
    }

    candidates.push({ order, ...row });
  }

  if (candidates.length === 0) {
    if (preResults.length === 0) {
      return { ok: false, message: "Add at least one item (max 200 per save)." };
    }
    return { ok: true, results: preResults.map((entry) => entry.outcome), created: 0 };
  }

  const outcomeList = await withCatalogWriteLock(async (checkpoint) => {
    const [units, items] = await Promise.all([
      listTenantRecords("Uom"),
      listTenantRecords("Item"),
      loadFbrHsReferenceRows().catch(() => []),
    ]);

    const baseDraft = defaultItemInput(units);
    const defaultUomValid = Boolean(baseDraft.uomId) && Boolean(await db.uom.findUnique({ where: { id: baseDraft.uomId } }));
    const existingNames = new Set(
      items
        .filter((item) => item.sku.trim().toLowerCase() !== "misc")
        .map((item) => item.name.trim().toLowerCase()),
    );

    const pendingInsert: Array<{
      order: number;
      rowIndex: number;
      name: string;
      draft: ItemInput;
    }> = [];
    const lockResults: Array<{ order: number; outcome: BulkAddInventoryRowResult }> = [...preResults];

    const nonDuplicate: typeof candidates = [];
    for (const row of candidates) {
      const key = row.name.toLowerCase();
      if (existingNames.has(key)) {
        lockResults.push({
          order: row.order,
          outcome: {
            rowIndex: row.rowIndex,
            name: row.name,
            status: "skipped",
            message: "An item with this name already exists in the catalog.",
          },
        });
        continue;
      }
      existingNames.add(key);
      nonDuplicate.push(row);
    }

    // Resolve all missing/auto HS codes in parallel once reference rows are warm.
    const resolvedHs = await Promise.all(
      nonDuplicate.map((row) => resolveBulkRowHsCode(row.name, row.hsCode, row.hsManual, resolveHsCodeForItemName)),
    );

    for (let i = 0; i < nonDuplicate.length; i += 1) {
      const row = nonDuplicate[i]!;
      const hsCode = resolvedHs[i] ?? "";
      const qtyFields = buildBulkAddQtyPricingFields(row);
      const unitSaleRate = row.saleRate ?? 0;
      const draft: ItemInput = {
        ...baseDraft,
        name: row.name,
        hsCode,
        saleRate: unitSaleRate,
        purchaseRate: unitSaleRate,
        qtyPricingEnabled: qtyFields.qtyPricingEnabled,
        qtyPricingQty: qtyFields.qtyPricingQty,
        qtyPricingRate: qtyFields.qtyPricingRate,
      };
      const validated = defaultUomValid ? validateItemInput(draft) : ({ ok: false } as const);
      if (!validated.ok) {
        lockResults.push({
          order: row.order,
          outcome: {
            rowIndex: row.rowIndex,
            name: row.name,
            status: "failed",
            message: "Check item details (unit of measure may be missing for this company).",
          },
        });
        continue;
      }
      pendingInsert.push({
        order: row.order,
        rowIndex: row.rowIndex,
        name: row.name,
        draft: { ...validated.values, nameUr: "" },
      });
    }

    if (pendingInsert.length > 0) {
      const hasBatchInsert =
        typeof (db.item as unknown as { createMany?: unknown }).createMany === "function";
      const skus = hasBatchInsert
        ? await reserveCatalogSkuRange(pendingInsert.length, items)
        : await Promise.all(pendingInsert.map(() => nextCatalogSku()));

      await checkpoint();

      const batchEntries = pendingInsert.map((entry, idx) => ({
        order: entry.order,
        rowIndex: entry.rowIndex,
        name: entry.name,
        payload: {
          ...entry.draft,
          sku: skus[idx]!,
        },
      }));

      lockResults.push(...(await insertCatalogBatch(batchEntries)));
    }

    return lockResults;
  });

  outcomeList.sort((a, b) => a.order - b.order);
  const results = outcomeList.map((entry) => entry.outcome);
  const created = results.filter((entry) => entry.status === "created").length;

  if (results.length === 0) {
    return { ok: false, message: "Add at least one item (max 200 per save)." };
  }

  if (created > 0) refreshCatalog();

  return { ok: true, results, created };
}

export async function bulkAddInventoryItems(...args: Parameters<typeof bulkAddInventoryItemsImpl>): ReturnType<typeof bulkAddInventoryItemsImpl> {
  return meterCpu("action:add-inventory.bulkAddInventoryItems", () => bulkAddInventoryItemsImpl(...args));
}

export async function suggestAddInventory(...args: Parameters<typeof suggestAddInventoryImpl>): ReturnType<typeof suggestAddInventoryImpl> {
  return meterCpu("action:add-inventory.suggestAddInventory", () => suggestAddInventoryImpl(...args));
}
