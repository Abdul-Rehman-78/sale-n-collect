import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidDayKey } from "@/lib/activity/format";
import { meterCpu } from "@/lib/cpu-meter";
import { SESSION_COOKIE, verifySessionCookie } from "@/lib/session-cookie";
import { getSupabaseServiceRole } from "@/lib/supabase/server";

const ActivityPulseSchema = z.object({
  dayKey: z.string().refine(isValidDayKey, "Invalid calendar date"),
  deltaSeconds: z.number().int().min(1).max(900),
});

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  return meterCpu("api:workspace/activity POST", () => handleActivityPulse(request));
}

async function handleActivityPulse(request: Request) {
  const jar = await cookies();
  const pointer = verifySessionCookie(jar.get(SESSION_COOKIE)?.value);
  if (!pointer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  let bodyText: string;
  try {
    bodyText = await request.text();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400, headers: NO_STORE_HEADERS });
  }
  if (!bodyText || bodyText.length > 1024) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(bodyText);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const parsed = ActivityPulseSchema.safeParse(rawJson);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid activity pulse" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const { error } = await getSupabaseServiceRole().rpc("record_user_activity_pulse", {
    p_user_id: pointer.sub,
    p_session_version: pointer.sv,
    p_day_key: parsed.data.dayKey,
    p_delta_seconds: parsed.data.deltaSeconds,
  });

  if (error) {
    console.warn("[activity] record_user_activity_pulse failed:", error.message);
    return NextResponse.json({ error: "Could not record activity" }, { status: 500, headers: NO_STORE_HEADERS });
  }

  return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
}
