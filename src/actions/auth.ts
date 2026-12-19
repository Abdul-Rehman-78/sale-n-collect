"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { ROLES, isSuperadmin } from "@/lib/auth/roles";
import { startSession } from "@/lib/auth/start-session";
import { createLoginOtp, reserveLoginOtpSend, verifyLoginOtp } from "@/lib/auth/login-otp";
import {
  INVALID_LOGIN_MESSAGE,
  resolvePasswordLogin,
  type PasswordLoginUser,
} from "@/lib/auth/password-login";
import { parseLoginIdentifier } from "@/lib/auth/parse-login-identifier";
import { findUserIdByVerifiedPhone } from "@/lib/auth/whatsapp-login";
import { sendLoginOtpEmail } from "@/lib/email/send-login-otp";
import { assertLoginAllowed, clearLoginAttempts, recordFailedLogin } from "@/lib/login-rate-limit";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { getUserPassword, verifyUserPassword } from "@/lib/user-profile";
import { ACTING_TENANT_COOKIE, runUnscoped } from "@/lib/tenant-scope";
import { isNextRedirectError } from "@/lib/server-action-errors";
import { sendLoginOtpWhatsApp, type WhatsAppNotice } from "@/lib/whatsapp/client";
import bcrypt from "bcryptjs";

export type LoginResult = { ok: true } | { ok: false; message: string };

const LOGIN_CODE_SENT_MESSAGE =
  "If this email or number is registered, you will receive a code shortly.";

const INVALID_CODE_MESSAGE = "Invalid or expired code. Request a fresh code and try again.";
const WHATSAPP_UNAVAILABLE_MESSAGE = "WhatsApp message could not be sent.";
const PHONE_NOT_LINKED_MESSAGE =
  "This number is not linked for sign-in. Sign in with email, then link WhatsApp in profile settings.";

export type LoginCodeResult =
  | {
      ok: true;
      message: string;
      channel: "email" | "phone";
      destination: string;
      devCode?: string;
    }
  | { ok: false; message: string };

function loginFailureMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

// Valid-format bcrypt hash used to equalize response time for unknown emails,
// so login failures do not reveal whether an account exists.
const DUMMY_PASSWORD_HASH = "$2b$12$rEyQx6vcffQ4qAueMBQUI.sEEY/tMKpr9S4sF10uLXnTxO38LPHWm";

function safeRedirectPath(next: string) {
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  if (next.startsWith("/login") || next.startsWith("/signup")) return null;
  return next;
}

function toLoginUser(user: { id: string; name: string; email: string; role: string; tenantId: string }): PasswordLoginUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    tenantId: user.tenantId,
  };
}

async function findActiveUsers() {
  return runUnscoped(() => db.appUser.findMany({ where: { active: true } }));
}

async function companySignInBlock(user: PasswordLoginUser, lockKey: string): Promise<LoginResult | null> {
  if (isSuperadmin(user.role)) return null;
  const company = await runUnscoped(() => db.company.findFirst({ where: { tenantId: user.tenantId } }));
  if (!company || company.active !== false) return null;
  try {
    await recordFailedLogin(lockKey);
  } catch (error) {
    return { ok: false, message: loginFailureMessage(error, "Too many failed attempts. Try again later.") };
  }
  return { ok: false, message: "This company account is deactivated. Contact the platform team." };
}

async function completeSignIn(user: PasswordLoginUser, lockKey: string, next: string): Promise<LoginResult> {
  const blocked = await companySignInBlock(user, lockKey);
  if (blocked) return blocked;

  await clearLoginAttempts(lockKey);
  try {
    await startSession(user);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("SESSION_SECRET")) {
      return {
        ok: false,
        message:
          "Sign-in is not configured on this server (SESSION_SECRET missing or too short). Contact your administrator.",
      };
    }
    throw err;
  }

  const redirectTo = safeRedirectPath(next);
  if (redirectTo) redirect(redirectTo);
  if (isSuperadmin(user.role)) redirect("/superadmin/companies");
  redirect("/");
}

function whatsAppSendError(notice: WhatsAppNotice): string | null {
  if (notice.status === "sent") return null;
  if (notice.status === "failed") return notice.warning || WHATSAPP_UNAVAILABLE_MESSAGE;
  return WHATSAPP_UNAVAILABLE_MESSAGE;
}

export async function login(formData: FormData): Promise<LoginResult> {
  try {
    const password = String(formData.get("password") || "");
    const next = String(formData.get("next") || "");
    const turnstileToken = String(formData.get("cf-turnstile-response") || "");
    if (!password) return { ok: false, message: "Password is required" };

    const turnstileOk = await verifyTurnstileToken(turnstileToken);
    if (!turnstileOk) {
      return { ok: false, message: "Bot verification failed. Please try again." };
    }

    const users = await findActiveUsers();
    const resolved = await resolvePasswordLogin(String(formData.get("identifier") || formData.get("email") || ""), {
      findActiveByEmail: async (email) => {
        const match = users.find((row) => row.email.trim().toLowerCase() === email);
        return match ? toLoginUser(match) : null;
      },
      findActiveById: async (id) => {
        const match = users.find((row) => row.id === id);
        return match ? toLoginUser(match) : null;
      },
      verifiedUserIdForPhone: findUserIdByVerifiedPhone,
      passwordIsSet: async (userId) => {
        const stored = await getUserPassword(userId);
        return stored.startsWith("$2");
      },
    });

    if (!resolved.ok && resolved.code === "invalid_identifier") {
      return { ok: false, message: resolved.message };
    }
    if (!resolved.ok && resolved.code === "no_password") {
      return { ok: false, message: resolved.message };
    }
    if (!resolved.ok) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      try {
        await assertLoginAllowed(resolved.lockKey);
        await recordFailedLogin(resolved.lockKey);
      } catch (error) {
        return { ok: false, message: loginFailureMessage(error, "Too many failed attempts. Try again later.") };
      }
      return { ok: false, message: INVALID_LOGIN_MESSAGE };
    }

    try {
      await assertLoginAllowed(resolved.lockKey);
    } catch (error) {
      return { ok: false, message: loginFailureMessage(error, "Too many failed attempts. Try again later.") };
    }

    const passwordOk = await verifyUserPassword(resolved.user.id, password);
    if (!passwordOk) {
      try {
        await recordFailedLogin(resolved.lockKey);
      } catch (error) {
        return { ok: false, message: loginFailureMessage(error, "Too many failed attempts. Try again later.") };
      }
      return { ok: false, message: INVALID_LOGIN_MESSAGE };
    }

    return await completeSignIn(resolved.user, resolved.lockKey, next);
  } catch (error) {
    if (isNextRedirectError(error)) throw error;
    console.error("[login] unexpected error", error);
    return { ok: false, message: "Unable to sign in right now. Please try again." };
  }
}

export async function requestLoginCode(formData: FormData): Promise<LoginCodeResult> {
  try {
    const parsed = parseLoginIdentifier(String(formData.get("identifier") || ""));
    if (!parsed.ok) return { ok: false, message: parsed.error };

    const turnstileOk = await verifyTurnstileToken(String(formData.get("cf-turnstile-response") || ""));
    if (!turnstileOk) {
      return { ok: false, message: "Bot verification failed. Please try again." };
    }

    const allowed = await reserveLoginOtpSend(parsed.kind, parsed.value);
    if (!allowed) {
      return { ok: false, message: "Please wait before requesting another code." };
    }

    const users = await findActiveUsers();

    if (parsed.kind === "phone") {
      const linkedUserId = await findUserIdByVerifiedPhone(parsed.value);
      if (!linkedUserId) {
        return { ok: false, message: PHONE_NOT_LINKED_MESSAGE };
      }
      const user = users.find((row) => row.id === linkedUserId);
      if (!user) {
        return { ok: false, message: PHONE_NOT_LINKED_MESSAGE };
      }

      const code = await createLoginOtp(user.id, parsed.kind, parsed.value);
      const notice = await sendLoginOtpWhatsApp(parsed.value, code);
      const sendError = whatsAppSendError(notice);
      if (sendError) return { ok: false, message: sendError };

      return {
        ok: true,
        message: LOGIN_CODE_SENT_MESSAGE,
        channel: "phone",
        destination: parsed.value,
      };
    }

    const user = users.find((row) => row.email.trim().toLowerCase() === parsed.value);

    if (!user) {
      return {
        ok: true,
        message: LOGIN_CODE_SENT_MESSAGE,
        channel: "email",
        destination: parsed.value,
      };
    }

    const code = await createLoginOtp(user.id, parsed.kind, parsed.value);
    const mail = await sendLoginOtpEmail(parsed.value, code);
    if (!mail.sent) {
      if (process.env.NODE_ENV === "development") {
        return {
          ok: true,
          message: LOGIN_CODE_SENT_MESSAGE,
          channel: "email",
          destination: parsed.value,
          devCode: code,
        };
      }
      return { ok: false, message: mail.warning || "Unable to send the code." };
    }

    return {
      ok: true,
      message: LOGIN_CODE_SENT_MESSAGE,
      channel: "email",
      destination: parsed.value,
    };
  } catch (error) {
    if (isNextRedirectError(error)) throw error;
    console.error("[login-code] unexpected error", error);
    return { ok: false, message: "Unable to send the code right now. Please try again." };
  }
}

export async function verifyLoginCode(formData: FormData): Promise<LoginResult> {
  try {
    const parsed = parseLoginIdentifier(String(formData.get("identifier") || ""));
    if (!parsed.ok) return { ok: false, message: parsed.error };

    const userId = await verifyLoginOtp(parsed.kind, parsed.value, String(formData.get("code") || ""));
    if (!userId) return { ok: false, message: INVALID_CODE_MESSAGE };

    const user = await runUnscoped(() => db.appUser.findUnique({ where: { id: userId } }));
    if (!user?.active) return { ok: false, message: INVALID_CODE_MESSAGE };

    if (parsed.kind === "phone") {
      const bound = await findUserIdByVerifiedPhone(parsed.value);
      if (bound !== user.id) return { ok: false, message: INVALID_CODE_MESSAGE };
    }

    const loginUser = toLoginUser(user);
    return await completeSignIn(loginUser, loginUser.email.trim().toLowerCase(), String(formData.get("next") || ""));
  } catch (error) {
    if (isNextRedirectError(error)) throw error;
    console.error("[login-code] verify error", error);
    return { ok: false, message: "Unable to sign in right now. Please try again." };
  }
}

export async function logout() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(ACTING_TENANT_COOKIE);
  redirect("/login");
}

export async function assertCanManageUsers(actorRole: string, targetRole: string) {
  if (isSuperadmin(actorRole)) return;
  if (actorRole !== ROLES.ADMIN) throw new Error("Only company admins can manage users.");
  if (targetRole === ROLES.SUPERADMIN) {
    throw new Error("Only the platform superadmin can assign the superadmin role.");
  }
}

export async function assertSingleSuperadmin(role: string, userId?: string) {
  if (role !== ROLES.SUPERADMIN) return;
  const existing = await db.appUser.findMany({ where: { role: ROLES.SUPERADMIN, active: true } });
  const other = existing.filter((u) => u.id !== userId);
  if (other.length > 0) {
    throw new Error("Only one superadmin account is allowed.");
  }
}
