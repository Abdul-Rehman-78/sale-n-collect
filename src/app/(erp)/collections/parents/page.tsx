import { CollectionParentsWorkspace } from "@/components/collections/collection-parents-workspace";
import { listCollectionParentMembers, listCollectionParents } from "@/actions/collection-parents";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export default async function CollectionParentsPage() {
  const { permissions } = await requireSessionPermissions();
  assertViewPermissionOrRedirect("/collections/parents", permissions);
  const [rows, members] = await Promise.all([listCollectionParents(), listCollectionParentMembers()]);
  return (
    <CollectionParentsWorkspace
      initialRows={rows}
      initialMembers={members}
      canManage={hasPermission("collections.manage" as PermissionKey, permissions)}
    />
  );
}
