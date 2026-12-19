import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import pctTariffBundled from "../../scripts/fbr-hs-pct-tariff.json";

/** FBR HS reference rows are shared platform data (same tenant as `fbr-refdata`). */
const TENANT = "demo";

export type FbrHsReferenceRow = { hsCode: string; description: string };

function normalizeCacheRow(raw: Record<string, unknown>): FbrHsReferenceRow | null {
  const hsCode = String(raw.hsCode ?? raw.hS_CODE ?? "").trim();
  const description = String(raw.description ?? raw.itemDescription ?? "").trim();
  if (!hsCode || !description) return null;
  return { hsCode, description };
}

function loadJsonHsFile(fileName: string): FbrHsReferenceRow[] {
  try {
    const file = path.join(process.cwd(), "scripts", fileName);
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((row) => {
        if (!row || typeof row !== "object") return null;
        const rec = row as Record<string, unknown>;
        if ("hsCode" in rec && "description" in rec) {
          const hsCode = String(rec.hsCode).trim();
          const description = String(rec.description).trim();
          return hsCode && description ? { hsCode, description } : null;
        }
        return normalizeCacheRow(rec);
      })
      .filter((row): row is FbrHsReferenceRow => Boolean(row));
  } catch {
    return [];
  }
}

function rowsFromJsonArray(parsed: unknown): FbrHsReferenceRow[] {
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((row) => {
      if (!row || typeof row !== "object") return null;
      const rec = row as Record<string, unknown>;
      if ("hsCode" in rec && "description" in rec) {
        const hsCode = String(rec.hsCode).trim();
        const description = String(rec.description).trim();
        return hsCode && description ? { hsCode, description } : null;
      }
      return normalizeCacheRow(rec);
    })
    .filter((row): row is FbrHsReferenceRow => Boolean(row));
}

function loadBundledHsRows(): FbrHsReferenceRow[] {
  const fromImport = rowsFromJsonArray(pctTariffBundled);
  if (fromImport.length > 0) return fromImport;
  const pct = loadJsonHsFile("fbr-hs-pct-tariff.json");
  if (pct.length > 0) return pct;
  return loadJsonHsFile(".fbr-hs-cache.json");
}

let cachedRows: FbrHsReferenceRow[] | null = null;
let cachedAt = 0;
const CACHE_MS = 5 * 60 * 1000;

/** Merges synced DB rows with the bundled FBR HS cache (API snapshot). */
let inflight: Promise<FbrHsReferenceRow[]> | null = null;

/** Concurrent cold requests share one load instead of each querying the database. */
export async function loadFbrHsReferenceRows(): Promise<FbrHsReferenceRow[]> {
  const now = Date.now();
  if (cachedRows && now - cachedAt < CACHE_MS) return cachedRows;
  if (!inflight) {
    inflight = loadFbrHsReferenceRowsUncached().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

async function loadFbrHsReferenceRowsUncached(): Promise<FbrHsReferenceRow[]> {
  const now = Date.now();
  const bundled = loadBundledHsRows();
  let dbRows: FbrHsReferenceRow[] = [];
  try {
    const rows = await db.fbrRefHsCode.findMany({ where: { tenantId: TENANT } });
    dbRows = rows.map((row) => ({ hsCode: row.hsCode, description: row.description }));
  } catch {
    /* dev without DB */
  }

  const byCode = new Map<string, FbrHsReferenceRow>();
  for (const row of [...bundled, ...dbRows]) {
    if (!byCode.has(row.hsCode)) byCode.set(row.hsCode, row);
  }
  cachedRows = [...byCode.values()];
  cachedAt = now;
  return cachedRows;
}
