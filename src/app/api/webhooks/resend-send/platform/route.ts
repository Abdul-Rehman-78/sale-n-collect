import { handleSendEventRequest } from "@/lib/email-center/webhooks/http";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Platform managed-route send-event endpoint. The platform secret does not name a
 * tenant, so the tenant is taken from the ledger row for the event's email_id.
 */
async function handlePOST(request: Request) {
  return handleSendEventRequest(request, { kind: "platform" });
}

export const POST = meterRoute("api:webhooks/resend-send/platform POST", handlePOST);
