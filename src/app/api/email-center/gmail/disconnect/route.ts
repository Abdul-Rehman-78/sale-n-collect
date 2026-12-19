import { NextRequest } from "next/server";

import { disconnectGmail } from "@/lib/email-center/oauth/connection-store";
import { authorizeEmailOauth, refusalPage, settingsRedirect } from "@/lib/email-center/oauth/http";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The single Gmail disconnect path. Clears tokens and both Gmail readiness rows. */
async function handlePOST(request: NextRequest) {
  const gate = await authorizeEmailOauth();
  if (!gate.ok) return refusalPage(gate.code);

  try {
    await disconnectGmail(gate.tenantId, { userId: gate.userId, email: gate.userEmail });
  } catch {
    return settingsRedirect(request, { email_oauth: "error", provider: "gmail", code: "disconnect_failed" }, 303);
  }
  return settingsRedirect(request, { email_oauth: "disconnected", provider: "gmail" }, 303);
}

export const POST = meterRoute("api:email-center/gmail/disconnect POST", handlePOST);
