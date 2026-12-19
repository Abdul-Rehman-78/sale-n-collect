import { meterRoute } from "@/lib/cpu-meter";
import { handleRecurringTick } from "@/lib/collections/recurring/tick-handler";

export const runtime = "nodejs";
// Generating and sending render one PDF per invoice in Chromium, so a full batch can take minutes.
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** Called by the pg_cron job recurring-billing-daily (see the scheduler migrations). */
async function handlePOST(request: Request) {
  return handleRecurringTick(request);
}

export const POST = meterRoute("api:internal/recurring/tick POST", handlePOST);
