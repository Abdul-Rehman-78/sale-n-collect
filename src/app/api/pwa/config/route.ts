import { getPwaConfig } from "@/lib/pwa/config";
import { meterRoute } from "@/lib/cpu-meter";

export const dynamic = "force-dynamic";

async function handleGET() {
  return Response.json(getPwaConfig(), {
    headers: { "Cache-Control": "no-store" },
  });
}

export const GET = meterRoute("api:pwa/config GET", handleGET);
