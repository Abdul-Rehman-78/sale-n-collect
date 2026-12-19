import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { SESSION_COOKIE } from "@/lib/session-constants";

export { SESSION_COOKIE };

const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7;

export type SessionCookiePayload = {
  sub: string;
  sv: number;
  exp: number;
};

function sessionSecret(): string | null {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) return null;
  return secret;
}

export function createSessionCookieValue(sub: string, sessionVersion: number): string {
  const secret = sessionSecret();
  if (!secret) {
    throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  }
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC;
  const body = Buffer.from(JSON.stringify({ sub, sv: sessionVersion, exp }), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

/** Verifies HMAC and expiry. Unsigned or legacy JSON cookies return null (fail closed). */
export function verifySessionCookie(raw: string | undefined | null): SessionCookiePayload | null {
  if (!raw?.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) return null;

  const dot = trimmed.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = trimmed.slice(0, dot);
  const sig = trimmed.slice(dot + 1);

  const secret = sessionSecret();
  if (!secret) return null;

  const expected = createHmac("sha256", secret).update(body).digest("base64url");
  try {
    const a = Buffer.from(sig, "base64url");
    const b = Buffer.from(expected, "base64url");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionCookiePayload;
    if (!payload?.sub || typeof payload.sv !== "number" || typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
    secure: process.env.NODE_ENV === "production",
  };
}
