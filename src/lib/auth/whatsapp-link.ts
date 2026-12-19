import "server-only";

import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { clearAccountSetting, getAccountSetting, setAccountSetting } from "@/lib/app-settings";

export const LINK_OTP_TTL_MS = 15 * 60 * 1000;
export const MAX_LINK_OTP_ATTEMPTS = 5;
export const MAX_LINK_SENDS_PER_HOUR = 5;

const SEND_WINDOW_MS = 60 * 60 * 1000;

type LinkOtpRecord = {
  userId: string;
  phone: string;
  otpHash: string;
  expiresAt: string;
  attempts: number;
};

type SendCounter = { count: number; windowStart: number };

function otpKey(userId: string) {
  return `whatsapp_link_otp:${userId}`;
}

function sendRateKey(userId: string) {
  return `whatsapp_link_rate:${userId}`;
}

function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

/** Returns false when this user has already requested 5 link codes in the last hour. */
export async function reserveWhatsAppLinkSend(userId: string): Promise<boolean> {
  const key = sendRateKey(userId);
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
  if (counter.count >= MAX_LINK_SENDS_PER_HOUR) return false;
  counter.count += 1;
  await setAccountSetting(key, JSON.stringify(counter));
  return true;
}

export async function createWhatsAppLinkOtp(userId: string, phone: string) {
  const code = generateOtp();
  const record: LinkOtpRecord = {
    userId,
    phone,
    otpHash: await bcrypt.hash(code, 10),
    expiresAt: new Date(Date.now() + LINK_OTP_TTL_MS).toISOString(),
    attempts: 0,
  };
  await setAccountSetting(otpKey(userId), JSON.stringify(record));
  return code;
}

/** Returns the verified E.164 when the code matches the challenge for this user and number. */
export async function verifyWhatsAppLinkOtp(userId: string, phone: string, code: string): Promise<string | null> {
  if (!/^\d{6}$/.test(code.trim())) return null;
  const key = otpKey(userId);
  const raw = await getAccountSetting(key);
  if (!raw) return null;

  let record: LinkOtpRecord;
  try {
    record = JSON.parse(raw) as LinkOtpRecord;
  } catch {
    await clearAccountSetting(key);
    return null;
  }

  if (record.userId !== userId || record.phone !== phone) return null;
  if (new Date(record.expiresAt).getTime() < Date.now() || record.attempts >= MAX_LINK_OTP_ATTEMPTS) {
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
  return record.phone;
}
