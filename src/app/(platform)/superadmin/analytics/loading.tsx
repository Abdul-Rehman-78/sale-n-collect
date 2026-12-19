import { SuperadminAnalyticsSkeleton } from "@/components/superadmin/analytics/superadmin-analytics-skeleton";
import { getRequestSearchParam } from "@/lib/request-pathname";

export default async function SuperadminAnalyticsLoading() {
  const tab = (await getRequestSearchParam("tab")) === "activity" ? "activity" : "storage";
  return <SuperadminAnalyticsSkeleton tab={tab} />;
}
