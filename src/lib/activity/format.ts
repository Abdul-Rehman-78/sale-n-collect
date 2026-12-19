import { pktDayKey } from "./client-tracker";

export type ActivityDatePreset = "today" | "yesterday" | "7d" | "30d" | "90d" | "custom";

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDayKey(value: string | null | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!DAY_KEY_PATTERN.test(trimmed)) return false;
  const [year, month, day] = trimmed.split("-").map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.toISOString().slice(0, 10) === trimmed;
}

export function shiftDayKey(dayKey: string, deltaDays: number): string {
  const baseMs = Date.parse(`${dayKey}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return dayKey;
  const shifted = new Date(baseMs + deltaDays * 86_400_000);
  return shifted.toISOString().slice(0, 10);
}

export function resolveActivityRange(
  preset: ActivityDatePreset,
  customFrom?: string | null,
  customTo?: string | null,
  now = new Date(),
): { fromDay: string; toDay: string } {
  const today = pktDayKey(now);
  switch (preset) {
    case "today":
      return { fromDay: today, toDay: today };
    case "yesterday": {
      const y = shiftDayKey(today, -1);
      return { fromDay: y, toDay: y };
    }
    case "90d":
      return { fromDay: shiftDayKey(today, -89), toDay: today };
    case "30d":
      return { fromDay: shiftDayKey(today, -29), toDay: today };
    case "custom": {
      const from = isValidDayKey(customFrom) ? customFrom.trim() : shiftDayKey(today, -6);
      const to = isValidDayKey(customTo) ? customTo.trim() : from;
      if (from <= to) return clampRange({ fromDay: from, toDay: to });
      return clampRange({ fromDay: to, toDay: from });
    }
    case "7d":
    default:
      return { fromDay: shiftDayKey(today, -6), toDay: today };
  }
}

function clampRange(range: { fromDay: string; toDay: string }): { fromDay: string; toDay: string } {
  const start = Date.parse(`${range.fromDay}T00:00:00Z`);
  const end = Date.parse(`${range.toDay}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return range;
  const maxSpanMs = 89 * 86_400_000;
  if (end - start > maxSpanMs) {
    return { fromDay: shiftDayKey(range.toDay, -89), toDay: range.toDay };
  }
  return range;
}

export function listDayKeysBetween(fromDay: string, toDay: string): string[] {
  const start = Date.parse(`${fromDay}T00:00:00Z`);
  const end = Date.parse(`${toDay}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return [];
  const days: string[] = [];
  for (let ms = start; ms <= end && days.length < 95; ms += 86_400_000) {
    days.push(new Date(ms).toISOString().slice(0, 10));
  }
  return days;
}

export function formatActiveDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  if (safe === 0) return "0m";
  if (safe < 60) return "< 1m";
  const totalMinutes = Math.floor(safe / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

export function formatShortDayLabel(dayKey: string): string {
  const ms = Date.parse(`${dayKey}T00:00:00Z`);
  if (!Number.isFinite(ms)) return dayKey;
  return new Date(ms).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
}

export function formatPktTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleTimeString("en-PK", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Karachi",
  });
}
