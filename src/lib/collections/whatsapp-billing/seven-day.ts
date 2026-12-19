import { shiftDayKey } from "./schedule";
import type { BillingLogWeekDay } from "./types";

/**
 * The last seven Karachi days, oldest first, ending on `today` (or on the latest day in `week` when that is later).
 * `billingLogStats` omits days with no messages, so this fills those gaps with 0 to keep every bar in its own slot.
 */
export function buildSevenDaySeries(week: BillingLogWeekDay[], today: string): BillingLogWeekDay[] {
  const counts = new Map<string, number>();
  let latestWeekDay = "";
  for (const row of week) {
    counts.set(row.day, (counts.get(row.day) ?? 0) + row.total);
    if (row.day > latestWeekDay) latestWeekDay = row.day;
  }
  const anchorDay = latestWeekDay > today ? latestWeekDay : today;
  const out: BillingLogWeekDay[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const day = shiftDayKey(anchorDay, -offset);
    if (day) out.push({ day, total: counts.get(day) ?? 0 });
  }
  return out;
}
