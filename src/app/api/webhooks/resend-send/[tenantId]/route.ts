import { NextResponse } from "next/server";
import { handleSendEventRequest, isCompanyTenantId } from "@/lib/email-center/webhooks/http";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ tenantId: string }> };

/** Per-company Resend send-event endpoint. The URL is pasted into the company's Resend account. */
async function handlePOST(request: Request, context: RouteContext) {
  const { tenantId: raw } = await context.params;
  const tenantId = raw?.trim() ?? "";
  if (!isCompanyTenantId(tenantId)) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  return handleSendEventRequest(request, { kind: "company", tenantId });
}

export const POST = meterRoute("api:webhooks/resend-send/[tenantId] POST", handlePOST);
