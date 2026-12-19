"use server";

import { requireSessionPermissions } from "@/lib/permissions/session-guard";

const ENDPOINT = "https://api.api-ninjas.com/v1/countryflag";
const CODE = /^[A-Z]{2}(-[A-Z]{3})?$/;
const FOUND_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MISSING_TTL_MS = 10 * 60 * 1000;
const MAX_CODES = 20;

type Entry = { url: string | null; expires: number };
const cache = new Map<string, Entry>();

async function fetchFlag(code: string, key: string): Promise<string | null> {
  try {
    const res = await fetch(`${ENDPOINT}?country=${encodeURIComponent(code)}`, {
      headers: { "X-Api-Key": key },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { square_image_url?: unknown };
    const url = typeof body.square_image_url === "string" ? body.square_image_url : "";
    return url.startsWith("https://media.api-ninjas.com/") ? url : null;
  } catch {
    return null;
  }
}

/**
 * Looks up square (1:1) flag image URLs from API Ninjas for 2-letter country codes.
 * Needs `API_NINJAS_KEY`; without it, returns {} and the UI keeps its initials avatar.
 * Only country codes leave the server.
 */
export async function loadCountryFlags(codes: string[]): Promise<Record<string, string>> {
  await requireSessionPermissions();
  const key = process.env.API_NINJAS_KEY?.trim();
  if (!key) return {};

  const wanted = [...new Set(codes.map((c) => String(c).trim().toUpperCase()))]
    .filter((c) => CODE.test(c))
    .slice(0, MAX_CODES);
  const now = Date.now();
  const stale = wanted.filter((c) => {
    const hit = cache.get(c);
    return !hit || hit.expires <= now;
  });
  const fetched = await Promise.all(stale.map(async (c) => [c, await fetchFlag(c, key)] as const));
  for (const [c, url] of fetched) {
    cache.set(c, { url, expires: now + (url ? FOUND_TTL_MS : MISSING_TTL_MS) });
  }

  const out: Record<string, string> = {};
  for (const c of wanted) {
    const url = cache.get(c)?.url;
    if (url) out[c] = url;
  }
  return out;
}
