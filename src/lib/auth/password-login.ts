import { parseLoginIdentifier } from "@/lib/auth/parse-login-identifier";

export const INVALID_LOGIN_MESSAGE = "Invalid email or password.";
export const NO_PASSWORD_MESSAGE = "If you have not set a password yet, use Verification code first.";

export type PasswordLoginUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  tenantId: string;
};

export type PasswordLoginResolution =
  | { ok: true; user: PasswordLoginUser; lockKey: string }
  | { ok: false; code: "invalid_identifier"; message: string }
  | { ok: false; code: "invalid" | "no_password"; message: string; lockKey: string };

/**
 * Finds the account for a password sign-in. A phone matches only a verified
 * WhatsApp binding. An unknown number uses the same invalid result as a bad password.
 */
export async function resolvePasswordLogin(
  rawIdentifier: string,
  deps: {
    findActiveByEmail: (email: string) => Promise<PasswordLoginUser | null>;
    findActiveById: (id: string) => Promise<PasswordLoginUser | null>;
    verifiedUserIdForPhone: (e164: string) => Promise<string | null>;
    passwordIsSet: (userId: string) => Promise<boolean>;
  },
): Promise<PasswordLoginResolution> {
  const parsed = parseLoginIdentifier(rawIdentifier);
  if (!parsed.ok) return { ok: false, code: "invalid_identifier", message: parsed.error };

  if (parsed.kind === "email") {
    const user = await deps.findActiveByEmail(parsed.value);
    if (!user) return { ok: false, code: "invalid", message: INVALID_LOGIN_MESSAGE, lockKey: parsed.value };
    return { ok: true, user, lockKey: user.email.trim().toLowerCase() };
  }

  const userId = await deps.verifiedUserIdForPhone(parsed.value);
  const user = userId ? await deps.findActiveById(userId) : null;
  if (!user) return { ok: false, code: "invalid", message: INVALID_LOGIN_MESSAGE, lockKey: parsed.value };

  const passwordIsSet = await deps.passwordIsSet(user.id);
  if (!passwordIsSet) {
    return { ok: false, code: "no_password", message: NO_PASSWORD_MESSAGE, lockKey: user.email.trim().toLowerCase() };
  }
  return { ok: true, user, lockKey: user.email.trim().toLowerCase() };
}
