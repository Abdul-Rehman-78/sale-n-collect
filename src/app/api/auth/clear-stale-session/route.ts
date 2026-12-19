import { redirect } from "next/navigation";
import { clearSessionCookie } from "@/lib/auth/session-cookie-write";
import { meterRoute } from "@/lib/cpu-meter";

/** Clears an edge-valid but server-invalid session cookie, then sends user to the public landing. */
async function handleGET(): Promise<never> {
  await clearSessionCookie();
  redirect("/");
}

export const GET = meterRoute("api:auth/clear-stale-session GET", handleGET);
