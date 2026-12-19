"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { CUSTOM_ITEM_ID } from "@/lib/documents";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { canMutateCatalogFromDocument } from "@/lib/permissions/catalog-mutate";
import {
  guardPermission,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import { blankUrdu } from "@/lib/document-line-urdu";
import { catalogRateModeForDocument, queuesCatalogSyncForDocument } from "@/lib/catalog-line-patch";
import { ensureCatalogItem, type CatalogItemRecord } from "@/lib/catalog-items";
import { addPendingCatalogItems } from "@/actions/items-workspace";
import { resolveHsCodeForItemName } from "@/lib/fbr-hs-lookup";
import {
  getInvoiceCatalogSyncState,
  isInvoiceCatalogSyncPaused,
  queuePendingInvoiceCatalogItem,
  setInvoiceCatalogSyncPaused,
} from "@/lib/invoice-catalog-sync";

export async function getInvoiceCatalogSyncSettings() {
  const { permissions } = await requireSessionPermissions();
  guardPermission("maintain.items.view" as PermissionKey, permissions);
  return getInvoiceCatalogSyncState();
}

export async function setInvoiceCatalogSyncPausedAction(paused: boolean) {
  const { permissions } = await requireSessionPermissions();
  guardPermission("maintain.items.view" as PermissionKey, permissions);
  guardPermission("maintain.items.update" as PermissionKey, permissions);
  await setInvoiceCatalogSyncPaused(paused);
  const state = await getInvoiceCatalogSyncState();
  revalidatePath("/maintain/items");
  return state;
}

export async function syncPendingInvoiceCatalogItems(ids: string[]) {
  return addPendingCatalogItems(ids);
}

export type EnsureCatalogItemResult =
  | { status: "created"; item: CatalogItemRecord }
  | { status: "queued" }
  | null;

async function ensureCatalogItemFromLineImpl(
  line: {
    itemId: string;
    itemCode: string;
    description: string;
    descriptionUr?: string;
    hsCode: string;
    rate: number;
    taxRate: number;
  },
  document?: { type: string; id?: string },
): Promise<EnsureCatalogItemResult> {
  const { permissions } = await requireSessionPermissions();
  if (!canMutateCatalogFromDocument(permissions, document)) {
    guardPermission("maintain.items.create" as PermissionKey, permissions);
  }
  const description = line.description.trim();
  if (!description || /^Item \d+$/.test(description)) return null;
  if (line.itemId && line.itemId !== CUSTOM_ITEM_ID) return null;

  if (queuesCatalogSyncForDocument(document?.type, await isInvoiceCatalogSyncPaused())) {
    await queuePendingInvoiceCatalogItem({
      itemCode: line.itemCode,
      description,
      hsCode: line.hsCode,
      rate: line.rate,
      taxRate: line.taxRate,
    });
    return { status: "queued" };
  }

  const nameUr = blankUrdu(line.descriptionUr);
  const item = await ensureCatalogItem(
    { ...line, rateTarget: catalogRateModeForDocument(document?.type), ...(nameUr ? { nameUr } : {}) },
    description,
  );
  revalidatePath("/maintain/items");
  revalidatePath("/add-inventory");
  revalidatePath("/add-inventory/view");
  return { status: "created", item };
}

async function createCatalogItemQuickImpl(
  input: {
    name: string;
    nameUr?: string;
    sku?: string;
    hsCode?: string;
    saleRate?: number;
    taxRate?: number;
    qtyPricingEnabled?: boolean;
    qtyPricingQty?: number;
    /** Sales invoices only; omitted for purchase documents so their items keep the default. */
    showItemNumberOnInvoice?: boolean;
  },
  document?: { type: string; id?: string },
): Promise<CatalogItemRecord> {
  const { permissions } = await requireSessionPermissions();
  if (!canMutateCatalogFromDocument(permissions, document)) {
    guardPermission("maintain.items.create" as PermissionKey, permissions);
  }
  const name = input.name.trim();
  if (!name) throw new Error("Item name is required.");

  let hsCode = input.hsCode?.trim() || "";
  if (!hsCode) hsCode = await resolveHsCodeForItemName(name);
  const nameUr = blankUrdu(input.nameUr);
  const ensured = await ensureCatalogItem(
    {
      itemCode: input.sku?.trim() || "",
      hsCode,
      rate: input.saleRate ?? 0,
      taxRate: input.taxRate ?? 0,
      rateTarget: catalogRateModeForDocument(document?.type),
      qtyPricingEnabled: input.qtyPricingEnabled ?? false,
      qtyPricingQty: input.qtyPricingEnabled ? input.qtyPricingQty ?? 0 : 0,
      ...(nameUr ? { nameUr } : {}),
    },
    name
  );
  let item: CatalogItemRecord = ensured;
  const wantsItemNumber = input.showItemNumberOnInvoice;
  if (wantsItemNumber !== undefined && wantsItemNumber !== Boolean(ensured.showItemNumberOnInvoice)) {
    // Also covers an existing item matched by name or SKU, so the choice made in the dialog sticks.
    await db.item.update({ where: { id: ensured.id }, data: { showItemNumberOnInvoice: wantsItemNumber } });
    item = { ...ensured, showItemNumberOnInvoice: wantsItemNumber };
  }
  revalidatePath("/maintain/items");
  revalidatePath("/add-inventory");
  revalidatePath("/add-inventory/view");
  revalidatePath("/");
  return item;
}

export type DeleteItemsResult = { ok: true; deleted: number; kept: number } | { ok: false; message: string };

/**
 * Deletes catalog items. Requires maintain.items.delete. An item that already appears on a document
 * line is kept, so invoice history stays readable.
 */
export async function deleteItems(ids: string[]): Promise<DeleteItemsResult> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("maintain.items.delete" as PermissionKey, permissions);
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return { ok: true, deleted: 0, kept: 0 };

  const used = await db.documentLine.findMany({ where: { itemId: { in: unique } } });
  const usedIds = new Set(used.map(line => line.itemId));
  const deletable = unique.filter(id => !usedIds.has(id));
  if (deletable.length > 0) {
    await db.item.deleteMany({ where: { id: { in: deletable } } });
  }
  revalidatePath("/maintain/items");
  return { ok: true, deleted: deletable.length, kept: unique.length - deletable.length };
}

// CPU audit #7 (P1): every editor action reports its own cost.
export async function ensureCatalogItemFromLine(...args: Parameters<typeof ensureCatalogItemFromLineImpl>): ReturnType<typeof ensureCatalogItemFromLineImpl> {
  return meterCpu("action:items.ensureCatalogItemFromLine", () => ensureCatalogItemFromLineImpl(...args));
}

export async function createCatalogItemQuick(...args: Parameters<typeof createCatalogItemQuickImpl>): ReturnType<typeof createCatalogItemQuickImpl> {
  return meterCpu("action:items.createCatalogItemQuick", () => createCatalogItemQuickImpl(...args));
}
