import { CompanyDetailsTab } from "@/components/superadmin/company-details-tab";
import { CompanyFbrTab } from "@/components/superadmin/company-fbr-tab";
import { CompanyLlmTab } from "@/components/superadmin/company-llm-tab";
import { CompanyWhatsAppTab } from "@/components/superadmin/company-whatsapp-tab";
import { CompanyTemplatesTab } from "@/components/superadmin/company-templates-tab";
import { CompanyAccessTab } from "@/components/superadmin/company-access-tab";
import { CompanyEmailTab } from "@/components/superadmin/company-email-tab";
import { CompanyUsageTab } from "@/components/superadmin/company-usage-tab";
import { requireSuperadmin } from "@/lib/auth/session";
import { resolveCompanyForTenant } from "@/lib/company-context";
import type { CompanyTabId } from "@/lib/superadmin-nav";

export async function CompanyDetailTabContent({
  tenantId,
  activeTab,
}: {
  tenantId: string;
  activeTab: CompanyTabId;
}) {
  await requireSuperadmin();

  switch (activeTab) {
    case "details":
      return <CompanyDetailsTab tenantId={tenantId} />;
    case "whatsapp":
      return <CompanyWhatsAppTab tenantId={tenantId} />;
    case "ai":
      return <CompanyLlmTab tenantId={tenantId} companyName="" />;
    default: {
      const company = await resolveCompanyForTenant(tenantId);
      const companyName = company?.name ?? "";
      switch (activeTab) {
        case "access":
          return <CompanyAccessTab tenantId={tenantId} companyName={companyName} />;
        case "usage":
          return <CompanyUsageTab tenantId={tenantId} companyName={companyName} />;
        case "templates":
          return <CompanyTemplatesTab tenantId={tenantId} companyName={companyName} />;
        case "fbr":
          return <CompanyFbrTab tenantId={tenantId} companyName={companyName} />;
        case "email":
          return <CompanyEmailTab tenantId={tenantId} companyName={companyName} />;
        default:
          return <CompanyDetailsTab tenantId={tenantId} />;
      }
    }
  }
}
