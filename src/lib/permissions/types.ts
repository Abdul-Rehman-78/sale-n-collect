import type { PermissionKey } from "./catalog";

export type ResolvedPermissions = {
  keys: ReadonlySet<PermissionKey>;
  isSuperadminBypass: boolean;
};
