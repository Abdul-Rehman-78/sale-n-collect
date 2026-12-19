export type CatalogSearchFields = {
  name: string;
  sku: string;
  barcode?: string | null;
  hsCode: string;
};

/** Exact code/name matches first, then prefixes, then the rest; ties sort by name. */
export function rankCatalogSuggestions<T extends { sku: string; name: string }>(items: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  const score = (item: T) => {
    const sku = item.sku.trim().toLowerCase();
    const name = item.name.trim().toLowerCase();
    if (sku && sku === q) return 0;
    if (sku && sku.startsWith(q)) return 1;
    if (name === q) return 2;
    if (name.startsWith(q)) return 3;
    return 4;
  };
  return [...items].sort((left, right) => score(left) - score(right) || left.name.localeCompare(right.name));
}

/** Client-safe: whether a catalog row matches a toolbar search query. */
export function catalogItemMatchesQuery(item: CatalogSearchFields, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [item.name, item.sku, item.barcode ?? "", item.hsCode].some((value) =>
    value.toLowerCase().includes(q),
  );
}
