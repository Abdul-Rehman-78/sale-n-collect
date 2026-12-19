import { getResolvedDashboardLayoutForSession } from "@/actions/dashboard-layout";
import { DashboardOverview } from "@/components/dashboard-overview";
import { DashboardWorkspace } from "@/components/dashboard/dashboard-workspace";
import { resolveInsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { resolveCompanyForSession } from "@/lib/company-context";
import { meterCpu } from "@/lib/cpu-meter";
import { buildDashboardData } from "@/lib/dashboard-metrics";
import { loadDashboardSlices } from "@/lib/dashboard/loaders/slices";
import { extractRequiredSlices } from "@/lib/dashboard/widget-registry";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";

const DASHBOARD_VIEW = "main.dashboard.view" as PermissionKey;

const emptyDashboardData = buildDashboardData({
  sales: [],
  purchases: [],
  customers: [],
  parties: [],
});

export default async function DashboardPage() {
  return meterCpu("page:home-dashboard", () => loadDashboardPage());
}

async function loadDashboardPage() {
  const { user, permissions } = await requireSessionPermissions();
  if (!hasPermission(DASHBOARD_VIEW, permissions)) {
    return <DashboardOverview data={emptyDashboardData} />;
  }

  const caps = resolveInsightsHubCapabilities(permissions);
  const [tenantId, resolvedLayout, company] = await Promise.all([
    requireTenantId("DashboardPage"),
    meterCpu("dash:layout", () => getResolvedDashboardLayoutForSession()),
    meterCpu("dash:company", () => resolveCompanyForSession()).catch(() => null),
  ]);

  const requiredSlices = extractRequiredSlices(resolvedLayout.layout.items);
  const slices = await loadDashboardSlices({
    tenantId: tenantId.trim(),
    userId: user.id,
    role: user.role,
    caps,
    period: "monthly",
    slices: requiredSlices,
  });

  return (
    <DashboardWorkspace
      initial={{
        period: "monthly",
        loadedAt: new Date().toISOString(),
        layout: resolvedLayout.layout,
        layoutMeta: resolvedLayout.meta,
        capabilities: caps,
        slices,
        companyName: company?.name ?? "",
      }}
    />
  );
}
