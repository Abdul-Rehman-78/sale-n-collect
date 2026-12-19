import { resolveInsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { meterRoute } from "@/lib/cpu-meter";
import { consumeDashboardForcedRefresh, loadDashboardSlices } from "@/lib/dashboard/loaders/slices";
import { parseDashboardPeriod } from "@/lib/dashboard/loaders/window";
import { DASHBOARD_DATA_SLICES, type DashboardDataSlice } from "@/lib/dashboard/types";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { currentTenantId } from "@/lib/tenant-scope";

export const runtime = "nodejs";

const DASHBOARD_VIEW = "main.dashboard.view" as PermissionKey;
const VALID_SLICES = new Set<string>(DASHBOARD_DATA_SLICES);

export const GET = meterRoute("api:dashboard-widgets", async (request: Request) => {
  let session: Awaited<ReturnType<typeof requireSessionPermissions>>;
  try {
    session = await requireSessionPermissions();
  } catch {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { user, permissions } = session;
  if (!hasPermission(DASHBOARD_VIEW, permissions)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const tenantId = (await currentTenantId())?.trim();
  if (!tenantId) {
    return Response.json({ error: "No active company" }, { status: 400 });
  }

  const url = new URL(request.url);
  const period = parseDashboardPeriod(url.searchParams.get("period"));
  if (url.searchParams.get("fresh") === "1") {
    consumeDashboardForcedRefresh(tenantId);
  }

  const rawSlices = (url.searchParams.get("slices") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is DashboardDataSlice => VALID_SLICES.has(s));

  const slicesToLoad: DashboardDataSlice[] = rawSlices.length > 0 ? rawSlices : ["sales"];
  const caps = resolveInsightsHubCapabilities(permissions);

  const slices = await loadDashboardSlices({
    tenantId,
    userId: user.id,
    role: user.role,
    caps,
    period,
    slices: slicesToLoad,
  });

  return Response.json(
    {
      period,
      loadedAt: new Date().toISOString(),
      slices,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
});
