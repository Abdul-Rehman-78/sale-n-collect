import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PrintLayoutFallback } from "@/components/loading/print-layout-fallback";
import { requireSession } from "@/lib/auth/session";
import { isSuperadmin } from "@/lib/auth/roles";
import { currentTenantId } from "@/lib/tenant-scope";
import { getRequestPathname } from "@/lib/request-pathname";
import { loadRequestPermissions } from "@/lib/permissions/request-access";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import {
  PASSWORD_CHANGE_PATH,
  isPasswordChangeExempt,
  isPasswordChangeRequired,
} from "@/lib/password-change-gate";

export const dynamic = "force-dynamic";

/**
 * Print routes draw their own full-screen chrome, so they live outside the ERP shell layout: no sidebar,
 * notifications or assistant reads. Keeping them in their own route group means a client-side navigation back to an
 * ERP page mounts the full shell layout again instead of reusing a shell-less one. Same access gates as the ERP layout.
 */
export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PrintLayoutFallback />}>
      <PrintLayoutContent>{children}</PrintLayoutContent>
    </Suspense>
  );
}

async function PrintLayoutContent({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const tenantId = await currentTenantId();

  if (!tenantId && isSuperadmin(session.role)) {
    redirect("/superadmin/companies");
  }

  const [permCtx, pathname] = await Promise.all([loadRequestPermissions(), getRequestPathname()]);
  if (pathname && !isPasswordChangeExempt(pathname) && (await isPasswordChangeRequired(session.id))) {
    redirect(`${PASSWORD_CHANGE_PATH}?required=1`);
  }
  const resolved = permCtx?.resolved ?? { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
  if (pathname) assertViewPermissionOrRedirect(pathname, resolved);
  return children;
}
