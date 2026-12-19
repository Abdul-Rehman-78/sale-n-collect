import { CompanyApprovalsWorkspace } from "@/components/approvals/company-approvals-workspace";
import { listApprovalRequests } from "@/lib/platform-approvals";
import { db } from "@/lib/db";
import { requireTenantId } from "@/lib/tenant-scope";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { hasPermission } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";

export default async function CompanyApprovalsPage() {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission("settings.approvals.view" as PermissionKey, permissions);
  const tenantId = await requireTenantId("Company");
  const company = await db.company.findFirst({ where: { tenantId } });
  const requests = company ? (await listApprovalRequests()).filter((row) => row.companyId === company.id).sort((a, b) => b.initiatedAt.localeCompare(a.initiatedAt)) : [];
  return <CompanyApprovalsWorkspace requests={requests} canSubmit={(user.role === "admin" || user.role === "superadmin") && hasPermission("settings.approvals.submit" as PermissionKey, permissions)} canViewFbr={hasPermission("settings.fbr.view" as PermissionKey, permissions)} />;
}
