import { NextResponse } from "next/server";
import { isCompanyTenantId } from "@/lib/email-center/webhooks/http";
import { handleInboundRequest } from "@/lib/email-center/webhooks/inbound";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ tenantId: string }> };

/** Per-company Resend receiving endpoint, verified with that company's receiving secret. */
async function handlePOST(request: Request, context: RouteContext) {
  const { tenantId: raw } = await context.params;
  const tenantId = raw?.trim() ?? "";
  if (!isCompanyTenantId(tenantId)) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  return handleInboundRequest(request, { kind: "company", tenantId });
}

export const POST = meterRoute("api:webhooks/resend-inbound/[tenantId] POST", handlePOST);
