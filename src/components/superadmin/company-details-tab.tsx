import { getSuperadminCompanyProfile } from "@/actions/superadmin-company-profile";
import { CompanyDetailsForm } from "@/components/superadmin/company-details-form";

export async function CompanyDetailsTab(props: { tenantId: string }) {
  const profile = await getSuperadminCompanyProfile(props.tenantId);

  if (!profile.ok) {
    return (
      <p className="text-pretty rounded-[var(--radius-card)] border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
        {profile.message}
      </p>
    );
  }

  return (
    <CompanyDetailsForm
      tenantId={props.tenantId}
      company={profile.company}
      fbrTokenSaved={profile.fbrTokenSaved}
      fbrPhase={profile.fbrPhase}
      fbrRowTone={profile.fbrRowTone}
      ops={profile.ops}
      daysToNextPayment={profile.daysToNextPayment}
    />
  );
}
