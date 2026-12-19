import { CompanyCentralTemplateGovernanceCard } from "@/components/superadmin/company-central-template-governance-card";
import { CompanyCollectionFlyerGrantCard } from "@/components/superadmin/company-collection-flyer-grant-card";
import { CompanyMessageTemplateGrantsCard } from "@/components/superadmin/company-message-template-grants-card";
import { CompanyMessageTemplatesSection } from "@/components/company/company-message-templates-section";
import { getCollectionFlyerGrant } from "@/lib/superadmin/collection-flyer-grants";
import { loadSuperadminCompanyMessageTemplateTab } from "@/lib/superadmin/company-message-template-tab";
import { getTenantTemplateMatrix } from "@/lib/templates/service";

export async function CompanyTemplatesTab({ tenantId }: { tenantId: string; companyName: string }) {
  const [{ companyName, previews }, flyerId, matrix] = await Promise.all([
    loadSuperadminCompanyMessageTemplateTab(tenantId),
    getCollectionFlyerGrant(tenantId),
    getTenantTemplateMatrix(tenantId),
  ]);

  return (
    <div className="flex min-w-0 flex-col gap-5 sm:gap-6">
      <CompanyMessageTemplateGrantsCard tenantId={tenantId} initialGrants={previews.grants} />
      <CompanyCollectionFlyerGrantCard tenantId={tenantId} initialFlyerId={flyerId} />
      <CompanyCentralTemplateGovernanceCard tenantId={tenantId} initialMatrix={matrix} />
      <CompanyMessageTemplatesSection
        companyName={companyName}
        previews={previews}
        variant="superadmin"
      />
    </div>
  );
}
