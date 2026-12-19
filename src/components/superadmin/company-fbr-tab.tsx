import { CompanyFbrManager } from "@/components/superadmin/company-fbr-manager";

export function CompanyFbrTab({
  tenantId,
}: {
  tenantId: string;
  companyName: string;
}) {
  return <CompanyFbrManager tenantId={tenantId} />;
}
