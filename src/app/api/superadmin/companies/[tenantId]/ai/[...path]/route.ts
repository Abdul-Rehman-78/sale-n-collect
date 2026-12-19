import { handleCompanyAi } from "@/lib/whatsapp/ai/company-ai-handler";
import { requireSuperadmin } from "@/lib/auth/session";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const maxDuration = 180;

async function handle(request: Request, context: { params: Promise<{ tenantId: string; path: string[] }> }) {
  const { tenantId, path } = await context.params;
  const user = await requireSuperadmin();
  const company = await getSupabaseServiceRole().from("Company").select("tenantId").eq("tenantId", tenantId).maybeSingle();
  if (company.error || !company.data) return Response.json({ error: "Company not found." }, { status: 404 });
  const scopedTenantId = company.data.tenantId as string;
  return handleCompanyAi(request, { params: Promise.resolve({ path }) }, async () => ({ user, tenantId: scopedTenantId }));
}

export const GET = meterRoute("api:superadmin/companies/[tenantId]/ai/[...path] GET", handle);
export const POST = meterRoute("api:superadmin/companies/[tenantId]/ai/[...path] POST", handle);
