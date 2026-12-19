import { FBR_ENDPOINTS } from "@/lib/fbr-constants";
import { getActiveFbrToken } from "@/lib/fbr-config";
import { fbrOutboundFetch } from "@/lib/fbr-http";
import { scenarioFbrUomDescription } from "@/lib/fbr-scenario-uom";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import { resolveUomDescription } from "@/lib/fbr-refdata";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { scheduleBackground } from "@/lib/schedule-background";
import { nowIso } from "@/lib/format";

export type HsUomCacheEntry = { uoms: string[]; fetchedAt: string };
export type PreloadedHsUomCache = Record<string, HsUomCacheEntry>;

const HS_UOM_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const hsUomCache = new Map<string, { uoms: string[]; expiresAt: number }>();

function isFreshTimestamp(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) && Date.now() - ts < HS_UOM_TTL_MS;
}

function parseHsUomRows(body: unknown): string[] {
  const rows = Array.isArray(body) ? body : (body as { data?: unknown[] }).data || [];
  const out: string[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const description = String(rec.description ?? rec.uoM ?? rec.name ?? "").trim();
    if (description && !out.includes(description)) out.push(description);
  }
  return out;
}

async function readDbHsUomCache(hsCode: string): Promise<string[] | null> {
  if (process.env.VITEST === "true") return null;
  try {
    const { data, error } = await getSupabaseServiceRole()
      .from("FbrRefHsUom")
      .select("uoms, fetchedAt")
      .eq("hsCode", hsCode)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as { uoms?: unknown; fetchedAt?: string };
    if (!Array.isArray(row.uoms) || !isFreshTimestamp(row.fetchedAt)) return null;
    return row.uoms.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
  } catch {
    return null;
  }
}

function persistDbHsUomCache(hsCode: string, uoms: string[]): void {
  if (process.env.VITEST === "true" || !uoms.length) return;
  scheduleBackground(async () => {
    await getSupabaseServiceRole()
      .from("FbrRefHsUom")
      .upsert({ hsCode, uoms, fetchedAt: nowIso() }, { onConflict: "hsCode" });
  });
}

async function fetchHsUomFromPral(
  hsCode: string,
  options?: { token?: string; preloadedCache?: PreloadedHsUomCache },
): Promise<string[]> {
  const normalized = normalizeFbrHsCode(hsCode);
  if (!normalized) return [];

  const mem = hsUomCache.get(normalized);
  if (mem && mem.expiresAt > Date.now()) return mem.uoms;

  const preloaded = options?.preloadedCache?.[normalized];
  if (preloaded && Array.isArray(preloaded.uoms) && isFreshTimestamp(preloaded.fetchedAt)) {
    hsUomCache.set(normalized, { uoms: preloaded.uoms, expiresAt: Date.now() + HS_UOM_TTL_MS });
    return preloaded.uoms;
  }

  // Only hit DB individually when caller didn't supply a preloaded cache bundle.
  if (!options?.preloadedCache) {
    const fromDb = await readDbHsUomCache(normalized);
    if (fromDb) {
      hsUomCache.set(normalized, { uoms: fromDb, expiresAt: Date.now() + HS_UOM_TTL_MS });
      return fromDb;
    }
  }

  const token = options?.token !== undefined ? options.token : await getActiveFbrToken();
  if (!token) return [];

  const annexureIds = [1, 2, 3, 4, 5];
  const lists = await Promise.all(
    annexureIds.map(async (annexureId) => {
      const url = `${FBR_ENDPOINTS.hsUom}?hs_code=${encodeURIComponent(normalized)}&annexure_id=${annexureId}`;
      try {
        const res = await fbrOutboundFetch(url, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        });
        if (!res.ok) return [] as string[];
        const text = await res.text();
        if (!text) return [] as string[];
        return parseHsUomRows(JSON.parse(text));
      } catch {
        return [] as string[];
      }
    }),
  );

  const collected: string[] = [];
  for (const list of lists) {
    for (const desc of list) {
      if (!collected.includes(desc)) collected.push(desc);
    }
  }

  hsUomCache.set(normalized, { uoms: collected, expiresAt: Date.now() + HS_UOM_TTL_MS });
  persistDbHsUomCache(normalized, collected);
  return collected;
}

/** Test-only helper to clear the in-memory HS -> UOM cache between cases. */
export function clearHsUomMemoryCache(): void {
  hsUomCache.clear();
}

function pickAllowedUom(preferred: string, allowed: string[]): string {
  if (!allowed.length) return preferred;
  const lower = preferred.trim().toLowerCase();
  const exact = allowed.find((a) => a.toLowerCase() === lower);
  if (exact) return exact;
  const partial = allowed.find(
    (a) => a.toLowerCase().includes(lower) || lower.includes(a.toLowerCase())
  );
  if (partial) return partial;
  const pieces = allowed.find((a) => a.includes("Numbers, pieces"));
  if (pieces) return pieces;
  return allowed[0];
}

/**
 * Resolve PRAL `uoM` for a line (Technical Spec v1.12 §5.9 / error 0099). Server-only.
 */
export async function resolveFbrItemUom(input: {
  hsCode: string;
  uomCode: string;
  scenarioId?: string;
  fbrUoms: { code: string; name: string }[];
  token?: string;
  hsUomCache?: PreloadedHsUomCache;
}): Promise<string> {
  // Sandbox: DI scenario samples fix uoM per scenarioId (error 0099); do not override with HS_UOM (e.g. MT for 7214.x).
  if (input.scenarioId?.trim()) {
    return scenarioFbrUomDescription(input.scenarioId);
  }

  const fromLine = resolveUomDescription(input.uomCode, input.fbrUoms);
  const allowed = await fetchHsUomFromPral(input.hsCode, {
    token: input.token,
    preloadedCache: input.hsUomCache,
  });
  return pickAllowedUom(fromLine, allowed);
}

export { scenarioFbrUomDescription, FBR_UOM_NUMBERS_PIECES_UNITS } from "@/lib/fbr-scenario-uom";
