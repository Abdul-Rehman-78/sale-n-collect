import "server-only";

import { db } from "@/lib/db";
import { ROLES } from "@/lib/auth/roles";

export async function assertLastActiveAdmin(
  tenantId: string,
  targetUserId: string,
  updates: { role?: string; active?: boolean },
): Promise<void> {
  const demoting =
    (updates.role !== undefined && updates.role !== ROLES.ADMIN) || updates.active === false;
  if (!demoting) return;

  const target = await db.appUser.findUnique({ where: { id: targetUserId } });
  if (!target || target.tenantId !== tenantId || target.role !== ROLES.ADMIN) return;

  const admins = await db.appUser.findMany({
    where: { tenantId, role: ROLES.ADMIN, active: true },
  });
  if (admins.length <= 1 && admins[0]?.id === targetUserId) {
    throw new Error("Cannot deactivate or demote the last active admin for this company.");
  }
}
