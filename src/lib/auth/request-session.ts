import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import type { AppRole } from "@/lib/auth/roles";
import { SESSION_COOKIE, verifySessionCookie } from "@/lib/session-cookie";
import { currentSystemActor } from "@/lib/system-context";
import { runUnscoped } from "@/lib/tenant-scope";

export type RequestSession = {
  id: string;
  role: AppRole | string;
  tenantId: string;
  sessionVersion: number;
  name: string;
  email: string;
};

// Short cross-request cache for the AppUser row. It spares every poll and navigation the lookup
// while keeping deactivation and sessionVersion bumps effective within a few seconds. Writers that
// change active, role or sessionVersion call invalidateSessionUser so this instance sees it at once.
type SessionUserRow = Awaited<ReturnType<typeof db.appUser.findUnique>>;
const USER_ROW_TTL_MS = 3_000;
const USER_ROW_MAX = 500;
const userRowCache = new Map<string, { expiresAt: number; value: Promise<SessionUserRow> }>();

export function invalidateSessionUser(userId?: string): void {
  if (!userId) userRowCache.clear();
  else userRowCache.delete(userId);
}

/** The AppUser row through the same short cache the session uses, for per-request gates that need other columns. */
export function loadUserRow(id: string): Promise<SessionUserRow> {
  const hit = userRowCache.get(id);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = runUnscoped(() => db.appUser.findUnique({ where: { id } }));
  userRowCache.set(id, { expiresAt: Date.now() + USER_ROW_TTL_MS, value });
  value.catch(() => {
    if (userRowCache.get(id)?.value === value) userRowCache.delete(id);
  });
  if (userRowCache.size > USER_ROW_MAX) {
    const oldest = userRowCache.keys().next().value;
    if (oldest !== undefined) userRowCache.delete(oldest);
  }
  return value;
}

export type CookieSessionPointer = { sub: string; sv: number };

/** Reads and cryptographically verifies the session cookie without touching the database. */
export const readCookieSessionPointer = cache(async (): Promise<CookieSessionPointer | null> => {
  const jar = await cookies();
  const pointer = verifySessionCookie(jar.get(SESSION_COOKIE)?.value);
  return pointer ? { sub: pointer.sub, sv: pointer.sv } : null;
});

/**
 * Single cached session resolution per request: verify signed cookie pointer,
 * load AppUser once, enforce active + sessionVersion match.
 */
const resolveCookieSession = cache(async (): Promise<RequestSession | null> => {
  const pointer = await readCookieSessionPointer();
  if (!pointer) return null;

  const user = await loadUserRow(pointer.sub);
  if (!user || !user.active) return null;

  const sessionVersion = user.sessionVersion ?? 0;
  if (sessionVersion !== pointer.sv) return null;

  return {
    id: user.id,
    role: user.role,
    tenantId: user.tenantId,
    sessionVersion,
    name: user.name,
    email: user.email,
  };
});

/**
 * The session for the current request. A scheduled job has no cookie, so inside `runAsSystem` it gets a
 * synthetic company-admin session pinned to one tenant. That check sits outside the per-request cache on
 * purpose: one request may run several tenants one after another, and each must see its own session.
 */
export async function resolveRequestSession(): Promise<RequestSession | null> {
  const system = currentSystemActor();
  if (system) {
    return {
      id: system.id,
      role: "admin",
      tenantId: system.tenantId,
      sessionVersion: 0,
      name: system.name,
      email: "",
    };
  }
  return resolveCookieSession();
}
