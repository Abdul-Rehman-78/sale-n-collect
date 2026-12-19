import { Suspense } from "react";
import { listCompanyUsersForTenant } from "@/actions/company-users";
import { CompanyUsersWorkspace } from "@/components/users/company-users-workspace";
import { requireAdmin } from "@/lib/auth/session";
import { isSuperadmin } from "@/lib/auth/roles";
import { getOrgPolicyMap } from "@/lib/org-permission-store";
import { loadResolvedPermissionsForSession } from "@/lib/permissions/load-session-permissions";
import { hasPermission } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { requireTenantId, runUnscoped } from "@/lib/tenant-scope";
import { getTeamSeatSummary } from "@/lib/team-seats-server";

export default async function CompanyUsersPage() {
  const currentUser = await requireAdmin();
  const tenantId = await requireTenantId("AppUser");
  const resolved = await loadResolvedPermissionsForSession();

  const capabilities = {
    invite: resolved ? hasPermission("settings.users.invite" as PermissionKey, resolved) : false,
    updateUser: resolved ? hasPermission("settings.users.update" as PermissionKey, resolved) : false,
    resetPassword: resolved
      ? hasPermission("settings.users.reset_password" as PermissionKey, resolved)
      : false,
    manageStaffPermissions: true,
    // The superadmin owns company admin accounts. Admin rows stay visible here, read-only.
    lockAdminRows: true,
    // Only a superadmin acting in the company can delete admins or staff.
    deleteUser: isSuperadmin(currentUser.role),
  };

  const users = await listCompanyUsersForTenant();
  const orgPolicies = await runUnscoped(() => getOrgPolicyMap(tenantId));
  const seatSummary = await getTeamSeatSummary(tenantId);

  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading users…</p>}>
        <CompanyUsersWorkspace
          tenantId={tenantId}
          mode="company"
          initialUsers={users}
          initialOrgPolicies={orgPolicies}
          currentUserId={currentUser.id}
          capabilities={capabilities}
          seatSummary={{
            used: seatSummary.used,
            limit: seatSummary.limit,
            activeMembers: seatSummary.activeMembers,
            pendingInvites: seatSummary.pendingInvites,
          }}
        />
      </Suspense>
    </div>
  );
}
