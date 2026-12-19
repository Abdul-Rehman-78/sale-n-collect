import "server-only";

import { db } from "@/lib/db";
import { runUnscoped } from "@/lib/tenant-scope";
import { invalidateSessionUser } from "@/lib/auth/request-session";

/**
 * Invalidates all signed cookies for this user (password, role, tenant, deactivation).
 * Server-only helper — intentionally NOT a "use server" action so it cannot be
 * invoked as an unauthenticated POST endpoint.
 */
export async function bumpUserSessionVersion(userId: string): Promise<number> {
  return runUnscoped(async () => {
    const row = await db.appUser.findUnique({ where: { id: userId } });
    if (!row) throw new Error("User not found.");
    const next = (row.sessionVersion ?? 0) + 1;
    await db.appUser.update({ where: { id: userId }, data: { sessionVersion: next } });
    invalidateSessionUser(userId);
    return next;
  });
}
