import "server-only";

import { headers } from "next/headers";
import { normalizeRequestPathname } from "@/lib/pathname";

function pathnameFromUrlLike(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) {
    return normalizeRequestPathname(trimmed);
  }
  try {
    const url = new URL(trimmed);
    return normalizeRequestPathname(url.pathname);
  } catch {
    return null;
  }
}

/**
 * Best-effort ERP pathname for the active request.
 * Prefer middleware `x-pathname`; fall back to Next.js `next-url` on RSC navigations.
 */
export async function getRequestPathname(): Promise<string | null> {
  const h = await headers();

  const fromMiddleware = h.get("x-pathname");
  if (fromMiddleware) {
    return normalizeRequestPathname(fromMiddleware);
  }

  const nextUrl = h.get("next-url");
  if (nextUrl) {
    const path = pathnameFromUrlLike(nextUrl);
    if (path) return path;
  }

  const invokePath = h.get("x-invoke-path");
  if (invokePath) {
    return normalizeRequestPathname(invokePath);
  }

  return null;
}

/** Read a single query param from the active request URL (`next-url` header). */
export async function getRequestSearchParam(name: string): Promise<string | null> {
  const h = await headers();
  const nextUrl = h.get("next-url")?.trim();
  if (!nextUrl) return null;
  try {
    const url = nextUrl.startsWith("/") ? new URL(nextUrl, "http://localhost") : new URL(nextUrl);
    const value = url.searchParams.get(name);
    return value?.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}
