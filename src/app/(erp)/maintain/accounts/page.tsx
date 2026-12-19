import { AccountsWorkspace } from "@/components/maintain/accounts-workspace";
import { db } from "@/lib/db";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import type { PermissionKey } from "@/lib/permissions/catalog";

export default async function ChartOfAccountsPage() {
  const [rows, { permissions }] = await Promise.all([
    db.account.findMany({ select: "id,code,name,type,parentId", orderBy: { code: "asc" } }),
    requireSessionPermissions(),
  ]);

  return (
    <AccountsWorkspace
      accounts={rows.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        type: a.type,
        parentId: a.parentId ?? null,
      }))}
      canCreate={hasPermission("maintain.accounts.create" as PermissionKey, permissions)}
      canUpdate={hasPermission("maintain.accounts.update" as PermissionKey, permissions)}
      canDelete={hasPermission("maintain.accounts.delete" as PermissionKey, permissions)}
    />
  );
}
