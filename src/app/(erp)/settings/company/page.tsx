import { Suspense } from "react";
import { meterCpu } from "@/lib/cpu-meter";
import { loadCompanyWorkspace } from "@/actions/company-workspace";
import { CompanyWorkspace, type CompanyTab } from "@/components/company/company-workspace";
import { CompanyWorkspaceSkeleton } from "@/components/company/company-workspace-skeleton";

async function CompanySettingsContent({ rawTab }: { rawTab?: string }) {
  const data = await meterCpu("page:settings-company", () => loadCompanyWorkspace());
  const accountingAvailable = data.access.financialYearView || data.access.documentsView || data.access.collectionsView;
  const whatsappAvailable = data.access.companyView && Boolean(data.whatsapp);
  const storageAvailable = Boolean(data.access.storageView && data.storage);
  let tab: CompanyTab = "details";
  if (rawTab === "accounting" && accountingAvailable) tab = "accounting";
  else if (rawTab === "whatsapp" && whatsappAvailable) tab = "whatsapp";
  else if (rawTab === "storage" && storageAvailable) tab = "storage";
  else if (!data.access.companyView && accountingAvailable) tab = "accounting";
  else if (!data.access.companyView && storageAvailable) tab = "storage";
  return <CompanyWorkspace data={data} tab={tab} />;
}

export default async function CompanySettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const query = await searchParams;
  const fallbackTab: CompanyTab =
    query.tab === "accounting"
      ? "accounting"
      : query.tab === "whatsapp"
        ? "whatsapp"
        : query.tab === "storage"
          ? "storage"
          : "details";
  return (
    <Suspense key={fallbackTab} fallback={<CompanyWorkspaceSkeleton label="Loading your workspace..." tab={fallbackTab} />}>
      <CompanySettingsContent rawTab={query.tab} />
    </Suspense>
  );
}
