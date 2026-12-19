import { handleEmailTick } from "@/lib/email-center/lifecycle/tick";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** Called by the pg_cron job email-center-tick (see the scheduler migration). */
async function handlePOST(request: Request) {
  return handleEmailTick(request);
}

export const POST = meterRoute("api:internal/email/tick POST", handlePOST);
