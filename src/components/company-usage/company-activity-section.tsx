"use client";

import { Kpi } from "@/components/ui/kpi";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Calendar, Clock, Download, Info, Search, Timer, Users, X } from "lucide-react";
import { exportCompanyDailyActivityCsv, getCompanyDailyActivity } from "@/actions/company-usage";
import type { ActivityUserDayRow, SuperadminDailyActivityResult } from "@/actions/superadmin-analytics";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { pktDayKey } from "@/lib/activity/client-tracker";
import {
  formatActiveDuration,
  formatPktTime,
  listDayKeysBetween,
  resolveActivityRange,
  shiftDayKey,
  type ActivityDatePreset,
} from "@/lib/activity/format";
import type { AvatarChoice } from "@/lib/avatar-choice";
import type { AvatarStyleId } from "@/lib/avatar-styles";
import { cn } from "@/lib/utils";

const PRESETS: Array<{ id: Exclude<ActivityDatePreset, "custom">; label: string; short: string }> = [
  { id: "today", label: "Today", short: "Today" },
  { id: "yesterday", label: "Yesterday", short: "Yesterday" },
  { id: "7d", label: "Last 7 days", short: "7 days" },
  { id: "30d", label: "Last 30 days", short: "30 days" },
];

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ROW_LIMIT = 8;

type PersonView = "summary" | "daily";
type Result = SuperadminDailyActivityResult;

function utc(dayKey: string): Date {
  return new Date(`${dayKey}T00:00:00Z`);
}
function dowLabel(dayKey: string): string {
  const d = utc(dayKey);
  return `${DOW[d.getUTCDay()]} ${d.getUTCDate()}`;
}
function shortLabel(dayKey: string): string {
  const d = utc(dayKey);
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
}
function fullLabel(dayKey: string): string {
  const d = utc(dayKey);
  return `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
}
function rangeLabel(from: string, to: string): string {
  return from === to ? fullLabel(from) : `${shortLabel(from)} – ${shortLabel(to)}`;
}
function dayCount(from: string, to: string): number {
  return listDayKeysBetween(from, to).length;
}
function pctDelta(cur: number, prev: number): string {
  if (!prev) return cur ? "New" : "0%";
  const p = ((cur - prev) / prev) * 100;
  return `${p >= 0 ? "+" : ""}${p.toFixed(1)}%`;
}
function intDelta(cur: number, prev: number): string {
  const d = cur - prev;
  return `${d >= 0 ? "+" : ""}${d}`;
}
function formatLastSeen(iso: string | null | undefined): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "—";
  const today = pktDayKey(new Date());
  const day = pktDayKey(dt);
  const time = formatPktTime(iso);
  if (day === today) return `Today ${time}`;
  if (day === shiftDayKey(today, -1)) return `Yesterday ${time}`;
  return `${shortLabel(day)} ${time}`;
}
function clockSpan(a: string, b: string): string {
  return `${formatPktTime(a)} → ${formatPktTime(b)}`;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

type PersonRow = {
  key: string;
  userName: string;
  userEmail: string;
  userRole: string;
  avatarStyle: AvatarStyleId;
  avatar: AvatarChoice | null;
  totalSeconds: number;
  days: number;
  avgSeconds: number;
  sessions: number;
  lastSeenAt: string;
};

function RoleBadge({ role }: { role: string }) {
  const admin = role === "admin";
  return (
    <span
      className={cn(
        "rounded-full px-2 py-px text-xs font-semibold",
        admin
          ? "bg-[var(--color-violet-soft)]/50 text-[#5B38C8] dark:text-[#b7a4f4]"
          : "bg-[var(--color-field)] text-[#4A4944] dark:text-white/70",
      )}
    >
      {role}
    </span>
  );
}

function Avatar({
  name,
  userId,
  avatarStyle,
  choice,
  size = 36,
}: {
  name: string;
  userId: string;
  avatarStyle: AvatarStyleId;
  choice: AvatarChoice | null;
  size?: number;
}) {
  return (
    <DicebearAvatar
      userId={userId}
      avatarStyle={avatarStyle}
      choice={choice}
      size={size}
      fallbackInitial={name}
      className="bg-[var(--color-field)]"
    />
  );
}

function TimeBar({ value, max }: { value: number; max: number }) {
  return (
    <span className="block h-1.5 rounded-full bg-[#ECEAE5] dark:bg-white/10">
      <span
        className="block h-full rounded-full bg-[var(--color-violet-deep)]"
        style={{ width: `${Math.max(2, (value / Math.max(1, max)) * 100)}%` }}
      />
    </span>
  );
}

export function CompanyActivitySection({
  initialData,
  initialPrevKpis,
}: {
  initialData: Result;
  initialPrevKpis: Result["kpis"];
}) {
  const [data, setData] = useState<Result>(initialData);
  const [ctx, setCtx] = useState<Result | null>(null);
  const [prev, setPrev] = useState<Result["kpis"]>(initialPrevKpis);
  const [preset, setPreset] = useState<Exclude<ActivityDatePreset, "custom">>("7d");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<PersonView>("summary");
  const [showAll, setShowAll] = useState(false);
  const [loading, startLoad] = useTransition();
  const [exporting, startExport] = useTransition();

  function loadRange(from: string, to: string) {
    startLoad(async () => {
      try {
        const len = dayCount(from, to);
        const prevFrom = shiftDayKey(from, -len);
        const prevTo = shiftDayKey(from, -1);
        const [next, prevRes, ctxRes] = await Promise.all([
          getCompanyDailyActivity({ fromDay: from, toDay: to }),
          getCompanyDailyActivity({ fromDay: prevFrom, toDay: prevTo }),
          len < 7
            ? getCompanyDailyActivity({ fromDay: shiftDayKey(to, -6), toDay: to })
            : Promise.resolve(null),
        ]);
        setData(next);
        setPrev(prevRes.kpis);
        setCtx(ctxRes);
        setSelectedDay(null);
        setShowAll(false);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not load active time analytics.");
      }
    });
  }

  function choosePreset(next: Exclude<ActivityDatePreset, "custom">) {
    setPreset(next);
    const range = resolveActivityRange(next);
    loadRange(range.fromDay, range.toDay);
  }

  function handleExportCsv() {
    startExport(async () => {
      try {
        const res = await exportCompanyDailyActivityCsv({
          fromDay: data.fromDay,
          toDay: data.toDay,
        });
        downloadTextFile(res.filename, res.csv);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not export CSV.");
      }
    });
  }

  const len = dayCount(data.fromDay, data.toDay);
  const source = ctx ?? data;
  const inRange = (k: string) => k >= data.fromDay && k <= data.toDay;
  const prevLabel = len === 1 ? "the day before" : `the previous ${len} days`;

  const chartPoints = source.dailySeries;
  const maxHours = Math.max(1, ...chartPoints.map((d) => d.activeHours));
  const niceMax = Math.max(2, Math.ceil(maxHours / 2) * 2);
  const longWindow = chartPoints.length > 10;
  const allEmpty = chartPoints.every((d) => d.activeSeconds === 0);

  const dayRows = useMemo(
    () => (selectedDay ? data.byUserDay.filter((r) => r.dayKey === selectedDay) : data.byUserDay),
    [data.byUserDay, selectedDay],
  );

  const q = query.trim().toLowerCase();

  const personRows: PersonRow[] = useMemo(() => {
    const matchesQuery = (r: { userName: string; userEmail: string }) =>
      !q || r.userName.toLowerCase().includes(q) || r.userEmail.toLowerCase().includes(q);

    if (selectedDay) {
      return dayRows
        .filter(matchesQuery)
        .map((r) => ({
          key: r.userId,
          userName: r.userName,
          userEmail: r.userEmail,
          userRole: r.userRole,
          avatarStyle: r.avatarStyle,
          avatar: r.avatar,
          totalSeconds: r.activeSeconds,
          days: 1,
          avgSeconds: r.activeSeconds,
          sessions: r.sessionCount,
          lastSeenAt: r.lastSeenAt,
        }))
        .sort((a, b) => b.totalSeconds - a.totalSeconds);
    }
    return data.byUserSummary
      .filter(matchesQuery)
      .map((r) => ({
        key: r.userId,
        userName: r.userName,
        userEmail: r.userEmail,
        userRole: r.userRole,
        avatarStyle: r.avatarStyle,
        avatar: r.avatar,
        totalSeconds: r.totalActiveSeconds,
        days: r.activeDays,
        avgSeconds: r.avgSecondsPerActiveDay,
        sessions: r.sessionCount,
        lastSeenAt: r.lastSeenAt,
      }))
      .sort((a, b) => b.totalSeconds - a.totalSeconds);
  }, [selectedDay, dayRows, data.byUserSummary, q]);

  const dailyRows: ActivityUserDayRow[] = useMemo(() => {
    const matchesQuery = (r: { userName: string; userEmail: string }) =>
      !q || r.userName.toLowerCase().includes(q) || r.userEmail.toLowerCase().includes(q);
    return [...dayRows]
      .filter(matchesQuery)
      .sort((a, b) => b.dayKey.localeCompare(a.dayKey) || b.activeSeconds - a.activeSeconds);
  }, [dayRows, q]);

  const isPerson = view === "summary";
  const listLen = isPerson ? personRows.length : dailyRows.length;
  const shownPerson = showAll ? personRows : personRows.slice(0, ROW_LIMIT);
  const shownDaily = showAll ? dailyRows : dailyRows.slice(0, ROW_LIMIT);
  const maxPerson = Math.max(1, ...personRows.map((p) => p.totalSeconds));
  const maxDaily = Math.max(1, ...dailyRows.map((p) => p.activeSeconds));

  const dirUp = (cur: number, p: number) => cur >= p;
  const kpis = [
    {
      tone: "hero" as const,
      label: "Total active time",
      value: formatActiveDuration(data.kpis.totalActiveSeconds),
      delta: pctDelta(data.kpis.totalActiveSeconds, prev.totalActiveSeconds),
      up: dirUp(data.kpis.totalActiveSeconds, prev.totalActiveSeconds),
      caption: `vs ${prevLabel}`,
      Icon: Clock,
    },
    {
      tone: "info" as const,
      label: "Active users",
      value: String(data.kpis.activeUsersCount),
      delta: intDelta(data.kpis.activeUsersCount, prev.activeUsersCount),
      up: dirUp(data.kpis.activeUsersCount, prev.activeUsersCount),
      caption: "Unique team members",
      Icon: Users,
    },
    {
      tone: "neutral" as const,
      label: "Avg per active user",
      value: formatActiveDuration(data.kpis.avgActiveSecondsPerUser),
      delta: pctDelta(data.kpis.avgActiveSecondsPerUser, prev.avgActiveSecondsPerUser),
      up: dirUp(data.kpis.avgActiveSecondsPerUser, prev.avgActiveSecondsPerUser),
      caption: "Across the range",
      Icon: Timer,
    },
  ];

  const presetBar = (
    <div
      role="group"
      aria-label="Date range"
      className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] max-md:-mx-4 max-md:px-4 md:gap-1 md:rounded-full md:bg-[var(--color-field)] md:p-1 [&::-webkit-scrollbar]:hidden"
    >
      {PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          disabled={loading}
          aria-pressed={preset === p.id}
          onClick={() => choosePreset(p.id)}
          className={cn(
            "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-4 text-[13.5px] font-semibold transition-colors md:h-9 md:rounded-full",
            preset === p.id
              ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
              : "bg-card text-foreground md:bg-transparent",
          )}
        >
          <span className="md:hidden">{p.short}</span>
          <span className="hidden md:inline">{p.label}</span>
        </button>
      ))}
    </div>
  );

  const exportButton = (
    <button
      type="button"
      disabled={exporting || loading}
      onClick={handleExportCsv}
      aria-label="Export CSV"
      className="inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-[14px] border border-[var(--color-control-border)] bg-card text-sm font-medium text-foreground transition-colors hover:bg-[var(--color-field)] disabled:opacity-60 md:h-10 md:w-auto md:rounded-full md:px-4"
    >
      <Download className="size-4" aria-hidden />
      <span className="hidden md:inline">{exporting ? "Exporting…" : "Export CSV"}</span>
    </button>
  );

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {/* Filters */}
      <section
        aria-label="Daily active time filters"
        className="flex flex-col gap-3.5 md:flex-row md:flex-wrap md:items-center md:justify-between md:rounded-[var(--radius-card)] md:bg-card md:px-6 md:py-[18px]"
      >
        <div className="max-md:hidden">
          <h2 className="text-lg font-semibold text-foreground">Daily active time</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {rangeLabel(data.fromDay, data.toDay)} · PKT · compared with {prevLabel}
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 md:hidden">
          <h2 className="text-lg font-semibold text-foreground">Daily active time</h2>
          {exportButton}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 md:justify-end">
          <div className="min-w-0 max-md:w-full">{presetBar}</div>
          <div className="hidden md:flex md:items-center md:gap-2.5">{exportButton}</div>
        </div>

        <p className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground md:hidden">
          <Calendar className="size-3.5" aria-hidden />
          <strong className="font-semibold text-foreground">{rangeLabel(data.fromDay, data.toDay)}</strong> · PKT · vs {prevLabel}
        </p>
      </section>

      {/* KPIs: total full width on mobile, remaining two equal 50/50 */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {kpis.map((k, i) => (
          <Kpi
            key={k.label}
            tone={k.tone}
            label={k.label}
            value={k.value}
            icon={k.Icon}
            delta={{ text: k.delta, dir: k.up ? "up" : "down" }}
            caption={k.caption}
            className={i === 0 ? "col-span-2 md:col-span-1" : undefined}
          />
        ))}
      </div>

      {/* Daily Trend Bar Chart */}
      <section
        aria-label="Daily active hours"
        className="flex min-w-0 flex-col gap-[18px] rounded-[22px] bg-card px-4 pt-[18px] pb-3.5 md:rounded-[var(--radius-card)] md:px-6 md:pt-[22px] md:pb-[18px]"
      >
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div>
            <h3 className="text-base font-semibold text-foreground md:text-[17px]">Daily active hours</h3>
            <p className="mt-1 text-[12.5px] text-muted-foreground md:text-[13px]">
              {ctx
                ? `Showing the 7 days ending ${fullLabel(data.toDay)}. Select a day to inspect it.`
                : "Select a day to see who was active."}
            </p>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-muted-foreground max-md:hidden">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px] bg-[#6B47DC]" />
              In range
            </span>
            {ctx ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px] bg-[#DCD2FB]" />
                Earlier context
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex gap-2 md:gap-3">
          <div
            className={cn(
              "flex w-7 shrink-0 flex-col items-end justify-between text-[11.5px] text-muted-foreground tabular-nums md:w-[34px] md:text-xs",
              allEmpty ? "h-72 md:h-80" : "h-40 md:h-56",
            )}
          >
            <span>{niceMax}h</span>
            <span>{niceMax / 2}h</span>
            <span>0h</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className={cn("relative", allEmpty ? "h-72 md:h-80" : "h-40 md:h-56")}>
              <span className="absolute inset-x-0 top-0 h-px bg-[var(--color-border-subtle)]" />
              <span className="absolute inset-x-0 top-1/2 h-px bg-[var(--color-border-subtle)]" />
              <span className="absolute inset-x-0 bottom-0 h-px bg-[var(--color-control-border)]" />
              {allEmpty ? (
                <div
                  role="status"
                  className="absolute inset-x-0 top-1/2 z-10 mx-auto flex w-[min(100%-1.5rem,30rem)] -translate-y-1/2 flex-col items-center gap-3 rounded-[20px] bg-card px-5 py-5 text-center shadow-[0_0_0_1px_var(--color-border-subtle),0_8px_24px_-12px_rgba(19,19,19,0.18)] md:px-7 md:py-6"
                >
                  <span className="inline-flex size-11 items-center justify-center rounded-full bg-[var(--color-violet-soft)]/60">
                    <Clock className="size-5 text-[#5B38C8]" aria-hidden />
                  </span>
                  <div>
                    <p className="text-base font-semibold text-foreground">
                      No active time in {len === 1 ? "this day" : `these ${len} days`}
                    </p>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">
                      Time is recorded automatically while your team uses the ERP, and shows up here within a minute.
                    </p>
                  </div>
                  {preset !== "30d" ? (
                    <div className="flex w-full justify-center">
                      <button
                        type="button"
                        onClick={() => choosePreset("30d")}
                        className="h-11 flex-1 rounded-full bg-[var(--color-ink-solid)] px-[18px] text-sm font-semibold whitespace-nowrap text-[var(--color-on-ink)] md:h-10 md:flex-none"
                      >
                        Try last 30 days
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div
                className={cn(
                  "absolute inset-0 flex items-stretch gap-[3px] md:gap-1",
                  allEmpty && "pointer-events-none opacity-40",
                )}
                aria-hidden={allEmpty || undefined}
              >
                {chartPoints.map((d) => {
                  const sel = selectedDay === d.dayKey;
                  const inR = inRange(d.dayKey);
                  return (
                    <button
                      key={d.dayKey}
                      type="button"
                      aria-pressed={sel}
                      aria-label={`${fullLabel(d.dayKey)}: ${formatActiveDuration(d.activeSeconds)}, ${d.activeUsers} users`}
                      onClick={() => setSelectedDay(sel ? null : d.dayKey)}
                      className={cn(
                        "group relative flex min-w-0 flex-1 flex-col items-center justify-end rounded-[10px]",
                        sel && "bg-[var(--color-violet-soft)]/40",
                      )}
                    >
                      {sel ? (
                        <span className="mb-1 rounded-md bg-[var(--color-ink-solid)] px-1.5 py-px text-[11px] font-semibold whitespace-nowrap text-[var(--color-on-ink)] tabular-nums md:text-xs">
                          {formatActiveDuration(d.activeSeconds)}
                        </span>
                      ) : null}
                      <span
                        className="block w-[66%] max-w-14 rounded-t-md rounded-b-sm transition-[filter] group-hover:brightness-90 md:w-[72%]"
                        style={{
                          height: `${(d.activeHours / niceMax) * 100}%`,
                          minHeight: 2,
                          background: sel ? "var(--color-ink)" : inR ? "#6B47DC" : "#DCD2FB",
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex gap-[3px] md:gap-1">
              {chartPoints.map((d, i) => {
                const show = !longWindow || (chartPoints.length - 1 - i) % 5 === 0;
                return (
                  <span
                    key={d.dayKey}
                    className={cn(
                      "min-w-0 flex-1 text-center text-[11px] whitespace-nowrap md:text-xs",
                      selectedDay === d.dayKey ? "font-bold text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {show ? (longWindow ? shortLabel(d.dayKey) : dowLabel(d.dayKey).replace(" ", "\u00a0")) : ""}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        <details className="border-t border-[var(--color-border-subtle)] pt-3">
          <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-2 text-[13px] font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">
            <Info className="size-[15px]" aria-hidden />
            How active time is measured
          </summary>
          <ul className="mt-2.5 flex list-disc flex-col gap-1 pl-[18px] text-[13px] leading-relaxed text-muted-foreground">
            <li>Time counts only while the ERP tab is visible and the person is interacting.</li>
            <li>Idle gaps longer than 3 minutes are left out.</li>
            <li>Several open tabs are merged, so the same minute is never counted twice.</li>
            <li>Days follow the Pakistan Standard Time calendar.</li>
          </ul>
        </details>
      </section>

      {allEmpty ? (
        <section aria-label="How active time is measured" className="flex flex-wrap gap-4">
          {[
            { title: "Visible tab only", body: "Background tabs add nothing.", bg: "#D9EDBF" },
            { title: "Idle gaps skipped", body: "Pauses over 3 minutes are left out.", bg: "#DCD2FB" },
            { title: "Tabs merged", body: "Several open tabs count once.", bg: "#B9D4F2" },
          ].map((c) => (
            <div
              key={c.title}
              className="flex min-w-0 flex-[1_1_240px] gap-3.5 rounded-[var(--radius-card)] bg-card px-5 py-[18px]"
            >
              <span
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-[14px] text-[#131313]"
                style={{ background: c.bg }}
              >
                <Info className="size-[18px]" aria-hidden />
              </span>
              <div>
                <p className="text-[14.5px] font-semibold text-foreground">{c.title}</p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{c.body}</p>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {/* Per-user activity */}
      <section
        aria-label="Per-user activity"
        className="flex flex-col gap-3.5 rounded-[22px] bg-card px-4 pt-[18px] pb-4 md:rounded-[var(--radius-card)] md:px-6 md:pt-[22px] md:pb-[18px]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-foreground md:text-[17px]">Per-user activity</h3>
            <p className="mt-1 text-[12.5px] text-muted-foreground max-md:hidden md:text-[13px]">
              {selectedDay ? fullLabel(selectedDay) : rangeLabel(data.fromDay, data.toDay)} · {listLen}{" "}
              {isPerson ? (listLen === 1 ? "person" : "people") : listLen === 1 ? "entry" : "entries"}
            </p>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2.5 md:w-auto">
            <label className="relative block min-w-0 flex-1 md:flex-initial">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowAll(false);
                }}
                placeholder="Search name or email"
                aria-label="Search people"
                className="box-border h-11 w-full rounded-full bg-[var(--color-field)] pr-3.5 pl-10 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-[#5B38C8] md:h-10 md:w-[300px]"
              />
            </label>

            <div
              role="group"
              aria-label="View"
              className="flex items-center gap-[3px] rounded-xl bg-[var(--color-field)] p-[3px] md:box-border md:h-10 md:gap-1 md:rounded-full md:p-1"
            >
              {(
                [
                  { id: "summary", label: "User totals", short: "Totals" },
                  { id: "daily", label: "Daily log", short: "Daily" },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={view === v.id}
                  onClick={() => {
                    setView(v.id);
                    setShowAll(false);
                  }}
                  className={cn(
                    "h-10 rounded-[10px] px-3 text-[13px] font-semibold transition-colors md:h-8 md:rounded-full md:px-3.5 md:text-[13.5px]",
                    view === v.id ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]" : "text-foreground",
                  )}
                >
                  <span className="md:hidden">{v.short}</span>
                  <span className="hidden md:inline">{v.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {selectedDay ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedDay(null)}
              aria-label="Clear day filter"
              className="inline-flex h-8 items-center gap-2 rounded-full bg-[var(--color-violet-soft)]/40 px-3 text-[13px] font-medium text-foreground"
            >
              {fullLabel(selectedDay)}
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <div className="flex flex-col md:min-w-[820px]">
            {isPerson ? (
              <>
                <div className="hidden grid-cols-[minmax(200px,2.2fr)_minmax(150px,1.8fr)_56px_80px_76px_120px] gap-3.5 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase md:grid">
                  <span>Person</span>
                  <span>Active time</span>
                  <span className="text-right">Days</span>
                  <span className="text-right">Avg / day</span>
                  <span className="text-right">Sessions</span>
                  <span className="text-right">Last seen</span>
                </div>
                {shownPerson.map((p) => (
                  <div key={p.key} className="border-t border-[var(--color-border-subtle)] tabular-nums">
                    {/* mobile */}
                    <div className="flex flex-col gap-2.5 py-3.5 md:hidden">
                      <div className="flex items-center gap-3">
                        <Avatar name={p.userName} userId={p.key} avatarStyle={p.avatarStyle} choice={p.avatar} size={40} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[14.5px] font-semibold text-foreground">{p.userName}</span>
                            <RoleBadge role={p.userRole} />
                          </div>
                          <div className="truncate text-[12.5px] text-muted-foreground">{p.userEmail}</div>
                        </div>
                        <span className="text-[15px] font-semibold text-foreground">
                          {formatActiveDuration(p.totalSeconds)}
                        </span>
                      </div>
                      <TimeBar value={p.totalSeconds} max={maxPerson} />
                      <div className="flex justify-between text-[12.5px] text-muted-foreground">
                        <span>
                          {p.days} days · avg {formatActiveDuration(p.avgSeconds)}
                        </span>
                        <span>
                          {p.sessions} sessions · {formatLastSeen(p.lastSeenAt)}
                        </span>
                      </div>
                    </div>
                    {/* desktop */}
                    <div className="hidden grid-cols-[minmax(200px,2.2fr)_minmax(150px,1.8fr)_56px_80px_76px_120px] items-center gap-3.5 p-3 md:grid">
                      <span className="flex min-w-0 items-center gap-3">
                        <Avatar name={p.userName} userId={p.key} avatarStyle={p.avatarStyle} choice={p.avatar} />
                        <span className="flex min-w-0 flex-col">
                          <span className="flex items-center gap-2">
                            <span className="font-semibold text-foreground">{p.userName}</span>
                            <RoleBadge role={p.userRole} />
                          </span>
                          <span className="truncate text-[12.5px] text-muted-foreground">{p.userEmail}</span>
                        </span>
                      </span>
                      <span className="flex flex-col gap-1.5">
                        <strong className="font-semibold">{formatActiveDuration(p.totalSeconds)}</strong>
                        <TimeBar value={p.totalSeconds} max={maxPerson} />
                      </span>
                      <span className="text-right">{p.days}</span>
                      <span className="text-right">{formatActiveDuration(p.avgSeconds)}</span>
                      <span className="text-right">{p.sessions}</span>
                      <span className="text-right text-[13px] text-muted-foreground">
                        {formatLastSeen(p.lastSeenAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </>
            ) : (
              <>
                <div className="hidden grid-cols-[96px_minmax(200px,2.2fr)_minmax(150px,1.8fr)_76px_150px] gap-3.5 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase md:grid">
                  <span>Date</span>
                  <span>Person</span>
                  <span>Active time</span>
                  <span className="text-right">Sessions</span>
                  <span className="text-right">First to last seen</span>
                </div>
                {shownDaily.map((r) => (
                  <div
                    key={`${r.userId}-${r.dayKey}`}
                    className="border-t border-[var(--color-border-subtle)] tabular-nums"
                  >
                    <div className="flex flex-col gap-2.5 py-3.5 md:hidden">
                      <div className="flex items-center gap-3">
                        <Avatar name={r.userName} userId={r.userId} avatarStyle={r.avatarStyle} choice={r.avatar} size={40} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[14.5px] font-semibold text-foreground">{r.userName}</span>
                            <RoleBadge role={r.userRole} />
                          </div>
                          <div className="truncate text-[12.5px] text-muted-foreground">
                            {shortLabel(r.dayKey)} · {r.userEmail}
                          </div>
                        </div>
                        <span className="text-[15px] font-semibold text-foreground">
                          {formatActiveDuration(r.activeSeconds)}
                        </span>
                      </div>
                      <TimeBar value={r.activeSeconds} max={maxDaily} />
                      <div className="flex justify-between text-[12.5px] text-muted-foreground">
                        <span>{r.sessionCount} sessions</span>
                        <span>{clockSpan(r.firstSeenAt, r.lastSeenAt)}</span>
                      </div>
                    </div>
                    <div className="hidden grid-cols-[96px_minmax(200px,2.2fr)_minmax(150px,1.8fr)_76px_150px] items-center gap-3.5 p-3 md:grid">
                      <span className="font-semibold">{shortLabel(r.dayKey)}</span>
                      <span className="flex min-w-0 items-center gap-3">
                        <Avatar name={r.userName} userId={r.userId} avatarStyle={r.avatarStyle} choice={r.avatar} size={32} />
                        <span className="flex min-w-0 flex-col">
                          <span className="font-semibold text-foreground">{r.userName}</span>
                          <span className="text-[12.5px] text-muted-foreground">{r.userRole}</span>
                        </span>
                      </span>
                      <span className="flex flex-col gap-1.5">
                        <strong className="font-semibold">{formatActiveDuration(r.activeSeconds)}</strong>
                        <TimeBar value={r.activeSeconds} max={maxDaily} />
                      </span>
                      <span className="text-right">{r.sessionCount}</span>
                      <span className="text-right text-[13px] text-muted-foreground">
                        {clockSpan(r.firstSeenAt, r.lastSeenAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </>
            )}

            {listLen === 0 ? (
              <div className="border-t border-[var(--color-border-subtle)] px-3 py-8 text-center text-sm text-muted-foreground">
                {data.kpis.totalActiveSeconds === 0
                  ? "No user activity recorded for this selection."
                  : "No one matches this selection."}
              </div>
            ) : null}
          </div>
        </div>

        {listLen > ROW_LIMIT ? (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="h-11 self-stretch rounded-[14px] border border-[var(--color-control-border)] bg-card px-5 text-sm font-medium text-foreground hover:bg-[var(--color-field)] md:h-10 md:self-center md:rounded-full"
          >
            {showAll ? "Show fewer" : `Show all ${listLen}`}
          </button>
        ) : null}
      </section>
    </div>
  );
}
