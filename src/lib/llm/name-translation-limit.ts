import "server-only";

import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { todayIso } from "@/lib/format";

const DAILY_LIMIT = 150;
const SETTING_KEY = "name_translation_ai_daily";

type StoredUsage = { date: string; count: number };

async function readUsage(): Promise<StoredUsage> {
  const today = todayIso();
  const raw = await getAppSetting(SETTING_KEY);
  if (!raw) return { date: today, count: 0 };
  try {
    const parsed = JSON.parse(raw) as { date?: string; count?: number };
    if (parsed.date !== today) return { date: today, count: 0 };
    const count = Number.isFinite(parsed.count) ? Math.max(0, Math.floor(parsed.count as number)) : 0;
    return { date: today, count };
  } catch {
    return { date: today, count: 0 };
  }
}

export async function readNameTranslationLimit(): Promise<{ allowed: boolean; remaining: number }> {
  const usage = await readUsage();
  if (usage.count >= DAILY_LIMIT) return { allowed: false, remaining: 0 };
  return { allowed: true, remaining: Math.max(0, DAILY_LIMIT - usage.count) };
}

/** Counts one successful name translation against today's tenant quota. */
export async function consumeNameTranslationLimit(): Promise<{ remaining: number }> {
  const usage = await readUsage();
  const next = usage.count + 1;
  await setAppSetting(SETTING_KEY, JSON.stringify({ date: usage.date, count: next }));
  return { remaining: Math.max(0, DAILY_LIMIT - next) };
}

export const NAME_TRANSLATION_DAILY_LIMIT = DAILY_LIMIT;
