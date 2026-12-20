"use server";

import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireTenantId } from "@/lib/tenant-scope";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { listTenantRecords } from "@/lib/tenant-records";
import { persistCatalogItem } from "@/lib/catalog-item-save";
import { matchPendingItem, pendingItemInput, validateItemInput, type ItemInput, type WorkspaceResult, type PendingCatalogItem } from "@/lib/items-workspace";
import { claimPendingCatalogItems, finishPendingCatalogItems, renewPendingCatalogClaims, updatePendingCatalogItem } from "@/lib/invoice-catalog-sync";
import type { Item, Location } from "@/types/database";

const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Could not save changes. Please try again.";
async function requireKeys(...keys: string[]) {
  const { permissions } = await requireSessionPermissions();
  keys.forEach(key => guardPermission(key as PermissionKey, permissions));
}
const refresh = () => {
  revalidatePath("/maintain/items");
  revalidatePath("/add-inventory");
  revalidatePath("/add-inventory/add");
  revalidatePath("/add-inventory/view");
};

export async function saveCatalogItem(input: ItemInput, id?: string): Promise<WorkspaceResult<Item>> {
  await requireKeys("maintain.items.view", id ? "maintain.items.update" : "maintain.items.create");
  try { const result = await persistCatalogItem(input, id); if (result.ok) refresh(); return result; }
  catch (error) { return { ok: false, message: errorMessage(error) }; }
}

const stockAdjustSchema = z.object({
  id: z.string().min(1),
  mode: z.enum(["add", "remove", "set"]),
  quantity: z.number().finite().min(0).max(1_000_000_000),
});

/** Adds, removes, or sets the stock on hand for one item. Turns stock tracking on for that item. */
export async function adjustCatalogItemStock(input: { id: string; mode: "add" | "remove" | "set"; quantity: number }): Promise<WorkspaceResult<{ qty: number }>> {
  await requireKeys("maintain.items.view", "maintain.items.update");
  const parsed = stockAdjustSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Enter a quantity of 0 or more." };
  try {
    const { id, mode, quantity } = parsed.data;
    const item = await db.item.findUnique({ where: { id } });
    if (!item) return { ok: false, message: "Item not found in this company." };
    const current = Number(item.qtyPricingQty ?? 0);
    const next = mode === "add" ? current + quantity : mode === "remove" ? current - quantity : quantity;
    if (next < 0) return { ok: false, message: `Only ${current} in stock. Cannot remove ${quantity}.` };
    await db.item.update({ where: { id }, data: { qtyPricingEnabled: true, qtyPricingQty: next } });
    refresh();
    return { ok: true, data: { qty: next } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

const stockBulkSchema = z.object({
  changes: z
    .array(z.object({
      id: z.string().min(1),
      qty: z.number().finite().min(0).max(1_000_000_000).nullable(),
    }))
    .min(1)
    .max(500),
});

/**
 * Sets the stock on hand for several items in one save, from the inline stock editor on the inventory page.
 * A null quantity turns stock tracking off for that item and keeps its last quantity.
 */
export async function saveCatalogItemStockBulk(input: {
  changes: { id: string; qty: number | null }[];
}): Promise<WorkspaceResult<{ updated: number }>> {
  await requireKeys("maintain.items.view", "maintain.items.update");
  const parsed = stockBulkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the stock quantities. Use numbers of 0 or more." };
  try {
    let updated = 0;
    for (const change of parsed.data.changes) {
      const item = await db.item.findUnique({ where: { id: change.id } });
      if (!item) return { ok: false, message: "An item was not found in this company. Nothing else was saved." };
      if (change.qty === null) {
        await db.item.update({ where: { id: change.id }, data: { qtyPricingEnabled: false } });
      } else {
        await db.item.update({ where: { id: change.id }, data: { qtyPricingEnabled: true, qtyPricingQty: change.qty } });
      }
      updated += 1;
    }
    refresh();
    return { ok: true, data: { updated } };
  } catch (error) {
    refresh();
    return { ok: false, message: errorMessage(error) };
  }
}

const priceStockSchema = z.object({
  id: z.string().min(1),
  saleRate: z.number().finite().min(0).max(1_000_000_000_000),
  purchaseRate: z.number().finite().min(0).max(1_000_000_000_000),
  stockTracked: z.boolean(),
  stockQty: z.number().finite().min(0).max(1_000_000_000),
});

/** Updates only the sale rate, purchase rate, and stock for one item. Other item fields are left as they are. */
export async function updateItemPricesAndStock(input: {
  id: string;
  saleRate: number;
  purchaseRate: number;
  stockTracked: boolean;
  stockQty: number;
}): Promise<WorkspaceResult<{ saleRate: number; purchaseRate: number; stockQty: number | null }>> {
  await requireKeys("maintain.items.view", "maintain.items.update");
  const parsed = priceStockSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the prices and stock. Use numbers of 0 or more." };
  try {
    const { id, saleRate, purchaseRate, stockTracked, stockQty } = parsed.data;
    const item = await db.item.findUnique({ where: { id } });
    if (!item) return { ok: false, message: "Item not found in this company." };
    const updated = await db.item.update({
      where: { id },
      data: { saleRate, purchaseRate, qtyPricingEnabled: stockTracked, qtyPricingQty: stockQty },
    });
    refresh();
    return {
      ok: true,
      data: {
        saleRate: Number(updated.saleRate),
        purchaseRate: Number(updated.purchaseRate),
        stockQty: updated.qtyPricingEnabled ? Number(updated.qtyPricingQty ?? 0) : null,
      },
    };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

export async function savePendingCatalogItem(id: string, revision: string, input: ItemInput): Promise<WorkspaceResult<PendingCatalogItem>> {
  await requireKeys("maintain.items.view", "maintain.items.bulk_update");
  const parsed = validateItemInput(input);
  if (!parsed.ok) return { ok: false, message: "Check the highlighted fields.", fields: parsed.fields };
  try {
    if (!(await db.uom.findUnique({ where: { id: parsed.values.uomId } }))) return { ok: false, message: "Choose an available unit.", fields: { uomId: "Choose a unit from this company." } };
    if (parsed.values.locationId && !(await db.location.findUnique({ where: { id: parsed.values.locationId } }))) return { ok: false, message: "Choose an available location.", fields: { locationId: "Choose a location from this company." } };
    const row = await updatePendingCatalogItem(id, revision, parsed.values); refresh(); return { ok: true, data: row };
  } catch (error) { return { ok: false, message: errorMessage(error) }; }
}

export type QueueAddResult = { id: string; name: string; status: "added" | "existing" | "failed"; message?: string };
export async function addPendingCatalogItems(ids: string[]): Promise<WorkspaceResult<{ results: QueueAddResult[]; pendingCount: number }>> {
  await requireKeys("maintain.items.view", "maintain.items.bulk_update");
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== "string" || !id)) return { ok: false, message: "Select pending items to add." };
  const token = crypto.randomUUID(); const results: QueueAddResult[] = []; const successful: string[] = [];
  try {
    const { claimed, unavailable } = await claimPendingCatalogItems(ids, token);
    results.push(...unavailable.map(id => ({ id, name: "Pending item", status: "failed" as const, message: "Already processed or being added in another session." })));
    const units = await listTenantRecords("Uom");
    for (const row of claimed) {
      const values = pendingItemInput(row, units);
      try {
        await renewPendingCatalogClaims(token, claimed.map(item => item.id));
        const match = matchPendingItem(values, await listTenantRecords("Item"));
        if (match.status === "conflict") throw new Error("SKU belongs to a different item. Review and change the SKU.");
        if (match.status === "existing") { successful.push(row.id); results.push({ id: row.id, name: values.name, status: "existing" }); continue; }
        const result = await persistCatalogItem(values, undefined, () => renewPendingCatalogClaims(token, claimed.map(item => item.id)));
        if (!result.ok) throw new Error(Object.values(result.fields ?? {})[0] ?? result.message);
        successful.push(row.id); results.push({ id: row.id, name: values.name, status: "added" });
      } catch (error) { results.push({ id: row.id, name: values.name, status: "failed", message: errorMessage(error) }); }
    }
    const pendingCount = await finishPendingCatalogItems(token, successful); refresh();
    return { ok: true, data: { results, pendingCount } };
  } catch (error) {
    await finishPendingCatalogItems(token, successful).catch(() => undefined); refresh();
    return { ok: false, message: errorMessage(error) };
  }
}

export async function saveInventoryLocation(input: { id?: string; name: string }): Promise<WorkspaceResult<Location>> {
  await requireKeys("maintain.items.view", input?.id ? "maintain.items.update" : "maintain.items.create");
  const parsed = z.object({ id: z.string().optional(), name: z.string().trim().min(1, "Enter a location name.").max(120) }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Enter a location name (up to 120 characters)." };
  try {
    const { id, name } = parsed.data; const rows = await listTenantRecords("Location");
    if (id && !rows.some(row => row.id === id)) return { ok: false, message: "Location not found in this company." };
    if (rows.some(row => row.id !== id && row.name.trim().toLowerCase() === name.toLowerCase())) return { ok: false, message: "A location with this name already exists." };
    const location = id ? await db.location.update({ where: { id }, data: { name } }) : await db.location.create({ data: { name, isDefault: false } });
    refresh(); return { ok: true, data: location };
  } catch (error) { return { ok: false, message: errorMessage(error) }; }
}

const bulkSchema = z.object({ scope: z.enum(["selected", "all"]), ids: z.array(z.string().min(1)).optional(), taxRate: z.number().finite().min(0).max(100) });
const snapshotSchema = z.object({ tenantId: z.string(), ids: z.array(z.string()).min(1), taxRate: z.number().finite().min(0).max(100), expires: z.number() });
export type BulkTaxPreview = { token: string; count: number; taxRate: number; currentRates: { taxRate: number; count: number }[] };
function secret() { const value = process.env.SESSION_SECRET; if (!value || value.length < 32) throw new Error("Session signing is not configured."); return value; }
function signature(body: string) { return createHmac("sha256", secret()).update(`catalog-bulk-tax:${body}`).digest("base64url"); }

export async function previewBulkTaxUpdate(input: unknown): Promise<WorkspaceResult<BulkTaxPreview>> {
  await requireKeys("maintain.items.view", "maintain.items.bulk_update");
  const parsed = bulkSchema.safeParse(input); if (!parsed.success) return { ok: false, message: "Enter a tax percentage between 0 and 100." };
  try {
    const { scope, ids, taxRate } = parsed.data; const rows = await listTenantRecords("Item");
    const selected = scope === "all" ? rows : rows.filter(row => ids?.includes(row.id));
    if (!selected.length) return { ok: false, message: "Select at least one item." };
    if (scope === "selected" && selected.length !== new Set(ids).size) return { ok: false, message: "Some selected items are no longer available. Refresh and select again." };
    const tenantId = await requireTenantId("Item");
    const body = Buffer.from(JSON.stringify({ tenantId, ids: selected.map(row => row.id), taxRate, expires: Date.now() + 30 * 60_000 })).toString("base64url");
    const rates = new Map<number, number>(); selected.forEach(row => rates.set(row.taxRate, (rates.get(row.taxRate) ?? 0) + 1));
    return { ok: true, data: { token: `${body}.${signature(body)}`, count: selected.length, taxRate, currentRates: [...rates].map(([taxRate, count]) => ({ taxRate, count })) } };
  } catch (error) { return { ok: false, message: errorMessage(error) }; }
}

export async function applyBulkTaxUpdate(token: string): Promise<WorkspaceResult<{ count: number }>> {
  await requireKeys("maintain.items.view", "maintain.items.bulk_update");
  try {
    if (typeof token !== "string") throw new Error("Invalid preview. Generate a new preview.");
    const [body, provided, extra] = token.split("."); if (!body || !provided || extra) throw new Error("Invalid preview. Generate a new preview.");
    const expected = signature(body); const a = Buffer.from(expected); const b = Buffer.from(provided);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Error("Invalid preview. Generate a new preview.");
    const snapshot = snapshotSchema.parse(JSON.parse(Buffer.from(body, "base64url").toString()));
    if (snapshot.tenantId !== await requireTenantId("Item") || snapshot.expires < Date.now()) throw new Error("This preview expired. Generate a new preview.");
    const rows = await listTenantRecords("Item"); const ids = new Set(rows.map(row => row.id));
    if (snapshot.ids.some(id => !ids.has(id))) throw new Error("The catalog changed. Generate a new preview.");
    let applied = 0;
    try {
      // Keep PostgREST IN filters below gateway URL limits for large catalogs.
      for (let offset = 0; offset < snapshot.ids.length; offset += 100) {
        const batch = snapshot.ids.slice(offset, offset + 100);
        await db.item.updateMany({ where: { id: { in: batch } }, data: { taxRate: snapshot.taxRate } });
        applied += batch.length;
      }
    } catch (error) {
      refresh(); throw new Error(`${applied} items updated before the operation stopped. Retry this preview to finish. ${errorMessage(error)}`);
    }
    refresh();
    return { ok: true, data: { count: snapshot.ids.length } };
  } catch (error) { return { ok: false, message: errorMessage(error) }; }
}

const patchSchema = z.object({
  id: z.string().min(1),
  hsCode: z.string().trim().regex(/^[0-9]{4}(\.[0-9]{1,4})?$/, "Use an HS code like 8528.5200.").optional(),
  uomId: z.string().min(1).optional(),
  taxRate: z.number().finite().min(0).max(100).optional(),
}).refine(row => row.hsCode !== undefined || row.uomId !== undefined || row.taxRate !== undefined, "Nothing to update.");

/** Set HS code, unit or tax on many catalog items at once (each row may carry its own HS code). */
export async function bulkPatchCatalogItems(updates: unknown): Promise<WorkspaceResult<{ count: number }>> {
  await requireKeys("maintain.items.view", "maintain.items.bulk_update");
  const parsed = z.array(patchSchema).min(1).max(200).safeParse(updates);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the values and try again." };
  try {
    const rows = await listTenantRecords("Item"); const known = new Set(rows.map(row => row.id));
    if (parsed.data.some(row => !known.has(row.id))) return { ok: false, message: "Some items are no longer available. Refresh and try again." };
    const uomIds = [...new Set(parsed.data.map(row => row.uomId).filter((id): id is string => Boolean(id)))];
    for (const id of uomIds) if (!(await db.uom.findUnique({ where: { id } }))) return { ok: false, message: "Choose an available unit." };
    let applied = 0;
    for (let offset = 0; offset < parsed.data.length; offset += 20) {
      const batch = parsed.data.slice(offset, offset + 20);
      await Promise.all(batch.map(({ id, ...data }) => db.item.updateMany({ where: { id }, data })));
      applied += batch.length;
    }
    refresh();
    return { ok: true, data: { count: applied } };
  } catch (error) { return { ok: false, message: errorMessage(error) }; }
}
