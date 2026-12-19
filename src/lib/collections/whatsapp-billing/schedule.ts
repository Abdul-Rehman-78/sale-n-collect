export type BillingFrequency = "weekly" | "monthly" | "quarterly";

export type BillingSchedule = {
  frequency: BillingFrequency;
  /** 0 Sunday … 6 Saturday. Used when frequency is weekly. */
  weekday: number;
  /** 1–28. Used when frequency is monthly or quarterly. */
  dayOfMonth: number;
  /** HH:mm in the schedule timezone. */
  timeOfDay: string;
  timeZone: string;
};

const BLOCKING_STATUSES = new Set(["queued", "sent", "delivered", "read"]);

/**
 * A cycle already has a reminder when a message was queued or accepted.
 * Failed rows can be retried. A new cycle (next week / month / quarter) sends again.
 */
export function shouldEnqueueReminder(existingStatus: string | null | undefined): boolean {
  if (!existingStatus) return true;
  return !BLOCKING_STATUSES.has(existingStatus);
}

type Ymd = { y: number; m: number; d: number };

export function zonedParts(date: Date, timeZone: string): Ymd & { hour: number; minute: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((part) => [part.type, part.value]));
  let hour = Number(parts.hour);
  let day = Number(parts.day);
  let month = Number(parts.month);
  let year = Number(parts.year);
  if (hour === 24) {
    hour = 0;
    const next = addCalendarDays(year, month, day, 1);
    year = next.y;
    month = next.m;
    day = next.d;
  }
  return {
    y: year,
    m: month,
    d: day,
    hour,
    minute: Number(parts.minute),
  };
}

export function isoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function addCalendarDays(y: number, m: number, d: number, days: number): Ymd {
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
}

/** Convert a wall-clock time in `timeZone` to UTC. Pakistan has no DST; one correction pass is enough. */
export function zonedLocalToUtc(
  y: number,
  m: number,
  d: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const guess = Date.UTC(y, m - 1, d, hour, minute, 0);
  const parts = zonedParts(new Date(guess), timeZone);
  const asUtc = Date.UTC(parts.y, parts.m - 1, parts.d, parts.hour, parts.minute);
  return new Date(guess - (asUtc - guess));
}

export const KARACHI_TIME_ZONE = "Asia/Karachi";

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Calendar day (YYYY-MM-DD) that an instant falls on in Asia/Karachi. */
export function karachiDayKey(date: Date): string {
  const parts = zonedParts(date, KARACHI_TIME_ZONE);
  return isoDate(parts.y, parts.m, parts.d);
}

/** Shift a YYYY-MM-DD key by whole calendar days. Returns "" for an invalid key. */
export function shiftDayKey(day: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return "";
  const next = addCalendarDays(Number(match[1]), Number(match[2]), Number(match[3]), delta);
  return isoDate(next.y, next.m, next.d);
}

/** Rolling window of `count` Karachi days ending today, oldest first. */
export function karachiRecentDayKeys(now: Date, count: number): string[] {
  const today = karachiDayKey(now);
  return Array.from({ length: count }, (_, index) => shiftDayKey(today, index - (count - 1)));
}

/** "Mon 17 Nov" for a YYYY-MM-DD key. */
export function formatDayKeyLabel(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  return `${WEEKDAY_SHORT[calendarWeekday(y, m, d)]} ${d} ${MONTH_SHORT[m - 1]}`;
}

export function isoWeekKey(year: number, month: number, day: number): string {
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const isoYear = date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}

export function calendarWeekday(y: number, m: number, d: number): number {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function parseTimeOfDay(value: string): { hour: number; minute: number } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

export function nextRunAt(schedule: BillingSchedule, from: Date): Date {
  const clock = parseTimeOfDay(schedule.timeOfDay);
  if (!clock) throw new Error("Enter a time as HH:mm.");
  if (!isValidTimeZone(schedule.timeZone)) throw new Error("Enter a valid timezone.");
  const start = zonedParts(from, schedule.timeZone);
  for (let offset = 0; offset < 400; offset++) {
    const day = addCalendarDays(start.y, start.m, start.d, offset);
    if (!dayMatches(schedule, day)) continue;
    const instant = zonedLocalToUtc(day.y, day.m, day.d, clock.hour, clock.minute, schedule.timeZone);
    if (instant.getTime() >= from.getTime()) return instant;
  }
  throw new Error("Could not find the next run time.");
}

function dayMatches(schedule: BillingSchedule, day: Ymd): boolean {
  if (schedule.frequency === "weekly") {
    return calendarWeekday(day.y, day.m, day.d) === schedule.weekday;
  }
  if (schedule.frequency === "monthly") return day.d === schedule.dayOfMonth;
  const quarterStart = [1, 4, 7, 10].includes(day.m);
  return quarterStart && day.d === schedule.dayOfMonth;
}

export function manualCycleKey(now: Date, timeZone = "Asia/Karachi"): string {
  const parts = zonedParts(now, timeZone);
  return `manual:${isoDate(parts.y, parts.m, parts.d)}`;
}

export function automationCycleKey(
  automationId: string,
  frequency: BillingFrequency,
  now: Date,
  timeZone: string,
): string {
  const parts = zonedParts(now, timeZone);
  if (frequency === "monthly") return `auto:${automationId}:${isoDate(parts.y, parts.m, 1).slice(0, 7)}`;
  if (frequency === "quarterly") {
    const quarter = Math.floor((parts.m - 1) / 3) + 1;
    return `auto:${automationId}:${parts.y}-Q${quarter}`;
  }
  return `auto:${automationId}:${isoWeekKey(parts.y, parts.m, parts.d)}`;
}

export type BillingPeriod = "all" | "weekly" | "monthly" | "quarterly" | "custom";

/** Inclusive calendar dates in the schedule timezone. */
export function periodBounds(
  period: BillingPeriod,
  customFrom: string,
  customTo: string,
  now: Date,
  timeZone: string,
): { from: string; to: string } | null {
  if (period === "all") return null;
  if (period === "custom") {
    if (!customFrom || !customTo) return null;
    return { from: customFrom, to: customTo };
  }
  const parts = zonedParts(now, timeZone);
  if (period === "monthly") {
    const last = new Date(Date.UTC(parts.y, parts.m, 0)).getUTCDate();
    return { from: isoDate(parts.y, parts.m, 1), to: isoDate(parts.y, parts.m, last) };
  }
  if (period === "quarterly") {
    const startMonth = Math.floor((parts.m - 1) / 3) * 3 + 1;
    const endMonth = startMonth + 2;
    const last = new Date(Date.UTC(parts.y, endMonth, 0)).getUTCDate();
    return { from: isoDate(parts.y, startMonth, 1), to: isoDate(parts.y, endMonth, last) };
  }
  const weekday = calendarWeekday(parts.y, parts.m, parts.d);
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  const start = addCalendarDays(parts.y, parts.m, parts.d, mondayOffset);
  const end = addCalendarDays(start.y, start.m, start.d, 6);
  return { from: isoDate(start.y, start.m, start.d), to: isoDate(end.y, end.m, end.d) };
}
