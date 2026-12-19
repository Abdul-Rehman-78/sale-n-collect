"use server";

import { requireSuperadmin } from "@/lib/auth/session";
import { resolveCompanyForTenant } from "@/lib/company-context";

/** Display name for a company tenant. Unscoped; superadmin only. */
export async function lookupSuperadminCompanyName(tenantId: string): Promise<string | null> {
  await requireSuperadmin();
  const id = tenantId.trim();
  if (!id) return null;
  const company = await resolveCompanyForTenant(id);
  const name = company?.name?.trim();
  return name || null;
}
