import { redirect } from "next/navigation";
import {
  MaintainImportWorkspace,
  type MaintainImportTab,
} from "@/components/import/maintain-import-workspace";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { isPartyBillFieldsGranted } from "@/lib/party-bill-fields";
import { currentTenantId } from "@/lib/tenant-scope";

export default async function MaintainImportPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [{ permissions }, query, rentalBillEnabled] = await Promise.all([
    requireSessionPermissions(),
    searchParams,
    currentTenantId().then((tenantId) => isPartyBillFieldsGranted(tenantId)),
  ]);

  assertViewPermissionOrRedirect("/maintain/import", permissions);

  const allowedTabs: MaintainImportTab[] = [];
  if (hasPermission("maintain.customers.view" as PermissionKey, permissions)) {
    allowedTabs.push("clients");
  }
  if (hasPermission("maintain.vendors.view" as PermissionKey, permissions)) {
    allowedTabs.push("vendors");
  }
  if (hasPermission("maintain.items.view" as PermissionKey, permissions)) {
    allowedTabs.push("items");
  }
  if (
    hasPermission("inventory.add.view" as PermissionKey, permissions) &&
    hasPermission("inventory.csv_import.view" as PermissionKey, permissions)
  ) {
    allowedTabs.push("inventory");
  }

  if (allowedTabs.length === 0) redirect("/");

  const rawTab = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  const initialTab: MaintainImportTab = allowedTabs.includes(rawTab as MaintainImportTab)
    ? (rawTab as MaintainImportTab)
    : allowedTabs[0]!;

  return (
    <MaintainImportWorkspace
      allowedTabs={allowedTabs}
      initialTab={initialTab}
      rentalBillEnabled={rentalBillEnabled}
    />
  );
}
