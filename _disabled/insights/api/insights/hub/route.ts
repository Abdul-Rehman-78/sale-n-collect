import { resolveInsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { meterRoute } from "@/lib/cpu-meter";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { currentTenantId } from "@/lib/tenant-scope";
import { consumeForcedRefresh } from "@/lib/insights-hub/hub-cache";
import { parseInsightsRangePreset, resolveInsightsRange } from "@/lib/insights-hub/loaders/range";
import { loadInsightsHubTier1 } from "@/lib/insights-hub/loaders/tier1";
import { loadInsightsHubTier2 } from "@/lib/insights-hub/loaders/tier2";
import { INSIGHTS_WIDGET_IDS, type InsightsWidgetDataMap, type InsightsWidgetId } from "@/lib/insights-hub/types";

export const runtime = "nodejs";

const INSIGHTS_VIEW = "main.ai.view" as PermissionKey;
const VALID_WIDGET_SET = new Set<string>(INSIGHTS_WIDGET_IDS);

export const GET = meterRoute("api:insights-hub", async (request: Request) => {
  let session: Awaited<ReturnType<typeof requireSessionPermissions>>;
  try {
    session = await requireSessionPermissions();
  } catch {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { user, permissions } = session;
  if (!hasPermission(INSIGHTS_VIEW, permissions)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const tenantId = (await currentTenantId())?.trim();
  if (!tenantId) {
    return Response.json({ error: "No active company" }, { status: 400 });
  }

  const url = new URL(request.url);
  const preset = parseInsightsRangePreset(url.searchParams.get("range"));
  // The Refresh button sends fresh=1. The helper clears this company's cached reads at most once per cooldown,
  // so repeated clicks are served from the cache instead of recomputing every widget.
  if (url.searchParams.get("fresh") === "1") consumeForcedRefresh(tenantId);
  const tier = url.searchParams.get("tier") ?? "2";
  const singleWidgetRaw = url.searchParams.get("widget");
  const singleWidget =
    singleWidgetRaw && VALID_WIDGET_SET.has(singleWidgetRaw)
      ? (singleWidgetRaw as InsightsWidgetId)
      : null;

  const caps = resolveInsightsHubCapabilities(permissions);
  const range = resolveInsightsRange(preset);

  if (singleWidget) {
    const isTier2 = singleWidget === "whatsapp" || singleWidget === "email" || singleWidget === "activity";
    if (isTier2) {
      const widgets = await loadInsightsHubTier2({
        tenantId,
        userId: user.id,
        caps,
        range,
        onlyWidgets: new Set([singleWidget]),
      });
      return Response.json(
        { range, loadedAt: new Date().toISOString(), widgets },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    const allTier1 = await loadInsightsHubTier1({
      tenantId,
      userId: user.id,
      role: user.role,
      caps,
      range,
      deferredTier2Loading: false,
      onlyWidgets: new Set([singleWidget]),
    });
    return Response.json(
      {
        range,
        loadedAt: new Date().toISOString(),
        widgets: { [singleWidget]: allTier1[singleWidget] },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (tier === "2") {
    const widgets = await loadInsightsHubTier2({
      tenantId,
      userId: user.id,
      caps,
      range,
    });
    return Response.json(
      { range, loadedAt: new Date().toISOString(), widgets },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  // Full refresh / period switch (tier=all)
  const [tier1Widgets, tier2Widgets] = await Promise.all([
    loadInsightsHubTier1({
      tenantId,
      userId: user.id,
      role: user.role,
      caps,
      range,
      deferredTier2Loading: false,
    }),
    loadInsightsHubTier2({
      tenantId,
      userId: user.id,
      caps,
      range,
    }),
  ]);

  const widgets: InsightsWidgetDataMap = {
    ...tier1Widgets,
    ...tier2Widgets,
  };

  return Response.json(
    {
      range,
      loadedAt: new Date().toISOString(),
      capabilities: caps,
      widgets,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
});
