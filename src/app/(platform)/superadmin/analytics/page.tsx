import {
  getSuperadminDailyActivity,
  getSuperadminStorageOverview,
} from "@/actions/superadmin-analytics";
import {
  SuperadminAnalyticsWorkspace,
  type AnalyticsTabId,
} from "@/components/superadmin/analytics/superadmin-analytics-workspace";
import { requireSuperadmin } from "@/lib/auth/session";
import { resolveActivityRange } from "@/lib/activity/format";

export default async function SuperadminAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await requireSuperadmin();
  const query = await searchParams;
  const initialTab: AnalyticsTabId = query.tab === "activity" ? "activity" : "storage";
  const range = resolveActivityRange("7d");

  const [storageOverview, initialActivity] = await Promise.all([
    getSuperadminStorageOverview(),
    getSuperadminDailyActivity({ fromDay: range.fromDay, toDay: range.toDay }),
  ]);

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <h1 className="sr-only">Platform Analytics</h1>
      <SuperadminAnalyticsWorkspace
        initialTab={initialTab}
        storageOverview={storageOverview}
        initialActivity={initialActivity}
      />
    </div>
  );
}
