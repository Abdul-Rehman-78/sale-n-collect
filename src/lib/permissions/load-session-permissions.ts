import "server-only";
import { cache } from "react";
import { getSessionUser } from "@/lib/auth/session";
import { isSuperadmin } from "@/lib/auth/roles";
import { currentTenantId } from "@/lib/tenant-scope";
import { resolvePermissionsForRequest, type ResolvedPermissions } from "./resolve";

export const loadResolvedPermissionsForSession = cache(async (): Promise<ResolvedPermissions | null> => {
  const user = await getSessionUser();
  if (!user) return null;

  const actingTenantId = isSuperadmin(user.role) ? await currentTenantId() : null;

  return resolvePermissionsForRequest({
    id: user.id,
    role: user.role as "superadmin" | "admin" | "staff",
    tenantId: user.tenantId,
    actingTenantId,
  });
});
