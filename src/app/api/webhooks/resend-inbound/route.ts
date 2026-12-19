import { handleInboundRequest } from "@/lib/email-center/webhooks/inbound";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Shared Resend receiving endpoint, verified with the platform receiving secret.
 * The tenant is resolved from the recipient addresses of an approved shared route.
 */
async function handlePOST(request: Request) {
  return handleInboundRequest(request, { kind: "shared" });
}

export const POST = meterRoute("api:webhooks/resend-inbound POST", handlePOST);
