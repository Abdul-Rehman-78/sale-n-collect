import { redirect } from "next/navigation";
import { getCompanyUsagePageData } from "@/actions/company-usage";
import { CompanyUsageView, type CompanyUsageTabId } from "@/components/company-usage/company-usage-view";
import { meterCpu } from "@/lib/cpu-meter";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export default async function CompanyUsagePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { permissions } = await requireSessionPermissions();
  if (!hasPermission("settings.usage.view" as PermissionKey, permissions)) {
    redirect("/");
  }

  const [query, data] = await Promise.all([
    searchParams,
    meterCpu("page:settings-usage", () => getCompanyUsagePageData()),
  ]);
  const initialTab: CompanyUsageTabId = query.tab === "activity" ? "activity" : "storage";

  return (
    <div className="erp-main-safe-bottom">
      <CompanyUsageView
        initialTab={initialTab}
        storage={data.storage}
        initialActivity={data.initialActivity}
        initialPrevKpis={data.initialPrevKpis}
      />
    </div>
  );
}
