import "server-only";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { type SessionUser } from "@/lib/auth/session";
import { writeSessionCookie } from "@/lib/auth/session-cookie-write";
import { ACTING_TENANT_COOKIE, runUnscoped } from "@/lib/tenant-scope";
import { getUserProfile } from "@/lib/user-profile";

/**
 * Writes the session cookie for an already-authenticated user.
 *
 * Server-only on purpose: it performs no credential check, so it must never be exported from a
 * "use server" module (that would make it a callable action that logs in as any user id).
 */
export async function startSession(user: { id: string; name: string; email: string; role: string; tenantId: string }) {
  const [profile, row] = await Promise.all([
    getUserProfile(user.id),
    runUnscoped(() => db.appUser.findUnique({ where: { id: user.id } })),
  ]);
  const sessionVersion = row?.sessionVersion ?? 0;
  const session: SessionUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    tenantId: user.tenantId,
    avatarStyle: profile.avatarStyle,
    sessionVersion,
  };

  await writeSessionCookie(user.id, sessionVersion);
  // A fresh session never inherits a previous superadmin's company selection.
  const jar = await cookies();
  jar.delete(ACTING_TENANT_COOKIE);

  revalidatePath("/");
  return session;
}
