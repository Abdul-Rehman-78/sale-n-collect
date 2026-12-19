"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Building2, Calendar, Clock, Download, Info, Search, Timer, TrendingDown, TrendingUp, Users, X } from "lucide-react";
import {
  exportSuperadminDailyActivityCsv,
  getSuperadminDailyActivity,
  type ActivityUserDayRow,
  type SuperadminDailyActivityResult,
} from "@/actions/superadmin-analytics";
import { DatePickerField } from "@/components/date-picker-field";
import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import type { AvatarChoice } from "@/lib/avatar-choice";
import type { AvatarStyleId } from "@/lib/avatar-styles";
import { pktDayKey } from "@/lib/activity/client-tracker";
import {
  formatActiveDuration,
  formatPktTime,
  listDayKeysBetween,
  resolveActivityRange,
  shiftDayKey,
  type ActivityDatePreset,
} from "@/lib/activity/format";
import { cn } from "@/lib/utils";

const PRESETS: Array<{ id: ActivityDatePreset; label: string; short: string }> = [
  { id: "today", label: "Today", short: "Today" },
  { id: "yesterday", label: "Yesterday", short: "Yesterday" },
  { id: "7d", label: "Last 7 days", short: "7 days" },
  { id: "30d", label: "Last 30 days", short: "30 days" },
  { id: "custom", label: "Custom", short: "Custom" },
];

const RAMP = ["#ECEAE5", "#DCD2FB", "#B7A4F4", "#8D73EB", "#5B38C8"];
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
  avatarStyle: AvatarStyleId;
  avatar: AvatarChoice | null;
  userName: string;
  userEmail: string;
  userRole: string;
  companyName: string;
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

export function ActivityAnalyticsTab({
  initialData,
  companyOptions,
  lockedTenantId,
  switcher,
}: {
  initialData: Result;
  companyOptions?: Array<{ tenantId: string; companyName: string }>;
  lockedTenantId?: string;
  switcher?: ReactNode;
}) {
  const locked = Boolean(lockedTenantId);
  const [data, setData] = useState<Result>(initialData);
  const [ctx, setCtx] = useState<Result | null>(null);
  const [prev, setPrev] = useState<Result["kpis"] | null>(null);
  const [preset, setPreset] = useState<ActivityDatePreset>("7d");
  const [customFrom, setCustomFrom] = useState(initialData.fromDay);
  const [customTo, setCustomTo] = useState(initialData.toDay);
  const [selectedTenantId, setSelectedTenantId] = useState(lockedTenantId ?? "");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<PersonView>("summary");
  const [showAll, setShowAll] = useState(false);
  const [loading, startLoad] = useTransition();
  const [exporting, startExport] = useTransition();
  const booted = useRef(false);

  function loadRange(from: string, to: string, tenantId: string) {
    startLoad(async () => {
      try {
        const len = dayCount(from, to);
        const prevFrom = shiftDayKey(from, -len);
        const prevTo = shiftDayKey(from, -1);
        const scope = tenantId || null;
        const [next, prevRes, ctxRes] = await Promise.all([
          getSuperadminDailyActivity({ fromDay: from, toDay: to, tenantId: scope }),
          getSuperadminDailyActivity({ fromDay: prevFrom, toDay: prevTo, tenantId: scope }),
          len < 7
            ? getSuperadminDailyActivity({ fromDay: shiftDayKey(to, -6), toDay: to, tenantId: scope })
            : Promise.resolve(null),
        ]);
        setData(next);
        setPrev(prevRes.kpis);
        setCtx(ctxRes);
        setSelectedDay(null);
        setShowAll(false);
        setCustomFrom(next.fromDay);
        setCustomTo(next.toDay);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not load active time analytics.");
      }
    });
  }

  // Previous-period comparison for the first render.
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const len = dayCount(initialData.fromDay, initialData.toDay);
    void getSuperadminDailyActivity({
      fromDay: shiftDayKey(initialData.fromDay, -len),
      toDay: shiftDayKey(initialData.fromDay, -1),
      tenantId: lockedTenantId ?? null,
    })
      .then((r) => setPrev(r.kpis))
      .catch(() => undefined);
  }, [initialData.fromDay, initialData.toDay, lockedTenantId]);

  function choosePreset(next: ActivityDatePreset) {
    setPreset(next);
    if (next === "custom") return;
    const range = resolveActivityRange(next);
    loadRange(range.fromDay, range.toDay, selectedTenantId);
  }
  function applyCustom() {
    const range = resolveActivityRange("custom", customFrom, customTo);
    loadRange(range.fromDay, range.toDay, selectedTenantId);
  }
  function changeTenant(next: string) {
    setSelectedTenantId(next);
    loadRange(data.fromDay, data.toDay, next);
  }
  function handleExportCsv() {
    startExport(async () => {
      try {
        const res = await exportSuperadminDailyActivityCsv({
          fromDay: data.fromDay,
          toDay: data.toDay,
          tenantId: selectedTenantId || null,
        });
        downloadTextFile(res.filename, res.csv);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not export CSV.");
      }
    });
  }

  const dropdownOptions = useMemo(
    () => [
      { value: "", label: "All companies" },
      ...(companyOptions ?? []).map((c) => ({ value: c.tenantId, label: c.companyName })),
    ],
    [companyOptions],
  );

  const len = dayCount(data.fromDay, data.toDay);
  const source = ctx ?? data;
  const inRange = (k: string) => k >= data.fromDay && k <= data.toDay;
  const prevLabel = len === 1 ? "the day before" : `the previous ${len} days`;

  // ---- chart
  const chartPoints = source.dailySeries;
  const maxHours = Math.max(1, ...chartPoints.map((d) => d.activeHours));
  const niceMax = Math.max(2, Math.ceil(maxHours / 2) * 2);
  const longWindow = chartPoints.length > 10;
  const allEmpty = chartPoints.every((d) => d.activeSeconds === 0);

  // ---- highlights
  const rangeDays = data.dailySeries;
  const dayRows = useMemo(
    () => (selectedDay ? data.byUserDay.filter((r) => r.dayKey === selectedDay) : data.byUserDay),
    [data.byUserDay, selectedDay],
  );

  const highlights = useMemo(() => {
    if (selectedDay) {
      const total = dayRows.reduce((a, r) => a + r.activeSeconds, 0);
      const byCo = new Map<string, { name: string; s: number }>();
      dayRows.forEach((r) => {
        const e = byCo.get(r.tenantId) ?? { name: r.companyName, s: 0 };
        e.s += r.activeSeconds;
        byCo.set(r.tenantId, e);
      });
      const topCo = [...byCo.values()].sort((a, b) => b.s - a.s)[0];
      const topU = [...dayRows].sort((a, b) => b.activeSeconds - a.activeSeconds)[0];
      return {
        title: fullLabel(selectedDay),
        sub: "Single-day view",
        items: [
          { label: "Active time", value: formatActiveDuration(total), sub: `${dayRows.length} users in ${byCo.size} companies` },
          { label: "Top company", value: topCo?.name ?? "None", sub: topCo ? `${formatActiveDuration(topCo.s)} · ${Math.round((topCo.s / Math.max(1, total)) * 100)}% of the day` : "No activity" },
          { label: "Most active person", value: topU?.userName ?? "None", sub: topU ? `${formatActiveDuration(topU.activeSeconds)} · ${topU.companyName}` : "No activity" },
          { label: "Share of range", value: data.kpis.totalActiveSeconds ? `${((total / data.kpis.totalActiveSeconds) * 100).toFixed(1)}%` : "0%", sub: `of ${formatActiveDuration(data.kpis.totalActiveSeconds)} in the range` },
        ],
      };
    }
    const busiest = [...rangeDays].sort((a, b) => b.activeSeconds - a.activeSeconds)[0];
    const quiet = rangeDays.filter((d) => d.activeSeconds === 0).length;
    const topCo = [...data.byCompany].sort((a, b) => b.totalActiveSeconds - a.totalActiveSeconds)[0];
    const topU = [...data.byUserSummary].sort((a, b) => b.totalActiveSeconds - a.totalActiveSeconds)[0];
    const total = data.kpis.totalActiveSeconds;
    return {
      title: "Highlights",
      sub: rangeLabel(data.fromDay, data.toDay),
      items: [
        { label: "Busiest day", value: busiest && busiest.activeSeconds ? fullLabel(busiest.dayKey) : "None", sub: busiest && busiest.activeSeconds ? `${formatActiveDuration(busiest.activeSeconds)} · ${busiest.activeUsers} users` : "No activity" },
        { label: "Most active company", value: topCo?.companyName ?? "None", sub: topCo ? `${formatActiveDuration(topCo.totalActiveSeconds)} · ${Math.round((topCo.totalActiveSeconds / Math.max(1, total)) * 100)}% of total` : "No activity" },
        { label: "Most active person", value: topU?.userName ?? "None", sub: topU ? `${formatActiveDuration(topU.totalActiveSeconds)} over ${topU.activeDays} days` : "No activity" },
        { label: "Quiet days", value: quiet === 0 ? "Active every day" : `${quiet} ${quiet === 1 ? "day" : "days"} with no activity`, sub: len === 1 ? "Single-day range" : `Out of ${len} days` },
      ],
    };
  }, [selectedDay, dayRows, rangeDays, data, len]);

  // ---- companies strip
  const companyStrips = useMemo(() => {
    const days = source.dailySeries.map((d) => d.dayKey);
    const grid = new Map<string, Map<string, number>>();
    source.byUserDay.forEach((r) => {
      const m = grid.get(r.tenantId) ?? new Map<string, number>();
      m.set(r.dayKey, (m.get(r.dayKey) ?? 0) + r.activeSeconds);
      grid.set(r.tenantId, m);
    });
    return [...data.byCompany]
      .sort((a, b) => b.totalActiveSeconds - a.totalActiveSeconds)
      .map((c) => {
        const m = grid.get(c.tenantId) ?? new Map<string, number>();
        const vals = days.map((k) => m.get(k) ?? 0);
        const max = Math.max(1, ...vals);
        return {
          c,
          cells: days.map((k, i) => {
            const t = vals[i];
            const r = t / max;
            return { k, t, level: t === 0 ? 0 : r <= 0.25 ? 1 : r <= 0.5 ? 2 : r <= 0.75 ? 3 : 4 };
          }),
        };
      });
  }, [source, data.byCompany]);

  // ---- people
  const q = query.trim().toLowerCase();
  const match = (r: { userName: string; userEmail: string; companyName: string }) =>
    !q || r.userName.toLowerCase().includes(q) || r.userEmail.toLowerCase().includes(q) || r.companyName.toLowerCase().includes(q);

  const personRows: PersonRow[] = useMemo(() => {
    if (selectedDay) {
      return dayRows
        .filter(match)
        .map((r) => ({
          key: r.userId,
          avatarStyle: r.avatarStyle,
          avatar: r.avatar,
          userName: r.userName,
          userEmail: r.userEmail,
          userRole: r.userRole,
          companyName: r.companyName,
          totalSeconds: r.activeSeconds,
          days: 1,
          avgSeconds: r.activeSeconds,
          sessions: r.sessionCount,
          lastSeenAt: r.lastSeenAt,
        }))
        .sort((a, b) => b.totalSeconds - a.totalSeconds);
    }
    return data.byUserSummary
      .filter(match)
      .map((r) => ({
        key: r.userId,
        avatarStyle: r.avatarStyle,
        avatar: r.avatar,
        userName: r.userName,
        userEmail: r.userEmail,
        userRole: r.userRole,
        companyName: r.companyName,
        totalSeconds: r.totalActiveSeconds,
        days: r.activeDays,
        avgSeconds: r.avgSecondsPerActiveDay,
        sessions: r.sessionCount,
        lastSeenAt: r.lastSeenAt,
      }))
      .sort((a, b) => b.totalSeconds - a.totalSeconds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDay, dayRows, data.byUserSummary, q]);

  const dailyRows: ActivityUserDayRow[] = useMemo(
    () => [...dayRows].filter(match).sort((a, b) => b.dayKey.localeCompare(a.dayKey) || b.activeSeconds - a.activeSeconds),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayRows, q],
  );

  const isPerson = view === "summary";
  const listLen = isPerson ? personRows.length : dailyRows.length;
  const shownPerson = showAll ? personRows : personRows.slice(0, ROW_LIMIT);
  const shownDaily = showAll ? dailyRows : dailyRows.slice(0, ROW_LIMIT);
  const maxPerson = Math.max(1, ...personRows.map((p) => p.totalSeconds));
  const maxDaily = Math.max(1, ...dailyRows.map((p) => p.activeSeconds));
  const selectedCompanyName = companyOptions?.find((c) => c.tenantId === selectedTenantId)?.companyName;

  // ---- KPI cards
  type Kpi = { label: string; value: string; delta: string; up: boolean; caption: string; tone: string; sub: string; chip: string; Icon: typeof Clock };
  const dirUp = (cur: number, p: number | undefined) => (p === undefined ? true : cur >= p);
  const kpis: Kpi[] = [
    {
      label: "Total active time", value: formatActiveDuration(data.kpis.totalActiveSeconds),
      delta: prev ? pctDelta(data.kpis.totalActiveSeconds, prev.totalActiveSeconds) : "—", up: dirUp(data.kpis.totalActiveSeconds, prev?.totalActiveSeconds),
      caption: `vs ${prevLabel}`, tone: "bg-[var(--color-lime)] text-[var(--color-ink)] dark:text-[#131313]", sub: "text-[#2B3A22]", chip: "bg-white/65 text-[#131313]", Icon: Clock,
    },
    ...(!locked
      ? [{
          label: "Active companies", value: String(data.kpis.activeCompaniesCount),
          delta: prev ? intDelta(data.kpis.activeCompaniesCount, prev.activeCompaniesCount) : "—", up: dirUp(data.kpis.activeCompaniesCount, prev?.activeCompaniesCount),
          caption: `of ${companyOptions?.length ?? data.kpis.activeCompaniesCount} tracked`, tone: "bg-card text-foreground", sub: "text-muted-foreground", chip: "bg-[var(--color-field)] text-foreground", Icon: Building2,
        }]
      : []),
    {
      label: "Active users", value: String(data.kpis.activeUsersCount),
      delta: prev ? intDelta(data.kpis.activeUsersCount, prev.activeUsersCount) : "—", up: dirUp(data.kpis.activeUsersCount, prev?.activeUsersCount),
      caption: "unique team members", tone: "bg-[var(--color-violet-soft)] text-[var(--color-ink)] dark:text-[#131313]", sub: "text-[#3B3350]", chip: "bg-white/60 text-[#131313]", Icon: Users,
    },
    {
      label: locked ? "Avg per active user" : "Avg per active user", value: formatActiveDuration(data.kpis.avgActiveSecondsPerUser),
      delta: prev ? pctDelta(data.kpis.avgActiveSecondsPerUser, prev.avgActiveSecondsPerUser) : "—", up: dirUp(data.kpis.avgActiveSecondsPerUser, prev?.avgActiveSecondsPerUser),
      caption: "across the range", tone: "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]", sub: "text-[#D5D7CF]", chip: "bg-white/15 text-[var(--color-on-ink)]", Icon: Timer,
    },
  ];

  const presetBar = (
    <div role="group" aria-label="Date range" className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] max-md:-mx-4 max-md:px-4 md:gap-1 md:rounded-full md:bg-[var(--color-field)] md:p-1 [&::-webkit-scrollbar]:hidden">
      {PRESETS.filter((p) => !locked || p.id !== "custom").map((p) => (
        <button
          key={p.id}
          type="button"
          disabled={loading}
          aria-pressed={preset === p.id}
          onClick={() => choosePreset(p.id)}
          className={cn(
            "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-[13.5px] font-semibold transition-colors md:h-9 md:rounded-full",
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
    <div className={cn("flex min-w-0 flex-col gap-5", !locked && "md:[zoom:0.95]")}>
      {switcher ? (
        <>
          <SuperadminHeaderActions>
            <div className="hidden items-center gap-3 md:flex">
              <span className="hidden text-[13px] whitespace-nowrap text-muted-foreground xl:inline">
                All times in PKT · updated as people use the ERP
              </span>
              {switcher}
            </div>
          </SuperadminHeaderActions>
          <div className="md:hidden">{switcher}</div>
        </>
      ) : null}

      {/* Filters */}
      <section
        aria-label="Filters"
        className={cn(
          "flex flex-col gap-3.5 md:rounded-[var(--radius-card)] md:bg-card md:px-5 md:py-4",
          locked && "md:flex-row md:flex-wrap md:items-center md:justify-between md:px-6 md:py-[18px]",
        )}
      >
        {locked ? (
          <div className="max-md:hidden">
            <h2 className="text-lg font-semibold text-foreground">Daily active time</h2>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {rangeLabel(data.fromDay, data.toDay)} · PKT · compared with {prevLabel}
            </p>
          </div>
        ) : null}
        {locked ? <h2 className="text-lg font-semibold text-foreground md:hidden">Daily active time</h2> : null}
        <div className={cn("flex flex-wrap items-center justify-between gap-3", locked && "md:justify-end")}>
          <div className="min-w-0 max-md:w-full">{presetBar}</div>
          <div className="flex min-w-0 max-w-full items-center gap-2.5 max-md:w-full">
            {!locked && companyOptions ? (
              <div className="min-w-0 flex-1 md:w-56 md:flex-none">
                <ErpDropdown
                  value={selectedTenantId}
                  onChange={changeTenant}
                  options={dropdownOptions}
                  aria-label="Filter by company"
                  truncateLabel
                  className="h-11 w-full min-w-0 gap-2 rounded-[14px] px-4 text-sm font-medium md:h-10 md:rounded-full"
                />
              </div>
            ) : null}
            {exportButton}
          </div>
        </div>
        {!locked ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted-foreground">
            <span className="inline-flex items-center gap-2">
              <Calendar className="size-[15px]" aria-hidden />
              <strong className="font-semibold text-foreground">{rangeLabel(data.fromDay, data.toDay)}</strong> · {len}{" "}
              {len === 1 ? "day" : "days"}
            </span>
            <span>Compared with {prevLabel}</span>
          </div>
        ) : (
          <p className="text-[12.5px] text-muted-foreground md:hidden">
            <strong className="font-semibold text-foreground">{rangeLabel(data.fromDay, data.toDay)}</strong> · PKT · vs {prevLabel}
          </p>
        )}
        {preset === "custom" && !locked ? (
          <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--color-border-subtle)] pt-3.5">
            <span className="inline-flex items-center gap-2 text-[13.5px] text-muted-foreground">
              From
              <DatePickerField value={customFrom} onChange={setCustomFrom} className="w-44" />
            </span>
            <span className="inline-flex items-center gap-2 text-[13.5px] text-muted-foreground">
              to
              <DatePickerField value={customTo} onChange={setCustomTo} className="w-44" />
            </span>
            <button
              type="button"
              disabled={loading}
              onClick={applyCustom}
              className="h-10 rounded-full bg-[var(--color-ink-solid)] px-[18px] text-sm font-semibold text-[var(--color-on-ink)] disabled:opacity-60"
            >
              {loading ? "Loading…" : "Apply"}
            </button>
          </div>
        ) : null}
      </section>

      {/* KPIs: total full width on mobile, rest three across */}
      <div className="grid grid-cols-3 gap-2.5 md:flex md:flex-wrap md:gap-4">
        {kpis.map((k, i) => {
          const first = i === 0;
          return (
            <section
              key={k.label}
              className={cn(
                "flex min-w-0 flex-col rounded-[22px] md:rounded-[var(--radius-card)]",
                k.tone,
                first ? "col-span-3 gap-2.5 p-5" : "items-center gap-0.5 px-1.5 py-3.5 text-center",
                "md:flex-[1_1_230px] md:items-stretch md:gap-3 md:px-[22px] md:py-5 md:text-left",
              )}
            >
              <div className={cn("flex items-center justify-between gap-2.5", !first && "order-2 md:order-none")}>
                <span className={cn("text-[12.5px] font-medium md:text-sm", first && "text-sm", k.sub)}>{k.label}</span>
                {!locked ? (
                  <span className="hidden size-[34px] items-center justify-center rounded-full bg-black/10 md:inline-flex">
                    <k.Icon className="size-[17px]" aria-hidden />
                  </span>
                ) : null}
              </div>
              <div
                className={cn(
                  "font-semibold tracking-tight tabular-nums",
                  first ? "text-[40px] leading-[1.05]" : "order-1 text-2xl md:order-none",
                  "md:text-4xl md:leading-[1.05]",
                )}
              >
                {k.value}
              </div>
              <div className={cn("items-center gap-2 text-[13px]", first ? "flex" : "hidden md:flex", k.sub)}>
                <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold tabular-nums", k.chip)}>
                  {k.up ? <TrendingUp className="size-3" aria-hidden /> : <TrendingDown className="size-3" aria-hidden />}
                  {k.delta}
                </span>
                <span>{k.caption}</span>
              </div>
            </section>
          );
        })}
      </div>

      {/* Chart + highlights */}
      <div className="flex flex-wrap items-stretch gap-4">
        <section
          aria-label="Daily active hours"
          className="flex min-w-0 flex-[2_1_520px] flex-col gap-[18px] rounded-[22px] bg-card px-4 pt-[18px] pb-3.5 md:rounded-[var(--radius-card)] md:px-6 md:pt-[22px] md:pb-[18px]"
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
          <div className={cn("flex gap-2 md:gap-3", allEmpty && "opacity-100")}>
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
                        Time is recorded automatically while company team members use the ERP, and shows up here within a
                        minute.
                      </p>
                    </div>
                    <div className="flex w-full flex-wrap justify-center gap-2">
                      {preset !== "30d" ? (
                        <button
                          type="button"
                          onClick={() => choosePreset("30d")}
                          className="h-11 flex-1 rounded-full bg-[var(--color-ink-solid)] px-[18px] text-sm font-semibold whitespace-nowrap text-[var(--color-on-ink)] md:h-10 md:flex-none"
                        >
                          Try last 30 days
                        </button>
                      ) : null}
                      {!locked ? (
                        <button
                          type="button"
                          onClick={() => setPreset("custom")}
                          className="h-11 flex-1 rounded-full border border-[var(--color-control-border)] bg-card px-[18px] text-sm font-medium whitespace-nowrap text-foreground hover:bg-[var(--color-field)] md:h-10 md:flex-none"
                        >
                          Pick custom dates
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                <div
                  className={cn("absolute inset-0 flex items-stretch gap-[3px] md:gap-1", allEmpty && "pointer-events-none opacity-40")}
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
                      {show ? (longWindow ? shortLabel(d.dayKey) : dowLabel(d.dayKey).replace(" ", " ")) : ""}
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

        {!locked ? (
          <section
            aria-label="Highlights"
            className="flex min-w-0 flex-[1_1_280px] flex-col gap-4 rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:px-6 md:py-[22px]"
          >
            <div className="flex items-start justify-between gap-2.5">
              <div>
                <h3 className="text-base font-semibold text-foreground md:text-[17px]">{highlights.title}</h3>
                <p className="mt-1 text-[12.5px] text-muted-foreground md:text-[13px]">{highlights.sub}</p>
              </div>
              {selectedDay ? (
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="h-[34px] shrink-0 rounded-full border border-[var(--color-control-border)] bg-card px-3 text-[13px] font-medium text-foreground hover:bg-[var(--color-field)]"
                >
                  Clear
                </button>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-2.5 md:flex md:flex-col md:gap-0">
              {highlights.items.map((it) => (
                <div
                  key={it.label}
                  className="flex flex-col gap-0.5 rounded-2xl bg-[var(--color-field)] p-3 md:rounded-none md:border-t md:border-[var(--color-border-subtle)] md:bg-transparent md:px-0 md:py-[13px]"
                >
                  <span className="text-[11.5px] font-semibold tracking-wide text-muted-foreground uppercase md:text-[12.5px]">
                    {it.label}
                  </span>
                  <span className="text-sm leading-snug font-semibold text-foreground md:text-base">{it.value}</span>
                  <span className="text-[12.5px] text-muted-foreground tabular-nums md:text-[13px]">{it.sub}</span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {allEmpty ? (
        <section aria-label="How active time is measured" className="flex flex-wrap gap-4">
          {[
            { title: "Visible tab only", body: "Background tabs add nothing.", bg: "#D9EDBF" },
            { title: "Idle gaps skipped", body: "Pauses over 3 minutes are left out.", bg: "#DCD2FB" },
            { title: "Tabs merged", body: "Several open tabs count once.", bg: "#B9D4F2" },
          ].map((c) => (
            <div key={c.title} className="flex min-w-0 flex-[1_1_240px] gap-3.5 rounded-[var(--radius-card)] bg-card px-5 py-[18px]">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[14px] text-[#131313]" style={{ background: c.bg }}>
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

      {/* Companies */}
      {!locked && companyStrips.length > 0 ? (
        <section
          aria-label="Active time by company"
          className="flex flex-col gap-3.5 rounded-[22px] bg-card px-4 pt-[18px] pb-2 md:rounded-[var(--radius-card)] md:px-6 md:pt-[22px] md:pb-[18px]"
        >
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <h3 className="text-base font-semibold text-foreground md:text-[17px]">Companies</h3>
              <p className="mt-1 text-[12.5px] text-muted-foreground md:text-[13px]">
                Each square is one day. Darker means more active time.
                <span className="max-md:hidden"> Select a company to filter the people below.</span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground max-md:hidden">
              Less
              {RAMP.map((c) => (
                <span key={c} className="size-4 rounded" style={{ background: c }} />
              ))}
              More
            </div>
          </div>
          <div className="overflow-x-auto">
            <div className="flex flex-col md:min-w-[760px]">
              {companyStrips.map(({ c, cells }) => {
                const sel = selectedTenantId === c.tenantId;
                return (
                  <button
                    key={c.tenantId}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => changeTenant(sel ? "" : c.tenantId)}
                    className={cn(
                      "flex flex-col gap-2 border-t border-[var(--color-border-subtle)] py-3 text-left transition-colors md:flex-row md:items-center md:gap-6 md:rounded-2xl md:px-3 md:py-3.5 md:hover:bg-[var(--color-field)]",
                      sel && "md:bg-[var(--color-violet-soft)]/40 md:hover:bg-[var(--color-violet-soft)]/40",
                    )}
                  >
                    <span className="flex items-baseline justify-between gap-2.5 md:w-[210px] md:shrink-0 md:flex-col md:items-start md:gap-0.5">
                      <span className="text-[14.5px] leading-snug font-semibold text-foreground">{c.companyName}</span>
                      <span className="text-[12.5px] text-muted-foreground max-md:hidden">
                        {c.activeUsers} active {c.activeUsers === 1 ? "person" : "people"}
                      </span>
                      <span className="text-[14.5px] font-semibold tabular-nums text-foreground md:hidden">
                        {formatActiveDuration(c.totalActiveSeconds)}
                      </span>
                    </span>
                    <span className="flex min-w-0 flex-1 gap-[3px]">
                      {cells.map((cell) => (
                        <span
                          key={cell.k}
                          title={`${fullLabel(cell.k)} · ${formatActiveDuration(cell.t)}`}
                          className="block h-[22px] min-w-1 flex-1 rounded-[5px] md:h-[26px]"
                          style={{
                            background: RAMP[cell.level],
                            opacity: inRange(cell.k) ? 1 : 0.4,
                            boxShadow: selectedDay === cell.k ? "0 0 0 2px var(--color-ink)" : undefined,
                          }}
                        />
                      ))}
                    </span>
                    <span className="hidden w-24 shrink-0 text-right tabular-nums md:block">
                      <span className="block text-[15px] font-semibold text-foreground">
                        {formatActiveDuration(c.totalActiveSeconds)}
                      </span>
                      <span className="block text-[12.5px] text-muted-foreground">
                        {Math.round((c.totalActiveSeconds / Math.max(1, data.kpis.totalActiveSeconds)) * 100)}% of total
                      </span>
                    </span>
                    <span className="hidden w-[150px] shrink-0 text-right text-[12.5px] text-muted-foreground tabular-nums md:block">
                      <span className="block">
                        {c.sessionCount} {c.sessionCount === 1 ? "session" : "sessions"}
                      </span>
                      <span className="block">Last seen {formatLastSeen(c.lastSeenAt)}</span>
                    </span>
                    <span className="flex justify-between text-[12.5px] text-muted-foreground tabular-nums md:hidden">
                      <span>
                        {Math.round((c.totalActiveSeconds / Math.max(1, data.kpis.totalActiveSeconds)) * 100)}% of total
                      </span>
                      <span>{c.sessionCount} sessions</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-between px-1.5 text-[12.5px] text-muted-foreground max-md:hidden">
            <span>{shortLabel(source.dailySeries[0]?.dayKey ?? data.fromDay)}</span>
            <span>{shortLabel(source.dailySeries[source.dailySeries.length - 1]?.dayKey ?? data.toDay)}</span>
          </div>
        </section>
      ) : null}

      {/* People */}
      <section
        aria-label="People"
        className="flex flex-col gap-3.5 rounded-[22px] bg-card px-4 pt-[18px] pb-4 md:rounded-[var(--radius-card)] md:px-6 md:pt-[22px] md:pb-[18px]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-foreground md:text-[17px]">{locked ? "Per-user activity" : "People"}</h3>
            <p className="mt-1 text-[12.5px] text-muted-foreground max-md:hidden md:text-[13px]">
              {selectedDay ? fullLabel(selectedDay) : rangeLabel(data.fromDay, data.toDay)} · {listLen}{" "}
              {isPerson ? (listLen === 1 ? "person" : "people") : listLen === 1 ? "entry" : "entries"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="relative block max-md:hidden">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowAll(false);
                }}
                placeholder="Search name, email or company"
                aria-label="Search people"
                className="box-border h-10 w-[300px] max-w-full rounded-full bg-[var(--color-field)] pr-3.5 pl-10 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-[#5B38C8]"
              />
            </label>
            <div role="group" aria-label="View" className="flex items-center gap-[3px] rounded-xl bg-[var(--color-field)] p-[3px] md:box-border md:h-10 md:gap-1 md:rounded-full md:p-1">
              {(
                [
                  { id: "summary", label: locked ? "User totals" : "Per person", short: "Totals" },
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
                    "h-9 rounded-[10px] px-3 text-[13px] font-semibold transition-colors md:h-8 md:rounded-full md:px-3.5 md:text-[13.5px]",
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

        {selectedDay || (selectedCompanyName && !locked) ? (
          <div className="flex flex-wrap gap-2">
            {selectedCompanyName && !locked ? (
              <button type="button" onClick={() => changeTenant("")} aria-label="Clear company filter" className="inline-flex h-8 items-center gap-2 rounded-full bg-[var(--color-violet-soft)]/40 px-3 text-[13px] font-medium text-foreground">
                {selectedCompanyName}
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
            {selectedDay ? (
              <button type="button" onClick={() => setSelectedDay(null)} aria-label="Clear day filter" className="inline-flex h-8 items-center gap-2 rounded-full bg-[var(--color-violet-soft)]/40 px-3 text-[13px] font-medium text-foreground">
                {fullLabel(selectedDay)}
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <div className="flex flex-col md:min-w-[940px]">
            {isPerson ? (
              <>
                <div
                  className={cn(
                    "hidden gap-3.5 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase md:grid",
                    locked
                      ? "grid-cols-[minmax(200px,2.2fr)_minmax(150px,1.8fr)_56px_80px_76px_120px]"
                      : "grid-cols-[minmax(210px,2.2fr)_minmax(130px,1.5fr)_72px_minmax(150px,1.8fr)_58px_80px_78px_120px]",
                  )}
                >
                  <span>Person</span>
                  {!locked ? <span>Company</span> : null}
                  {!locked ? <span>Role</span> : null}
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
                            <span className="text-[14.5px] font-semibold text-foreground">{p.userName}</span>
                            <RoleBadge role={p.userRole} />
                          </div>
                          <div className="truncate text-[12.5px] text-muted-foreground">{locked ? p.userEmail : p.companyName}</div>
                        </div>
                        <span className="text-[15px] font-semibold text-foreground">{formatActiveDuration(p.totalSeconds)}</span>
                      </div>
                      <TimeBar value={p.totalSeconds} max={maxPerson} />
                      <div className="flex justify-between text-[12.5px] text-muted-foreground">
                        <span>{p.days} days · avg {formatActiveDuration(p.avgSeconds)}</span>
                        <span>{p.sessions} sessions · {formatLastSeen(p.lastSeenAt)}</span>
                      </div>
                    </div>
                    {/* desktop */}
                    <div
                      className={cn(
                        "hidden items-center gap-3.5 p-3 md:grid",
                        locked
                          ? "grid-cols-[minmax(200px,2.2fr)_minmax(150px,1.8fr)_56px_80px_76px_120px]"
                          : "grid-cols-[minmax(210px,2.2fr)_minmax(130px,1.5fr)_72px_minmax(150px,1.8fr)_58px_80px_78px_120px]",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Avatar name={p.userName} userId={p.key} avatarStyle={p.avatarStyle} choice={p.avatar} />
                        <span className="flex min-w-0 flex-col">
                          <span className="flex items-center gap-2">
                            <span className="font-semibold text-foreground">{p.userName}</span>
                            {locked ? <RoleBadge role={p.userRole} /> : null}
                          </span>
                          <span className="truncate text-[12.5px] text-muted-foreground">{p.userEmail}</span>
                        </span>
                      </span>
                      {!locked ? <span className="text-[13.5px]">{p.companyName}</span> : null}
                      {!locked ? <span className="justify-self-start"><RoleBadge role={p.userRole} /></span> : null}
                      <span className="flex flex-col gap-1.5">
                        <strong className="font-semibold">{formatActiveDuration(p.totalSeconds)}</strong>
                        <TimeBar value={p.totalSeconds} max={maxPerson} />
                      </span>
                      <span className="text-right">{p.days}</span>
                      <span className="text-right">{formatActiveDuration(p.avgSeconds)}</span>
                      <span className="text-right">{p.sessions}</span>
                      <span className="text-right text-[13px] text-muted-foreground">{formatLastSeen(p.lastSeenAt)}</span>
                    </div>
                  </div>
                ))}
              </>
            ) : (
              <>
                <div
                  className={cn(
                    "hidden gap-3.5 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase md:grid",
                    locked
                      ? "grid-cols-[96px_minmax(200px,2.2fr)_minmax(150px,1.8fr)_76px_150px]"
                      : "grid-cols-[96px_minmax(210px,2.2fr)_minmax(130px,1.5fr)_minmax(150px,1.8fr)_78px_150px]",
                  )}
                >
                  <span>Date</span>
                  <span>Person</span>
                  {!locked ? <span>Company</span> : null}
                  <span>Active time</span>
                  <span className="text-right">Sessions</span>
                  <span className="text-right">First to last seen</span>
                </div>
                {shownDaily.map((r) => (
                  <div key={`${r.userId}-${r.dayKey}`} className="border-t border-[var(--color-border-subtle)] tabular-nums">
                    <div className="flex flex-col gap-2.5 py-3.5 md:hidden">
                      <div className="flex items-center gap-3">
                        <Avatar name={r.userName} userId={r.userId} avatarStyle={r.avatarStyle} choice={r.avatar} size={40} />
                        <div className="min-w-0 flex-1">
                          <div className="text-[14.5px] font-semibold text-foreground">{r.userName}</div>
                          <div className="text-[12.5px] text-muted-foreground">{shortLabel(r.dayKey)} · {r.companyName}</div>
                        </div>
                        <span className="text-[15px] font-semibold text-foreground">{formatActiveDuration(r.activeSeconds)}</span>
                      </div>
                      <TimeBar value={r.activeSeconds} max={maxDaily} />
                      <div className="flex justify-between text-[12.5px] text-muted-foreground">
                        <span>{r.sessionCount} sessions</span>
                        <span>{clockSpan(r.firstSeenAt, r.lastSeenAt)}</span>
                      </div>
                    </div>
                    <div
                      className={cn(
                        "hidden items-center gap-3.5 p-3 md:grid",
                        locked
                          ? "grid-cols-[96px_minmax(200px,2.2fr)_minmax(150px,1.8fr)_76px_150px]"
                          : "grid-cols-[96px_minmax(210px,2.2fr)_minmax(130px,1.5fr)_minmax(150px,1.8fr)_78px_150px]",
                      )}
                    >
                      <span className="font-semibold">{shortLabel(r.dayKey)}</span>
                      <span className="flex min-w-0 items-center gap-3">
                        <Avatar name={r.userName} userId={r.userId} avatarStyle={r.avatarStyle} choice={r.avatar} size={32} />
                        <span className="flex min-w-0 flex-col">
                          <span className="font-semibold text-foreground">{r.userName}</span>
                          <span className="text-[12.5px] text-muted-foreground">{r.userRole}</span>
                        </span>
                      </span>
                      {!locked ? <span className="text-[13.5px]">{r.companyName}</span> : null}
                      <span className="flex flex-col gap-1.5">
                        <strong className="font-semibold">{formatActiveDuration(r.activeSeconds)}</strong>
                        <TimeBar value={r.activeSeconds} max={maxDaily} />
                      </span>
                      <span className="text-right">{r.sessionCount}</span>
                      <span className="text-right text-[13px] text-muted-foreground">{clockSpan(r.firstSeenAt, r.lastSeenAt)}</span>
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
