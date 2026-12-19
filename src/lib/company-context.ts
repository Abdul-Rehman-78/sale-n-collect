import { cache } from "react";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { currentTenantId, runUnscoped } from "@/lib/tenant-scope";
import type { Company } from "@/types/database";

/**
 * Company tenant for the current request. The platform superadmin is not a
 * company, so this is null until they pick a company to support.
 */
export async function resolveTenantId(preferred?: string | null) {
  if (preferred?.trim()) return preferred.trim();
  return currentTenantId();
}

/** @deprecated Use resolveTenantId — the superadmin no longer maps onto a company. */
export async function resolveCompanyTenantId() {
  return resolveTenantId();
}

/** One company row per tenant per request (sidebar, print, FBR, and layout all ask for it). */
const companyByTenant = cache((tenantId: string) =>
  runUnscoped(() => db.company.findFirst({ where: { tenantId } })),
);

export async function resolveCompanyForTenant(tenantId?: string | null): Promise<Company | null> {
  const resolved = await resolveTenantId(tenantId);
  if (!resolved) return null;
  return companyByTenant(resolved);
}

/** Company for the logged-in session (settings, sidebar, print). */
export async function resolveCompanyForSession() {
  return resolveCompanyForTenant(null);
}

/**
 * Company that owns a document. Documents are already tenant-filtered when they
 * are loaded, so the document's own tenant is authoritative for print/FBR.
 */
export async function resolveCompanyForDocument(doc: { tenantId?: string | null }) {
  return (await resolveCompanyForTenant(doc.tenantId)) ?? (await resolveCompanyForSession());
}

/** True when the signed-in user is the platform superadmin, not a company user. */
export async function isPlatformSession() {
  const session = await getSession();
  return session?.role === "superadmin";
}
