import "server-only";
import { db } from "@/lib/db";
import { createSessionCookieValue } from "@/lib/session-cookie";
import { runUnscoped } from "@/lib/tenant-scope";

/**
 * A signed session cookie for the headless browser that renders a sale invoice's print page during a system run.
 *
 * The print page authenticates like any other page, through a cookie that points at a real, active AppUser. A
 * scheduled job has no user, so the cookie is signed for an active admin of the same company. It is only ever
 * handed to our own Chromium, aimed at the server-configured app origin (appBaseUrlFromRequest never trusts
 * request headers), and it is read-only use of that page. Returns null when the company has no active admin.
 */
const CACHE_TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; value: string | null }>();

export async function systemPrintSessionCookie(tenantId: string): Promise<string | null> {
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  const admin = await runUnscoped(() =>
    db.appUser.findFirst({
      where: { tenantId, role: "admin", active: true },
      select: "id,sessionVersion",
    }),
  );
  const value = admin ? createSessionCookieValue(admin.id, admin.sessionVersion ?? 0) : null;
  cache.set(tenantId, { at: Date.now(), value });
  return value;
}
