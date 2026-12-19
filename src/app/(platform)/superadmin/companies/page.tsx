import { requireSuperadmin } from "@/lib/auth/session";
import { listSuperadminCompanies } from "@/lib/superadmin/company-list";
import { SuperadminCompaniesList } from "@/components/superadmin/superadmin-companies-list";

export default async function SuperadminCompaniesPage() {
  await requireSuperadmin();
  const companies = await listSuperadminCompanies();

  return (
    <>
      <h1 className="sr-only">Companies</h1>
      <SuperadminCompaniesList companies={companies} />
    </>
  );
}
