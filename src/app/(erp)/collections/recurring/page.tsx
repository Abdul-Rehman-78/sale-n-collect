import { loadRecurringWorkspace } from "@/actions/collections-recurring";
import { RecurringInvoicingWorkspace } from "@/components/collections/recurring/recurring-invoicing-workspace";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export default async function CollectionsRecurringPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { permissions } = await requireSessionPermissions();
  assertViewPermissionOrRedirect("/collections/recurring", permissions);
  const canBulkImport =
    hasPermission("collections.import.view" as PermissionKey, permissions) &&
    hasPermission("collections.import.commit" as PermissionKey, permissions) &&
    hasPermission("collections.recurring.manage" as PermissionKey, permissions);
  const raw = await searchParams;
  const tabParam = typeof raw.tab === "string" ? raw.tab : undefined;
  const initialTab = tabParam === "due" || tabParam === "upcoming" || tabParam === "plans" || tabParam === "deliveries" || tabParam === "invoices" ? tabParam : undefined;
  const channelParam = typeof raw.channel === "string" ? raw.channel : undefined;
  const initialChannel = channelParam === "whatsapp" || channelParam === "email" ? channelParam : "all";
  // Set by "Bill every month?" on the receivable form; the draft itself waits in sessionStorage.
  const openFromReceivable = raw.draft === "receivable";
  const workspace = await loadRecurringWorkspace();
  return (
    <RecurringInvoicingWorkspace
      initialData={workspace}
      initialTab={initialTab}
      initialChannel={initialChannel}
      canBulkImport={canBulkImport}
      openFromReceivable={openFromReceivable}
    />
  );
}
