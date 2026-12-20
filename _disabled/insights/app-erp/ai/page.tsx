import { Suspense } from "react";
import { Lock } from "lucide-react";
import { listFinancialYearsForInsights } from "@/actions/financial-insights";
import { getInsightsHubLayoutForSession, loadInsightsHubInitial } from "@/actions/insights-hub";
import { InsightsHubSkeleton } from "@/components/insights-hub/insights-hub-skeleton";
import { InsightsHubWorkspace } from "@/components/insights-hub/insights-hub-workspace";
import { Card, CardContent } from "@/components/ui/card";
import { resolveInsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { parseInsightsRangePreset } from "@/lib/insights-hub/loaders/range";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";

export const metadata = {
  title: "Insights · Amekit Sales and Collect",
  description: "Dynamic cross-company operations, finance, cashflow, delivery, storage, and activity hub.",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function InsightsPage({ searchParams }: PageProps) {
  const { permissions } = await requireSessionPermissions();
  const caps = resolveInsightsHubCapabilities(permissions);

  if (!caps.canViewInsights) {
    return (
      <Card className="rounded-[var(--radius-card)] border-border shadow-none">
        <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
          <Lock className="size-8 text-muted-foreground" aria-hidden />
          <p className="text-sm text-muted-foreground">You do not have permission to view Insights.</p>
        </CardContent>
      </Card>
    );
  }

  const params = await searchParams;
  const rawRange = Array.isArray(params.range) ? params.range[0] : params.range;
  const rangePreset = parseInsightsRangePreset(rawRange);

  const [initialState, initialLayout, financialYears, tenantId] = await Promise.all([
    loadInsightsHubInitial(rangePreset),
    getInsightsHubLayoutForSession(),
    caps.canGenerateReport ? listFinancialYearsForInsights() : Promise.resolve([]),
    requireTenantId("InsightsPage"),
  ]);

  return (
    <Suspense fallback={<InsightsHubSkeleton />}>
      <InsightsHubWorkspace
        initialState={initialState}
        initialLayout={initialLayout}
        financialYears={financialYears}
        tenantId={tenantId}
      />
    </Suspense>
  );
}
