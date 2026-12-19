import { getPlatformSetting, setPlatformSetting } from "@/lib/app-settings";

const LOGIN_ATTEMPTS_KEY = "login_attempts";
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

function isLoginRateLimitDisabled() {
  return process.env.NODE_ENV === "development";
}

type AttemptRecord = {
  count: number;
  lockedUntil?: number;
};

type AttemptStore = Record<string, AttemptRecord>;

async function readStore(): Promise<AttemptStore> {
  try {
    const raw = await getPlatformSetting(LOGIN_ATTEMPTS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as AttemptStore;
  } catch {
    return {};
  }
}

async function writeStore(store: AttemptStore) {
  await setPlatformSetting(LOGIN_ATTEMPTS_KEY, JSON.stringify(store));
}

function attemptKey(email: string) {
  // Lockout is keyed on the account email only. The client-controlled
  // x-forwarded-for header is spoofable and must not gate account lockout.
  return `email:${email.trim().toLowerCase()}`;
}

export async function assertLoginAllowed(email: string) {
  if (isLoginRateLimitDisabled()) return;

  const store = await readStore();
  const key = attemptKey(email);
  const record = store[key];
  if (!record?.lockedUntil) return;

  if (Date.now() < record.lockedUntil) {
    const minutes = Math.ceil((record.lockedUntil - Date.now()) / 60000);
    throw new Error(`Too many failed attempts. Try again in ${minutes} minute(s).`);
  }

  delete store[key];
  await writeStore(store);
}

export async function recordFailedLogin(email: string) {
  if (isLoginRateLimitDisabled()) return;

  const store = await readStore();
  const key = attemptKey(email);
  const record = store[key] ?? { count: 0 };
  record.count += 1;

  if (record.count >= MAX_ATTEMPTS) {
    record.lockedUntil = Date.now() + LOCKOUT_MS;
  }

  store[key] = record;
  await writeStore(store);

  if (record.lockedUntil) {
    throw new Error("Too many failed attempts. Try again in 15 minutes.");
  }
}

export async function clearLoginAttempts(email: string) {
  const store = await readStore();
  const key = attemptKey(email);
  if (!store[key]) return;
  delete store[key];
  await writeStore(store);
}
