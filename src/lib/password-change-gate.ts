import "server-only";

import { cache } from "react";
import { loadUserRow } from "@/lib/auth/request-session";

/** Where a user with a temporary password must go to set a new one. */
export const PASSWORD_CHANGE_PATH = "/settings/profile";

/** True when the user was created with a temporary password and has not changed it yet. */
// Reads the AppUser row through the session's short cache. Changing the password bumps the session version,
// which clears that cache entry, so the gate lifts on the next navigation.
export const isPasswordChangeRequired = cache(async (userId: string): Promise<boolean> => {
  const row = await loadUserRow(userId);
  return row?.mustChangePassword === true;
});

/** Pages a user with a required password change may still open. */
export function isPasswordChangeExempt(pathname: string): boolean {
  return pathname === PASSWORD_CHANGE_PATH || pathname.startsWith(`${PASSWORD_CHANGE_PATH}/`);
}
