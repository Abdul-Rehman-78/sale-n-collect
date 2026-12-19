import type { TFunction } from "@/lib/i18n/types";

const MONTH_KEYS = [
  "calendar.month.jan",
  "calendar.month.feb",
  "calendar.month.mar",
  "calendar.month.apr",
  "calendar.month.may",
  "calendar.month.jun",
  "calendar.month.jul",
  "calendar.month.aug",
  "calendar.month.sep",
  "calendar.month.oct",
  "calendar.month.nov",
  "calendar.month.dec",
] as const;

const WEEKDAY_KEYS = [
  "calendar.weekday.sun",
  "calendar.weekday.mon",
  "calendar.weekday.tue",
  "calendar.weekday.wed",
  "calendar.weekday.thu",
  "calendar.weekday.fri",
  "calendar.weekday.sat",
] as const;

const EN_MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function localizeMonthShortLabel(label: string, t: TFunction): string {
  const index = EN_MONTH_SHORT.indexOf(label);
  if (index >= 0) return t(MONTH_KEYS[index]);
  return label;
}

export function localizeWeekdayShort(isoDate: string, t: TFunction): string {
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  const day = d.getDay();
  return t(WEEKDAY_KEYS[day]);
}

export function localizeChartPointLabel(
  period: "daily" | "weekly" | "monthly",
  rawLabel: string,
  t: TFunction,
  isoHint?: string
): string {
  if (period === "monthly") return localizeMonthShortLabel(rawLabel, t);
  if (period === "daily" && isoHint) return localizeWeekdayShort(isoHint, t);
  if (period === "weekly" && isoHint) {
    const d = new Date(`${isoHint}T12:00:00`);
    if (!Number.isNaN(d.getTime())) {
      const month = t(MONTH_KEYS[d.getMonth()]);
      const day = d.getUTCDate();
      return `${month} ${day}`;
    }
  }
  return rawLabel;
}
