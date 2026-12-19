import { cookies } from "next/headers";
import { resolveRequestSession } from "@/lib/auth/request-session";
import { db } from "@/lib/db";
import { getCachedUnreadCount } from "@/lib/notification-count-cache";
import { SESSION_COOKIE, verifySessionCookie } from "@/lib/session-cookie";
import { getSupabaseServiceRole } from "@/lib/supabase/server";

// Set once the RPC is known to be missing (migration not applied), so the bell uses the two reads for a while.
let unreadRpcMissingUntil = 0;

/** Test hook: forget that the RPC was missing. */
export function resetUnreadRpcMissing(): void {
  unreadRpcMissingUntil = 0;
}

/**
 * Unread notification count for the signed-in user, used by `GET /api/notifications/unread-count`.
 * The bell polls in the background, so a signed-out or stale session returns 0 instead of an error.
 * One round trip through get_session_unread_count validates the user (active, session version) and counts,
 * without loading the whole AppUser row. The signed cookie is checked in memory first.
 */
export async function loadUnreadCountForRequest(): Promise<number> {
  if (Date.now() >= unreadRpcMissingUntil) {
    const jar = await cookies();
    const pointer = verifySessionCookie(jar.get(SESSION_COOKIE)?.value);
    if (!pointer) return 0;
    try {
      const rpc = await getSupabaseServiceRole().rpc("get_session_unread_count", {
        p_user: pointer.sub,
        p_session_version: pointer.sv,
      });
      if (!rpc.error && typeof rpc.data === "number") return Math.max(0, rpc.data);
      if (rpc.error && /does not exist|schema cache/i.test(rpc.error.message ?? "")) {
        unreadRpcMissingUntil = Date.now() + 10 * 60_000;
      }
    } catch {
      // No service-role configuration or a transport error: use the reads below.
    }
  }
  const user = await resolveRequestSession();
  if (!user) return 0;
  return getCachedUnreadCount(user.id, () => db.notification.count({ where: { userId: user.id, readAt: null } }));
}
