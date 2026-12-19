import "server-only";

import { cookies } from "next/headers";
import { SESSION_COOKIE, createSessionCookieValue, sessionCookieOptions } from "@/lib/session-cookie";

export async function writeSessionCookie(userId: string, sessionVersion: number) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, createSessionCookieValue(userId, sessionVersion), sessionCookieOptions());
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}
