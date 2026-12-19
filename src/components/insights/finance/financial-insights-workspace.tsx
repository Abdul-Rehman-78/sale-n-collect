"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  FileText,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { generateInsights } from "@/actions/analytics";
import { saveFinanceInsightsView } from "@/actions/financial-insights";
import { ReportExportDialog } from "@/components/insights/report-export-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { pkr, todayIso } from "@/lib/format";
import type { FinanceCompareMode, FinanceKpiKey, FinanceOverviewResponse } from "@/lib/insights/finance/types";
import { isDerivedFiscalYearId } from "@/lib/insights/finance/fiscal-year";
import type { FinancialYear } from "@/types/database";
import { InsightActionQueue } from "./insight-action-queue";
import { FinanceChartsGrid } from "./finance-charts";
import { FinanceDetailPanel, FinanceFilterChips } from "./finance-detail-panel";
import { FinanceInsightsFilterBar } from "./finance-insights-filter-bar";
import { AskYourData } from "./ask-your-data";
import { InsightsKpiCard, type InsightsKpiPrimary } from "./insights-kpi-card";
import { useFinanceFilters } from "./use-finance-filters";

type Props = {
  initialData: FinanceOverviewResponse;
  financialYears: FinancialYear[];
  canGenerateReport: boolean;
  canUseAi: boolean;
  /** Retry needs sale invoice fiscalize permission; the server resolves it per user. */
  canRetryFbr: boolean;
  /** Quick action "New sale invoice" needs sale invoice create permission; resolved on the server. */
  canCreateSale: boolean;
};

const KPI_ICON: Record<FinanceKpiKey, LucideIcon> = {
  sales: Wallet,
  fiscalization: TrendingUp,
  fbrAwaiting: Clock,
  fbrFailed: AlertCircle,
  purchases: Wallet,
  openPos: ShoppingCart,
  payable: FileText,
  overdue: AlertTriangle,
};

const PURCHASE_KPI_LINK: Partial<Record<FinanceKpiKey, { href: string; label: string }>> = {
  purchases: { href: "/docs/purchase_invoice", label: "Open purchase invoices" },
  openPos: { href: "/docs/purchase_order", label: "Open purchase orders" },
  payable: { href: "/docs/purchase_invoice", label: "Open purchase invoices" },
  overdue: { href: "/docs/purchase_invoice", label: "Open purchase invoices" },
};

function formatKpiValue(key: FinanceKpiKey, n: number) {
  if (key === "fiscalization") return `${Math.round(n)}%`;
  if (key === "sales" || key === "purchases" || key === "payable" || key === "overdue") return pkr(Math.round(n));
  return String(Math.round(n));
}

function shortDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function FinancialInsightsWorkspace({
  initialData,
  financialYears,
  canGenerateReport,
  canUseAi,
  canRetryFbr,
  canCreateSale,
}: Props) {
  const { filters, setFilters, clearFilters, raw } = useFinanceFilters();
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState<FinanceOverviewResponse["tableRows"][0] | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const [viewName, setViewName] = useState("");
  const [nameError, setNameError] = useState("");
  const [savingView, setSavingView] = useState(false);
  const [enhancePending, startEnhance] = useTransition();
  const skipFirstFetch = useRef(true);
  const requestSeq = useRef(0);

  const fetchOverview = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams(raw as Record<string, string>).toString();
      const res = await fetch(`/api/finance/overview${qs ? `?${qs}` : ""}`);
      if (!res.ok) throw new Error("Could not refresh Insights. Try again.");
      const json = (await res.json()) as FinanceOverviewResponse;
      if (seq === requestSeq.current) setData(json);
    } catch (e) {
      if (seq === requestSeq.current) setError(e instanceof Error ? e.message : "Error");
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [raw]);

  useEffect(() => {
    // The server already rendered the same query; only refetch when filters change.
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (document.querySelector('[role="dialog"][data-state="open"]')) return;
        clearFilters();
        return;
      }
      if (e.key === "?" && !e.ctrlKey && !e.metaKey) {
        setShortcutsOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clearFilters]);

  const today = todayIso();
  const isSales = data.filters.trendType === "sales";
  const compareLastYear = data.filters.compare === "prior_year";
  const basisLabel = compareLastYear ? "vs last year" : "vs prior period";
  const currentFy = useMemo(
    () => financialYears.find((y) => y.startDate <= today && today <= y.endDate) ?? null,
    [financialYears, today]
  );
  const fyId = filters.fyId ?? data.fy?.id ?? financialYears[0]?.id ?? "";
  const reportYears = useMemo(() => financialYears.filter((y) => !isDerivedFiscalYearId(y.id)), [financialYears]);
  const coverage = data.coverage;

  function onEnhance() {
    if (!canUseAi) return;
    startEnhance(async () => {
      await generateInsights("monthly");
    });
  }

  function onSaveView() {
    setViewName("");
    setNameError("");
    setNaming(true);
  }

  async function saveNamedView() {
    const name = viewName.trim();
    if (!name || savingView) return;
    setSavingView(true);
    setNameError("");
    try {
      const result = await saveFinanceInsightsView(name, filters);
      if (!result.ok) { setNameError(result.message); return; }
      setNaming(false);
    } catch {
      setNameError("Could not save this view. Please try again.");
    } finally {
      setSavingView(false);
    }
  }

  function kpiPrimary(key: FinanceKpiKey, href?: string): InsightsKpiPrimary | null {
    if (key === "sales") {
      return { kind: "link", href: "/docs/sale_invoice?status=posted", label: "Open posted invoices" };
    }
    if (key === "fiscalization") {
      return { kind: "link", href: "/docs/sale_invoice?fbr=fiscalized&status=posted", label: "Open fiscalized invoices" };
    }
    if (href) {
      return { kind: "link", href, label: key === "fbrFailed" ? "Retry in sale invoices" : "Open in sale invoices" };
    }
    const link = PURCHASE_KPI_LINK[key];
    return link ? { kind: "link", href: link.href, label: link.label } : null;
  }

  function kpiEmptyNote(key: FinanceKpiKey): string | null {
    const period = coverage?.periodLabel ?? "this period";
    if (isSales) {
      if (key === "sales") {
        return `No posted sale invoices dated ${period}. Drafts and cancelled invoices are not counted.`;
      }
      if (key === "fiscalization") {
        return (data.fbr?.posted ?? 0) === 0
          ? "No posted, eligible invoices in this period, so there is no rate yet."
          : "No invoice in this period has been fiscalized yet.";
      }
      if (key === "fbrAwaiting") return "Nothing is waiting for FBR. Posted invoices appear here until fiscalized.";
      if (key === "fbrFailed") return "No open FBR failures. Failed submissions appear here with their PRAL error code.";
      return null;
    }
    if (key === "purchases") return `No posted purchases in ${period}.`;
    if (key === "openPos") return "No open posted purchase orders without a GRN.";
    if (key === "payable") return "No posted purchase bills outstanding.";
    if (key === "overdue") return "No bills older than 30 days.";
    return null;
  }

  const footerLink = (key: FinanceKpiKey) =>
    isSales
      ? { href: "/docs/sale_invoice", label: "Sale invoices" }
      : PURCHASE_KPI_LINK[key]
        ? { href: PURCHASE_KPI_LINK[key]!.href, label: "Source list" }
        : null;

  return (
    <div className="flex min-w-0 flex-col gap-4 pb-4">
      <header className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-card)] border border-border bg-card p-4 sm:p-5 fin-fade-in">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="erp-title text-2xl text-[var(--color-ink)]">Insights</h1>
            <p className="text-sm text-muted-foreground break-words">
              {data.fy?.name ?? "Financial year"}
              {coverage ? ` · ${coverage.periodLabel}` : ""}
              {data.mock ? " · Mock data" : ""}
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 bg-card sm:min-h-8"
              disabled={loading}
              onClick={() => fetchOverview()}
              aria-label="Refresh Insights"
            >
              {loading ? <Spinner className="size-4" /> : <RefreshCw className="size-4" aria-hidden />}
              Refresh
            </Button>
            {canGenerateReport ? (
              <Button type="button" variant="outline" size="sm" className="min-h-11 bg-card sm:min-h-8" onClick={() => setReportOpen(true)}>
                Generate report
              </Button>
            ) : null}
            {canUseAi ? (
              <Button type="button" size="sm" className="min-h-11 sm:min-h-8" disabled={enhancePending} onClick={onEnhance}>
                <Sparkles className="size-4" aria-hidden />
                {enhancePending ? "Enhancing…" : "Enhance with AI"}
              </Button>
            ) : null}
            <Button type="button" variant="ghost" size="sm" className="min-h-11 sm:min-h-8" onClick={onSaveView}>
              Save this view
            </Button>
            <AskYourData data={data} open={askOpen} onOpenChange={setAskOpen} />
          </div>
        </div>

        <FinanceInsightsFilterBar
          filters={filters}
          fyId={fyId}
          financialYearOptions={financialYears.map((y) => ({ value: y.id, label: y.name }))}
          partyOptions={data.partyFilterOptions ?? []}
          onChange={(patch) => setFilters(patch)}
        />
        <FinanceFilterChips
          data={data}
          onClearFilters={clearFilters}
          onRemoveChip={(key) => {
            if (key === "vendorId") setFilters({ vendorId: null });
            else if (key === "selectedMonth") setFilters({ selectedMonth: null });
            else if (key === "agingBucket") setFilters({ agingBucket: null });
            else if (key === "fyId") setFilters({ fyId: null });
          }}
        />

        <p className="text-xs text-muted-foreground break-words">
          Data as of {new Date(data.asOf).toLocaleString("en-PK")}. {data.dataNote}
        </p>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </header>

      {isSales && coverage && coverage.postedInvoicesInPeriod === 0 ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-field)] p-4 fin-fade-in sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium text-[var(--color-ink)]">
              No posted sale invoices dated {coverage.periodLabel}.
            </p>
            <p className="text-xs leading-relaxed text-[var(--color-ink-2)]">
              {coverage.latestPostedSaleDate
                ? `Latest posted sale invoice: ${shortDate(coverage.latestPostedSaleDate)}. ${coverage.postedInvoicesAllTime} posted in total.`
                : "No sale invoices have been posted for this company yet."}
              {!coverage.isCurrentFy ? " You are viewing a past financial year." : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {currentFy && currentFy.id !== fyId ? (
              <Button type="button" variant="outline" size="sm" className="min-h-11 bg-card sm:min-h-8" onClick={() => setFilters({ fyId: currentFy.id, selectedMonth: null })}>
                Show {currentFy.name}
              </Button>
            ) : null}
            <Link href="/docs/sale_invoice" className={cn(buttonVariants({ size: "sm" }), "min-h-11 sm:min-h-8")}>
              Open sale invoices
            </Link>
          </div>
        </div>
      ) : null}

      <div
        className={cn("flex min-w-0 flex-col gap-4 transition-opacity duration-200 motion-reduce:transition-none", loading && "opacity-60")}
        aria-busy={loading}
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {data.kpis.map((kpi, i) => (
            <InsightsKpiCard
              key={kpi.key}
              kpi={kpi}
              index={i}
              icon={KPI_ICON[kpi.key]}
              basisLabel={basisLabel}
              formatValue={(n) => formatKpiValue(kpi.key, n)}
              primary={kpiPrimary(kpi.key, kpi.href)}
              footerLink={footerLink(kpi.key)}
              emptyNote={kpiEmptyNote(kpi.key)}
            />
          ))}
        </div>

        <InsightActionQueue items={data.insights} />

        <FinanceChartsGrid
          data={data}
          selectedMonth={filters.selectedMonth}
          highlightVendorId={filters.vendorId}
          compareLastYear={compareLastYear}
          onMonthClick={(m) => setFilters({ selectedMonth: m })}
          onVendorClick={(id) => setFilters({ vendorId: id })}
          onAgingClick={(b) => setFilters({ agingBucket: b })}
          onCompareChange={(mode: FinanceCompareMode) => setFilters({ compare: mode })}
          canRetryFbr={canRetryFbr}
          onFbrRetried={() => fetchOverview()}
          canCreateSale={canCreateSale}
          canGenerateReport={canGenerateReport}
          onAsk={() => setAskOpen(true)}
          onExport={() => setReportOpen(true)}
        />

        {!isSales ? (
          <FinanceDetailPanel
            data={data}
            onTabChange={(tab) => setFilters({ detailTab: tab })}
            selectedRow={selectedRow}
            onRowSelect={setSelectedRow}
          />
        ) : null}
      </div>

      <ReportExportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        financialYears={reportYears}
        canGenerateReport={canGenerateReport}
        canUseAi={canUseAi}
      />

      <Dialog open={naming} onOpenChange={(open) => { if (!savingView) setNaming(open); }}>
        <DialogContent className="sm:max-w-md" showCloseButton={!savingView}>
          <DialogHeader>
            <DialogTitle>Name this view</DialogTitle>
            <DialogDescription>Save the current Insights filters under a name.</DialogDescription>
          </DialogHeader>
          <Input
            value={viewName}
            onChange={(event) => setViewName(event.target.value)}
            aria-label="View name"
            placeholder="View name"
            disabled={savingView}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void saveNamedView(); } }}
          />
          {nameError ? <p role="alert" className="text-sm text-destructive">{nameError}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={savingView} onClick={() => setNaming(false)}>Cancel</Button>
            <Button type="button" disabled={savingView || !viewName.trim()} onClick={() => void saveNamedView()}>{savingView ? "Saving…" : "Save view"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {shortcutsOpen ? (
        <div className="fixed bottom-24 right-4 z-50 max-w-xs rounded-2xl border border-border bg-card p-4 text-sm shadow-lg fin-fade-in">
          <p className="font-medium">Keyboard shortcuts</p>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            <li>Esc — clear filters</li>
            <li>? — toggle this help</li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}
