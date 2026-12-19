import { parseOverviewPeriod, type OverviewPeriodState } from "@/lib/collections/overview-period";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";
import { addDaysIso } from "@/lib/format";

export type ResolvedDashboardWindow = {
  period: DashboardPeriod;
  today: string;
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  /** Collections period aligned so stage trend charts always have meaningful multi-day/month bars. */
  collectionsPeriod: OverviewPeriodState;
  /** Date bounds used for WhatsApp & Bank Rec telemetry. */
  commsFrom: string;
  commsTo: string;
};

export function karachiTodayIso(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
}

export function parseDashboardPeriod(raw: string | null | undefined): DashboardPeriod {
  if (raw === "daily" || raw === "weekly" || raw === "monthly") return raw;
  return "monthly";
}

function startOfWeekUtc(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  const day = d.getUTCDay(); // 0 = Sun, 1 = Mon
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

function previousMonthBoundsUtc(today: string) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)); // 1..12
  const monthStart = `${today.slice(0, 7)}-01`;
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevMonthStart = `${prevYear}-${String(prevMonth).padStart(2, "0")}-01`;
  const prevMonthEnd = addDaysIso(monthStart, -1);
  return { monthStart, prevMonthStart, prevMonthEnd };
}

export function resolveDashboardWindow(
  period: DashboardPeriod,
  now: Date = new Date()
): ResolvedDashboardWindow {
  const today = karachiTodayIso(now);

  if (period === "daily") {
    const yesterday = addDaysIso(today, -1);
    const sevenDaysAgo = addDaysIso(today, -6);
    return {
      period,
      today,
      from: today,
      to: today,
      prevFrom: yesterday,
      prevTo: yesterday,
      collectionsPeriod: parseOverviewPeriod({ period: "custom", from: sevenDaysAgo, to: today }),
      commsFrom: sevenDaysAgo,
      commsTo: today,
    };
  }

  if (period === "weekly") {
    const weekStart = startOfWeekUtc(today);
    const weekEnd = addDaysIso(weekStart, 6);
    const prevWeekStart = addDaysIso(weekStart, -7);
    const prevWeekEnd = addDaysIso(weekStart, -1);
    return {
      period,
      today,
      from: weekStart,
      to: weekEnd,
      prevFrom: prevWeekStart,
      prevTo: prevWeekEnd,
      collectionsPeriod: parseOverviewPeriod({ period: "weekly" }),
      commsFrom: weekStart,
      commsTo: today,
    };
  }

  const { monthStart, prevMonthStart, prevMonthEnd } = previousMonthBoundsUtc(today);
  const thirtyDaysAgo = addDaysIso(today, -29);
  return {
    period,
    today,
    from: monthStart,
    to: today,
    prevFrom: prevMonthStart,
    prevTo: prevMonthEnd,
    collectionsPeriod: parseOverviewPeriod({ period: "custom", from: thirtyDaysAgo, to: today }),
    commsFrom: thirtyDaysAgo,
    commsTo: today,
  };
}
