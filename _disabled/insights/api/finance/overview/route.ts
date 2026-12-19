import { NextResponse } from "next/server";
import { getFinancialInsightsOverview } from "@/actions/financial-insights";
import { meterRoute } from "@/lib/cpu-meter";

async function handleGET(request: Request) {
  try {
    const url = new URL(request.url);
    const params: Record<string, string> = {};
    url.searchParams.forEach((v, k) => {
      params[k] = v;
    });
    const data = await getFinancialInsightsOverview(params);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load finance overview";
    return NextResponse.json({ error: message }, { status: 403 });
  }
}

export const GET = meterRoute("api:finance/overview GET", handleGET);
