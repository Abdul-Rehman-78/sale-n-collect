import "server-only";

import { nowIso } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";
import {
  DEFAULT_COMPANY_ADMIN_AI_ACCESS,
  type CompanyAdminAiAccess,
} from "@/lib/company-admin-config-access";

const TABLE = "CompanyAdminAiAccess";

export async function loadCompanyAdminAiAccess(tenantId: string): Promise<CompanyAdminAiAccess> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("allowAdminManagement")
    .eq("tenantId", tenantId)
    .maybeSingle();
  if (error) throw new Error(error.message || "Could not load AI access.");
  if (!data) return DEFAULT_COMPANY_ADMIN_AI_ACCESS;
  return { allowAdminManagement: Boolean(data.allowAdminManagement) };
}

export async function saveCompanyAdminAiAccess(
  tenantId: string,
  value: CompanyAdminAiAccess,
  actorEmail: string,
): Promise<void> {
  const { error } = await getSupabase().from(TABLE).upsert(
    {
      tenantId,
      allowAdminManagement: value.allowAdminManagement,
      updatedAt: nowIso(),
      updatedBy: actorEmail,
    },
    { onConflict: "tenantId" },
  );
  if (error) throw new Error(error.message || "Could not save AI access.");
}
