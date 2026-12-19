import { Suspense } from "react";
import { CompanyDetailTabContent } from "@/components/superadmin/company-detail-tab-content";
import { CompanyDetailTabSkeleton } from "@/components/superadmin/company-detail-tab-skeleton";
import { parseCompanyTab } from "@/lib/superadmin-nav";

// The company AI tab runs staged provider tests in server actions on this route.
export const maxDuration = 60;

export default async function SuperadminCompanyDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ tenantId }, { tab: tabParam }] = await Promise.all([params, searchParams]);
  const activeTab = parseCompanyTab(tabParam);

  return (
    <Suspense
      key={`${tenantId}:${activeTab}`}
      fallback={<CompanyDetailTabSkeleton tab={activeTab} />}
    >
      <CompanyDetailTabContent tenantId={tenantId} activeTab={activeTab} />
    </Suspense>
  );
}
