"use server";

import { redirect } from "next/navigation";
import { startSession } from "@/lib/auth/start-session";
import { sendOnboardingWelcomeEmail } from "@/lib/email/send-onboarding-welcome";
import { sendSignupOtpEmail } from "@/lib/email/send-signup-otp";
import { parsePkMobile } from "@/lib/phone-pk";
import { findSignupAvailabilityIssues } from "@/lib/signup-availability";
import { createSignupOtp, verifySignupOtp } from "@/lib/signup-otp";
import { assertSignupOtpAllowed, getClientIp } from "@/lib/signup-otp-rate-limit";
import { getPlatformSettings } from "@/lib/platform-settings";
import { bootstrapTenant } from "@/lib/tenant-bootstrap";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { getUserProfile, saveUserProfile, setUserPassword } from "@/lib/user-profile";
import { signupOtpSchema, signupSchema } from "@/lib/validations/signup";

export type SignupResult =
  | { ok: true }
  | { ok: true; pendingApproval: true; message: string }
  | {
      ok: false;
      message: string;
      field?: "email" | "ntn" | "strn" | "address" | "province" | "name" | "companyName" | "password" | "phone";
    };

export async function checkSignupAvailability(input: {
  email?: string;
  ntn?: string;
  strn?: string;
}) {
  const platform = await getPlatformSettings();
  if (!platform.selfSignupEnabled) {
    return {
      available: false,
      issues: [
        {
          field: "email" as const,
          message: signupClosedMessage(),
        },
      ],
    };
  }

  const issues = await findSignupAvailabilityIssues({
    email: input.email || "",
    ntn: input.ntn || "",
    strn: input.strn || "",
  });

  return {
    available: issues.length === 0,
    issues,
  };
}

function signupClosedMessage() {
  return "Public sign-up is closed. Ask your company admin for an invitation link.";
}

export async function requestSignupOtp(input: {
  name: string;
  companyName: string;
  address: string;
  province: string;
  ntn: string;
  strn?: string;
  email: string;
  password: string;
  phone?: string;
  turnstileToken?: string;
}) {
  const platform = await getPlatformSettings();
  if (!platform.selfSignupEnabled) {
    throw new Error(signupClosedMessage());
  }

  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Invalid signup details.");
  }

  const turnstileOk = await verifyTurnstileToken(input.turnstileToken);
  if (!turnstileOk) {
    throw new Error("Bot verification failed. Please try again.");
  }

  await assertSignupOtpAllowed(input.email, await getClientIp());

  const payload = {
    ...parsed.data,
    email: parsed.data.email.trim().toLowerCase(),
    strn: parsed.data.strn || "",
  };

  const availabilityIssues = await findSignupAvailabilityIssues({
    email: payload.email,
    ntn: payload.ntn,
    strn: payload.strn,
  });
  if (availabilityIssues.length) {
    throw new Error(availabilityIssues[0].message);
  }

  const code = await createSignupOtp(payload);
  const delivery = await sendSignupOtpEmail(payload.email, code, payload.phone);

  return {
    email: payload.email,
    devOtp: delivery.devMode ? code : undefined,
  };
}

export async function completeSignup(input: {
  email: string;
  otp: string;
}): Promise<SignupResult> {
  const platform = await getPlatformSettings();
  if (!platform.selfSignupEnabled) {
    return { ok: false, message: signupClosedMessage() };
  }

  const parsed = signupOtpSchema.safeParse({ otp: input.otp });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message || "Invalid verification code." };
  }

  const email = input.email.trim().toLowerCase();
  const payload = await verifySignupOtp(email, parsed.data.otp);
  if (!payload) {
    return { ok: false, message: "Verification code is invalid or expired." };
  }

  const availabilityIssues = await findSignupAvailabilityIssues({
    email: payload.email,
    ntn: payload.ntn,
    strn: payload.strn || "",
  });
  if (availabilityIssues.length) {
    return {
      ok: false,
      field: availabilityIssues[0].field,
      message: availabilityIssues[0].message,
    };
  }

  try {
    const { tenantId, user, pendingApproval } = await bootstrapTenant(payload);
    await setUserPassword(user.id, payload.password);

    const phone = parsePkMobile(payload.phone);
    const e164 = phone.ok && !phone.blank ? phone.e164 : null;
    if (e164) {
      const profile = await getUserProfile(user.id);
      await saveUserProfile(user.id, { ...profile, phone: e164 });
    }

    void sendOnboardingWelcomeEmail({
      to: payload.email,
      name: payload.name,
      companyName: payload.companyName,
      pendingApproval,
      phone: e164,
      tenantId,
    });

    if (pendingApproval) {
      return {
        ok: true,
        pendingApproval: true,
        message: "Your company is registered. We'll email you when your account is activated.",
      };
    }

    await startSession(user);
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Unable to create account.",
    };
  }

  redirect("/");
}
