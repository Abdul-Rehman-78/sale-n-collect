import { isoDate, zonedParts } from "@/lib/collections/whatsapp-billing/schedule";

const TIME_ZONE = "Asia/Karachi";

/** Signed whole days from the due date. Positive is overdue, negative is days until send. */
export function billingDueOffsetDays(dueDate: string | null | undefined, now: Date, timeZone = TIME_ZONE): number {
  if (!dueDate?.trim()) return 0;
  const due = dueDate.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(due);
  if (!match) return 0;
  const today = zonedParts(now, timeZone);
  const todayUtc = Date.UTC(today.y, today.m - 1, today.d);
  const dueUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Math.floor((todayUtc - dueUtc) / 86_400_000);
}

/** Whole-day overdue age for WhatsApp Billing queue only (Karachi calendar, not host local). */
export function billingAgeDays(dueDate: string | null | undefined, now: Date, timeZone = TIME_ZONE): number {
  return Math.max(0, billingDueOffsetDays(dueDate, now, timeZone));
}

export function billingTodayIso(now: Date, timeZone = TIME_ZONE): string {
  const parts = zonedParts(now, timeZone);
  return isoDate(parts.y, parts.m, parts.d);
}
