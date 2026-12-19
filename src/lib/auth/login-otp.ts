import "server-only";

import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { clearAccountSetting, getAccountSetting, setAccountSetting } from "@/lib/app-settings";

export const LOGIN_OTP_TTL_MS = 15 * 60 * 1000;
export const MAX_LOGIN_OTP_ATTEMPTS = 5;
export const MAX_LOGIN_OTP_SENDS_PER_HOUR = 5;

const SEND_WINDOW_MS = 60 * 60 * 1000;

type LoginOtpRecord = {
  userId: string;
  otpHash: string;
  expiresAt: string;
  attempts: number;
};

type SendCounter = { count: number; windowStart: number };

function otpKey(kind: "email" | "phone", value: string) {
  return `login_otp:${kind}:${value}`;
}

function sendRateKey(kind: "email" | "phone", value: string) {
  return `login_otp_rate:${kind}:${value}`;
}

function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

/** Returns false when this identifier has already requested 5 codes in the last hour. */
export async function reserveLoginOtpSend(kind: "email" | "phone", value: string): Promise<boolean> {
  const key = sendRateKey(kind, value);
  const now = Date.now();
  let counter: SendCounter = { count: 0, windowStart: now };
  const raw = await getAccountSetting(key);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as SendCounter;
      if (parsed.windowStart && now - parsed.windowStart <= SEND_WINDOW_MS) counter = parsed;
    } catch {
      counter = { count: 0, windowStart: now };
    }
  }
  if (now - counter.windowStart > SEND_WINDOW_MS) {
    counter = { count: 0, windowStart: now };
  }
  if (counter.count >= MAX_LOGIN_OTP_SENDS_PER_HOUR) return false;
  counter.count += 1;
  await setAccountSetting(key, JSON.stringify(counter));
  return true;
}

/** Stores a bcrypt hash of a 6-digit sign-in code. The plain code is returned once. */
export async function createLoginOtp(userId: string, kind: "email" | "phone", value: string) {
  const code = generateOtp();
  const record: LoginOtpRecord = {
    userId,
    otpHash: await bcrypt.hash(code, 10),
    expiresAt: new Date(Date.now() + LOGIN_OTP_TTL_MS).toISOString(),
    attempts: 0,
  };
  await setAccountSetting(otpKey(kind, value), JSON.stringify(record));
  return code;
}

/** Returns the user id when the code matches a live challenge. */
export async function verifyLoginOtp(kind: "email" | "phone", value: string, code: string): Promise<string | null> {
  if (!/^\d{6}$/.test(code.trim())) return null;
  const key = otpKey(kind, value);
  const raw = await getAccountSetting(key);
  if (!raw) return null;

  let record: LoginOtpRecord;
  try {
    record = JSON.parse(raw) as LoginOtpRecord;
  } catch {
    await clearAccountSetting(key);
    return null;
  }

  if (new Date(record.expiresAt).getTime() < Date.now() || record.attempts >= MAX_LOGIN_OTP_ATTEMPTS) {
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
}
