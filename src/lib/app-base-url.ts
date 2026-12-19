/**
 * Origin for server-side navigation (Chromium PDF) — must match the app the
 * user is logged into. Deliberately never derived from request headers
 * (Host / x-forwarded-host are client-controlled): headless Chromium attaches
 * the caller's live session cookie to whatever origin we navigate to, so the
 * base URL must come from server configuration only.
 */
export function appBaseUrlFromRequest(): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/$/, "")}`;
  return "http://localhost:3000";
}
