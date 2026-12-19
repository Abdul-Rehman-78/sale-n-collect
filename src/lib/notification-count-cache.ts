import { cacheMeterHooks } from "@/lib/cpu-meter";
import { createTtlCache } from "@/lib/ttl-cache";

// The bell polls the unread count from every ERP page and on focus. The count is a display hint, so it is
// reused for a short time per user. Writers (mark read, new notification) clear this instance's entry at once;
// other instances catch up within the TTL.
const unreadCountCache = createTtlCache<number>(30_000, 500, Date.now, cacheMeterHooks("notification-unread"));

export function getCachedUnreadCount(userId: string, load: () => Promise<number>): Promise<number> {
  return unreadCountCache.get(userId, load);
}

export function invalidateUnreadCount(userIds: readonly string[]): void {
  for (const userId of userIds) unreadCountCache.invalidate(userId);
}
