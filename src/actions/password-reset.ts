"use server";

import { redirect } from "next/navigation";
import { bumpUserSessionVersion } from "@/lib/session-version";
import { sendPasswordChangedNotificationEmail, sendPasswordResetOtpEmail } from "@/lib/email/send-password-reset";
import { createPasswordResetOtp, verifyPasswordResetOtp } from "@/lib/password-reset";
import { db } from "@/lib/db";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { runUnscoped } from "@/lib/tenant-scope";
import { getUserProfile, setUserPassword } from "@/lib/user-profile";
import { newPasswordSchema } from "@/lib/password-policy";
import { z } from "zod";

const OTP_EXPIRY_MINUTES = 10;

const requestSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

const resetSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code."),
  password: newPasswordSchema,
});

export async function requestPasswordReset(input: { email: string; turnstileToken?: string }) {
  const parsed = requestSchema.safeParse({ email: input.email });
  if (!parsed.success) {
    return { ok: false as const, message: parsed.error.issues[0]?.message || "Invalid email." };
  }

  const turnstileOk = await verifyTurnstileToken(input.turnstileToken);
  if (!turnstileOk) {
    return { ok: false as const, message: "Bot verification failed. Please try again." };
  }

  const email = parsed.data.email.trim().toLowerCase();
  const user = await runUnscoped(() =>
    db.appUser.findFirst({ where: { email, active: true } }),
  );

  // Do not reveal whether the email exists.
  if (!user) {
    return { ok: true as const };
  }

  const { code } = await createPasswordResetOtp(user.id, email);
  const profile = await getUserProfile(user.id);
  const mail = await sendPasswordResetOtpEmail({
    to: email,
    code,
    expiresInMinutes: OTP_EXPIRY_MINUTES,
    phone: profile.phone,
  });

  if (!mail.sent && process.env.NODE_ENV === "development") {
    console.info(`[password-reset] ${email}: ${code}`);
  }

  return { ok: true as const, devCode: mail.sent ? undefined : code };
}

export async function completePasswordReset(input: { email: string; code: string; password: string }) {
  const parsed = resetSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, message: parsed.error.issues[0]?.message || "Invalid details." };
  }

  const userId = await verifyPasswordResetOtp(parsed.data.email, parsed.data.code);
  if (!userId) {
    return { ok: false as const, message: "The code is invalid or has expired. Request a new one." };
  }

  const user = await runUnscoped(() => db.appUser.findUnique({ where: { id: userId } }));
  if (!user || !user.active) {
    return { ok: false as const, message: "This account is not available." };
  }

  await setUserPassword(user.id, parsed.data.password);
  await bumpUserSessionVersion(user.id);
  const profile = await getUserProfile(user.id);
  void sendPasswordChangedNotificationEmail({
    to: user.email,
    changedByAdmin: false,
    phone: profile.phone,
    name: user.name,
    tenantId: user.tenantId,
  });

  redirect("/login?reset=1");
}
