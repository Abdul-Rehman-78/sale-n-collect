"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  FileSpreadsheet,
  Info,
  MessagesSquare,
  RefreshCw,
  SlidersHorizontal,
  TrendingUp,
} from "lucide-react";
import { Bar, CartesianGrid, Cell, Line, ReferenceLine, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { loadCountryFlags } from "@/actions/country-flags";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { KpiCard } from "@/components/ui/kpi-card";
import {
  ChartBarChart,
  ChartComposedChart,
  ChartContainer,
  ChartTooltip,
} from "@/components/ui/chart";
import {
  convertCostAmounts,
  formatPkrCost,
  formatUsdCost,
  formatUsdUnitRate,
  WHATSAPP_RATE_CARD_ROWS,
} from "@/lib/whatsapp/pricing/rate-card";
import type {
  WhatsAppDailyCostPoint,
  WhatsAppMonthlyCostReport,
} from "@/lib/whatsapp/pricing/types";
import { cn } from "@/lib/utils";
import {
  BillingButton,
  BillingDrawer,
  BillingField,
  BillingState,
  CONTROL,
  errorText,
} from "./billing-ui";

type ChartMode = "daily" | "cumulative";
type DisplayCurrency = "USD" | "PKR";
type Money = { primary: string; secondary: string | null };

const DISPLAY_CURRENCY_KEY = "jadeedx-whatsapp-cost-currency";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function dayLabel(point: WhatsAppDailyCostPoint): string {
  const date = new Date(`${point.date.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return point.label;
  const weekday = date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
  return `${weekday}, ${point.label}`;
}

const CHART_CONFIG = {
  actualCost: { label: "Actual", color: "var(--color-chart-sales)" },
  projectedCost: { label: "Projected", color: "var(--color-violet-soft)" },
  cumulativeActual: { label: "Actual to date", color: "var(--color-chart-sales)" },
  cumulativeProjected: { label: "Projected month-end", color: "var(--color-violet-deep)" },
};

function CostPanelSkeleton() {
  return (
    <div role="status" aria-label="Loading WhatsApp API cost" className="space-y-4">
      <span className="sr-only">Loading WhatsApp API cost</span>
      <div className="rounded-3xl bg-card p-3 md:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="h-10 w-44 animate-pulse rounded-[12px] bg-muted motion-reduce:animate-none" />
          <div className="flex items-center gap-2">
            <div className="h-8 w-32 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
            <div className="size-10 animate-pulse rounded-[12px] bg-muted motion-reduce:animate-none" />
            <div className="size-10 animate-pulse rounded-[12px] bg-muted motion-reduce:animate-none" />
          </div>
        </div>
      </div>
      <div className="billing-metrics gap-2 md:gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={cn(
              "billing-kpi min-h-[108px] rounded-[var(--radius-card)] p-4",
              i === 0 ? "erp-card-tone-lime bg-[var(--color-lime)]" : "bg-card",
            )}
          >
            <div className="h-3 w-24 animate-pulse rounded bg-black/10 dark:bg-white/10" />
            <div className="mt-2 h-7 w-28 animate-pulse rounded bg-black/10 dark:bg-white/10" />
            <div className="mt-2 h-3 w-32 animate-pulse rounded bg-black/10 dark:bg-white/10" />
          </div>
        ))}
      </div>
      <div className="rounded-3xl bg-card p-4 md:p-5">
        <div className="h-5 w-48 animate-pulse rounded bg-muted" />
        <div className="mt-4 h-[240px] w-full animate-pulse rounded-2xl bg-muted" />
      </div>
    </div>
  );
}

function SourceBadge({ source }: { source: WhatsAppMonthlyCostReport["source"] }) {
  if (source === "meta_actual") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-success-soft)] px-3 py-1 text-xs font-medium text-[var(--color-success-ink)]">
        <span className="size-1.5 rounded-full bg-current" aria-hidden />
        Meta API · Live
      </span>
    );
  }
  if (source === "meta_volume_estimated") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-violet-soft)] px-3 py-1 text-xs font-medium text-[var(--color-ink-solid)]">
        <span className="size-1.5 rounded-full bg-current" aria-hidden />
        Meta Volume · Estimated
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-field)] px-3 py-1 text-xs font-medium text-[var(--color-ink-2)]">
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      Estimated from ERP
    </span>
  );
}

function CostTooltip({
  active,
  payload,
  mode,
  fmt,
  secondaryLabel,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: WhatsAppDailyCostPoint }>;
  mode: ChartMode;
  fmt: (amount: number) => Money;
  secondaryLabel: string;
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const value =
    mode === "daily"
      ? point.isProjected
        ? (point.projectedCost ?? 0)
        : (point.actualCost ?? 0)
      : point.isProjected
        ? (point.cumulativeProjected ?? 0)
        : (point.cumulativeActual ?? 0);
  const formatted = fmt(value);

  return (
    <div className="min-w-[190px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-2.5 text-xs shadow-md">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold text-foreground">{point.label}</p>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[10px] font-medium",
            point.isProjected
              ? "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]"
              : "bg-[var(--color-field)] text-muted-foreground",
          )}
        >
          {point.isProjected ? "Projected" : point.isToday ? "Today" : "Actual"}
        </span>
      </div>
      <dl className="mt-2 space-y-1">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{mode === "daily" ? "Day cost" : "Cumulative"}</dt>
          <dd className="font-semibold tabular-nums text-foreground">{formatted.primary}</dd>
        </div>
        {formatted.secondary ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{secondaryLabel}</dt>
            <dd className="font-medium tabular-nums text-foreground">{formatted.secondary}</dd>
          </div>
        ) : null}
        {!point.isProjected ? (
          <>
            <div className="flex justify-between gap-4 border-t border-[var(--color-border-subtle)] pt-1">
              <dt className="text-muted-foreground">Billable</dt>
              <dd className="tabular-nums text-foreground">{point.billableCount.toLocaleString("en-PK")}</dd>
            </div>
            {point.freeCount > 0 ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Free</dt>
                <dd className="tabular-nums text-foreground">{point.freeCount.toLocaleString("en-PK")}</dd>
              </div>
            ) : null}
            {point.failedCount > 0 ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Failed ($0)</dt>
                <dd className="tabular-nums text-destructive">{point.failedCount.toLocaleString("en-PK")}</dd>
              </div>
            ) : null}
          </>
        ) : null}
      </dl>
    </div>
  );
}

const TAX_PRESETS = [0, 8, 9, 10] as const;

export function WhatsAppCostPanel({
  month,
  onMonth,
  loader,
  exporter,
  onSaveExchangeRate,
  onViewDay,
  companyName,
}: {
  month: string;
  onMonth: (month: string) => void;
  loader: (input: { month?: string; forceRefresh?: boolean }) => Promise<WhatsAppMonthlyCostReport>;
  /** Builds the Excel workbook server-side for the month. Omit to hide the export button. */
  exporter?: (input: { month?: string }) => Promise<{ base64: string; filename: string }>;
  onSaveExchangeRate?: (
    rate: number,
    intlTaxPct?: number,
  ) => Promise<{ ok: boolean; rate: number; intlTaxPct?: number }>;
  /** Opens Delivery history filtered to one day (YYYY-MM-DD). */
  onViewDay?: (date: string) => void;
  companyName?: string;
}) {
  const canEditPricing = Boolean(onSaveExchangeRate);
  const [report, setReport] = useState<WhatsAppMonthlyCostReport | null>(null);
  const reportRef = useRef<WhatsAppMonthlyCostReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [chartMode, setChartMode] = useState<ChartMode>("daily");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [rateDraft, setRateDraft] = useState("");
  const [taxDraft, setTaxDraft] = useState("");
  const [savingRate, setSavingRate] = useState(false);
  const [exporting, setExporting] = useState(false);
  const generation = useRef(0);
  const dayPanelRef = useRef<HTMLDivElement | null>(null);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [showAllMarkets, setShowAllMarkets] = useState(false);
  const [flags, setFlags] = useState<Record<string, string>>({});
  const countryCodes = report?.byCountry.map((row) => row.countryCode).join(",") ?? "";

  useEffect(() => {
    if (!countryCodes) return;
    let cancelled = false;
    loadCountryFlags(countryCodes.split(","))
      .then((next) => {
        if (!cancelled) setFlags((prev) => ({ ...prev, ...next }));
      })
      .catch(() => {
        /* keep initials avatar */
      });
    return () => {
      cancelled = true;
    };
  }, [countryCodes]);
  const [displayCurrency, setDisplayCurrencyState] = useState<DisplayCurrency>("USD");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DISPLAY_CURRENCY_KEY);
      if (saved === "USD" || saved === "PKR") setDisplayCurrencyState(saved);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const setDisplayCurrency = useCallback((next: DisplayCurrency) => {
    setDisplayCurrencyState(next);
    try {
      window.localStorage.setItem(DISPLAY_CURRENCY_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const fetchReport = useCallback(
    async (targetMonth: string, forceRefresh = false) => {
      const reqId = ++generation.current;
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      setError("");
      try {
        const next = await loader({
          month: targetMonth || undefined,
          forceRefresh,
        });
        if (reqId !== generation.current) return;
        reportRef.current = next;
        setReport(next);
        setSelectedDay(null);
        setRateDraft(String(next.usdToPkrRate));
        setTaxDraft(String(next.intlTaxPct));
      } catch (err) {
        if (reqId !== generation.current) return;
        const msg = errorText(err);
        if (forceRefresh && reportRef.current) toast.error(msg);
        else setError(msg);
      } finally {
        if (reqId === generation.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [loader],
  );

  useEffect(() => {
    void fetchReport(month, false);
  }, [fetchReport, month]);

  async function handleSaveRate() {
    if (!onSaveExchangeRate) return;
    const parsedRate = Number(rateDraft);
    if (!Number.isFinite(parsedRate) || parsedRate < 50 || parsedRate > 2000) {
      toast.error("Enter a USD to PKR rate between 50 and 2,000.");
      return;
    }
    const parsedTax = Number(taxDraft);
    if (!Number.isFinite(parsedTax) || parsedTax < 0 || parsedTax > 50) {
      toast.error("Enter an international transaction tax between 0% and 50%.");
      return;
    }
    setSavingRate(true);
    try {
      const res = await onSaveExchangeRate(parsedRate, parsedTax);
      if (res.ok) {
        const savedTax = res.intlTaxPct ?? parsedTax;
        toast.success(
          savedTax > 0
            ? `Saved pricing: 1 USD = PKR ${res.rate} (+${savedTax}% intl. tax)`
            : `Saved pricing: 1 USD = PKR ${res.rate} (0% intl. tax)`,
        );
        setDrawerOpen(false);
        await fetchReport(month, false);
      }
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSavingRate(false);
    }
  }

  function openPricingDrawer() {
    if (!report) return;
    setRateDraft(String(report.usdToPkrRate));
    setTaxDraft(String(report.intlTaxPct));
    setDrawerOpen(true);
  }

  async function exportExcel() {
    if (!report || !exporter || exporting) return;
    setExporting(true);
    try {
      const file = await exporter({ month: report.month });
      const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
      const link = document.createElement("a");
      link.href = url;
      link.download = file.filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setExporting(false);
    }
  }

  if (loading && !report && !error) {
    return <CostPanelSkeleton />;
  }

  if (error && !report) {
    return (
      <div className="rounded-3xl bg-card">
        <BillingState
          error
          title="Could not load WhatsApp API cost"
          detail={error}
          onRetry={() => void fetchReport(month, false)}
        />
      </div>
    );
  }

  if (!report) return null;

  const taxPct = report.currency === "USD" ? report.intlTaxPct : 0;
  const canToggleCurrency = report.currency === "USD";
  const showPkr = canToggleCurrency && displayCurrency === "PKR";
  const rateWithTax = report.usdToPkrRate * (1 + taxPct / 100);

  /** Formats an amount in the report currency; PKR view swaps primary and secondary. */
  const fmt = (amount: number): Money => {
    const parts = convertCostAmounts(amount, report.currency, report.usdToPkrRate, taxPct);
    if (showPkr && parts.pkrAmount !== null) {
      return {
        primary: formatPkrCost(parts.pkrAmount),
        secondary: parts.usdAmount !== null ? formatUsdCost(parts.usdAmount) : null,
      };
    }
    return { primary: parts.primaryFormatted, secondary: parts.secondaryFormatted };
  };
  const fmtUnit = (amount: number) =>
    showPkr ? formatPkrCost(amount * rateWithTax) : report.currency === "USD" ? formatUsdUnitRate(amount) : fmt(amount).primary;
  const secondaryLabel = showPkr
    ? "USD"
    : report.currency === "USD" && taxPct > 0
      ? `PKR (incl. ${taxPct}% tax)`
      : "PKR equiv.";
  const pkrTaxNote = taxPct > 0 && !showPkr ? ` (incl. ${taxPct}% tax)` : "";

  const costSoFar = fmt(report.costToDate);
  const projectedTotal = report.isCurrentMonth ? report.projectedMonthTotal : report.costToDate;
  const projectedEom = fmt(report.isCurrentMonth ? report.projectedMonthTotal : report.dailyRunRate);
  const dailyPace = fmt(report.dailyRunRate);
  const prevTotal = report.previousMonth ? fmt(report.previousMonth.totalCost) : null;
  const avgCost = report.totals.billable > 0 ? report.costToDate / report.totals.billable : 0;
  const prevAvgCost =
    report.previousMonth && report.previousMonth.billableCount > 0
      ? report.previousMonth.totalCost / report.previousMonth.billableCount
      : null;
  const avgDeltaPct =
    prevAvgCost && prevAvgCost > 0 && avgCost > 0 ? Math.round(((avgCost - prevAvgCost) / prevAvgCost) * 100) : null;

  const elapsedPct = Math.min(
    100,
    Math.max(0, Math.round((report.dayOfMonth / Math.max(1, report.totalDaysInMonth)) * 100)),
  );
  const remainingDaysCount = Math.max(0, report.totalDaysInMonth - report.dayOfMonth);
  const hasAnyChartData =
    report.costToDate > 0 || report.totals.billable > 0 || report.totals.free > 0 || report.totals.failed > 0;
  const shortMonth = report.monthLabel.split(" ")[0] ?? report.monthLabel;

  const scopeLabel =
    report.accountSource === "own"
      ? [
          "Own WABA",
          report.displayPhoneNumber || undefined,
          report.wabaScope === "waba_wide" && report.source !== "erp_estimated"
            ? "All numbers on WABA"
            : undefined,
        ]
          .filter(Boolean)
          .join(" · ")
      : "Shared Amekit Sales and Collect WhatsApp · Organization usage";

  const activeMonthValue = month || report.selectableMonths[0]?.value || report.month;

  // ---- Drill-down: what drove the spend
  const dailyActual = report.dailySeries.filter((pt) => !pt.isProjected);
  const dailyAverage = report.costToDate / Math.max(1, report.elapsedDays || dailyActual.length || 1);
  const topDays = [...dailyActual]
    .filter((pt) => (pt.actualCost ?? 0) > 0)
    .sort((a, b) => (b.actualCost ?? 0) - (a.actualCost ?? 0))
    .slice(0, 4);
  const peakDay = topDays[0] ?? null;

  const defaultDay =
    (report.isCurrentMonth
      ? (dailyActual.find((pt) => pt.isToday) ?? dailyActual[dailyActual.length - 1])
      : peakDay) ?? report.dailySeries[0];
  const activePoint =
    report.dailySeries.find((pt) => pt.day === selectedDay) ?? defaultDay ?? null;
  const activeValue = activePoint
    ? activePoint.isProjected
      ? (activePoint.projectedCost ?? 0)
      : (activePoint.actualCost ?? 0)
    : 0;
  const activeMultiple = dailyAverage > 0 ? activeValue / dailyAverage : 0;
  const activeShare = report.costToDate > 0 ? Math.round((activeValue / report.costToDate) * 100) : 0;
  const activeMessages = activePoint ? activePoint.billableCount : 0;
  const activeHasTraffic = activePoint
    ? activePoint.billableCount + activePoint.freeCount + activePoint.failedCount > 0
    : false;
  const activeIndex = activePoint ? report.dailySeries.findIndex((pt) => pt.day === activePoint.day) : -1;

  let activeNote = "";
  if (activePoint) {
    if (activePoint.isProjected) {
      activeNote = "Estimate from your average daily pace. Actual cost depends on what is sent.";
    } else if (!activeHasTraffic) {
      activeNote = "No WhatsApp API messages were sent this day.";
    } else if (activeValue === 0) {
      activeNote = "Only free or failed messages this day, so nothing was billed.";
    } else if (activeMultiple >= 3) {
      activeNote = `Spike: ${activeMultiple.toFixed(1)}× the daily average. ${activeShare}% of the month's spend came from this day. Large send runs from the Monthly or To remind tabs are the usual cause.`;
    } else {
      activeNote = `Routine day. ${activeShare}% of the month's spend.`;
    }
  }

  const topCountry = report.byCountry[0] ?? null;
  const visibleCountries = showAllMarkets ? report.byCountry : report.byCountry.slice(0, 5);
  const maxCountryShare = Math.max(1, ...report.byCountry.map((row) => row.sharePct));

  // ---- Previous month label
  const prevShort = report.previousMonth
    ? (report.previousMonth.monthLabel.split(" ")[0] ?? report.previousMonth.monthLabel)
    : "";

  const showDriver = (day: number) => {
    setSelectedDay(day);
    window.requestAnimationFrame(() => {
      dayPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  const axisTick = (v: number) => {
    const n = Number(v);
    if (showPkr) {
      const pkr = n * rateWithTax;
      return pkr >= 1000 ? `${(pkr / 1000).toFixed(pkr >= 10000 ? 0 : 1).replace(".0", "")}k` : `${Math.round(pkr)}`;
    }
    if (report.currency === "PKR") return `${Math.round(n)}`;
    return `$${n >= 10 ? Math.round(n) : n.toFixed(2)}`;
  };

  const CATEGORY_DOT: Record<string, string> = {
    utility: "var(--color-chart-sales)",
    marketing: "var(--color-violet-deep)",
    authentication: "var(--color-warning-ink)",
    service: "var(--color-lime-strong)",
  };
  const allowancePct = Math.min(
    100,
    Math.round((report.freeServiceAllowance.used / Math.max(1, report.freeServiceAllowance.limit)) * 100),
  );

  return (
    <section
      className="flex min-w-0 flex-col gap-4 [zoom:0.95]"
      aria-label="WhatsApp API cost"
      aria-busy={loading || refreshing}
    >
      {/* Controls bar */}
      <div className="rounded-3xl bg-card p-3 md:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <ErpDropdown
              aria-label="Billing month"
              value={activeMonthValue}
              options={report.selectableMonths.map((item) => ({
                value: item.value,
                label: item.isCurrent ? `${item.label} (Current)` : item.label,
              }))}
              onChange={(next) => onMonth(next)}
              className={cn(CONTROL, "w-auto! min-w-44 max-md:w-full!")}
              disabled={loading || refreshing}
              compact
            />
            <SourceBadge source={report.source} />
            <span className="text-xs text-muted-foreground">{scopeLabel}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 max-md:w-full max-md:justify-between">
            {canToggleCurrency ? (
              <div
                role="group"
                aria-label="Display currency"
                className="inline-flex rounded-full bg-[var(--color-field)] p-1"
              >
                {(["USD", "PKR"] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={displayCurrency === code}
                    onClick={() => setDisplayCurrency(code)}
                    className={cn(
                      "min-h-9 min-w-12 cursor-pointer rounded-full px-3 text-xs font-medium transition-colors md:min-h-8",
                      displayCurrency === code
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {code}
                  </button>
                ))}
              </div>
            ) : null}
            {canEditPricing ? (
              <BillingButton onClick={openPricingDrawer} className="text-xs">
                <SlidersHorizontal className="size-3.5" aria-hidden />
                <span>
                  1 USD = PKR {report.usdToPkrRate.toLocaleString("en-PK")}
                  {taxPct > 0 ? ` · +${taxPct}% tax` : ""}
                </span>
              </BillingButton>
            ) : (
              <span className="inline-flex h-10 items-center rounded-xl bg-[var(--color-field)] px-3 text-xs font-medium tabular-nums text-muted-foreground">
                1 USD = PKR {report.usdToPkrRate.toLocaleString("en-PK")}
                {taxPct > 0 ? ` · +${taxPct}% tax` : ""}
              </span>
            )}
            <div className="flex items-center gap-2">
              <BillingButton
                icon
                aria-label="Refresh cost data"
                title="Refresh cost data"
                disabled={loading || refreshing}
                onClick={() => void fetchReport(month, true)}
              >
                <RefreshCw
                  className={cn("size-4", (loading || refreshing) && "animate-spin motion-reduce:animate-none")}
                />
              </BillingButton>
              {exporter ? (
                <BillingButton
                  icon
                  aria-label="Export Excel report"
                  title="Export Excel report (summary, daily ledger, markets, charts)"
                  disabled={loading || refreshing || exporting}
                  onClick={() => void exportExcel()}
                  className="md:w-auto md:px-3"
                >
                  <FileSpreadsheet
                    className={cn("size-4", exporting && "animate-pulse motion-reduce:animate-none")}
                    aria-hidden
                  />
                  <span className="hidden md:inline">{exporting ? "Preparing…" : "Export Excel"}</span>
                </BillingButton>
              ) : null}
              <BillingButton
                icon
                aria-label={canEditPricing ? "Pricing settings & rate card" : "WhatsApp API pricing & rate card"}
                title={canEditPricing ? "Pricing settings & rate card" : "WhatsApp API pricing & rate card"}
                onClick={openPricingDrawer}
              >
                <Info className="size-4" aria-hidden />
              </BillingButton>
            </div>
          </div>
        </div>
      </div>

      {report.metaFallbackReason ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-[var(--color-warning-ink)]/20 bg-[var(--color-warning-soft)] px-4 py-3 text-xs leading-relaxed text-[var(--color-warning-ink)]"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{report.metaFallbackReason}</span>
        </div>
      ) : null}

      {report.isCurrentMonth && report.earlyMonthEstimate ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl bg-card px-4 py-3 text-xs leading-relaxed text-muted-foreground"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Early-month estimate (day {report.dayOfMonth} of {report.totalDaysInMonth}). End-of-month projections
            stabilize as more days of traffic are recorded.
          </span>
        </div>
      ) : null}

      {/* Hero spend card + stat cards */}
      <div className="grid min-w-0 gap-3 md:gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="erp-card-tone-lime flex min-w-0 flex-col gap-5 rounded-3xl bg-[var(--color-lime)] p-5 text-[var(--color-ink)] md:p-6">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium opacity-80">
              {report.isCurrentMonth ? "Spent this month" : "Month total"}
            </span>
            <span className="rounded-full bg-white/60 px-2.5 py-1 text-[11px] font-semibold tabular-nums dark:bg-black/20">
              {report.isCurrentMonth ? `${shortMonth} 1–${report.dayOfMonth}` : report.monthLabel}
            </span>
          </div>
          <div>
            <p className="text-4xl font-bold leading-none tracking-tight tabular-nums md:text-5xl">
              {costSoFar.primary}
            </p>
            {costSoFar.secondary ? (
              <p className="mt-2 text-sm tabular-nums opacity-80">
                {costSoFar.secondary}
                {pkrTaxNote}
              </p>
            ) : null}
          </div>
          {report.isCurrentMonth ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs tabular-nums opacity-85">
                <span>
                  Day {report.dayOfMonth} of {report.totalDaysInMonth} ({elapsedPct}% elapsed)
                </span>
                <span>Projected {projectedEom.primary}</span>
              </div>
              <div
                role="img"
                aria-label={`Spent ${costSoFar.primary} so far, projected ${projectedEom.primary} for the month`}
                className="relative h-3.5 overflow-hidden rounded-full bg-white/65 dark:bg-black/25"
              >
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[var(--color-violet-soft)]"
                  style={{ width: "100%" }}
                />
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[var(--color-chart-sales)] transition-[width] duration-300 motion-reduce:transition-none"
                  style={{
                    width: `${Math.min(100, projectedTotal > 0 ? (report.costToDate / projectedTotal) * 100 : 0).toFixed(1)}%`,
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] opacity-85">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm bg-[var(--color-chart-sales)]" aria-hidden />
                  Spent
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm bg-[var(--color-violet-soft)]" aria-hidden />
                  Projected rest of month
                </span>
              </div>
            </div>
          ) : null}
          {report.isCurrentMonth ? (
            <div className="mt-auto grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-white/55 px-3.5 py-3 dark:bg-black/20">
                <p className="text-[11px] opacity-80">Days left</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums">{remainingDaysCount}</p>
              </div>
              <div className="rounded-2xl bg-white/55 px-3.5 py-3 dark:bg-black/20">
                <p className="text-[11px] opacity-80">Current pace</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums">
                  {dailyPace.primary}
                  <span className="text-xs font-medium opacity-80"> /day</span>
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-auto rounded-2xl bg-white/55 px-3.5 py-3 text-xs dark:bg-black/20">
              Daily average{" "}
              <strong className="font-semibold tabular-nums">{dailyPace.primary}</strong> over{" "}
              {report.totalDaysInMonth} days.
            </div>
          )}
        </div>

        <div className="grid min-w-0 grid-cols-2 gap-3 md:gap-4">
          <KpiCard
            alignedMetric
            compact
            tone={report.isCurrentMonth ? "violet" : "white"}
            title={report.isCurrentMonth ? "Projected month-end" : "Daily average"}
            value={projectedEom.primary}
            delta={report.previousMonth?.deltaPct ?? undefined}
            hint={
              report.isCurrentMonth
                ? [projectedEom.secondary, `${remainingDaysCount}d left`].filter(Boolean).join(" · ")
                : [projectedEom.secondary, `${report.totalDaysInMonth} days`].filter(Boolean).join(" · ")
            }
            icon={TrendingUp}
            className="border-0!"
          />
          <KpiCard
            alignedMetric
            compact
            title="Billable messages"
            value={report.totals.billable.toLocaleString("en-PK")}
            hint={`${report.totals.free.toLocaleString("en-PK")} free · ${report.totals.failed.toLocaleString("en-PK")} failed ($0)`}
            icon={MessagesSquare}
            className="border-0!"
          />
          <KpiCard
            alignedMetric
            compact
            title="Avg cost per message"
            value={avgCost > 0 ? fmtUnit(avgCost) : "—"}
            delta={avgDeltaPct ?? undefined}
            hint={prevAvgCost ? `${prevShort} ${fmtUnit(prevAvgCost)}` : "No prior month to compare"}
            icon={CircleDollarSign}
            className="border-0!"
          />
          <KpiCard
            alignedMetric
            compact
            title={prevShort ? `Last month (${prevShort})` : "Last month"}
            value={prevTotal ? prevTotal.primary : fmt(0).primary}
            hint={
              report.previousMonth
                ? [prevTotal?.secondary, `${report.previousMonth.billableCount.toLocaleString("en-PK")} billable`]
                    .filter(Boolean)
                    .join(" · ")
                : "No prior month data"
            }
            icon={CalendarDays}
            className="border-0!"
          />
        </div>
      </div>

      {/* Chart + day detail */}
      <div className="flex min-w-0 flex-col gap-3 md:gap-4">
        <div className="min-w-0 rounded-3xl bg-card p-4 md:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h2 className="text-base font-medium text-foreground">
                {chartMode === "cumulative"
                  ? "Cumulative spend"
                  : report.isCurrentMonth
                    ? "Daily spend & month-end projection"
                    : `Daily spend · ${report.monthLabel}`}
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {report.isCurrentMonth
                  ? `Actual MTD ${costSoFar.primary}${costSoFar.secondary ? ` (${costSoFar.secondary})` : ""} · Projected remaining +${fmt(report.projectedRemaining).primary}`
                  : `Final monthly total ${costSoFar.primary}${costSoFar.secondary ? ` (${costSoFar.secondary})` : ""} across ${report.totalDaysInMonth} days`}
              </p>
            </div>
            <div
              role="group"
              aria-label="Chart mode"
              className="inline-flex rounded-full bg-[var(--color-field)] p-1"
            >
              {(
                [
                  { id: "daily", label: "Daily" },
                  { id: "cumulative", label: "Cumulative" },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={chartMode === option.id}
                  onClick={() => setChartMode(option.id)}
                  className={cn(
                    "min-h-9 cursor-pointer rounded-full px-3.5 text-xs font-medium transition-colors md:min-h-8",
                    chartMode === option.id
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {report.isCurrentMonth ? (
            <div className="mt-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  Day {report.dayOfMonth} of {report.totalDaysInMonth} ({elapsedPct}% elapsed)
                </span>
                <span className="tabular-nums">
                  Projected total: <strong className="font-semibold text-foreground">{projectedEom.primary}</strong>
                  {projectedEom.secondary ? ` (${projectedEom.secondary})` : ""}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Month elapsed progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={elapsedPct}
                className="h-2 overflow-hidden rounded-full bg-[var(--color-field)]"
              >
                <div
                  className="h-full rounded-full bg-[var(--color-chart-sales)] transition-[width] duration-300 motion-reduce:transition-none"
                  style={{ width: `${elapsedPct}%` }}
                />
              </div>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-sm"
                style={{ backgroundColor: "var(--color-chart-sales)" }}
                aria-hidden
              />
              {chartMode === "daily" ? "Actual daily spend" : "Cumulative actual"}
            </span>
            {report.isCurrentMonth ? (
              <span className="inline-flex items-center gap-1.5">
                {chartMode === "daily" ? (
                  <span
                    className="size-2.5 rounded-sm"
                    style={{ backgroundColor: "var(--color-violet-soft)" }}
                    aria-hidden
                  />
                ) : (
                  <span className="w-4 border-t-2 border-dashed border-[var(--color-violet-deep)]" aria-hidden />
                )}
                {chartMode === "daily" ? "Projected daily pace" : "Projected cumulative"}
              </span>
            ) : null}
            {chartMode === "daily" && dailyAverage > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t-2 border-dashed border-muted-foreground" aria-hidden />
                Daily average
              </span>
            ) : null}
            {chartMode === "daily" && hasAnyChartData ? <span>Select a bar to inspect that day</span> : null}
            {report.totals.unconfirmedSent > 0 ? (
              <span className="text-[11px] text-muted-foreground">
                · {report.totals.unconfirmedSent.toLocaleString("en-PK")} sent pending delivery receipt
              </span>
            ) : null}
          </div>

          <div className="mt-3">
            {!hasAnyChartData ? (
              <div
                role="status"
                className="flex min-h-[220px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)]/40 px-4 py-8 text-center"
              >
                <p className="text-sm font-medium text-foreground">No WhatsApp API activity in {report.monthLabel}</p>
                <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
                  Outbound templates, billing reminders, and inbox replies sent by{" "}
                  {companyName || "this organization"} in {report.monthLabel} will appear here with USD and PKR
                  totals.
                </p>
              </div>
            ) : (
              <ChartContainer
                config={CHART_CONFIG}
                className="aspect-auto h-[240px] w-full md:h-[290px]"
                role="img"
                aria-label={`WhatsApp API ${chartMode} cost chart for ${report.monthLabel}`}
              >
                {chartMode === "daily" ? (
                  <ChartBarChart
                    data={report.dailySeries}
                    margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border/50" />
                    <XAxis
                      dataKey="day"
                      tick={{ fill: "var(--color-ink-3)", fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      tick={{ fill: "var(--color-ink-3)", fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={48}
                      tickFormatter={axisTick}
                    />
                    <ChartTooltip
                      cursor={{ fill: "color-mix(in oklab, var(--color-ink) 4%, transparent)" }}
                      content={<CostTooltip mode="daily" fmt={fmt} secondaryLabel={secondaryLabel} />}
                    />
                    {report.isCurrentMonth || dailyAverage > 0 ? (
                      <ReferenceLine
                        y={dailyAverage}
                        stroke="var(--color-ink-3)"
                        strokeDasharray="4 4"
                        strokeOpacity={0.7}
                      />
                    ) : null}
                    <Bar
                      dataKey="actualCost"
                      stackId="day"
                      fill="var(--color-chart-sales)"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={24}
                      cursor="pointer"
                      onClick={(_: unknown, index: number) => {
                        const pt = report.dailySeries[index];
                        if (pt) setSelectedDay(pt.day);
                      }}
                    >
                      {report.dailySeries.map((pt) => (
                        <Cell
                          key={pt.day}
                          fill="var(--color-chart-sales)"
                          stroke={pt.day === activePoint?.day ? "var(--color-ink-solid)" : "none"}
                          strokeWidth={pt.day === activePoint?.day ? 2 : 0}
                        />
                      ))}
                    </Bar>
                    {report.isCurrentMonth ? (
                      <Bar
                        dataKey="projectedCost"
                        stackId="day"
                        fill="var(--color-violet-soft)"
                        radius={[5, 5, 0, 0]}
                        maxBarSize={24}
                        cursor="pointer"
                        onClick={(_: unknown, index: number) => {
                          const pt = report.dailySeries[index];
                          if (pt) setSelectedDay(pt.day);
                        }}
                      />
                    ) : null}
                  </ChartBarChart>
                ) : (
                  <ChartComposedChart
                    data={report.dailySeries}
                    margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border/50" />
                    <XAxis
                      dataKey="day"
                      tick={{ fill: "var(--color-ink-3)", fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      tick={{ fill: "var(--color-ink-3)", fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={48}
                      tickFormatter={axisTick}
                    />
                    <ChartTooltip
                      cursor={{ stroke: "var(--color-border-subtle)" }}
                      content={<CostTooltip mode="cumulative" fmt={fmt} secondaryLabel={secondaryLabel} />}
                    />
                    <Line
                      type="monotone"
                      dataKey="cumulativeActual"
                      stroke="var(--color-chart-sales)"
                      strokeWidth={2.5}
                      dot={false}
                      connectNulls={false}
                    />
                    {report.isCurrentMonth ? (
                      <Line
                        type="monotone"
                        dataKey="cumulativeProjected"
                        stroke="var(--color-violet-deep)"
                        strokeWidth={2}
                        strokeDasharray="5 5"
                        dot={false}
                        connectNulls={false}
                      />
                    ) : null}
                  </ChartComposedChart>
                )}
              </ChartContainer>
            )}
          </div>
        </div>

        {/* Day detail + biggest days */}
        <div className="grid min-w-0 gap-3 md:gap-4 lg:grid-cols-2 lg:items-stretch">
          {activePoint && hasAnyChartData ? (
            <div
              ref={dayPanelRef}
              aria-live="polite"
              className="flex scroll-mt-4 flex-col gap-4 rounded-3xl bg-[var(--color-forest)] p-5 text-[var(--color-on-forest)] md:p-6"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label="Previous day"
                    disabled={activeIndex <= 0}
                    onClick={() => {
                      const prev = report.dailySeries[activeIndex - 1];
                      if (prev) setSelectedDay(prev.day);
                    }}
                    className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-white/10 disabled:cursor-default disabled:opacity-30"
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                  </button>
                  <span className="truncate text-sm font-semibold">
                    {dayLabel(activePoint)}
                  </span>
                  <button
                    type="button"
                    aria-label="Next day"
                    disabled={activeIndex < 0 || activeIndex >= report.dailySeries.length - 1}
                    onClick={() => {
                      const next = report.dailySeries[activeIndex + 1];
                      if (next) setSelectedDay(next.day);
                    }}
                    className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-white/10 disabled:cursor-default disabled:opacity-30"
                  >
                    <ChevronRight className="size-4" aria-hidden />
                  </button>
                </div>
                <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold">
                  {activePoint.isProjected ? "Projected" : activePoint.isToday ? "Today" : "Actual"}
                </span>
              </div>
              <div>
                <p className="text-3xl font-bold leading-tight tracking-tight tabular-nums md:text-4xl">
                  {fmt(activeValue).primary}
                </p>
                {fmt(activeValue).secondary ? (
                  <p className="mt-1 text-xs tabular-nums opacity-75">{fmt(activeValue).secondary}</p>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-white/10 px-3.5 py-3">
                  <p className="text-[11px] opacity-75">Billable messages</p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums">
                    {activePoint.isProjected ? "—" : activeMessages.toLocaleString("en-PK")}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/10 px-3.5 py-3">
                  <p className="text-[11px] opacity-75">vs daily average</p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums">
                    {activeValue === 0 ? "0×" : `${activeMultiple.toFixed(1)}×`}
                  </p>
                </div>
              </div>
              <p className="text-xs leading-relaxed opacity-90">{activeNote}</p>
              {onViewDay && !activePoint.isProjected && activeHasTraffic ? (
                <button
                  type="button"
                  onClick={() => onViewDay(activePoint.date)}
                  className="mt-auto inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--color-lime)] px-4 text-sm font-semibold text-[var(--color-ink-solid)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98] motion-reduce:transition-none"
                >
                  View messages sent this day
                  <ArrowRight className="size-4" aria-hidden />
                </button>
              ) : null}
            </div>
          ) : null}

          {topDays.length > 0 ? (
            <div className="rounded-3xl bg-card p-4 md:p-5 lg:h-full">
              <h3 className="text-sm font-medium text-foreground">Biggest days</h3>
              <ul className="mt-3 flex flex-col gap-1">
                {topDays.map((pt, i) => {
                  const cost = pt.actualCost ?? 0;
                  const active = pt.day === activePoint?.day;
                  return (
                    <li key={pt.day}>
                      <button
                        type="button"
                        aria-label={`Inspect ${pt.label}`}
                        aria-pressed={active}
                        onClick={() => showDriver(pt.day)}
                        className={cn(
                          "flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-[var(--color-field)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          active && "bg-[var(--color-field)]",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                            i < 2
                              ? "bg-[var(--color-forest)] text-[var(--color-on-forest)]"
                              : "bg-[var(--color-field)] text-muted-foreground",
                          )}
                        >
                          {i + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-foreground">{dayLabel(pt)}</span>
                          <span className="mt-0.5 block text-[11px] tabular-nums text-muted-foreground">
                            {pt.billableCount.toLocaleString("en-PK")} messages ·{" "}
                            {Math.round((cost / Math.max(report.costToDate, 0.0001)) * 100)}% of month
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                          {fmt(cost).primary}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      </div>

      {/* Category + market breakdown */}
      <div className="grid min-w-0 gap-3 md:gap-4 lg:grid-cols-2 lg:items-stretch">
        <div className="min-w-0 rounded-3xl bg-card p-4 md:p-5">
          <div className="flex items-start gap-2.5">
            <div>
              <h3 className="text-sm font-medium text-foreground">By message category</h3>
            </div>
          </div>

          <div
            role="img"
            aria-label={`Spend share by category: ${report.byCategory
              .filter((row) => row.sharePct > 0)
              .map((row) => `${row.label} ${row.sharePct}%`)
              .join(", ") || "no spend"}`}
            className="mt-4 flex h-3.5 overflow-hidden rounded-full bg-[var(--color-field)]"
          >
            {report.byCategory
              .filter((row) => row.sharePct > 0)
              .map((row) => (
                <div
                  key={row.category}
                  style={{ width: `${row.sharePct}%`, backgroundColor: CATEGORY_DOT[row.category] }}
                />
              ))}
          </div>

          <ul className="mt-3 flex flex-col">
            {report.byCategory.map((row) => {
              const cost = fmt(row.cost);
              return (
                <li
                  key={row.category}
                  className="flex items-center gap-3 border-t border-[var(--color-border-subtle)] px-1 py-3 first:border-t-0"
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: CATEGORY_DOT[row.category] }}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">{row.label}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{row.description}</p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="text-sm font-medium text-foreground">{cost.primary}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {row.billableCount.toLocaleString("en-PK")} billable
                      {row.freeCount > 0 ? ` · ${row.freeCount.toLocaleString("en-PK")} free` : ""} · {row.sharePct}%
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-2 space-y-2 rounded-2xl bg-[var(--color-field)] px-4 py-3.5">
            <div className="flex flex-wrap justify-between gap-x-3 text-xs">
              <span className="font-medium text-foreground">Free service conversations</span>
              <span className="tabular-nums text-muted-foreground">
                {report.freeServiceAllowance.used.toLocaleString("en-PK")} of{" "}
                {report.freeServiceAllowance.limit.toLocaleString("en-PK")} used
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Free service allowance used"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={allowancePct}
              className="h-2 overflow-hidden rounded-full bg-card"
            >
              <div className="h-full rounded-full bg-[var(--color-chart-sales)]" style={{ width: `${allowancePct}%` }} />
            </div>
          </div>
        </div>

        <div className="min-w-0 rounded-3xl bg-card p-4 md:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div>
                <h3 className="text-sm font-medium text-foreground">By recipient market</h3>
              </div>
            </div>
            {report.byCountry.length > 0 ? (
              <span className="shrink-0 rounded-full bg-[var(--color-field)] px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                {report.byCountry.length} {report.byCountry.length === 1 ? "market" : "markets"}
              </span>
            ) : null}
          </div>

          {report.byCountry.length === 0 ? (
            <div className="flex min-h-[180px] flex-col items-center justify-center px-5 py-10 text-center">
              <p className="text-sm font-medium text-foreground">No recipient markets yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Delivered messages by country will populate here.
              </p>
            </div>
          ) : (
            <>
              <ul className="mt-3 flex flex-col">
                {visibleCountries.map((row) => {
                  const cost = fmt(row.cost);
                  return (
                    <li
                      key={row.countryCode}
                      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--color-border-subtle)] px-1 py-3 first:border-t-0"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--color-field)] text-[11px] font-bold text-muted-foreground">
                        {flags[row.countryCode.toUpperCase()] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={flags[row.countryCode.toUpperCase()]}
                            alt=""
                            loading="lazy"
                            className="size-full object-cover"
                          />
                        ) : (
                          row.countryCode
                        )}
                      </span>
                      <div className="min-w-0 flex-1 basis-32">
                        <p className="text-sm font-medium text-foreground">{row.countryName}</p>
                        <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                          {row.billableCount.toLocaleString("en-PK")} billable
                          {row.freeCount > 0 ? ` · +${row.freeCount.toLocaleString("en-PK")} free` : ""}
                        </p>
                      </div>
                      <div className="flex min-w-24 flex-1 basis-28 items-center gap-2 max-sm:order-last max-sm:basis-full">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--color-field)]">
                          <div
                            className="h-full rounded-full bg-[var(--color-chart-sales)]"
                            style={{ width: `${Math.max(2, (row.sharePct / maxCountryShare) * 100)}%` }}
                          />
                        </div>
                        <span className="w-9 text-right text-[11px] font-medium tabular-nums text-muted-foreground">
                          {row.sharePct < 1 ? "<1%" : `${row.sharePct}%`}
                        </span>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="text-sm font-medium text-foreground">{cost.primary}</p>
                        {cost.secondary ? (
                          <p className="mt-0.5 text-[11px] text-muted-foreground">{cost.secondary}</p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {report.byCountry.length > 5 ? (
                <div className="mt-2 flex justify-center">
                  <BillingButton
                    aria-expanded={showAllMarkets}
                    onClick={() => setShowAllMarkets((v) => !v)}
                    className="text-xs"
                  >
                    {showAllMarkets ? "Show top 5 only" : `Show all ${report.byCountry.length} markets`}
                  </BillingButton>
                </div>
              ) : null}
              {topCountry && topCountry.sharePct >= 90 && report.byCountry.length > 1 ? (
                <p className="mt-3 rounded-2xl bg-[var(--color-field)] px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                  {topCountry.countryName} is {topCountry.sharePct}% of spend. The other{" "}
                  {report.byCountry.length - 1} markets are international numbers billed at their own Meta rates.
                </p>
              ) : null}
            </>
          )}
        </div>
      </div>

      {/* Methodology & USD -> PKR Rate Drawer */}
      <BillingDrawer
        open={drawerOpen}
        onClose={() => {
          if (!savingRate) setDrawerOpen(false);
        }}
        busy={savingRate}
        title="WhatsApp API pricing & rate"
        description={
          canEditPricing
            ? "Exchange rate settings, calculation method, and Meta per-message rates."
            : "Conversion rate, international tax, calculation method, and Meta per-message rates."
        }
        footer={
          <div className="flex justify-end gap-2">
            <BillingButton disabled={savingRate} onClick={() => setDrawerOpen(false)}>
              Close
            </BillingButton>
            {canEditPricing ? (
              <BillingButton primary disabled={savingRate} onClick={() => void handleSaveRate()}>
                {savingRate ? "Saving…" : "Save pricing settings"}
              </BillingButton>
            ) : null}
          </div>
        }
      >
        <div className="space-y-6">
          {canEditPricing ? (
            <>
              <BillingField
                label="USD to PKR exchange rate"
                htmlFor="whatsapp-usd-pkr-rate"
                hint={`Base exchange rate used to convert ${report.currency} to PKR. Range: 50 – 2,000.`}
              >
                <input
                  id="whatsapp-usd-pkr-rate"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min={50}
                  max={2000}
                  value={rateDraft}
                  onChange={(e) => setRateDraft(e.target.value)}
                  className={cn(CONTROL, "w-full tabular-nums")}
                />
              </BillingField>

              <BillingField
                label="International transaction tax (%)"
                htmlFor="whatsapp-intl-tax-pct"
                hint={
                  report.currency === "USD"
                    ? `Added to PKR conversions for bank/card international settlement tax. Effective rate: 1 USD = PKR ${(
                        Math.round(
                          (Number(rateDraft) || report.usdToPkrRate) *
                            (1 + Math.max(0, Number(taxDraft) || 0) / 100) *
                            100,
                        ) / 100
                      ).toLocaleString("en-PK")}.`
                    : `Applied only when billing currency is USD. Current WABA currency is ${report.currency}.`
                }
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tax presets">
                    {TAX_PRESETS.map((preset) => {
                      const selectedPreset = Number(taxDraft) === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={selectedPreset}
                          onClick={() => setTaxDraft(String(preset))}
                          className={cn(
                            "min-h-9 cursor-pointer rounded-full border px-3 text-xs font-medium tabular-nums transition-colors",
                            selectedPreset
                              ? "border-transparent bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]"
                              : "border-[var(--color-border-subtle)] bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                          )}
                        >
                          {preset}%{preset === 8 ? " (Default)" : ""}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    id="whatsapp-intl-tax-pct"
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min={0}
                    max={50}
                    value={taxDraft}
                    onChange={(e) => setTaxDraft(e.target.value)}
                    className={cn(CONTROL, "w-full tabular-nums")}
                  />
                </div>
              </BillingField>
            </>
          ) : (
            <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">PKR conversion &amp; tax</p>
                <span className="text-[11px] text-muted-foreground">Managed by platform</span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-[var(--color-field)] px-3 py-2.5">
                  <dt className="text-[11px] text-muted-foreground">USD to PKR rate</dt>
                  <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                    PKR {report.usdToPkrRate.toLocaleString("en-PK")}
                  </dd>
                </div>
                <div className="rounded-xl bg-[var(--color-field)] px-3 py-2.5">
                  <dt className="text-[11px] text-muted-foreground">International txn. tax</dt>
                  <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                    {report.currency === "USD" ? `${report.intlTaxPct}%` : "N/A"}
                  </dd>
                </div>
              </dl>
              {report.currency === "USD" ? (
                <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  Effective conversion rate:{" "}
                  <strong className="font-medium tabular-nums text-foreground">
                    1 USD = PKR{" "}
                    {(
                      Math.round(report.usdToPkrRate * (1 + taxPct / 100) * 100) / 100
                    ).toLocaleString("en-PK")}
                  </strong>{" "}
                  {taxPct > 0
                    ? `(includes ${taxPct}% international transaction tax on PKR amounts).`
                    : "(no international transaction tax applied)."}
                </p>
              ) : (
                <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  Current WABA billing currency is {report.currency}; international USD settlement tax does not apply.
                </p>
              )}
            </div>
          )}

          <div className="space-y-2 rounded-2xl bg-[var(--color-field)] p-4 text-xs leading-relaxed text-muted-foreground">
            <p className="font-semibold text-foreground">How this report works</p>
            <p>
              <strong className="text-foreground">Live Meta billing:</strong> Organizations with their own connected
              Meta WhatsApp Business Account (WABA) pull daily charges directly from Meta&apos;s{" "}
              <code>pricing_analytics</code> API.
            </p>
            <p>
              <strong className="text-foreground">Organization estimate:</strong> Organizations using the shared
              Amekit Sales and Collect WhatsApp number (or partner credit lines) estimate cost from their own deduplicated outbound
              messages (billing reminders, inbox/AI replies, document sends, and alerts) multiplied by Meta&apos;s
              published per-message rates.
            </p>
            <p>
              <strong className="text-foreground">End-of-month projection:</strong>{" "}
              <code>(Cost so far ÷ elapsed days) × total days in month</code>. Failed and queued messages are $0.
              Meta Business Manager&apos;s monthly invoice remains the final billing record (excludes local taxes/VAT).
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-foreground">Meta published USD rate card</p>
              <span className="text-[11px] text-muted-foreground">Effective {report.rateCardEffectiveDate}</span>
            </div>
            <div className="overflow-hidden rounded-2xl border border-[var(--color-border-subtle)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--color-field)] text-[11px] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Market</th>
                    <th className="px-2 py-2 text-right font-medium">Utility</th>
                    <th className="px-2 py-2 text-right font-medium">Auth</th>
                    <th className="px-3 py-2 text-right font-medium">Marketing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)] tabular-nums">
                  {WHATSAPP_RATE_CARD_ROWS.map((row) => (
                    <tr key={row.countryCode}>
                      <td className="px-3 py-2">
                        <span className="font-medium text-foreground">{row.countryName}</span>
                        <span className="ml-1 text-[11px] text-muted-foreground">{row.prefix}</span>
                      </td>
                      <td className="px-2 py-2 text-right">
                        <p>{formatUsdUnitRate(row.utility)}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {formatPkrCost(row.utility * report.usdToPkrRate * (1 + taxPct / 100))}
                        </p>
                      </td>
                      <td className="px-2 py-2 text-right">
                        <p>{formatUsdUnitRate(row.authentication)}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {formatPkrCost(row.authentication * report.usdToPkrRate * (1 + taxPct / 100))}
                        </p>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <p>{formatUsdUnitRate(row.marketing)}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {formatPkrCost(row.marketing * report.usdToPkrRate * (1 + taxPct / 100))}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </BillingDrawer>
    </section>
  );
}
