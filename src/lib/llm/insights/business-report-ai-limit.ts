import "server-only";

import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { todayIso } from "@/lib/format";

const DAILY_LIMIT = 5;
const SETTING_KEY = "business_report_ai_daily";

export async function checkAndIncrementBusinessReportAiLimit(): Promise<{
  allowed: boolean;
  remaining: number;
}> {
  const today = todayIso();
  const raw = await getAppSetting(SETTING_KEY);
  let count = 0;
  let storedDate = today;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { date?: string; count?: number };
      storedDate = parsed.date || today;
      count = parsed.count ?? 0;
    } catch {
      count = 0;
    }
  }
  if (storedDate !== today) {
    count = 0;
  }
  if (count >= DAILY_LIMIT) {
    return { allowed: false, remaining: 0 };
  }
  const next = count + 1;
  await setAppSetting(SETTING_KEY, JSON.stringify({ date: today, count: next }));
  return { allowed: true, remaining: Math.max(0, DAILY_LIMIT - next) };
}
