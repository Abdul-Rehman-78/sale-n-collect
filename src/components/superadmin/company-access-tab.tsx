import {
  listCompanyTeamInvitationsForSuperadmin,
  listCompanyUsers,
  loadCompanyAdminAccessForSuperadmin,
} from "@/actions/superadmin-company-access";
import type { CompanyPlanPanel } from "@/actions/plans";
import type { AccessMap } from "@/components/access/access-model";
import {
  CompanyAccessWorkspace,
  type CompanyTeamMemberRow,
} from "@/components/superadmin/company-access/company-access-workspace";
import { filterCompanyTeamRows, sortCompanyTeamRows } from "@/lib/company-admin-scope";
import { getOrgPolicyMap, listTenantAccessRows } from "@/lib/org-permission-store";
import { userAccessMap } from "@/lib/permissions/user-access";
import { getCompanyPlanSummary, listPlans } from "@/lib/plans-server";
import { listSuperadminCompanies } from "@/lib/superadmin/company-list";
import { runUnscoped } from "@/lib/tenant-scope";

/**
 * Team & access tab. One page for who is on the company (admins, read-only staff, invites, seats),
 * what the company has (plan and features) and what each member can do. Staff remain managed by
 * the company admin in Maintain → Users and Access control, so staff views here are read-only.
 */
export async function CompanyAccessTab({ tenantId, companyName }: { tenantId: string; companyName: string }) {
  const [users, invites, orgPolicies, summary, plans, adminAccess, accessRows, companies] = await Promise.all([
    listCompanyUsers(tenantId),
    listCompanyTeamInvitationsForSuperadmin(tenantId),
    runUnscoped(() => getOrgPolicyMap(tenantId)),
    runUnscoped(() => getCompanyPlanSummary(tenantId)),
    runUnscoped(() => listPlans()),
    loadCompanyAdminAccessForSuperadmin(tenantId),
    runUnscoped(() => listTenantAccessRows(tenantId)),
    listSuperadminCompanies(),
  ]);
  // The Companies list tints each tile by the company's place in this same list.
  const avatarIndex = Math.max(0, companies.findIndex((company) => company.tenantId === tenantId));

  const members: CompanyTeamMemberRow[] = sortCompanyTeamRows(filterCompanyTeamRows(users)).map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role as "admin" | "staff",
    department: user.department,
    roleTags: user.roleTags,
    avatarStyle: user.avatarStyle,
    avatar: user.avatar ?? null,
    active: user.active,
  }));

  const initialAccess: Record<string, AccessMap> = {};
  for (const member of members) {
    initialAccess[member.id] = userAccessMap(member.role, accessRows[member.id] ?? []);
  }

  const panel: CompanyPlanPanel = { ...summary, plans };

  return (
    <CompanyAccessWorkspace
      tenantId={tenantId}
      companyName={companyName}
      avatarIndex={avatarIndex}
      initialMembers={members}
      initialInvites={invites}
      initialOrgPolicies={orgPolicies}
      initialPanel={panel}
      initialAccess={initialAccess}
      adminAccess={adminAccess}
    />
  );
}
