import "server-only";
import { createHash } from "node:crypto";
import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { mutateCompanySetting } from "@/lib/company-setting-store";
import type { ItemInput, PendingCatalogItem } from "@/lib/items-workspace";

export const INVOICE_CATALOG_SYNC_PAUSED_KEY = "invoice_catalog_sync_paused";
export const PENDING_INVOICE_CATALOG_ITEMS_KEY = "pending_invoice_catalog_items";
export type PendingCatalogLine = PendingCatalogItem;
type QueuedLine = { itemCode: string; description: string; hsCode: string; rate: number; taxRate: number; nameUr?: string };
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

function parseQueue(raw: string | null): PendingCatalogItem[] {
  if (!raw) return [];
  try {
    const rows = JSON.parse(raw) as PendingCatalogItem[];
    if (!Array.isArray(rows)) throw new Error();
    return rows.map(row => {
      if (!row || typeof row.description !== "string" || typeof row.itemCode !== "string") throw new Error();
      const id = row.id || `legacy-${hash(JSON.stringify([row.queuedAt, row.itemCode, row.description]))}`;
      const revision = hash(JSON.stringify([id, row.itemCode, row.description, row.hsCode, row.rate, row.taxRate, row.queuedAt, row.reviewed]));
      return { ...row, id, revision };
    });
  } catch { throw new Error("Pending items could not be read. The saved queue has been preserved."); }
}
const activeClaim = (row: PendingCatalogItem) => Boolean(row.processingToken && row.processingAt && Date.now() - Date.parse(row.processingAt) < 120_000);
const key = (line: QueuedLine) => `${line.itemCode.trim().toLowerCase()}::${line.description.trim().toLowerCase()}`;

export async function isInvoiceCatalogSyncPaused() { return (await getAppSetting(INVOICE_CATALOG_SYNC_PAUSED_KEY)) === "true"; }
export async function setInvoiceCatalogSyncPaused(paused: boolean) { await setAppSetting(INVOICE_CATALOG_SYNC_PAUSED_KEY, paused ? "true" : "false"); }
export async function getPendingInvoiceCatalogItems() { return parseQueue(await getAppSetting(PENDING_INVOICE_CATALOG_ITEMS_KEY)); }

export async function queuePendingInvoiceCatalogItem(input: QueuedLine) {
  const description = input.description.trim(); if (!description || /^Item \d+$/.test(description)) return;
  const line = { ...input, description, itemCode: input.itemCode.trim(), hsCode: input.hsCode.trim(), id: crypto.randomUUID(), queuedAt: new Date().toISOString() };
  await mutateCompanySetting(PENDING_INVOICE_CATALOG_ITEMS_KEY, raw => {
    const rows = parseQueue(raw);
    if (!rows.some(row => key(row) === key(line))) rows.push({ ...line, revision: "" });
    return { value: JSON.stringify(rows), result: undefined };
  });
}

export async function updatePendingCatalogItem(id: string, revision: string, reviewed: ItemInput) {
  return mutateCompanySetting(PENDING_INVOICE_CATALOG_ITEMS_KEY, raw => {
    const rows = parseQueue(raw); const row = rows.find(row => row.id === id);
    if (!row) throw new Error("This pending item has already been processed.");
    if (row.revision !== revision) throw new Error("This item changed in another session. Refresh and review it again.");
    if (activeClaim(row)) throw new Error("This item is being added to the catalog. Try again shortly.");
    row.reviewed = reviewed; delete row.processingToken; delete row.processingAt;
    const value = JSON.stringify(rows);
    return { value, result: parseQueue(value).find(row => row.id === id)! };
  });
}

export async function claimPendingCatalogItems(ids: string[], token: string) {
  return mutateCompanySetting(PENDING_INVOICE_CATALOG_ITEMS_KEY, raw => {
    const rows = parseQueue(raw); const selected = new Set(ids);
    const claimed: PendingCatalogItem[] = []; const unavailable: string[] = [];
    for (const id of selected) {
      const row = rows.find(row => row.id === id);
      if (!row || activeClaim(row)) { unavailable.push(id); continue; }
      row.processingToken = token; row.processingAt = new Date().toISOString(); claimed.push(row);
    }
    return { value: JSON.stringify(rows), result: { claimed, unavailable } };
  });
}

export async function finishPendingCatalogItems(token: string, successfulIds: string[]) {
  return mutateCompanySetting(PENDING_INVOICE_CATALOG_ITEMS_KEY, raw => {
    const successful = new Set(successfulIds);
    const rows = parseQueue(raw).filter(row => !(row.processingToken === token && successful.has(row.id)));
    for (const row of rows) if (row.processingToken === token) { delete row.processingToken; delete row.processingAt; }
    return { value: JSON.stringify(rows), result: rows.length };
  });
}

/** Renew the batch while processing, and stop if another session reclaimed it. */
export async function renewPendingCatalogClaims(token: string, ids: string[]) {
  await mutateCompanySetting(PENDING_INVOICE_CATALOG_ITEMS_KEY, raw => {
    const rows = parseQueue(raw);
    if (ids.some(id => !rows.some(row => row.id === id && row.processingToken === token))) throw new Error("The pending selection changed in another session. Retry the remaining items.");
    const selected = new Set(ids); const now = new Date().toISOString();
    for (const row of rows) if (selected.has(row.id)) row.processingAt = now;
    return { value: JSON.stringify(rows), result: undefined };
  });
}

export async function getInvoiceCatalogSyncState() {
  const [paused, pending] = await Promise.all([isInvoiceCatalogSyncPaused(), getPendingInvoiceCatalogItems()]);
  return { paused, pendingCount: pending.length };
}
