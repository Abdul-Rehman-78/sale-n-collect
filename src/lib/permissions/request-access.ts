import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { assertViewPermissionOrRedirect } from "./routes";
import { isSuperadmin } from "@/lib/auth/roles";
import { currentTenantId } from "@/lib/tenant-scope";
import type { PermissionKey } from "./catalog";
import {
  PermissionDeniedError,
  hasPermission,
  requirePermission,
} from "./require";
import { resolvePermissionsForRequest, type PermissionUser, type ResolvedPermissions } from "./resolve";

/**
 * Session user plus resolved permissions, computed once per request. Layouts,
 * pages, and actions all call through here, so the org and assignment queries
 * run at most once per navigation.
 */
export const loadRequestPermissions = cache(async (): Promise<{
  user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>;
  resolved: ResolvedPermissions;
} | null> => {
  const user = await getSessionUser();
  if (!user) return null;

  const resolved = await resolvePermissionsForRequest(await permissionUserForSession(user));
  return { user, resolved };
});

/**
 * Permission input for a signed-in session. Shared by `loadRequestPermissions` and by routes that read
 * only the session identity (the profile read is skipped) and resolve permissions themselves.
 */
export async function permissionUserForSession(session: {
  id: string;
  role: string;
  tenantId: string;
}): Promise<PermissionUser> {
  const role = session.role;
  return {
    id: session.id,
    role:
      role === "superadmin" || role === "admin" || role === "staff"
        ? role
        : "staff",
    tenantId: session.tenantId,
    actingTenantId: isSuperadmin(role) ? await currentTenantId() : null,
  };
}

export async function requireRequestPermission(key: PermissionKey): Promise<ResolvedPermissions> {
  const ctx = await loadRequestPermissions();
  if (!ctx) throw new PermissionDeniedError(key);
  requirePermission(key, ctx.resolved);
  return ctx.resolved;
}

export async function hasRequestPermission(key: PermissionKey): Promise<boolean> {
  const ctx = await loadRequestPermissions();
  if (!ctx) return false;
  return hasPermission(key, ctx.resolved);
}

/** Server pages: redirect home when the user lacks view access for a route. */
export async function requireViewPermissionForPath(pathname: string): Promise<ResolvedPermissions> {
  const ctx = await loadRequestPermissions();
  if (!ctx) redirect("/login");
  assertViewPermissionOrRedirect(pathname, ctx.resolved);
  return ctx.resolved;
}

export async function requireAnyRequestPermission(
  keys: PermissionKey[],
): Promise<ResolvedPermissions> {
  const ctx = await loadRequestPermissions();
  if (!ctx) {
    throw new PermissionDeniedError(keys[0] ?? ("main.dashboard.view" as PermissionKey));
  }
  if (keys.some((key) => hasPermission(key, ctx.resolved))) {
    return ctx.resolved;
  }
  throw new PermissionDeniedError(keys[0] ?? ("main.dashboard.view" as PermissionKey));
}
