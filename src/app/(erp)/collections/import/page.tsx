import { CollectionsImportWorkspace } from "@/components/collections/collections-import-workspace";
import { listCollectionImportBatches } from "@/actions/collections-import";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export default async function CollectionsImportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { permissions } = await requireSessionPermissions();
  assertViewPermissionOrRedirect("/collections/import", permissions);
  const raw = await searchParams;
  const tabParam = typeof raw.tab === "string" ? raw.tab.toLowerCase() : undefined;
  const canViewRecurring = hasPermission("collections.recurring.view" as PermissionKey, permissions);
  const canManageRecurring = hasPermission("collections.recurring.manage" as PermissionKey, permissions);
  const initialEntry =
    tabParam === "recurring" && canViewRecurring
      ? "recurring"
      : tabParam === "grid" || tabParam === "manual"
        ? "grid"
        : "csv";
  const batches = await listCollectionImportBatches();

  return (
    <CollectionsImportWorkspace
      initialBatches={batches}
      initialEntry={initialEntry}
      canCommit={hasPermission("collections.import.commit" as PermissionKey, permissions)}
      canManage={hasPermission("collections.manage" as PermissionKey, permissions)}
      canViewRecurring={canViewRecurring}
      canManageRecurring={canManageRecurring}
    />
  );
}
