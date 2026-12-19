import { Suspense } from "react";
import { BillingPageSkeleton, type BillingSkeletonTab } from "@/components/collections/billing-skeletons";
import { redirect } from "next/navigation";
import { loadWhatsAppBilling } from "@/actions/whatsapp-billing";
import { WhatsAppBillingWorkspace } from "@/components/collections/whatsapp-billing-workspace";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { defaultBillingFilters } from "@/lib/collections/whatsapp-billing/filters";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

const SKELETON_TABS = new Set(["pending", "templates", "logs", "usage"]);
const PENDING_FILTER_KEYS = ["period", "dateField", "from", "to", "partyType", "partyName", "employee", "status", "overdue", "q", "sort", "dir", "page", "pageSize"];

export default async function WhatsAppBillingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { permissions } = await requireSessionPermissions();
  assertViewPermissionOrRedirect("/collections/whatsapp", permissions);
  if (!hasPermission("collections.receivables.view" as PermissionKey, permissions)) {
    redirect("/");
  }
  const params = await searchParams;
  const tab = typeof params.tab === "string" ? params.tab : "";
  // Monthly billing now lives in Recurring Invoicing; old Monthly / automations links land there.
  if ((tab === "monthly" || tab === "automations") && typeof params.remind !== "string") redirect("/collections/recurring?channel=whatsapp");
  const defaultPending = (tab === "" || tab === "pending" || tab === "usage") && !PENDING_FILTER_KEYS.some((key) => {
    const value = params[key];
    return typeof value === "string" && value.length > 0;
  });
  const [company, initialPending] = await Promise.all([
    resolveCompanyForTenant(),
    defaultPending ? loadWhatsAppBilling(defaultBillingFilters()) : Promise.resolve(null),
  ]);

  return (
    <Suspense fallback={<BillingPageSkeleton channel="whatsapp" tab={SKELETON_TABS.has(tab) ? (tab as BillingSkeletonTab) : "pending"} />}>
      <WhatsAppBillingWorkspace
        companyName={company?.name ?? ""}
        canSend={hasPermission("collections.whatsapp.send" as PermissionKey, permissions)}
        canAutomate={hasPermission("collections.whatsapp.automate" as PermissionKey, permissions)}
        initialPending={initialPending ? { filters: defaultBillingFilters(), result: initialPending } : null}
      />
    </Suspense>
  );
}
