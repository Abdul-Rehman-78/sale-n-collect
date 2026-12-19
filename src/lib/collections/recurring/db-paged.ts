import "server-only";

export const POSTGREST_PAGE_SIZE = 1000;

/**
 * Fetches all matching rows across PostgREST 1,000-row windows so large tenants
 * never get silent truncation. Deduplicates by `id` when rows include an `id`.
 */
export async function findAllPaged<T>(
  fetchPage: (range: { from: number; to: number }) => Promise<T[]>,
  pageSize = POSTGREST_PAGE_SIZE,
  maxPages = 50,
): Promise<T[]> {
  const out: T[] = [];
  const seen = new Set<string>();

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    const from = pageIndex * pageSize;
    const to = from + pageSize - 1;
    const page = await fetchPage({ from, to });
    let added = 0;

    for (const row of page) {
      const id =
        row && typeof row === "object" && "id" in row && typeof (row as { id?: unknown }).id === "string"
          ? (row as { id: string }).id
          : null;
      if (id !== null) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      out.push(row);
      added += 1;
    }

    if (page.length < pageSize || added === 0) return out;
    if (pageIndex === maxPages - 1) {
      throw new Error(`Result exceeds ${maxPages * pageSize} rows; refusing to return a truncated list.`);
    }
  }

  return out;
}

/** Splits an array into fixed-size chunks for PostgREST `.in(...)` queries. */
export function chunkArray<T>(items: readonly T[], size = 100): T[][] {
  if (items.length === 0) return [];
  const safeSize = Math.max(1, Math.trunc(size));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}
