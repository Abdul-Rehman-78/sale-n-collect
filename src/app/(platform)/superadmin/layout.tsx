import { SuperadminShell } from "@/components/superadmin-shell";
import { PruneStaleActingTenant } from "@/components/superadmin/prune-stale-acting-tenant";
import { ActingCompanyBanner } from "@/components/superadmin/acting-company-banner";
import { resolveAvatarStyle } from "@/lib/avatar-styles";
import { requireSuperadmin } from "@/lib/auth/session";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { getRequestPathname } from "@/lib/request-pathname";
import { getSuperadminCompanyTenantId } from "@/lib/superadmin-breadcrumb";
import { isCompanyFbrSandboxEnabled } from "@/lib/superadmin/acting-banner-context";
import { currentTenantId } from "@/lib/tenant-scope";

export const dynamic = "force-dynamic";

export default async function SuperadminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireSuperadmin();
  const [pathname, actingTenantId] = await Promise.all([getRequestPathname(), currentTenantId()]);
  const detailTenantId = pathname ? getSuperadminCompanyTenantId(pathname) : null;

  const lookupIds = [...new Set([actingTenantId, detailTenantId].filter((id): id is string => Boolean(id)))];
  const resolved = await Promise.all(
    lookupIds.map(async (id) => {
      const company = await resolveCompanyForTenant(id);
      return [id, company?.name?.trim() || ""] as const;
    })
  );
  const names = new Map(resolved);

  const detailName = detailTenantId ? names.get(detailTenantId) || null : null;

  const sandboxSaleInvoiceTesting =
    actingTenantId ? await isCompanyFbrSandboxEnabled(actingTenantId) : false;

  return (
    <>
      <PruneStaleActingTenant />
      <SuperadminShell
      userId={user.id}
      userName={user.name}
      userRole={user.role}
      userAvatarStyle={resolveAvatarStyle(user.avatarStyle)}
      companyName={detailName}
      breadcrumbTenantId={detailTenantId}
      bottomBar={
        actingTenantId ? (
          <ActingCompanyBanner
            companyName={names.get(actingTenantId) || actingTenantId}
            sandboxSaleInvoiceTesting={Boolean(sandboxSaleInvoiceTesting)}
          />
        ) : undefined
      }
    >
      {children}
    </SuperadminShell>
    </>
  );
}
