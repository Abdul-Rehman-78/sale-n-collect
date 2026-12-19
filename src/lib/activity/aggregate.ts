import "server-only";

import type { AvatarChoice } from "@/lib/avatar-choice";
import { getAvatarChoicesForUsers, getAvatarStylesForUsers, type AvatarStyleId } from "@/lib/user-profile";
import { formatShortDayLabel, listDayKeysBetween } from "./format";

export type ActivityDailyChartPoint = {
  dayKey: string;
  label: string;
  activeSeconds: number;
  activeHours: number;
  activeUsers: number;
};

export type ActivityCompanySummaryRow = {
  tenantId: string;
  companyName: string;
  activeUsers: number;
  totalActiveSeconds: number;
  sessionCount: number;
  topUserName: string;
  topUserSeconds: number;
  lastSeenAt: string | null;
};

export type ActivityUserDayRow = {
  tenantId: string;
  companyName: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: string;
  dayKey: string;
  activeSeconds: number;
  sessionCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  avatarStyle: AvatarStyleId;
  avatar: AvatarChoice | null;
};

export type ActivityUserSummaryRow = {
  tenantId: string;
  companyName: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: string;
  totalActiveSeconds: number;
  activeDays: number;
  avgSecondsPerActiveDay: number;
  sessionCount: number;
  lastSeenAt: string;
  avatarStyle: AvatarStyleId;
  avatar: AvatarChoice | null;
};

export type ActivitySummaryResult = {
  fromDay: string;
  toDay: string;
  kpis: {
    totalActiveSeconds: number;
    activeCompaniesCount: number;
    activeUsersCount: number;
    avgActiveSecondsPerUser: number;
  };
  dailySeries: ActivityDailyChartPoint[];
  byCompany: ActivityCompanySummaryRow[];
  byUserDay: ActivityUserDayRow[];
  byUserSummary: ActivityUserSummaryRow[];
};

export type RawActivitySummaryRow = {
  tenant_id: string;
  company_name: string;
  user_id: string;
  user_name: string;
  user_email: string;
  user_role: string;
  day_key: string;
  active_seconds: number;
  session_count: number;
  first_seen_at: string;
  last_seen_at: string;
};

function isLaterIso(candidate: string, current: string): boolean {
  const a = Date.parse(candidate);
  const b = Date.parse(current);
  return Number.isFinite(a) && (!Number.isFinite(b) || a > b);
}

/**
 * Shared row-aggregation pipeline for `superadmin_activity_summary` RPC rows: used by both the
 * superadmin cross-company view and the per-company Settings -> Usage view so the two stay in sync.
 */
export async function buildActivitySummaryResult(
  rawRows: RawActivitySummaryRow[],
  fromDay: string,
  toDay: string,
): Promise<ActivitySummaryResult> {
  const byUserDay: ActivityUserDayRow[] = rawRows.map((r) => ({
    tenantId: r.tenant_id,
    companyName: r.company_name,
    userId: r.user_id,
    userName: r.user_name,
    userEmail: r.user_email,
    userRole: r.user_role,
    dayKey: String(r.day_key).slice(0, 10),
    activeSeconds: Math.max(0, Number(r.active_seconds ?? 0) || 0),
    sessionCount: Math.max(1, Number(r.session_count ?? 1) || 1),
    firstSeenAt: r.first_seen_at,
    lastSeenAt: r.last_seen_at,
    avatarStyle: "forest" as AvatarStyleId,
    avatar: null,
  }));

  const dayMap = new Map<string, { activeSeconds: number; users: Set<string> }>();
  for (const key of listDayKeysBetween(fromDay, toDay)) {
    dayMap.set(key, { activeSeconds: 0, users: new Set() });
  }

  const companyMap = new Map<
    string,
    {
      tenantId: string;
      companyName: string;
      totalActiveSeconds: number;
      sessionCount: number;
      userTotals: Map<string, { name: string; seconds: number }>;
      lastSeenAt: string;
    }
  >();

  const userSummaryMap = new Map<
    string,
    {
      tenantId: string;
      companyName: string;
      userId: string;
      userName: string;
      userEmail: string;
      userRole: string;
      totalActiveSeconds: number;
      days: Set<string>;
      sessionCount: number;
      lastSeenAt: string;
    }
  >();

  let totalActiveSeconds = 0;
  const uniqueUsers = new Set<string>();
  const uniqueCompanies = new Set<string>();

  for (const row of byUserDay) {
    totalActiveSeconds += row.activeSeconds;
    uniqueUsers.add(row.userId);
    uniqueCompanies.add(row.tenantId);

    const dayBucket = dayMap.get(row.dayKey) ?? { activeSeconds: 0, users: new Set() };
    dayBucket.activeSeconds += row.activeSeconds;
    dayBucket.users.add(row.userId);
    dayMap.set(row.dayKey, dayBucket);

    const comp = companyMap.get(row.tenantId) ?? {
      tenantId: row.tenantId,
      companyName: row.companyName,
      totalActiveSeconds: 0,
      sessionCount: 0,
      userTotals: new Map(),
      lastSeenAt: row.lastSeenAt,
    };
    comp.totalActiveSeconds += row.activeSeconds;
    comp.sessionCount += row.sessionCount;
    if (isLaterIso(row.lastSeenAt, comp.lastSeenAt)) comp.lastSeenAt = row.lastSeenAt;
    const prevUser = comp.userTotals.get(row.userId) ?? { name: row.userName, seconds: 0 };
    prevUser.seconds += row.activeSeconds;
    comp.userTotals.set(row.userId, prevUser);
    companyMap.set(row.tenantId, comp);

    const userKey = `${row.tenantId}:${row.userId}`;
    const uSum = userSummaryMap.get(userKey) ?? {
      tenantId: row.tenantId,
      companyName: row.companyName,
      userId: row.userId,
      userName: row.userName,
      userEmail: row.userEmail,
      userRole: row.userRole,
      totalActiveSeconds: 0,
      days: new Set(),
      sessionCount: 0,
      lastSeenAt: row.lastSeenAt,
    };
    uSum.totalActiveSeconds += row.activeSeconds;
    uSum.days.add(row.dayKey);
    uSum.sessionCount += row.sessionCount;
    if (isLaterIso(row.lastSeenAt, uSum.lastSeenAt)) uSum.lastSeenAt = row.lastSeenAt;
    userSummaryMap.set(userKey, uSum);
  }

  const dailySeries: ActivityDailyChartPoint[] = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dayKey, bucket]) => ({
      dayKey,
      label: formatShortDayLabel(dayKey),
      activeSeconds: bucket.activeSeconds,
      activeHours: Number((bucket.activeSeconds / 3600).toFixed(2)),
      activeUsers: bucket.users.size,
    }));

  const byCompany: ActivityCompanySummaryRow[] = [...companyMap.values()]
    .map((comp) => {
      let topUserName = "—";
      let topUserSeconds = 0;
      for (const u of comp.userTotals.values()) {
        if (u.seconds > topUserSeconds) {
          topUserSeconds = u.seconds;
          topUserName = u.name;
        }
      }
      return {
        tenantId: comp.tenantId,
        companyName: comp.companyName,
        activeUsers: comp.userTotals.size,
        totalActiveSeconds: comp.totalActiveSeconds,
        sessionCount: comp.sessionCount,
        topUserName,
        topUserSeconds,
        lastSeenAt: comp.lastSeenAt,
      };
    })
    .sort((a, b) => b.totalActiveSeconds - a.totalActiveSeconds);

  const byUserSummary: ActivityUserSummaryRow[] = [...userSummaryMap.values()]
    .map((u) => {
      const activeDays = Math.max(1, u.days.size);
      return {
        tenantId: u.tenantId,
        companyName: u.companyName,
        userId: u.userId,
        userName: u.userName,
        userEmail: u.userEmail,
        userRole: u.userRole,
        totalActiveSeconds: u.totalActiveSeconds,
        activeDays,
        avgSecondsPerActiveDay: Math.round(u.totalActiveSeconds / activeDays),
        sessionCount: u.sessionCount,
        lastSeenAt: u.lastSeenAt,
        avatarStyle: "forest" as AvatarStyleId,
        avatar: null,
      };
    })
    .sort((a, b) => b.totalActiveSeconds - a.totalActiveSeconds);

  // Show each person's real avatar (generated face, upload or initials) rather than a placeholder.
  const avatarIds = [...new Set(byUserDay.map((r) => r.userId))];
  const [avatarStyles, avatarChoices] = await Promise.all([
    getAvatarStylesForUsers(avatarIds),
    getAvatarChoicesForUsers(avatarIds),
  ]);
  for (const row of [...byUserDay, ...byUserSummary]) {
    row.avatarStyle = avatarStyles.get(row.userId) ?? row.avatarStyle;
    row.avatar = avatarChoices.get(row.userId) ?? null;
  }

  const activeUsersCount = uniqueUsers.size;
  return {
    fromDay,
    toDay,
    kpis: {
      totalActiveSeconds,
      activeCompaniesCount: uniqueCompanies.size,
      activeUsersCount,
      avgActiveSecondsPerUser: activeUsersCount > 0 ? Math.round(totalActiveSeconds / activeUsersCount) : 0,
    },
    dailySeries,
    byCompany,
    byUserDay,
    byUserSummary,
  };
}
