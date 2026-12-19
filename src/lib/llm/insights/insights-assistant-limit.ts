import "server-only";

import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { todayIso } from "@/lib/format";
import { resolveAiQuestionLimit } from "@/lib/plans-server";
import { requireTenantId } from "@/lib/tenant-scope";

const SETTING_KEY = "insights_assistant_ai_daily";

/** The company's daily question limit from its plan. null = unlimited. */
async function dailyLimit(): Promise<number | null> {
  return resolveAiQuestionLimit(await requireTenantId("Insights assistant"));
}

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

/**
 * Read-only quota gate. Call before doing any routing work, then call
 * `consumeInsightsAssistantLimit` only for questions that produced an answer.
 * `remaining` is undefined when the company's plan has no daily cap.
 */
export async function readInsightsAssistantLimit(): Promise<{ allowed: boolean; remaining: number | undefined }> {
  const [limit, usage] = await Promise.all([dailyLimit(), readUsage()]);
  if (limit === null) return { allowed: true, remaining: undefined };
  if (usage.count >= limit) return { allowed: false, remaining: 0 };
  return { allowed: true, remaining: limit - usage.count };
}

/** Counts one answered question against today's quota. */
export async function consumeInsightsAssistantLimit(): Promise<{ remaining: number | undefined }> {
  const [limit, usage] = await Promise.all([dailyLimit(), readUsage()]);
  const next = usage.count + 1;
  await setAppSetting(SETTING_KEY, JSON.stringify({ date: usage.date, count: next }));
  if (limit === null) return { remaining: undefined };
  return { remaining: Math.max(0, limit - next) };
}
