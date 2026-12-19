"use client";

import {
  useMemo,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ChevronRight,
  Download,
  HardDrive,
  Info,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  recomputeSuperadminStorage,
  type SuperadminStorageCompanyRow,
  type SuperadminStorageOverview,
} from "@/actions/superadmin-analytics";
import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  formatStorageBytes,
  formatStorageMb,
} from "@/lib/storage-quota/evaluate";
import { cn } from "@/lib/utils";
import { StorageCompanyPanel } from "./storage-company-panel";
import {
  DB_COLOR,
  FILES_COLOR,
  LEVEL_META,
  CompositionBar,
  LegendDot,
  UsageBar,
  levelKeyOf,
  type StorageLevelKey,
} from "./storage-ui";

type Filter = "all" | "attention" | StorageLevelKey;
type SortKey =
  "total_desc" | "percent_desc" | "files_desc" | "db_desc" | "name_asc";

const SORT_OPTIONS = [
  { value: "total_desc", label: "Sort: Most used" },
  { value: "percent_desc", label: "Sort: % of cap" },
  { value: "files_desc", label: "Sort: Files" },
  { value: "db_desc", label: "Sort: Database" },
  { value: "name_asc", label: "Sort: Name" },
];

const LEVEL_ORDER: StorageLevelKey[] = [
  "full",
  "critical",
  "warning",
  "ok",
  "nocap",
];
const ATTENTION: StorageLevelKey[] = ["full", "critical", "warning"];

function subscribeDesktop(cb: () => void) {
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function useIsDesktop() {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => true,
  );
}

function relativeTime(iso: string | null): string {
  if (!iso) return "never";
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff) || diff < 0) return "just now";
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}

function pctText(row: SuperadminStorageCompanyRow): string {
  return row.percentUsed === null ? "" : `${row.percentUsed.toFixed(1)}%`;
}

function exportCsv(rows: SuperadminStorageCompanyRow[]) {
  const header = [
    "Company",
    "Tenant ID",
    "Plan",
    "Cap (MB)",
    "Used (bytes)",
    "Files (bytes)",
    "Database (bytes)",
    "Percent used",
    "Status",
  ];
  const lines = rows.map((r) =>
    [
      r.companyName,
      r.tenantId,
      r.planName ?? "",
      r.effectiveLimitMb ?? "Unlimited",
      r.totalBytes,
      r.fileBytes,
      r.dbBytes,
      r.percentUsed ?? "",
      LEVEL_META[levelKeyOf(r.level, r.effectiveLimitBytes)].label,
    ]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(","),
  );
  const blob = new Blob([[header.join(","), ...lines].join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "storage-by-company.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function planLine(row: SuperadminStorageCompanyRow): string {
  if (row.limitSource === "override")
    return `Custom cap · ${formatStorageMb(row.effectiveLimitMb)}`;
  if (row.overrideMode === "unlimited") return "Unlimited override";
  const plan = row.planName ? `${row.planName} plan` : "No plan";
  return `${plan} · ${row.effectiveLimitMb === null ? "No cap" : formatStorageMb(row.effectiveLimitMb)}`;
}

export function StorageOverviewTab({
  overview,
  switcher,
}: {
  overview: SuperadminStorageOverview;
  switcher?: ReactNode;
}) {
  const router = useRouter();
  const isDesktop = useIsDesktop();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("total_desc");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recomputing, startRecompute] = useTransition();

  const rows = useMemo(
    () =>
      overview.companies.map((row) => ({
        row,
        key: levelKeyOf(row.level, row.effectiveLimitBytes),
      })),
    [overview.companies],
  );

  const counts = useMemo(() => {
    const c: Record<StorageLevelKey, number> = {
      full: 0,
      critical: 0,
      warning: 0,
      ok: 0,
      nocap: 0,
    };
    rows.forEach(({ key }) => {
      c[key] += 1;
    });
    return c;
  }, [rows]);
  const attentionCount = counts.full + counts.critical + counts.warning;
  const maxUsed = Math.max(1, ...rows.map(({ row }) => row.totalBytes));
  const lastScan = useMemo(() => {
    const times = overview.companies
      .map((c) => c.computedAt)
      .filter((t): t is string => Boolean(t));
    return times.length ? times.reduce((a, b) => (a > b ? a : b)) : null;
  }, [overview.companies]);

  const attentionItems = useMemo(
    () =>
      rows
        .filter(({ key }) => ATTENTION.includes(key))
        .sort((a, b) => (b.row.percentUsed ?? 0) - (a.row.percentUsed ?? 0))
        .slice(0, 3),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter(({ row, key }) => {
      if (
        q &&
        !row.companyName.toLowerCase().includes(q) &&
        !row.tenantId.toLowerCase().includes(q)
      )
        return false;
      if (filter === "all") return true;
      if (filter === "attention") return ATTENTION.includes(key);
      return key === filter;
    });
    return [...list].sort((x, y) => {
      const a = x.row;
      const b = y.row;
      switch (sortKey) {
        case "percent_desc":
          return (
            (b.percentUsed ?? -1) - (a.percentUsed ?? -1) ||
            b.totalBytes - a.totalBytes
          );
        case "files_desc":
          return b.fileBytes - a.fileBytes;
        case "db_desc":
          return b.dbBytes - a.dbBytes;
        case "name_asc":
          return a.companyName.localeCompare(b.companyName);
        default:
          return b.totalBytes - a.totalBytes;
      }
    });
  }, [rows, query, filter, sortKey]);

  const selected = selectedId
    ? (overview.companies.find((c) => c.tenantId === selectedId) ?? null)
    : null;

  const chips: Array<{ key: Filter; label: string; count: number }> = [
    { key: "all", label: "All", count: rows.length },
    { key: "attention", label: "Needs attention", count: attentionCount },
    { key: "ok", label: "Healthy", count: counts.ok },
    { key: "nocap", label: "No cap", count: counts.nocap },
  ];
  if (!chips.some((c) => c.key === filter)) {
    chips.push({
      key: filter,
      label: LEVEL_META[filter as StorageLevelKey].label,
      count: counts[filter as StorageLevelKey],
    });
  }

  function handleRecalculateAll() {
    startRecompute(async () => {
      try {
        const res = await recomputeSuperadminStorage();
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(`Recalculated storage for ${res.updatedCount} companies`);
        router.refresh();
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Could not recalculate storage.",
        );
      }
    });
  }

  const panel = selected ? (
    <StorageCompanyPanel
      key={selected.tenantId}
      row={selected}
      onClose={() => setSelectedId(null)}
    />
  ) : null;
  const t = overview.totals;

  const headerActions = (
    <div className="flex flex-wrap items-center gap-2.5 max-md:w-full md:flex-nowrap">
      <span className="text-[13px] text-muted-foreground max-md:w-full max-xl:md:hidden">
        Scanned {relativeTime(lastScan)}
      </span>
      <button
        type="button"
        onClick={() => exportCsv(overview.companies)}
        aria-label="Export CSV"
        className="inline-flex size-11 items-center justify-center gap-2 rounded-[14px] border border-[var(--color-control-border)] bg-card text-sm font-medium text-foreground transition-colors hover:bg-[var(--color-field)] md:h-10 md:w-auto md:rounded-full md:px-4"
      >
        <Download className="size-4" aria-hidden />
        <span className="hidden md:inline">Export CSV</span>
      </button>
      <button
        type="button"
        disabled={recomputing}
        onClick={handleRecalculateAll}
        title="A full recalculation can run once a minute"
        className="order-first inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[14px] bg-[var(--color-ink-solid)] px-[18px] text-sm font-semibold text-[var(--color-on-ink)] transition-colors hover:bg-[#2B2B2B] disabled:opacity-70 md:order-none md:h-10 md:flex-none md:rounded-full"
      >
        <RefreshCw
          className={cn("size-4", recomputing && "animate-spin")}
          aria-hidden
        />
        {recomputing ? "Recalculating…" : "Recalculate all"}
      </button>
    </div>
  );

  return (
    <div className="flex min-w-0 flex-col gap-5 md:[zoom:0.95]">
      {/* Header: section switch + scan actions (in the shell header from md up) */}
      <SuperadminHeaderActions>
        <div className="hidden items-center gap-3 md:flex">
          {headerActions}
          {switcher}
        </div>
      </SuperadminHeaderActions>
      <div className="flex flex-wrap items-center justify-between gap-3 md:hidden">
        {switcher}
        {headerActions}
      </div>

      {/* Overview */}
      <div className="flex flex-wrap items-stretch gap-4">
        <section
          aria-label="Platform storage"
          className="flex min-w-0 flex-[5_1_340px] flex-col gap-[18px] rounded-[var(--radius-card)] bg-[var(--color-lime)] p-5 text-[var(--color-ink)] md:p-6 dark:text-[#131313]"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-[#2B3A22]">
              Platform storage
            </span>
            <span className="hidden size-9 items-center justify-center rounded-full bg-white/60 md:inline-flex">
              <HardDrive className="size-[18px]" aria-hidden />
            </span>
            <span className="text-[13px] text-[#2B3A22] md:hidden">
              {t.companyCount} companies
            </span>
          </div>
          <div>
            <div className="text-[40px] leading-[1.05] font-semibold tracking-tight tabular-nums md:text-[44px]">
              {formatStorageBytes(t.totalBytes)}
            </div>
            <div className="mt-1.5 hidden text-[13px] text-[#2B3A22] md:block">
              {t.companyCount} companies · {counts.nocap} without a cap
            </div>
          </div>
          <div className="flex flex-col gap-3">
            <CompositionBar
              fileBytes={t.fileBytes}
              dbBytes={t.dbBytes}
              className="h-3.5 max-md:h-3"
            />
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
              <span className="inline-flex items-center gap-2">
                <LegendDot color={FILES_COLOR} />
                Files &amp; media{" "}
                <strong className="font-semibold tabular-nums">
                  {formatStorageBytes(t.fileBytes)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-2">
                <LegendDot color={DB_COLOR} />
                Database{" "}
                <strong className="font-semibold tabular-nums">
                  {formatStorageBytes(t.dbBytes)}
                </strong>
              </span>
            </div>
          </div>
          <div className="mt-auto flex items-start gap-2 rounded-[14px] bg-white/55 px-3 py-2.5 text-[12.5px] leading-snug text-[#2B3A22]">
            <Info className="mt-px size-[15px] shrink-0" aria-hidden />
            <span>
              Plus {formatStorageBytes(t.cacheBytes)} of PDF cache. It is
              rebuilt on demand and never counts against a company cap.
            </span>
          </div>
        </section>

        {/* Desktop: health + attention */}
        <section
          aria-label="Capacity health"
          className="hidden min-w-0 flex-[4_1_280px] flex-col gap-[18px] rounded-[var(--radius-card)] bg-card p-6 md:flex"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-medium text-muted-foreground">
              Capacity health
            </span>
            <span className="text-[13px] text-muted-foreground">
              {rows.length} companies
            </span>
          </div>
          <div
            className="flex h-3.5 gap-[3px]"
            role="img"
            aria-label="Companies grouped by how full their cap is"
          >
            {LEVEL_ORDER.filter((k) => counts[k] > 0).map((k) => (
              <span
                key={k}
                className="block min-w-2 rounded-full"
                style={{
                  flex: `${counts[k]} 1 0`,
                  background: LEVEL_META[k].fill,
                }}
              />
            ))}
          </div>
          <div className="flex flex-col gap-0.5">
            {LEVEL_ORDER.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(filter === k ? "all" : k)}
                className={cn(
                  "flex min-h-10 w-full items-center gap-2.5 rounded-xl px-2.5 py-1 text-left text-sm text-foreground transition-colors hover:bg-[var(--color-field)]",
                  filter === k && "bg-[var(--color-violet-soft)]/40",
                )}
              >
                <LegendDot color={LEVEL_META[k].fill} />
                <span className="flex-1">{LEVEL_META[k].label}</span>
                <span className="font-semibold tabular-nums">{counts[k]}</span>
              </button>
            ))}
          </div>
        </section>

        <section
          aria-label="Needs attention"
          className="hidden min-w-0 flex-[3_1_250px] flex-col gap-3.5 rounded-[var(--radius-card)] bg-[var(--color-ink-solid)] p-6 text-[var(--color-on-ink)] md:flex"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-[#D5D7CF]">
              Needs attention
            </span>
            <span className="inline-flex size-9 items-center justify-center rounded-full bg-white/12">
              <AlertTriangle className="size-[18px]" aria-hidden />
            </span>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-[44px] leading-[1.05] font-semibold tracking-tight tabular-nums">
              {attentionCount}
            </span>
            <span className="text-[13px] text-[#D5D7CF]">
              at 80% of cap or more
            </span>
          </div>
          <div className="flex flex-col gap-1">
            {attentionItems.map(({ row, key }) => (
              <button
                key={row.tenantId}
                type="button"
                onClick={() => setSelectedId(row.tenantId)}
                className="flex min-h-10 w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-1 text-left text-[13.5px] transition-colors hover:bg-white/10"
              >
                <span className="min-w-0 truncate">{row.companyName}</span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
                    LEVEL_META[key].pill,
                  )}
                >
                  {row.percentUsed?.toFixed(1)}%
                </span>
              </button>
            ))}
            {attentionCount === 0 ? (
              <p className="px-2.5 py-2 text-[13.5px] text-[#D5D7CF]">
                Every company is within its cap.
              </p>
            ) : null}
          </div>
          {attentionCount > 0 ? (
            <button
              type="button"
              onClick={() => {
                setFilter("attention");
                setQuery("");
              }}
              className="mt-auto inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[var(--color-lime)] px-4 text-sm font-semibold text-[#131313]"
            >
              Review in table
              <ChevronRight className="size-4" aria-hidden />
            </button>
          ) : null}
        </section>

        {/* Mobile: three compact stats */}
        <div className="flex w-full gap-2.5 md:hidden">
          <div className="flex-1 rounded-[20px] bg-[var(--color-ink-solid)] px-2 py-3.5 text-center text-[var(--color-on-ink)]">
            <div className="text-[26px] font-semibold tracking-tight">
              {attentionCount}
            </div>
            <div className="mt-0.5 text-[12.5px] text-[#D5D7CF]">
              Needs attention
            </div>
          </div>
          <div className="flex-1 rounded-[20px] bg-card px-2 py-3.5 text-center">
            <div className="text-[26px] font-semibold tracking-tight">
              {counts.ok}
            </div>
            <div className="mt-0.5 text-[12.5px] text-muted-foreground">
              Healthy
            </div>
          </div>
          <div className="flex-1 rounded-[20px] bg-[var(--color-violet-soft)] px-2 py-3.5 text-center text-[var(--color-ink)] dark:text-[#131313]">
            <div className="text-[26px] font-semibold tracking-tight">
              {counts.nocap}
            </div>
            <div className="mt-0.5 text-[12.5px]">No cap</div>
          </div>
        </div>
      </div>

      {/* Companies + detail */}
      <div className="flex flex-wrap items-start gap-4">
        <section
          aria-label="Companies"
          className="flex min-w-0 flex-[999_1_540px] flex-col gap-3.5 rounded-[var(--radius-card)] bg-card p-3 sm:p-5 max-md:bg-transparent max-md:p-0"
        >
          <div className="flex flex-col gap-3.5 md:flex-row md:items-center md:gap-3">
            <div className="flex items-center md:w-64 md:flex-none">
              <label className="relative block min-w-[220px] flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search company or tenant ID"
                  aria-label="Search company or tenant ID"
                  className="h-11 w-full rounded-[14px] bg-card pr-3.5 pl-10 text-[15px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-[#5B38C8] md:h-10 md:rounded-full md:bg-[var(--color-field)] md:text-sm"
                />
              </label>
            </div>

            <div className="flex min-w-0 items-center justify-between gap-3 md:flex-1">
              <div
                role="group"
                aria-label="Filter by status"
                className="flex min-w-0 gap-2 overflow-x-auto [scrollbar-width:none] max-md:-mx-4 max-md:px-4 md:flex-wrap [&::-webkit-scrollbar]:hidden"
              >
                {chips.map((chip) => {
                  const active = filter === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilter(chip.key)}
                      className={cn(
                        "inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 text-[13.5px] font-medium transition-colors md:h-9 md:rounded-full",
                        active
                          ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                          : "bg-card text-foreground md:bg-[var(--color-field)] md:hover:bg-[var(--color-border-subtle)]",
                      )}
                    >
                      {chip.label}
                      <span className="font-semibold tabular-nums opacity-85">
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="w-44 shrink-0 max-md:hidden">
                <ErpDropdown
                  value={sortKey}
                  onChange={(v) => setSortKey(v as SortKey)}
                  options={SORT_OPTIONS}
                  aria-label="Sort companies"
                  className="h-10 w-full gap-2 rounded-full px-4 text-sm font-medium"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col max-md:gap-2.5">
            {filtered.map(({ row, key }) => {
              const meta = LEVEL_META[key];
              const capped = row.effectiveLimitBytes !== null;
              const selectedRow = selectedId === row.tenantId;
              const unlimitedPct = (row.totalBytes / maxUsed) * 100;
              return (
                <button
                  key={row.tenantId}
                  type="button"
                  aria-pressed={selectedRow}
                  onClick={() => setSelectedId(row.tenantId)}
                  className={cn(
                    "flex w-full flex-wrap items-center gap-x-5 gap-y-3 text-left transition-colors",
                    "p-4 max-md:rounded-[20px] max-md:bg-card md:rounded-2xl md:border-t md:border-[var(--color-border-subtle)] md:px-3.5 md:hover:bg-[var(--color-field)]",
                    selectedRow &&
                      "bg-[var(--color-violet-soft)]/40 md:bg-[var(--color-violet-soft)]/40 md:hover:bg-[var(--color-violet-soft)]/40",
                  )}
                >
                  <span className="flex min-w-0 flex-[1_1_170px] flex-col gap-0.5 max-md:order-1 max-md:flex-[1_1_60%]">
                    <span className="text-[14.5px] leading-snug font-semibold text-foreground">
                      {row.companyName}
                    </span>
                    <span className="text-[12.5px] text-muted-foreground max-md:hidden">
                      {row.tenantId}
                    </span>
                    <span className="text-[12.5px] text-muted-foreground">
                      {planLine(row)}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-[2_1_240px] flex-col gap-2 max-md:order-3 max-md:flex-[1_1_100%]">
                    <span className="flex items-baseline justify-between gap-2.5 tabular-nums">
                      <span>
                        <strong className="font-semibold text-foreground">
                          {formatStorageBytes(row.totalBytes)}
                        </strong>{" "}
                        <span className="text-[13px] text-muted-foreground">
                          {capped
                            ? `of ${formatStorageBytes(row.effectiveLimitBytes ?? 0)}`
                            : "no cap"}
                        </span>
                      </span>
                      <strong
                        className={cn("text-[13.5px] font-bold", meta.text)}
                      >
                        {pctText(row)}
                      </strong>
                    </span>
                    {capped ? (
                      <UsageBar percent={row.percentUsed} level={key} />
                    ) : (
                      <span className="block h-2 rounded-full bg-[#ECEAE5] dark:bg-white/10">
                        <span
                          className="block h-full rounded-full"
                          style={{
                            width: `${Math.max(1.5, unlimitedPct)}%`,
                            background: meta.fill,
                          }}
                        />
                      </span>
                    )}
                    <span className="flex items-baseline justify-between gap-2.5 text-[12.5px] text-muted-foreground tabular-nums">
                      <span>
                        Files {formatStorageBytes(row.fileBytes)} · DB{" "}
                        {formatStorageBytes(row.dbBytes)}
                      </span>
                      <span>
                        {capped
                          ? row.totalBytes >= (row.effectiveLimitBytes ?? 0)
                            ? `Over by ${formatStorageBytes(row.totalBytes - (row.effectiveLimitBytes ?? 0))}`
                            : `${formatStorageBytes(row.remainingBytes ?? 0)} left`
                          : "Unlimited"}
                      </span>
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 max-md:order-2">
                    <span
                      className={cn(
                        "inline-flex h-7 items-center rounded-full px-3 text-[12.5px] font-semibold whitespace-nowrap",
                        meta.pill,
                      )}
                    >
                      {meta.label}
                    </span>
                    <ChevronRight
                      className="size-4 text-muted-foreground max-md:hidden"
                      aria-hidden
                    />
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center gap-3 border-t border-[var(--color-border-subtle)] px-4 py-10 text-center">
                <p className="text-[15px] font-semibold text-foreground">
                  No companies match these filters
                </p>
                <p className="text-[13.5px] text-muted-foreground">
                  Try a different search or clear the status filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFilter("all");
                    setQuery("");
                  }}
                  className="h-10 rounded-full border border-[var(--color-control-border)] bg-card px-[18px] text-sm font-medium text-foreground hover:bg-[var(--color-field)]"
                >
                  Clear filters
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1.5 px-1.5 pt-1 text-[12.5px] text-muted-foreground max-md:px-1">
            <span>
              Showing {filtered.length} of {rows.length} companies
            </span>
            <span>
              Caps apply to files plus database. Ticks mark 80% and 95%.
            </span>
          </div>
        </section>

        {isDesktop && panel ? (
          <div className="sticky top-4 min-w-0 flex-[1_1_380px] lg:max-w-[440px]">
            {panel}
          </div>
        ) : null}
      </div>

      {!isDesktop ? (
        <Sheet
          open={Boolean(selected)}
          onOpenChange={(open) => !open && setSelectedId(null)}
        >
          <SheetContent
            side="bottom"
            showCloseButton={false}
            className="max-h-[92dvh] overflow-y-auto rounded-t-[28px] bg-card p-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <SheetTitle className="sr-only">
              {selected?.companyName ?? "Company storage"}
            </SheetTitle>
            <span
              aria-hidden
              className="mx-auto mt-2.5 block h-[5px] w-10 rounded-full bg-[var(--color-control-border)]"
            />
            {panel ? (
              <div className="[&>aside]:rounded-none [&>aside]:bg-transparent [&>aside]:px-4 [&>aside]:pt-3 [&>aside]:pb-7">
                {panel}
              </div>
            ) : null}
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}
