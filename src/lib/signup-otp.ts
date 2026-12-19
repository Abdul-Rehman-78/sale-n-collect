import "server-only";

import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { clearPlatformSetting, getPlatformSetting, setPlatformSetting } from "@/lib/app-settings";
import { runUnscoped } from "@/lib/tenant-scope";
import type { SignupInput } from "@/lib/validations/signup";

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

type PendingSignup = {
  otpHash: string;
  expiresAt: string;
  attempts: number;
  payload: SignupInput;
};

function pendingKey(email: string) {
  return `signup_pending_${email.trim().toLowerCase()}`;
}

function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

export async function createSignupOtp(payload: SignupInput) {
  const code = generateOtp();
  const otpHash = await bcrypt.hash(code, 10);
  const record: PendingSignup = {
    otpHash,
    expiresAt: new Date(Date.now() + OTP_TTL_MS).toISOString(),
    attempts: 0,
    payload,
  };

  await runUnscoped(() => setPlatformSetting(pendingKey(payload.email), JSON.stringify(record)));
  return code;
}

export async function verifySignupOtp(email: string, otp: string) {
  if (!/^\d{6}$/.test(otp.trim())) return null;

  return runUnscoped(async () => {
    const key = pendingKey(email);
    const raw = await getPlatformSetting(key);
    if (!raw) return null;

    let record: PendingSignup;
    try {
      record = JSON.parse(raw) as PendingSignup;
    } catch {
      await clearPlatformSetting(key);
      return null;
    }

    if (new Date(record.expiresAt).getTime() < Date.now() || (record.attempts ?? 0) >= MAX_ATTEMPTS) {
      await clearPlatformSetting(key);
      return null;
    }

    const ok = await bcrypt.compare(otp.trim(), record.otpHash);
    if (!ok) {
      record.attempts = (record.attempts ?? 0) + 1;
      await setPlatformSetting(key, JSON.stringify(record));
      return null;
    }

    await clearPlatformSetting(key);
    return record.payload;
  });
}
