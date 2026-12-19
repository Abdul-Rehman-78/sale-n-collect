"use client";

import { useCallback, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { CircleDollarSign, Database, Info, RefreshCw } from "lucide-react";
import {
  exportSuperadminCompanyWhatsAppCostExcel,
  getSuperadminCompanyWhatsAppCost,
  recomputeSuperadminStorage,
  saveSuperadminCompanyWhatsAppExchangeRate,
  type SuperadminDailyActivityResult,
} from "@/actions/superadmin-analytics";
import { WhatsAppCostPanel } from "@/components/collections/whatsapp-billing/cost-panel";
import "@/components/collections/whatsapp-billing/billing-workspace.css";
import { ActivityAnalyticsTab } from "@/components/superadmin/analytics/activity-analytics-tab";
import {
  CompositionBar,
  DB_COLOR,
  FILES_COLOR,
  LEVEL_META,
  StorageCapEditor,
  StorageCategoryList,
  UsageBar,
  buildStorageCategories,
  formatShare,
  levelKeyOf,
} from "@/components/superadmin/analytics/storage-ui";
import type { CompanyPlanSummary } from "@/lib/plans-server";
import { formatStorageBytes, formatStorageMb } from "@/lib/storage-quota/evaluate";
import type { CompanyStorageSummary } from "@/lib/storage-quota/types";
import { isValidMonthKey } from "@/lib/whatsapp/pricing/projection";
import { cn } from "@/lib/utils";

const SUGGEST_MB = [100, 250, 500, 1024, 2048, 5120];
type UsageSection = "storage" | "whatsapp";

export function CompanyUsageWorkspace({
  tenantId,
  companyName,
  initialSummary,
  initialActivity,
}: {
  tenantId: string;
  companyName: string;
  initialSummary: CompanyStorageSummary;
  /** Kept for the server wrapper; plan details now come from `initialSummary`. */
  initialPlanSummary?: CompanyPlanSummary;
  initialActivity: SuperadminDailyActivityResult;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [section, setSection] = useState<UsageSection>(() =>
    searchParams.get("section") === "whatsapp" ? "whatsapp" : "storage",
  );
  const [costMonth, setCostMonth] = useState<string>(() => {
    const m = searchParams.get("month")?.trim() ?? "";
    return isValidMonthKey(m) ? m : "";
  });
  const [recomputing, startRecompute] = useTransition();
  const [tablesAll, setTablesAll] = useState(false);
  const [presetRequest, setPresetRequest] = useState<{ id: number; mb: number } | null>(null);

  const syncUsageUrl = useCallback(
    (nextSection: UsageSection, nextMonth: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", "usage");
      if (nextSection === "whatsapp") {
        params.set("section", "whatsapp");
        if (nextMonth && isValidMonthKey(nextMonth)) params.set("month", nextMonth);
        else params.delete("month");
      } else {
        params.delete("section");
        params.delete("month");
      }
      const query = params.toString();
      window.history.replaceState(window.history.state, "", query ? `${pathname}?${query}` : pathname);
    },
    [pathname, searchParams],
  );

  const handleSectionChange = useCallback(
    (next: UsageSection) => {
      setSection(next);
      syncUsageUrl(next, costMonth);
    },
    [costMonth, syncUsageUrl],
  );

  const handleCostMonth = useCallback(
    (nextMonth: string) => {
      setCostMonth(nextMonth);
      syncUsageUrl("whatsapp", nextMonth);
    },
    [syncUsageUrl],
  );

  const loadWhatsAppCost = useCallback(
    (input: { month?: string; forceRefresh?: boolean }) =>
      getSuperadminCompanyWhatsAppCost(tenantId, input),
    [tenantId],
  );

  const saveWhatsAppExchangeRate = useCallback(
    (rate: number, intlTaxPct?: number) =>
      saveSuperadminCompanyWhatsAppExchangeRate(tenantId, rate, intlTaxPct),
    [tenantId],
  );

  const exportWhatsAppCostExcel = useCallback(
    (input: { month?: string }) => exportSuperadminCompanyWhatsAppCostExcel(tenantId, input),
    [tenantId],
  );

  const s = initialSummary;
  const key = levelKeyOf(s.level, s.effectiveLimitBytes);
  const meta = LEVEL_META[key];
  const capped = s.effectiveLimitBytes !== null;
  const pillLabel = capped ? meta.label : "Unlimited";

  const cats = buildStorageCategories(s);
  const top = cats[0];
  const showInsight = s.totalBytes > 0 && top && top.bytes > 0 && top.share >= 40;
  const suggestMb = SUGGEST_MB.find((v) => v * 1048576 >= s.totalBytes * 1.5) ?? SUGGEST_MB[SUGGEST_MB.length - 1];

  const tables = s.breakdown.topTables;
  const shownTables = tablesAll ? tables : tables.slice(0, 5);
  const maxTable = Math.max(1, ...tables.map((t) => t.bytes));

  function handleRecalculate() {
    startRecompute(async () => {
      try {
        const res = await recomputeSuperadminStorage(tenantId);
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(`Recalculated storage for ${companyName || tenantId}`);
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not recalculate storage.");
      }
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-5 md:[zoom:0.95]">
      <nav
        aria-label="Company usage sections"
        className="flex w-full gap-1 rounded-2xl bg-card p-1 md:inline-flex md:w-fit md:rounded-full"
      >
        {(
          [
            { id: "storage", label: "Storage & activity", short: "Storage", Icon: Database },
            { id: "whatsapp", label: "WhatsApp API cost", short: "WhatsApp cost", Icon: CircleDollarSign },
          ] as const
        ).map(({ id, label, short, Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => handleSectionChange(id)}
              className={cn(
                "inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-[18px] text-sm transition-colors md:h-10 md:flex-none md:rounded-full",
                active
                  ? "bg-[var(--color-ink-solid)] font-semibold text-[var(--color-on-ink)]"
                  : "font-medium text-muted-foreground hover:bg-[var(--color-field)]",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="md:hidden">{short}</span>
              <span className="hidden md:inline">{label}</span>
            </button>
          );
        })}
      </nav>

      {section === "whatsapp" ? (
        <div className="billing-workspace min-w-0">
          <WhatsAppCostPanel
            month={costMonth}
            onMonth={handleCostMonth}
            loader={loadWhatsAppCost}
            exporter={exportWhatsAppCostExcel}
            onSaveExchangeRate={saveWhatsAppExchangeRate}
            companyName={companyName}
          />
        </div>
      ) : (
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
                <h2 className="text-[17px] font-semibold text-foreground md:text-lg">Storage</h2>
                <span className={cn("rounded-full px-3 py-[3px] text-[12.5px] font-semibold md:py-1", meta.pill)}>
                  {pillLabel}
                </span>
              </div>
              <p className="mt-0.5 text-[13px] text-muted-foreground max-md:hidden">
                {s.planName ? `${s.planName} plan` : "No active plan"} ·{" "}
                {capped ? `Cap: ${formatStorageMb(s.effectiveLimitMb)}${s.limitSource === "override" ? " (custom override)" : ""}` : "Cap: Unlimited"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 max-md:w-full max-md:flex-col max-md:items-stretch">
            <span className="text-[13px] text-muted-foreground max-md:order-2 max-md:text-center max-md:text-[12.5px]">
              Last full scan {s.computedAt ? new Date(s.computedAt).toLocaleString("en-GB") : "not run"}
            </span>
            <button
              type="button"
              disabled={recomputing}
              onClick={handleRecalculate}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-[14px] border border-[var(--color-control-border)] bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-[var(--color-field)] disabled:opacity-60 md:h-10 md:rounded-full"
            >
              <RefreshCw className={cn("size-4", recomputing && "animate-spin")} aria-hidden />
              {recomputing ? "Recalculating…" : "Recalculate now"}
            </button>
          </div>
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
          <div className="flex gap-2 md:flex-wrap md:gap-3.5">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-2xl bg-[var(--color-field)] px-1.5 py-3 text-center md:flex-[1_1_200px] md:flex-row md:gap-3 md:px-4 md:py-3.5 md:text-left">
              <span className="mt-1.5 hidden size-2.5 shrink-0 rounded-[3px] md:block" style={{ background: FILES_COLOR }} />
              <div>
                <div className="text-xs text-muted-foreground md:text-[13px]">Files <span className="max-md:hidden">&amp; media</span></div>
                <div className="text-[15px] font-semibold tabular-nums text-foreground md:text-[17px]">{formatStorageBytes(s.fileBytes)}</div>
                <div className="text-[11.5px] text-muted-foreground md:text-[12.5px]">{s.fileCount.toLocaleString()} files</div>
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-2xl bg-[var(--color-field)] px-1.5 py-3 text-center md:flex-[1_1_200px] md:flex-row md:gap-3 md:px-4 md:py-3.5 md:text-left">
              <span className="mt-1.5 hidden size-2.5 shrink-0 rounded-[3px] md:block" style={{ background: DB_COLOR }} />
              <div>
                <div className="text-xs text-muted-foreground md:text-[13px]">Database</div>
                <div className="text-[15px] font-semibold tabular-nums text-foreground md:text-[17px]">{formatStorageBytes(s.dbBytes)}</div>
                <div className="text-[11.5px] text-muted-foreground md:text-[12.5px]">{s.dbRowCount.toLocaleString()} rows</div>
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-2xl border border-dashed border-[var(--color-control-border)] px-1.5 py-3 text-center md:flex-[1_1_200px] md:flex-row md:gap-3 md:px-4 md:py-3.5 md:text-left">
              <span
                className="mt-1.5 hidden size-2.5 shrink-0 rounded-[3px] md:block"
                style={{ background: "repeating-linear-gradient(45deg, #9A9993 0 2px, #E7E5E0 2px 4px)" }}
              />
              <div>
                <div className="text-xs text-muted-foreground md:text-[13px]">PDF cache</div>
                <div className="text-[15px] font-semibold tabular-nums text-foreground md:text-[17px]">{formatStorageBytes(s.cacheBytes)}</div>
                <div className="text-[11.5px] text-muted-foreground md:text-[12.5px]">
                  <span className="md:hidden">Not in quota</span>
                  <span className="max-md:hidden">Not counted in the quota</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {showInsight ? (
          <div className="flex flex-col gap-3 rounded-2xl bg-[var(--color-violet-soft)]/40 p-3.5 md:flex-row md:items-center md:justify-between md:px-4">
            <div className="flex min-w-0 items-start gap-2.5 md:flex-[1_1_320px]">
              <Info className="mt-0.5 size-[18px] shrink-0 text-[#5B38C8]" aria-hidden />
              <p className="text-sm leading-relaxed text-foreground">
                <strong className="font-semibold">
                  {top.label} is {formatShare(top.share)} of this company&apos;s storage.
                </strong>{" "}
                {capped
                  ? "It is the first thing to review if they approach the cap."
                  : "They have no cap, so growth here is not limited."}
              </p>
            </div>
            {!capped ? (
              <button
                type="button"
                onClick={() => setPresetRequest({ id: Date.now(), mb: suggestMb })}
                className="h-11 shrink-0 rounded-[14px] bg-[var(--color-ink-solid)] px-[18px] text-sm font-semibold text-[var(--color-on-ink)] hover:bg-[#2B2B2B] md:h-10 md:rounded-full"
              >
                Try a {formatStorageMb(suggestMb)} cap
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Breakdown + cap */}
      <div className="flex flex-wrap items-start gap-4">
        <section
          aria-label="What is using the space"
          className="flex min-w-0 flex-[999_1_520px] flex-col gap-[22px] rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:p-6"
        >
          <div>
            <h2 className="text-base font-semibold text-foreground md:text-[17px]">What is using the space</h2>
            <p className="mt-1 text-[12.5px] text-muted-foreground md:text-[13px]">
              Largest first. Percentages are shares of this company&apos;s {formatStorageBytes(s.totalBytes)}.
            </p>
          </div>
          <StorageCategoryList summary={s} />

          {tables.length > 0 ? (
            <div className="flex flex-col gap-1.5 border-t border-[var(--color-border-subtle)] pt-5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 text-[14.5px] font-semibold text-foreground md:text-[15px]">
                  <Database className="size-[18px]" aria-hidden />
                  Largest database tables
                </div>
                {tables.length > 5 ? (
                  <button
                    type="button"
                    onClick={() => setTablesAll((v) => !v)}
                    className="h-[34px] rounded-full border border-[var(--color-control-border)] bg-card px-3.5 text-[13px] font-medium text-foreground hover:bg-[var(--color-field)] max-md:hidden"
                  >
                    {tablesAll ? "Show top 5" : `Show all ${tables.length}`}
                  </button>
                ) : null}
              </div>
              <div className="hidden grid-cols-[minmax(0,2fr)_90px_90px_minmax(80px,1.2fr)] gap-3.5 px-1 py-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase md:grid">
                <span>Table</span>
                <span className="text-right">Size</span>
                <span className="text-right">Rows</span>
                <span>Share of database</span>
              </div>
              {shownTables.map((t) => (
                <div
                  key={t.table}
                  className="flex items-baseline justify-between gap-2.5 border-t border-[var(--color-border-subtle)] py-2.5 text-sm tabular-nums md:grid md:grid-cols-[minmax(0,2fr)_90px_90px_minmax(80px,1.2fr)] md:items-center md:gap-3.5 md:px-1"
                >
                  <span className="truncate font-medium text-foreground">{t.table}</span>
                  <span className="md:text-right">
                    <strong className="font-semibold text-foreground">{formatStorageBytes(t.bytes)}</strong>{" "}
                    <span className="text-[12.5px] text-muted-foreground md:hidden">{t.rows.toLocaleString()} rows</span>
                  </span>
                  <span className="hidden text-right text-muted-foreground md:block">{t.rows.toLocaleString()} rows</span>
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
          ) : null}
        </section>

        <aside
          aria-label="Storage cap"
          className="flex min-w-0 flex-[1_1_340px] flex-col gap-[18px] rounded-[22px] bg-card p-4 md:sticky md:top-4 md:max-w-[420px] md:rounded-[var(--radius-card)] md:p-6"
        >
          <div>
            <h2 className="text-base font-semibold text-foreground md:text-[17px]">Storage cap</h2>
            <p className="mt-1 text-[12.5px] text-muted-foreground md:text-[13px]">
              Plan default:{" "}
              <strong className="font-semibold text-foreground">{formatStorageMb(s.planLimitMb)}</strong>
            </p>
          </div>
          <StorageCapEditor
            tenantId={tenantId}
            summary={s}
            showEnforcement
            size="large"
            presetRequest={presetRequest}
            onSaved={() => router.refresh()}
          />
        </aside>
      </div>

          {/* Active time */}
          <ActivityAnalyticsTab initialData={initialActivity} lockedTenantId={tenantId} />
        </>
      )}
    </div>
  );
}
