"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { db } from "@/lib/db";
import { catalogItemMatchesQuery } from "@/lib/catalog-search";
import { dedupeCatalogItems } from "@/lib/catalog-items";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export type CatalogSearchHit = {
  id: string;
  name: string;
  sku: string;
  hsCode: string;
};

function rankCatalogHits(items: CatalogSearchHit[], query: string): CatalogSearchHit[] {
  const q = query.trim().toLowerCase();
  const score = (item: CatalogSearchHit) => {
    const sku = item.sku.trim().toLowerCase();
    const name = item.name.trim().toLowerCase();
    if (sku && sku === q) return 0;
    if (sku && sku.startsWith(q)) return 1;
    if (name === q) return 2;
    if (name.startsWith(q)) return 3;
    return 4;
  };
  return [...items].sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
}

/** Tenant-scoped catalog lookup for document list toolbars (name, SKU, barcode, HS). */
async function searchCatalogItemsImpl(query: string, limit = 6): Promise<CatalogSearchHit[]> {
  const { permissions } = await requireSessionPermissions();
  if (!hasPermission("maintain.items.view" as PermissionKey, permissions)) return [];

  const q = query.trim();
  if (q.length < 2) return [];

  const items = dedupeCatalogItems(await db.item.findMany());
  const hits = items
    .filter((item) => catalogItemMatchesQuery(item, q))
    .map((item) => ({
      id: item.id,
      name: item.name,
      sku: item.sku,
      hsCode: item.hsCode,
    }));

  return rankCatalogHits(hits, q).slice(0, Math.min(Math.max(limit, 1), 12));
}

// CPU audit #7 (P1): every editor action reports its own cost.
export async function searchCatalogItems(...args: Parameters<typeof searchCatalogItemsImpl>): ReturnType<typeof searchCatalogItemsImpl> {
  return meterCpu("action:catalog-search.searchCatalogItems", () => searchCatalogItemsImpl(...args));
}
