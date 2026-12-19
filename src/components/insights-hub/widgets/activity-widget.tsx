"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { HighlightedText } from "@/components/ui/command-palette/highlighted-text";
import { chartMobileTouchClass } from "@/components/ui/chart";
import { formatActiveDuration } from "@/lib/activity/format";
import type { ActivityInsightData, InsightsWidgetSize } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

export function ActivityWidget({
  data,
  size,
  searchQuery,
  onInspect,
}: {
  data: ActivityInsightData;
  size: InsightsWidgetSize;
  searchQuery: string;
  onInspect: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const curSec = data.kpis.totalActiveSeconds;
  const prevSec = data.prevKpis.totalActiveSeconds;
  const deltaPct = prevSec > 0 ? Math.round(((curSec - prevSec) / prevSec) * 100) : null;
  const seatPct =
    data.seats && data.seats.effectiveLimit && data.seats.effectiveLimit > 0
      ? Math.min(100, Math.round((data.seats.usedSeats / data.seats.effectiveLimit) * 100))
      : null;

  const activeDays = data.dailySeries.filter((pt) => pt.activeSeconds > 0);
  const users = data.topUsers.slice(0, size === "compact" ? 3 : 5);
  const maxUserSec = Math.max(1, users[0]?.totalActiveSeconds ?? 1);
  const showChart = size !== "compact" && activeDays.length > 1;
  const splitRow = size === "wide" && showChart;

  return (
    <div className="flex flex-col gap-3">
      {/* KPI row + Plan seats */}
      <div className="grid grid-cols-1 gap-2.5 @md:grid-cols-3">
        <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
          <span className="text-xs text-muted-foreground">Team active time</span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
              {formatActiveDuration(curSec)}
            </span>
            {deltaPct !== null ? (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums",
                  deltaPct >= 0
                    ? "bg-[var(--color-success-tint)] text-[#244A1B] dark:text-emerald-300"
                    : "bg-card text-muted-foreground"
                )}
              >
                {deltaPct >= 0 ? "+" : ""}
                {deltaPct}%
              </span>
            ) : null}
          </div>
        </div>

        <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
          <span className="text-xs text-muted-foreground">Active teammates</span>
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
            {data.kpis.activeUsersCount}
          </p>
          {data.kpis.activeUsersCount > 1 ? (
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              Avg {formatActiveDuration(data.kpis.avgActiveSecondsPerUser)} / user
            </p>
          ) : null}
        </div>

        {data.seats ? (
          <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
            <span className="text-xs text-muted-foreground">Plan seats</span>
            <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
              {data.seats.usedSeats}
              {data.seats.effectiveLimit !== null ? (
                <span className="text-sm font-medium text-muted-foreground"> / {data.seats.effectiveLimit}</span>
              ) : null}
            </p>
            {seatPct !== null ? (
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-card">
                <div
                  className={cn("h-full rounded-full", seatPct >= 90 ? "bg-[#D9631A]" : "bg-[var(--color-forest)]")}
                  style={{ width: `${Math.max(5, seatPct)}%` }}
                />
              </div>
            ) : null}
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {data.seats.activeMembers} active
              {data.seats.pendingInvites > 0 ? ` · ${data.seats.pendingInvites} invited` : ""}
            </p>
          </div>
        ) : null}
      </div>

      {/* Chart + Teammates split */}
      {showChart || users.length > 0 ? (
        <div className={cn("grid items-start gap-3", splitRow ? "grid-cols-1 @2xl:grid-cols-12" : "grid-cols-1")}>
          {showChart ? (
            <div className={cn("rounded-2xl border border-[var(--color-border-subtle)] p-3.5", splitRow ? "@2xl:col-span-6" : "")}>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">Daily active hours (PKT)</span>
                <span className="text-[11px] text-muted-foreground">{activeDays.length} active days</span>
              </div>
              {mounted ? (
                <div className={cn("h-32 w-full min-w-0", chartMobileTouchClass)}>
                  <ResponsiveContainer width="100%" height={128} minWidth={0}>
                    <BarChart data={data.dailySeries} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--color-muted-on-field)" }} tickLine={false} axisLine={false} />
                      <YAxis hide />
                      <Tooltip
                        cursor={{ fill: "var(--color-field)" }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const pt = payload[0].payload as { label: string; activeSeconds: number; activeUsers: number };
                          return (
                            <div className="rounded-xl border border-[var(--color-border-subtle)] bg-popover px-3 py-1.5 text-xs shadow-md">
                              <p className="font-semibold">{pt.label}</p>
                              <p className="tabular-nums text-muted-foreground">
                                {formatActiveDuration(pt.activeSeconds)} · {pt.activeUsers} active
                              </p>
                            </div>
                          );
                        }}
                      />
                      <Bar dataKey="activeSeconds" fill="#17201B" radius={[4, 4, 0, 0]} maxBarSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : null}
            </div>
          ) : null}

          {users.length > 0 ? (
            <div className={cn("rounded-2xl bg-[var(--color-field)] p-3.5", splitRow ? "@2xl:col-span-6" : "")}>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">Most active teammates</span>
                <button type="button" onClick={onInspect} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
                  Team roster →
                </button>
              </div>
              <ul className="flex flex-col gap-2">
                {users.map((u) => {
                  const share = Math.max(8, Math.round((u.totalActiveSeconds / maxUserSec) * 100));
                  return (
                    <li key={u.userId} className="flex items-center gap-2.5 text-xs">
                      <DicebearAvatar
                        userId={u.userId}
                        avatarStyle={u.avatarStyle}
                        size={28}
                        fallbackInitial={u.userName || u.userEmail}
                        choice={u.avatar ?? null}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-foreground">
                            <HighlightedText text={u.userName || u.userEmail} query={searchQuery} />
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums text-foreground">
                            {formatActiveDuration(u.totalActiveSeconds)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-card">
                            <div className="h-full rounded-full bg-[var(--color-ink-solid)]" style={{ width: `${share}%` }} />
                          </div>
                          <span className="shrink-0 text-[10.5px] text-muted-foreground">
                            {u.userRole} · {u.activeDays}d
                          </span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
