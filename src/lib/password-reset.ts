import "server-only";

import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { clearAccountSetting, getAccountSetting, setAccountSetting } from "@/lib/app-settings";
import { runUnscoped } from "@/lib/tenant-scope";

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

type PasswordResetOtpRecord = {
  userId: string;
  otpHash: string;
  expiresAt: string;
  attempts: number;
};

function storageKey(email: string) {
  return `password_reset_otp:${email.trim().toLowerCase()}`;
}

function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

/** Creates a 6-digit reset code for the account. Only a bcrypt hash is stored. */
export async function createPasswordResetOtp(userId: string, email: string): Promise<{ code: string; expiresAt: string }> {
  const code = generateOtp();
  const record: PasswordResetOtpRecord = {
    userId,
    otpHash: await bcrypt.hash(code, 10),
    expiresAt: new Date(Date.now() + OTP_TTL_MS).toISOString(),
    attempts: 0,
  };
  await runUnscoped(() => setAccountSetting(storageKey(email), JSON.stringify(record)));
  return { code, expiresAt: record.expiresAt };
}

/** Returns the account id when the code matches a live, unexpired challenge. */
export async function verifyPasswordResetOtp(email: string, code: string): Promise<string | null> {
  if (!/^\d{6}$/.test(code.trim())) return null;

  return runUnscoped(async () => {
    const key = storageKey(email);
    const raw = await getAccountSetting(key);
    if (!raw) return null;

    let record: PasswordResetOtpRecord;
    try {
      record = JSON.parse(raw) as PasswordResetOtpRecord;
    } catch {
      await clearAccountSetting(key);
      return null;
    }

    if (new Date(record.expiresAt).getTime() < Date.now() || record.attempts >= MAX_ATTEMPTS) {
      await clearAccountSetting(key);
      return null;
    }

    const ok = await bcrypt.compare(code.trim(), record.otpHash);
    if (!ok) {
      record.attempts += 1;
      await setAccountSetting(key, JSON.stringify(record));
      return null;
    }

    await clearAccountSetting(key);
    return record.userId;
  });
}
