export function getSiteUrl() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "https://fbr-erp.vercel.app";
}

export const PUBLIC_ROUTES = ["/", "/login", "/privacy", "/terms"] as const;
