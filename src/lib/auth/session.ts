import { cache } from "react";
import { redirect } from "next/navigation";
import { isSuperadmin, type AppRole } from "@/lib/auth/roles";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { readCookieSessionPointer, resolveRequestSession } from "@/lib/auth/request-session";
import { getUserProfile } from "@/lib/user-profile";
import { currentSystemActor, isSystemActorId } from "@/lib/system-context";
import { getRequestPathname } from "@/lib/request-pathname";
import { cpuMeterEnabled, meterCpu } from "@/lib/cpu-meter";
import { currentMeterFrame } from "@/lib/cpu-meter-frames";
import { meterPathLabel } from "@/lib/cpu-meter-path";

export { SESSION_COOKIE };

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: AppRole | string;
  tenantId: string;
  avatarStyle?: string;
  sessionVersion?: number;
};

// Runs on almost every server render and action, so its cost is the hidden per-request floor. It is
// memoised per request: the layout, page, guards and actions all ask for it, and the cookie, user row
// and profile it reads (resolveRequestSession, getUserProfile) are already per-request memoised.
const getCookieSession: () => Promise<SessionUser | null> = cache(getSessionMetered);

// System runs bypass the per-request cache for the same reason resolveRequestSession does.
export async function getSession(): Promise<SessionUser | null> {
  if (currentSystemActor()) return getSessionImpl();
  return getCookieSession();
}

async function getSessionMetered(): Promise<SessionUser | null> {
  // A call with no metered operation above it comes from an unmetered page, action or route. Labelling it
  // by path (auth:session@/docs/sale_invoice) shows which unmetered areas are called and how often.
  if (!cpuMeterEnabled() || currentMeterFrame()) return meterCpu("auth:session", getSessionImpl);
  const path = await getRequestPathname().catch(() => null);
  return meterCpu(`auth:session@${meterPathLabel(path)}`, getSessionImpl);
}

async function getSessionImpl(): Promise<SessionUser | null> {
  if (currentSystemActor()) {
    const resolved = await resolveRequestSession();
    if (!resolved) return null;
    return {
      id: resolved.id,
      name: resolved.name,
      email: resolved.email,
      role: resolved.role,
      tenantId: resolved.tenantId,
      sessionVersion: resolved.sessionVersion,
    };
  }

  // Verify the HMAC cookie in memory first so AppUser and user profile load in parallel (saves 1 DB RTT).
  const pointer = await readCookieSessionPointer();
  if (!pointer) return null;

  const [resolved, profile] = await Promise.all([
    resolveRequestSession(),
    isSystemActorId(pointer.sub) ? Promise.resolve(null) : getUserProfile(pointer.sub),
  ]);
  if (!resolved) return null;
  if (isSystemActorId(resolved.id)) {
    return {
      id: resolved.id,
      name: resolved.name,
      email: resolved.email,
      role: resolved.role,
      tenantId: resolved.tenantId,
      sessionVersion: resolved.sessionVersion,
    };
  }
  const resolvedProfile = profile ?? (await getUserProfile(resolved.id));
  return {
    id: resolved.id,
    name: resolved.name,
    email: resolved.email,
    role: resolved.role,
    tenantId: resolved.tenantId,
    sessionVersion: resolved.sessionVersion,
    avatarStyle: resolvedProfile.avatarStyle,
  };
}

export async function getSessionUser() {
  return getSession();
}

export async function requireSession() {
  const user = await getSessionUser();
  if (!user) {
    const pathname = await getRequestPathname();
    if (pathname === "/") {
      redirect("/api/auth/clear-stale-session");
    }
    redirect("/login");
  }
  return user;
}

export async function requireSuperadmin() {
  const user = await requireSession();
  if (!isSuperadmin(user.role)) redirect("/403");
  return user;
}

export async function requireAdmin() {
  const user = await requireSession();
  if (!isSuperadmin(user.role) && user.role !== "admin") redirect("/403");
  return user;
}
