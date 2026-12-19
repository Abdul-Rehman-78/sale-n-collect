import { redirect } from "next/navigation";
import { listCompanyUsersForTenant } from "@/actions/company-users";
import { AccessControlWorkspace } from "@/components/access/access-control-workspace";
import { requireAdmin } from "@/lib/auth/session";
import { getOrgPolicyMap, listTenantAccessRows } from "@/lib/org-permission-store";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { loadResolvedPermissionsForSession } from "@/lib/permissions/load-session-permissions";
import { hasPermission } from "@/lib/permissions/require";
import { requireTenantId, runUnscoped } from "@/lib/tenant-scope";
import { userAccessMap } from "@/lib/permissions/user-access";

export default async function AccessControlPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string }>;
}) {
  const [current, resolved, tenantId, { user }] = await Promise.all([
    requireAdmin(),
    loadResolvedPermissionsForSession(),
    requireTenantId("AppUser"),
    searchParams,
  ]);
  if (!resolved || !hasPermission("settings.access.view" as PermissionKey, resolved)) redirect("/403");
  const canManage = hasPermission("settings.access.manage" as PermissionKey, resolved);

  const [members, orgPolicies, accessRows] = await Promise.all([
    listCompanyUsersForTenant(),
    runUnscoped(() => getOrgPolicyMap(tenantId)),
    runUnscoped(() => listTenantAccessRows(tenantId)),
  ]);
  const users = members
    .filter((member) => member.role === "admin" || member.role === "staff")
    .map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role as "admin" | "staff",
      department: member.department,
      roleTags: member.roleTags,
      avatarStyle: member.avatarStyle,
      avatar: member.avatar ?? null,
    }));
  // Everyone's access in one query, so switching teammates is instant.
  const initialAccess = Object.fromEntries(
    users.map((member) => [member.id, userAccessMap(member.role, accessRows[member.id] ?? [])]),
  );

  return (
    <div className="flex flex-col gap-6">
      <AccessControlWorkspace
        users={users}
        initialUserId={user && users.some((member) => member.id === user) ? user : (users[0]?.id ?? "")}
        currentUserId={current.id}
        canManage={canManage}
        orgPolicies={orgPolicies}
        initialAccess={initialAccess}
      />
    </div>
  );
}
