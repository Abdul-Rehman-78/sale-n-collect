import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CompanyDetailShell } from "@/components/superadmin/company-detail-shell";
import { CompanyDetailPageSkeleton } from "@/components/superadmin/company-detail-tab-skeleton";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { PLATFORM_TENANT } from "@/lib/tenant-scope";

export default async function SuperadminCompanyDetailLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) notFound();

  const company = await resolveCompanyForTenant(target);
  if (!company) notFound();

  return (
    <Suspense fallback={<CompanyDetailPageSkeleton />}>
      <CompanyDetailShell
        tenantId={target}
        companyName={company.name ?? ""}
        active={company.active !== false}
        ntn={company.ntn ?? ""}
        province={company.province ?? ""}
      >
        {children}
      </CompanyDetailShell>
    </Suspense>
  );
}
