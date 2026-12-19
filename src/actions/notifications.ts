"use server";

import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { requireTenantId } from "@/lib/tenant-scope";
import { invalidatePendingApprovalCounts } from "@/lib/approval-count-cache";
import { invalidateUnreadCount } from "@/lib/notification-count-cache";
import type { AppNotification } from "@/types/database";

export type NotificationRow = Pick<AppNotification, "id" | "kind" | "title" | "body" | "href" | "readAt" | "createdAt">;

// Notifications are per user, so they need a valid session and tenant but no permission lookup.
// The bell's unread count is served by GET /api/notifications/unread-count (src/lib/notification-unread.ts).
async function currentUser() {
  const user = await getSessionUser();
  if (!user) throw new Error("Unauthorized");
  const tenantId = await requireTenantId("Notification");
  return { userId: user.id, tenantId };
}

export async function listMyNotifications(limit = 30): Promise<NotificationRow[]> {
  const { userId } = await currentUser();
  const rows = await db.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    href: row.href,
    readAt: row.readAt,
    createdAt: row.createdAt,
  }));
}

/** Marks one of the signed-in user's notifications as read. Other users' rows are never matched. */
export async function markNotificationRead(id: string): Promise<void> {
  const { userId } = await currentUser();
  const unread = await db.notification.findMany({ where: { id, userId, readAt: null } });
  const readAt = new Date().toISOString();
  for (const row of unread) {
    await db.notification.update({ where: { id: row.id }, data: { readAt } });
  }
  invalidateUnreadCount([userId]);
  invalidatePendingApprovalCounts();
}

export async function markAllNotificationsRead(): Promise<void> {
  const { userId } = await currentUser();
  const unread = await db.notification.findMany({ where: { userId, readAt: null } });
  const readAt = new Date().toISOString();
  for (const row of unread) {
    await db.notification.update({ where: { id: row.id }, data: { readAt } });
  }
  invalidateUnreadCount([userId]);
  invalidatePendingApprovalCounts();
}
