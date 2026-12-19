import "server-only";

import { getSessionUser } from "@/lib/auth/session";
import { currentTenantId } from "@/lib/tenant-scope";
import type { PermissionKey } from "./catalog";
import { resolvePermissionsForRequest, type PermissionUser, type ResolvedPermissions } from "./resolve";
import { PermissionDeniedError, requirePermission } from "./require";

export const PERMISSION_DENIED_MESSAGE = "You do not have access to this action.";

function toPermissionUser(
  user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>,
  actingTenantId: string | null,
): PermissionUser {
  const role = user.role === "superadmin" || user.role === "admin" || user.role === "staff"
    ? user.role
    : "staff";
  return {
    id: user.id,
    role,
    tenantId: user.tenantId,
    actingTenantId,
  };
}

export async function requireSessionPermissions(): Promise<{
  user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>;
  permissions: ResolvedPermissions;
}> {
  const user = await getSessionUser();
  if (!user) throw new Error("Unauthorized");
  const actingTenantId = await currentTenantId();
  const permissions = await resolvePermissionsForRequest(toPermissionUser(user, actingTenantId));
  return { user, permissions };
}

export function guardPermission(
  key: PermissionKey,
  permissions: ResolvedPermissions,
  message = PERMISSION_DENIED_MESSAGE,
): void {
  requirePermission(key, permissions, message);
}

export function isPermissionDenied(err: unknown): boolean {
  return err instanceof PermissionDeniedError;
}
