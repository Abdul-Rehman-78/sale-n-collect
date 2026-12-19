import "server-only";

import { redirect } from "next/navigation";
import { isSuperadmin } from "@/lib/auth/roles";
import { resolveRequestSession } from "@/lib/auth/request-session";

function safeRedirectPath(next: string | null | undefined): string | null {
  if (!next?.trim()) return null;
  const path = next.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return null;
  if (path.startsWith("/login") || path.startsWith("/signup")) return null;
  return path;
}

/** Use on public auth pages — redirects only when DB session version matches the cookie. */
export async function redirectIfAuthenticated(next?: string | null) {
  const session = await resolveRequestSession();
  if (!session) return;

  const safeNext = safeRedirectPath(next);
  if (safeNext) redirect(safeNext);

  if (isSuperadmin(session.role) && session.tenantId === "platform") {
    redirect("/superadmin/companies");
  }
  redirect("/");
}
