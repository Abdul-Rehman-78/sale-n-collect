import { loadCompanyEmailView } from "@/actions/email-center/superadmin";
import { CompanyEmailSections } from "@/components/superadmin/email-center/company-email-sections";
import { appBaseUrlFromRequest } from "@/lib/app-base-url";

/**
 * Superadmin → Company → Email. The organization email detail: readiness, sending and
 * receiving, allowance and policy, and admin access. Same sections as the Organizations tab.
 */
export async function CompanyEmailTab({
  tenantId,
  companyName,
}: {
  tenantId: string;
  companyName: string;
}) {
  const view = await loadCompanyEmailView(tenantId);
  return <CompanyEmailSections view={view} companyName={companyName || view.companyName} origin={appBaseUrlFromRequest()} />;
}
