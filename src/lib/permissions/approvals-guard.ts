import type { PermissionKey } from "./catalog";
import type { ResolvedPermissions } from "./types";
import { guardPermission } from "./session-guard";

/** Wave 2: call from submitCompanyApprovalRequest when invites agent owns platform.ts */
export function requireApprovalsSubmitPermission(permissions: ResolvedPermissions): void {
  guardPermission("settings.approvals.submit" as PermissionKey, permissions);
}
