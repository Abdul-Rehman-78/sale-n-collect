import "server-only";

import { headers } from "next/headers";
import { getPlatformSetting, setPlatformSetting } from "@/lib/app-settings";

const RATE_KEY = "signup_otp_rate";
const MAX_PER_EMAIL_PER_HOUR = 3;
const MAX_PER_IP_PER_HOUR = 10;
const WINDOW_MS = 60 * 60 * 1000;

type Counter = { count: number; windowStart: number };

type RateStore = Record<string, Counter>;

async function readStore(): Promise<RateStore> {
  try {
    const raw = await getPlatformSetting(RATE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as RateStore;
  } catch {
    return {};
  }
}

async function writeStore(store: RateStore) {
  // Prune stale entries so the shared platform setting stays small.
  const now = Date.now();
  for (const key of Object.keys(store)) {
    if (now - store[key].windowStart > WINDOW_MS) delete store[key];
  }
  await setPlatformSetting(RATE_KEY, JSON.stringify(store));
}

function bump(store: RateStore, key: string, max: number) {
  const now = Date.now();
  const counter = store[key];
  if (!counter || now - counter.windowStart > WINDOW_MS) {
    store[key] = { count: 1, windowStart: now };
    return false;
  }
  counter.count += 1;
  return counter.count > max;
}

export async function getClientIp() {
  const headerStore = await headers();
  return (
    headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerStore.get("x-real-ip") ||
    "unknown"
  );
}

/** Throws when the signup OTP request rate limit is exceeded. */
export async function assertSignupOtpAllowed(email: string, ip: string) {
  const store = await readStore();
  const emailExceeded = bump(store, `email:${email.trim().toLowerCase()}`, MAX_PER_EMAIL_PER_HOUR);
  const ipExceeded = bump(store, `ip:${ip}`, MAX_PER_IP_PER_HOUR);
  await writeStore(store);
  if (emailExceeded) {
    throw new Error("Too many verification codes requested for this email. Try again later.");
  }
  if (ipExceeded) {
    throw new Error("Too many verification codes requested. Try again later.");
  }
}
