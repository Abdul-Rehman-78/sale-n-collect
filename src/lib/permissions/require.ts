import type { PermissionKey } from "./catalog";
import type { ResolvedPermissions } from "./types";

export type { ResolvedPermissions };

const DEFAULT_DENIED_MESSAGE = "You do not have access to this action.";

export class PermissionDeniedError extends Error {
  readonly permissionKey: PermissionKey;

  constructor(permissionKey: PermissionKey, message = DEFAULT_DENIED_MESSAGE) {
    super(message);
    this.name = "PermissionDeniedError";
    this.permissionKey = permissionKey;
  }
}

export function hasPermission(
  key: PermissionKey,
  resolved: ResolvedPermissions,
): boolean {
  if (resolved.isSuperadminBypass) return true;
  return resolved.keys.has(key);
}

export function requirePermission(
  key: PermissionKey,
  resolved: ResolvedPermissions,
  message?: string,
): void {
  if (!hasPermission(key, resolved)) {
    throw new PermissionDeniedError(key, message);
  }
}

export function assertPermission(
  key: PermissionKey,
  resolved: ResolvedPermissions,
): void {
  requirePermission(key, resolved);
}
