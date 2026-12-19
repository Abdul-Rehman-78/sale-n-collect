"use server";

import { invalidateSessionUser } from "@/lib/auth/request-session";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { runUnscoped } from "@/lib/tenant-scope";
import {
  createWhatsAppLinkOtp,
  reserveWhatsAppLinkSend,
  verifyWhatsAppLinkOtp,
} from "@/lib/auth/whatsapp-link";
import {
  bindVerifiedWhatsApp,
  findUserIdByVerifiedPhone,
  isWhatsAppLoginLinked,
  unlinkVerifiedWhatsApp,
} from "@/lib/auth/whatsapp-login";
import { writeSessionCookie } from "@/lib/auth/session-cookie-write";
import { requireSession } from "@/lib/auth/session";
import { bumpUserSessionVersion } from "@/lib/session-version";
import { sendPasswordChangedNotificationEmail } from "@/lib/email/send-password-reset";
import { parsePkMobile } from "@/lib/phone-pk";
import {
  AVATAR_STYLES,
  getUserPassword,
  getUserProfile,
  saveUserProfile,
  setUserPassword,
  verifyUserPassword,
  type AvatarStyleId,
} from "@/lib/user-profile";
import {
  PASSWORD_POLICY_MESSAGE,
  PASSWORD_SAME_AS_CURRENT_MESSAGE,
  validateNewPassword,
} from "@/lib/password-policy";
import { sendLoginOtpWhatsApp, type WhatsAppNotice } from "@/lib/whatsapp/client";

const LINK_ERROR = "Unable to complete verification. Please try again.";
const WHATSAPP_UNAVAILABLE = "WhatsApp message could not be sent.";

const PROFILE_PAGE_PATHS = ["/settings/profile", "/superadmin/profile"] as const;

function revalidateProfilePages() {
  for (const path of PROFILE_PAGE_PATHS) {
    revalidatePath(path);
  }
  revalidatePath("/", "layout");
}

export type WhatsAppLinkResult = { ok: true; message?: string; devCode?: string } | { ok: false; message: string };

function whatsAppSendError(notice: WhatsAppNotice): string | null {
  if (notice.status === "sent") return null;
  if (notice.status === "failed") return notice.warning || WHATSAPP_UNAVAILABLE;
  return WHATSAPP_UNAVAILABLE;
}
export async function getProfilePageData() {
  const session = await requireSession();
  const [user, profile] = await Promise.all([
    db.appUser.findUnique({ where: { id: session.id } }),
    getUserProfile(session.id),
  ]);
  if (!user) throw new Error("User not found.");
  const hasPassword = Boolean(await getUserPassword(session.id));
  const phoneLinked = await isWhatsAppLoginLinked(session.id);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: profile.phone,
    phoneLinked,
    avatarStyle: profile.avatarStyle,
    hasPassword,
  };
}

export async function updateProfile(formData: FormData) {
  const session = await requireSession();
  const name = String(formData.get("name") || "").trim();
  const avatarStyle = String(formData.get("avatarStyle") || "lilac") as AvatarStyleId;

  if (!name) throw new Error("Name is required.");
  if (!AVATAR_STYLES.some((s) => s.id === avatarStyle)) {
    throw new Error("Invalid avatar style.");
  }

  const profile = await getUserProfile(session.id);
  await db.appUser.update({ where: { id: session.id }, data: { name } });
  invalidateSessionUser(session.id);
  await saveUserProfile(session.id, { ...profile, avatarStyle });

  revalidateProfilePages();
}

export async function changeProfilePassword(formData: FormData) {
  const session = await requireSession();
  const current = String(formData.get("currentPassword") || "");
  const next = String(formData.get("newPassword") || "");
  const confirm = String(formData.get("confirmPassword") || "");

  if (validateNewPassword(next)) {
    throw new Error(PASSWORD_POLICY_MESSAGE);
  }
  if (next !== confirm) throw new Error("New passwords do not match.");

  const stored = await getUserPassword(session.id);
  if (stored) {
    if (!current.trim()) throw new Error("Current password is required.");
    if (!(await verifyUserPassword(session.id, current))) {
      throw new Error("Current password is incorrect.");
    }
    if (await verifyUserPassword(session.id, next)) {
      throw new Error(PASSWORD_SAME_AS_CURRENT_MESSAGE);
    }
  }

  await setUserPassword(session.id, next);
  await runUnscoped(() =>
    db.appUser.update({ where: { id: session.id }, data: { mustChangePassword: false } }),
  );
  const sessionVersion = await bumpUserSessionVersion(session.id);
  await writeSessionCookie(session.id, sessionVersion);
  const user = await db.appUser.findUnique({ where: { id: session.id } });
  if (user?.email) {
    const profile = await getUserProfile(session.id);
    void sendPasswordChangedNotificationEmail({
      to: user.email,
      changedByAdmin: false,
      phone: profile.phone,
      name: user.name,
      tenantId: user.tenantId,
    });
  }
  revalidateProfilePages();
}

function linkableMobile(raw: string): string | null {
  const parsed = parsePkMobile(raw);
  if (!parsed.ok || parsed.blank) return null;
  return parsed.e164;
}

export async function requestWhatsAppLink(phone: string): Promise<WhatsAppLinkResult> {
  const session = await requireSession();

  const e164 = linkableMobile(phone);
  if (!e164) return { ok: false, message: "Enter a valid mobile number with country code." };

  const owner = await findUserIdByVerifiedPhone(e164);
  if (owner === session.id) return { ok: false, message: "This number is already linked to your account." };
  if (owner) return { ok: false, message: LINK_ERROR };

  const allowed = await reserveWhatsAppLinkSend(session.id);
  if (!allowed) return { ok: false, message: "Please wait before requesting another code." };

  const code = await createWhatsAppLinkOtp(session.id, e164);
  const notice = await sendLoginOtpWhatsApp(e164, code);
  const sendError = whatsAppSendError(notice);
  if (sendError) return { ok: false, message: sendError };

  return { ok: true, message: "If this number is available, you will receive a code shortly." };
}

export async function verifyWhatsAppLink(phone: string, code: string): Promise<WhatsAppLinkResult> {
  const session = await requireSession();

  const e164 = linkableMobile(phone);
  if (!e164) return { ok: false, message: LINK_ERROR };

  const verifiedPhone = await verifyWhatsAppLinkOtp(session.id, e164, code);
  if (!verifiedPhone) return { ok: false, message: "Invalid or expired code. Request a fresh code and try again." };

  const bound = await bindVerifiedWhatsApp(session.id, verifiedPhone);
  if (!bound) return { ok: false, message: LINK_ERROR };

  revalidateProfilePages();
  return { ok: true };
}

export async function unlinkWhatsApp(): Promise<WhatsAppLinkResult> {
  const session = await requireSession();
  if (!(await isWhatsAppLoginLinked(session.id))) {
    return { ok: false, message: "No phone number is linked." };
  }
  await unlinkVerifiedWhatsApp(session.id);
  revalidateProfilePages();
  return { ok: true };
}
