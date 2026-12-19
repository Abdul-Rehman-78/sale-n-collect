import { CompanyDetailTabSkeleton } from "@/components/superadmin/company-detail-tab-skeleton";
import { getRequestSearchParam } from "@/lib/request-pathname";
import { parseCompanyTab } from "@/lib/superadmin-nav";

export default async function SuperadminCompanyDetailLoading() {
  const tab = parseCompanyTab(await getRequestSearchParam("tab"));
  return <CompanyDetailTabSkeleton tab={tab} />;
}
