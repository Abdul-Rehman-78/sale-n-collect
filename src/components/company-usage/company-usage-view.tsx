"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Clock, Database, HardDrive, Info } from "lucide-react";
import type { SuperadminDailyActivityResult } from "@/actions/superadmin-analytics";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { CompanyActivitySection } from "@/components/company-usage/company-activity-section";
import { SlidingTabsList, SlidingTabsTrigger, Tabs } from "@/components/ui/tabs";
import {
  CompositionBar,
  DB_COLOR,
  FILES_COLOR,
  LEVEL_META,
  StorageCategoryList,
  UsageBar,
  buildStorageCategories,
  formatShare,
  levelKeyOf,
} from "@/components/superadmin/analytics/storage-ui";
import { formatStorageBytes, formatStorageMb } from "@/lib/storage-quota/evaluate";
import type { CompanyStorageSummary } from "@/lib/storage-quota/types";
import { cn } from "@/lib/utils";

function warningBannerCopy(s: CompanyStorageSummary): { title: string; detail: string } {
  const pct = s.percentUsed ?? 100;
  const remaining = formatStorageBytes(s.remainingBytes ?? 0);
  if (s.level === "full") {
    if (s.enforcement === "block_uploads") {
      return {
        title: `Storage limit reached (${pct}%) — new file uploads are paused.`,
        detail:
          "Contact your Amekit Sales and Collect administrator to upgrade your plan or free up space. FBR invoice posting and viewing are not affected.",
      };
    }
    return {
      title: `Storage limit reached (${pct}%).`,
      detail: "Contact your Amekit Sales and Collect administrator to upgrade your plan or free up space.",
    };
  }
  if (s.level === "critical") {
    return {
      title: `Storage is critically low (${pct}% used, ${remaining} left).`,
      detail: "Contact your Amekit Sales and Collect administrator to upgrade your plan before new file uploads pause.",
    };
  }
  return {
    title: `Approaching your storage limit (${pct}% used, ${remaining} left).`,
    detail: "Contact your Amekit Sales and Collect administrator to upgrade your plan or review uploaded files.",
  };
}

export type CompanyUsageTabId = "storage" | "activity";

export function CompanyUsageView({
  initialTab = "storage",
  storage,
  initialActivity,
  initialPrevKpis,
}: {
  initialTab?: CompanyUsageTabId;
  storage: CompanyStorageSummary;
  initialActivity: SuperadminDailyActivityResult;
  initialPrevKpis: SuperadminDailyActivityResult["kpis"];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<CompanyUsageTabId>(initialTab);
  const [tablesAll, setTablesAll] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  function switchTab(next: CompanyUsageTabId) {
    setTab(next);
    router.replace(next === "storage" ? "/settings/usage" : "/settings/usage?tab=activity", {
      scroll: false,
    });
  }

  const renderSwitcher = () => (
    <Tabs
      value={tab}
      onValueChange={(value) => switchTab(value as CompanyUsageTabId)}
      className="w-full gap-0 md:w-auto"
    >
      <SlidingTabsList
        value={tab}
        aria-label="Usage sections"
        indicatorClassName="bg-[var(--color-violet-soft)] shadow-none"
        className="grid h-auto! w-full grid-cols-2 gap-1 rounded-2xl bg-card p-1 md:inline-flex md:w-fit"
      >
        {(
          [
            { id: "storage", label: "Storage", Icon: HardDrive },
            { id: "activity", label: "Activity", Icon: Clock },
          ] as const
        ).map(({ id, label, Icon }) => (
          <SlidingTabsTrigger
            key={id}
            value={id}
            className="h-11! min-h-11 min-w-0 gap-2 rounded-xl px-3 text-[13px] font-medium data-active:text-[var(--color-ink-solid)]! md:h-9! md:min-h-9 md:flex-none md:px-5 md:text-sm"
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {label}
          </SlidingTabsTrigger>
        ))}
      </SlidingTabsList>
    </Tabs>
  );

  const s = storage;
  const key = levelKeyOf(s.level, s.effectiveLimitBytes);
  const meta = LEVEL_META[key];
  const capped = s.effectiveLimitBytes !== null;
  const pillLabel = capped ? meta.label : "Unlimited";

  const cats = buildStorageCategories(s);
  const top = cats[0];
  const showInsight = s.totalBytes > 0 && top && top.bytes > 0 && top.share >= 40;
  const showQuotaWarning = capped && s.level !== "ok";
  const warningCopy = showQuotaWarning ? warningBannerCopy(s) : null;

  const tables = s.breakdown.topTables;
  const shownTables = tablesAll ? tables : tables.slice(0, 5);
  const maxTable = Math.max(1, ...tables.map((t) => t.bytes));

  return (
    <div className="flex min-w-0 flex-col gap-5 md:[zoom:0.95]">
      <AppHeaderSlot>{renderSwitcher()}</AppHeaderSlot>
      <div className="md:hidden">{renderSwitcher()}</div>

      {tab === "storage" ? (
        <>
          {/* Storage summary */}
      <section
        aria-label="Storage summary"
        className="flex flex-col gap-5 rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="hidden size-11 items-center justify-center rounded-2xl bg-[var(--color-violet-soft)] text-[#131313] md:inline-flex">
              <Database className="size-5" aria-hidden />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-[17px] font-semibold text-foreground md:text-lg">Storage</h1>
                <span className={cn("rounded-full px-3 py-[3px] text-[12.5px] font-semibold md:py-1", meta.pill)}>
                  {pillLabel}
                </span>
              </div>
              <p className="mt-0.5 text-[13px] text-muted-foreground max-md:hidden">
                {s.planName ? `${s.planName} plan` : "No active plan"} ·{" "}
                {capped ? `Cap: ${formatStorageMb(s.effectiveLimitMb)}` : "Cap: Unlimited"}
              </p>
            </div>
          </div>
          <span className="text-[12.5px] text-muted-foreground md:text-[13px]">
            Last full scan {s.computedAt ? new Date(s.computedAt).toLocaleString("en-GB") : "not run"}
          </span>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="text-[40px] leading-[1.05] font-semibold tracking-tight tabular-nums text-foreground md:text-[44px]">
            {formatStorageBytes(s.totalBytes)}{" "}
            <span className="text-[15px] font-normal tracking-normal text-muted-foreground md:text-[17px]">
              {capped ? `of ${formatStorageBytes(s.effectiveLimitBytes ?? 0)}` : "used · no cap"}
            </span>
          </div>
          {capped ? (
            <p className="text-sm tabular-nums text-muted-foreground">
              <strong className={cn("text-[22px] font-bold", meta.text)}>{s.percentUsed}%</strong> used ·{" "}
              {s.totalBytes >= (s.effectiveLimitBytes ?? 0)
                ? `over by ${formatStorageBytes(s.totalBytes - (s.effectiveLimitBytes ?? 0))}`
                : `${formatStorageBytes(s.remainingBytes ?? 0)} left`}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-3.5">
          {capped ? <UsageBar percent={s.percentUsed} level={key} className="h-3" /> : null}
          <CompositionBar fileBytes={s.fileBytes} dbBytes={s.dbBytes} />
          <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:gap-3.5">
            <div className="flex min-w-0 flex-col gap-0.5 rounded-2xl bg-[var(--color-field)] px-2.5 py-3 text-center md:flex-[1_1_220px] md:flex-row md:gap-3 md:px-4 md:py-3.5 md:text-left">
              <span className="mt-1.5 hidden size-2.5 shrink-0 rounded-[3px] md:block" style={{ background: FILES_COLOR }} />
              <div>
                <div className="text-xs text-muted-foreground md:text-[13px]">
                  Files <span className="max-md:hidden">&amp; media</span>
                </div>
                <div className="text-[15px] font-semibold tabular-nums text-foreground md:text-[17px]">
                  {formatStorageBytes(s.fileBytes)}
                </div>
                <div className="text-[11.5px] text-muted-foreground md:text-[12.5px]">
                  {s.fileCount.toLocaleString()} files
                </div>
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-0.5 rounded-2xl bg-[var(--color-field)] px-2.5 py-3 text-center md:flex-[1_1_220px] md:flex-row md:gap-3 md:px-4 md:py-3.5 md:text-left">
              <span className="mt-1.5 hidden size-2.5 shrink-0 rounded-[3px] md:block" style={{ background: DB_COLOR }} />
              <div>
                <div className="text-xs text-muted-foreground md:text-[13px]">Database</div>
                <div className="text-[15px] font-semibold tabular-nums text-foreground md:text-[17px]">
                  {formatStorageBytes(s.dbBytes)}
                </div>
                <div className="text-[11.5px] text-muted-foreground md:text-[12.5px]">
                  {s.dbRowCount.toLocaleString()} rows
                </div>
              </div>
            </div>
          </div>
        </div>

        {warningCopy ? (
          <div role="alert" className={cn("flex items-start gap-3 rounded-2xl p-3.5 md:px-4", meta.tint)}>
            <AlertTriangle className="mt-0.5 size-[18px] shrink-0" aria-hidden />
            <p className="text-sm leading-relaxed">
              <strong className="font-semibold">{warningCopy.title}</strong> {warningCopy.detail}
            </p>
          </div>
        ) : null}

        {showInsight ? (
          <div className="flex items-start gap-2.5 rounded-2xl bg-[var(--color-violet-soft)]/40 p-3.5 md:px-4">
            <Info className="mt-0.5 size-[18px] shrink-0 text-[#5B38C8]" aria-hidden />
            <p className="text-sm leading-relaxed text-foreground">
              <strong className="font-semibold">
                {top.label} is {formatShare(top.share)} of your company&apos;s storage.
              </strong>{" "}
              {capped
                ? "Review older files or database records here if you approach your limit."
                : "Your plan has no storage cap, so growth here is not limited."}
            </p>
          </div>
        ) : null}
      </section>

      {/* Breakdown + largest tables in two columns */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
        <section
          aria-label="What is using the space"
          className="flex min-w-0 flex-col gap-[22px] rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:p-6"
        >
          <div>
            <h2 className="text-base font-semibold text-foreground md:text-[17px]">What is using the space</h2>
            <p className="mt-1 text-[12.5px] text-muted-foreground md:text-[13px]">
              Largest first. Percentages are shares of your company&apos;s {formatStorageBytes(s.totalBytes)}.
            </p>
          </div>
          <StorageCategoryList summary={s} />
        </section>

        <section
          aria-label="Largest database tables"
          className="flex min-w-0 flex-col gap-4 rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-foreground md:text-[17px]">
                <Database className="size-[18px]" aria-hidden />
                Largest database tables
              </h2>
              <p className="mt-1 text-[12.5px] text-muted-foreground md:text-[13px]">
                Share of {formatStorageBytes(s.dbBytes)} across {s.dbRowCount.toLocaleString()} rows.
              </p>
            </div>
            {tables.length > 5 ? (
              <button
                type="button"
                onClick={() => setTablesAll((v) => !v)}
                className="h-[34px] shrink-0 rounded-full border border-[var(--color-control-border)] bg-card px-3.5 text-[13px] font-medium text-foreground hover:bg-[var(--color-field)] max-md:hidden"
              >
                {tablesAll ? "Show top 5" : `Show all ${tables.length}`}
              </button>
            ) : null}
          </div>

          {tables.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <div className="hidden grid-cols-[minmax(0,1.7fr)_72px_76px_minmax(60px,0.85fr)] gap-3 px-1 py-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase md:grid">
                <span>Table</span>
                <span className="text-right">Size</span>
                <span className="text-right">Rows</span>
                <span>Share</span>
              </div>
              {shownTables.map((t) => (
                <div
                  key={t.table}
                  className="flex items-baseline justify-between gap-2.5 border-t border-[var(--color-border-subtle)] py-2.5 text-sm tabular-nums md:grid md:grid-cols-[minmax(0,1.7fr)_72px_76px_minmax(60px,0.85fr)] md:items-center md:gap-3 md:px-1"
                >
                  <span title={t.table} className="truncate font-medium text-foreground">
                    {t.table}
                  </span>
                  <span className="shrink-0 md:text-right">
                    <strong className="font-semibold text-foreground">{formatStorageBytes(t.bytes)}</strong>{" "}
                    <span className="text-[12.5px] text-muted-foreground md:hidden">{t.rows.toLocaleString()} rows</span>
                  </span>
                  <span className="hidden text-right text-muted-foreground md:block">{t.rows.toLocaleString()}</span>
                  <span className="hidden h-1.5 rounded-full bg-[#ECEAE5] md:block dark:bg-white/10">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${(t.bytes / maxTable) * 100}%`, background: DB_COLOR }}
                    />
                  </span>
                </div>
              ))}
              {tables.length > 5 ? (
                <button
                  type="button"
                  onClick={() => setTablesAll((v) => !v)}
                  className="mt-2 h-11 rounded-[14px] border border-[var(--color-control-border)] bg-card text-sm font-medium text-foreground md:hidden"
                >
                  {tablesAll ? "Show top 5" : `Show all ${tables.length}`}
                </button>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-2xl bg-[var(--color-field)] px-4 py-8 text-center text-sm text-muted-foreground">
              Database table details will appear after the next automatic scan.
            </div>
          )}
        </section>
      </div>
        </>
      ) : (
        <CompanyActivitySection initialData={initialActivity} initialPrevKpis={initialPrevKpis} />
      )}
    </div>
  );
}
