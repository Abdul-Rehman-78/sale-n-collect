import { NextResponse } from "next/server";
import { getFinancialInsightsOverview } from "@/actions/financial-insights";
import { meterRoute } from "@/lib/cpu-meter";

/** Rail list — same payload as overview vendors slice (spec §6.6). */
async function handleGET(request: Request) {
  try {
    const url = new URL(request.url);
    const params: Record<string, string> = {};
    url.searchParams.forEach((v, k) => {
      params[k] = v;
    });
    const data = await getFinancialInsightsOverview(params);
    return NextResponse.json({
      asOf: data.asOf,
      currency: data.currency,
      vendors: data.vendors,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load vendors";
    return NextResponse.json({ error: message }, { status: 403 });
  }
}

export const GET = meterRoute("api:finance/vendors GET", handleGET);
