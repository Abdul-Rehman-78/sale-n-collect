/** Canonical app origin for invitation links and emails. */
export function resolveAppUrl() {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

/** Public origin for third-party callbacks, using Vercel's current project deployment domain when available. */
export function resolveWebhookDeploymentUrl() {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const vercel = process.env.VERCEL_URL?.trim();
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const candidates = [
    production ? `https://${production.replace(/^https?:\/\//i, "")}` : null,
    vercel ? `https://${vercel.replace(/^https?:\/\//i, "")}` : null,
    configured,
    "https://fbr-erp.vercel.app",
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (
        url.protocol === "https:" &&
        url.hostname !== "localhost" &&
        url.hostname !== "127.0.0.1"
      ) {
        return url.origin;
      }
    } catch {
      // Try the next configured deployment origin.
    }
  }

  return "https://fbr-erp.vercel.app";
}

export function acceptInvitationUrl(token: string) {
  return `${resolveAppUrl()}/accept-invitation/${token}`;
}
