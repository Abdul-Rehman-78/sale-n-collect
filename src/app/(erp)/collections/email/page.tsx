import { Suspense } from "react";
import { BillingPageSkeleton } from "@/components/collections/billing-skeletons";
import { redirect } from "next/navigation";
import { loadEmailBilling } from "@/actions/email-billing";
import { EmailBillingWorkspace } from "@/components/collections/email-billing-workspace";
import { defaultBillingFilters } from "@/lib/collections/whatsapp-billing/filters";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

const FILTER_KEYS = ["period", "dateField", "from", "to", "partyType", "partyName", "employee", "status", "overdue", "q", "sort", "dir", "page", "pageSize"];

export default async function EmailBillingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { permissions } = await requireSessionPermissions();
  assertViewPermissionOrRedirect("/collections/email", permissions);
  if (!hasPermission("collections.receivables.view" as PermissionKey, permissions)) redirect("/");
  const params = await searchParams;
  const tab = typeof params.tab === "string" ? params.tab : "";
  // Monthly billing now lives in Recurring Invoicing; old Monthly / automations links land there.
  if ((tab === "monthly" || tab === "automations") && typeof params.remind !== "string") redirect("/collections/recurring?channel=email");
  const defaultPending = (tab === "" || tab === "pending") && !FILTER_KEYS.some((key) => {
    const value = params[key];
    return typeof value === "string" && value.length > 0;
  });
  const initial = defaultPending ? await loadEmailBilling(defaultBillingFilters()).catch(() => null) : null;

  return (
    <Suspense fallback={<BillingPageSkeleton channel="email" />}>
      <EmailBillingWorkspace
        canSend={hasPermission("collections.email.send" as PermissionKey, permissions)}
        canAutomate={hasPermission("collections.email.automate" as PermissionKey, permissions)}
        initialPending={initial ? { filters: defaultBillingFilters(), result: initial } : null}
      />
    </Suspense>
  );
}
