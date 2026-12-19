import { InventoryManagerWorkspace } from "@/components/add-inventory/inventory-manager-workspace";
import { loadInventoryWorkspaceData } from "@/lib/inventory-list-data";
import { hasPermission } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export async function InventoryListPage({
  pathname,
  initialTab = "view",
}: {
  pathname: "/add-inventory" | "/add-inventory/view" | "/add-inventory/add";
  initialTab?: "view" | "add";
}) {
  const { permissions } = await requireSessionPermissions();
  assertViewPermissionOrRedirect(pathname, permissions);
  const canEdit =
    hasPermission("maintain.items.view" as PermissionKey, permissions) &&
    hasPermission("maintain.items.update" as PermissionKey, permissions);
  const canSave =
    hasPermission("inventory.add.view" as PermissionKey, permissions) &&
    hasPermission("inventory.add.create" as PermissionKey, permissions);
  const canCsvImport = hasPermission("inventory.csv_import.view" as PermissionKey, permissions);

  let data: Awaited<ReturnType<typeof loadInventoryWorkspaceData>> | null = null;
  let initialError: string | undefined;
  try {
    data = await loadInventoryWorkspaceData(pathname);
  } catch (error) {
    initialError = error instanceof Error ? error.message : "Could not load inventory.";
  }

  return (
    <InventoryManagerWorkspace
      initialRows={data?.rows ?? null}
      initialError={initialError}
      units={data?.units ?? []}
      locations={data?.locations ?? []}
      canSave={canSave}
      canEdit={canEdit}
      canCsvImport={canCsvImport}
      initialTab={initialTab}
    />
  );
}
