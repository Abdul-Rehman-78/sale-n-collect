import {
  getSuperadminCompanyStorageDetail,
  getSuperadminDailyActivity,
} from "@/actions/superadmin-analytics";
import { CompanyUsageWorkspace } from "@/components/superadmin/company-usage-workspace";
import { resolveActivityRange } from "@/lib/activity/format";

export async function CompanyUsageTab({
  tenantId,
  companyName,
}: {
  tenantId: string;
  companyName: string;
}) {
  const range = resolveActivityRange("7d");
  const [detail, initialActivity] = await Promise.all([
    getSuperadminCompanyStorageDetail(tenantId),
    getSuperadminDailyActivity({
      fromDay: range.fromDay,
      toDay: range.toDay,
      tenantId,
    }),
  ]);

  return (
    <CompanyUsageWorkspace
      key={tenantId}
      tenantId={tenantId}
      companyName={companyName}
      initialSummary={detail.summary}
      initialPlanSummary={detail.planSummary}
      initialActivity={initialActivity}
    />
  );
}
