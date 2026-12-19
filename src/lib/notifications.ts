import "server-only";
import { db } from "@/lib/db";
import { nowIso } from "@/lib/format";
import { invalidatePendingApprovalCounts } from "@/lib/approval-count-cache";
import { invalidateUnreadCount } from "@/lib/notification-count-cache";

export type NotifyInput = {
  tenantId: string;
  userIds: readonly string[];
  kind: string;
  title: string;
  body?: string;
  href?: string;
};

/** Writes in-app notifications. Best effort: a failure here never blocks the business action. */
export async function notify(input: NotifyInput): Promise<void> {
  const userIds = [...new Set(input.userIds.filter(Boolean))];
  // Every approval write notifies right after it, so this clears the sidebar badge count for the whole instance.
  invalidatePendingApprovalCounts();
  if (!userIds.length) return;
  try {
    const createdAt = nowIso();
    await db.notification.createMany({
      data: userIds.map((userId) => ({
        id: crypto.randomUUID(),
        tenantId: input.tenantId,
        userId,
        kind: input.kind,
        title: input.title,
        body: input.body ?? "",
        href: input.href ?? "",
        readAt: null,
        createdAt,
      })),
    });
    invalidateUnreadCount(userIds);
  } catch {
    // Notifications are informational; the approval or fiscalize result still stands.
  }
}
