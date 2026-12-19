"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { useEffect, useMemo, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { ArrowDownToLine, ArrowUpFromLine, MoreHorizontal } from "lucide-react";
import { DocumentCsvExportDialog } from "@/components/import/document-csv-export-dialog";
import { downloadTextFile } from "@/components/import/csv-import-dialogs";
import { DOCUMENT_LINE_EXPORT_TYPES } from "@/lib/document-csv/export";
import { documentImportHref } from "@/lib/purchase-import/constants";
import { filterDocumentListRows } from "@/lib/document-list-filters";
import { DocumentListSearchField } from "@/components/document-list/document-list-search-field";
import type { DocumentListRow } from "@/actions/documents";
import type { DocumentCaps } from "@/lib/permissions/document-caps";
import { DocumentKpiStrip } from "@/components/sale-invoice-kpi-strip";
import { DocListEmptyState } from "@/components/document-list/doc-list-empty-state";
import { NewDocumentCard } from "@/components/document-list/new-document-card";
import { DocListOverview } from "@/components/document-list/doc-list-overview";
import {
  DOC_STATUS_TAB_FILTERS,
  activeDocStatusTab,
  type DocStatusTab,
  type DocStatusTabId,
} from "@/components/document-list/doc-status-tabs";
import { DocumentListTable } from "@/components/document-list/document-list-table";
import type { DocListKpis } from "@/components/document-list/document-list-kpis";
import { PLATFORM_DEFAULT_PAGE_SIZE } from "@/components/platform/platform-list-toolbar";
import {
  COLLECTIONS_TOOLBAR_BTN,
  COLLECTIONS_TOOLBAR_CONTROL,
  COLLECTIONS_TOOLBAR_DIVIDER,
  COLLECTIONS_TOOLBAR_ICON_BTN,
  COLLECTIONS_TOOLBAR_SEARCH_INPUT,
  COLLECTIONS_TOOLBAR_SEARCH_WRAP,
  CollectionsTablePagination,
  CollectionsTableStickyBar,
} from "@/components/collections/collections-table";
import { useI18n } from "@/components/language-provider";
import { localizeDocListKpis } from "@/lib/i18n/doc-kpis";
import { docTitleKey } from "@/lib/i18n/nav-messages";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { cn } from "@/lib/utils";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
// Mobile (<md): equal-share flex items in one row. md+ uses crisp shared toolbar sizing.
const FILTER_CONTROL = cn(
  COLLECTIONS_TOOLBAR_CONTROL,
  "w-auto max-md:min-w-0 max-md:flex-1 max-md:px-1.5 max-md:text-xs md:min-w-28 md:shrink-0"
);

/** md+ Import/Export lose their outline in the redesigned toolbar. */
const OVERVIEW_GHOST = "md:border-transparent md:bg-transparent md:shadow-none md:hover:bg-[var(--color-field)]";

type FilterOption = { value: string; label: string; shortLabel?: string };

function useListFilters() {
  const { t } = useI18n();
  return useMemo(
    () => ({
      status: [
        { value: "all", label: t("common.statusAll"), shortLabel: t("common.status") },
        { value: "posted", label: t("common.posted") },
        { value: "draft", label: t("common.draft") },
        { value: "cancelled", label: t("common.cancelled") },
      ] as const,
      fbr: [
        { value: "all", label: t("common.fbrAll"), shortLabel: "FBR" },
        { value: "fiscalized", label: t("common.fiscalized") },
        { value: "failed", label: t("common.failed") },
        { value: "pending", label: t("common.pending") },
      ] as const,
      date: [
        { value: "all", label: t("common.dateAll"), shortLabel: t("common.date") },
        { value: "7", label: t("common.days7") },
        { value: "30", label: t("common.days30") },
        { value: "90", label: t("common.days90") },
      ] as const,
    }),
    [t]
  );
}

// Menu options keep the full `label`; `shortLabel` only changes the mobile trigger text.
function toDropdownOptions(list: readonly FilterOption[]) {
  return list.map((option) => ({
    value: option.value,
    label: option.label,
    shortLabel: option.shortLabel,
  }));
}

/** True below Tailwind `md` (768px). Starts false on the server, then syncs on mount. */
function useIsBelowMd() {
  const [isBelowMd, setIsBelowMd] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767.98px)");
    const sync = () => setIsBelowMd(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return isBelowMd;
}

function newHint(type: string, t: (key: MessageKey) => string): string | undefined {
  const key = `docList.newHint.${type}` as MessageKey;
  const text = t(key);
  return text === key ? undefined : text;
}

function isLineCsvDocumentType(type: string) {
  return (DOCUMENT_LINE_EXPORT_TYPES as readonly string[]).includes(type);
}

export function DocumentListView({
  type,
  title,
  rows,
  partyLabel,
  fiscalize,
  kpis,
  newButton,
  launchSlot,
  mobileLaunchSlot,
  mobileHeroSparkline,
  mobileCenteredMetrics,
  initialFbr = "all",
  initialStatus = "all",
  emptyHref,
  documentCaps,
  resolveDocumentHref,
  mobileKpiStack,
  mobilePlaceholder,
  overview,
}: {
  type: string;
  title: string;
  rows: DocumentListRow[];
  partyLabel: string;
  fiscalize: boolean;
  kpis: DocListKpis;
  newButton?: { href: string; label: string };
  launchSlot?: React.ReactNode;
  /** Mobile-only action under the stacked KPIs (used with `mobileKpiStack`) */
  mobileLaunchSlot?: React.ReactNode;
  /** Mobile stacked hero trend strip (requires `mobileKpiStack`) */
  mobileHeroSparkline?: boolean;
  /** Mobile stacked 3-up cards centered (requires `mobileKpiStack`) */
  mobileCenteredMetrics?: boolean;
  initialFbr?: string;
  initialStatus?: string;
  emptyHref: string;
  documentCaps?: Pick<DocumentCaps, "create" | "export"> & Partial<Pick<DocumentCaps, "delete">>;
  resolveDocumentHref?: (row: DocumentListRow) => string;
  /** Purchase lists: stacked mobile KPI layout below md (desktop unchanged) */
  mobileKpiStack?: boolean;
  /** Shorter search placeholder below md so it fits on phones (desktop keeps the default). */
  mobilePlaceholder?: string;
  /**
   * Sale invoice redesign: md+ shows a sales + FBR progress overview and status tabs
   * (the status dropdown and stat tiles go away there). Phones keep their layout.
   */
  overview?: boolean;
}) {
  const { t, dir } = useI18n();
  const rtl = dir === "rtl";
  const filters = useListFilters();
  const localizedTitle = useMemo(() => {
    const key = docTitleKey(type);
    const translated = t(key);
    return translated === key ? title : translated;
  }, [type, title, t]);
  const localizedKpis = useMemo(() => localizeDocListKpis(kpis, t), [kpis, t]);
  const localizedParty =
    partyLabel === "Customer"
      ? t("party.customer")
      : partyLabel === "Vendor"
        ? t("party.vendor")
        : partyLabel;
  const isBelowMd = useIsBelowMd();
  const searchPlaceholder =
    mobilePlaceholder ?? t("docList.searchNumberOrParty", { party: localizedParty });
  const canCreate = documentCaps?.create ?? true;
  const canExport = documentCaps?.export ?? true;
  const canDelete = documentCaps?.delete ?? false;
  const reduceMotion = useReducedMotion();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState(
    filters.status.some((option) => option.value === initialStatus) ? initialStatus : "all"
  );
  const [fbrFilter, setFbrFilter] = useState(
    filters.fbr.some((option) => option.value === initialFbr) ? initialFbr : "all"
  );
  const [dateFilter, setDateFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PLATFORM_DEFAULT_PAGE_SIZE);
  const lineCsv = isLineCsvDocumentType(type);
  const importHref = lineCsv ? documentImportHref(type) : null;
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

  const listFilters = useMemo(
    () => ({
      query,
      status: statusFilter,
      fbr: fbrFilter,
      date: dateFilter,
    }),
    [query, statusFilter, fbrFilter, dateFilter]
  );

  const filtered = useMemo(
    () => filterDocumentListRows(rows, listFilters, { fiscalize, t }),
    [rows, listFilters, fiscalize, t]
  );

  const pageSizeNum = Number(pageSize) || Number(PLATFORM_DEFAULT_PAGE_SIZE);
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSizeNum) || 1));
  const pageRows = filtered.slice((safePage - 1) * pageSizeNum, safePage * pageSizeNum);

  function exportSummaryCsv() {
    if (!filtered.length) return;
    const header = fiscalize
      ? [t("common.number"), localizedParty, t("common.date"), t("common.status"), "FBR", t("common.total")]
      : [t("common.number"), localizedParty, t("common.date"), t("common.status"), t("common.total")];
    const body = filtered.map((row) => {
      const cells = fiscalize
        ? [row.number, row.partyName, row.date, row.status, row.fbrStatus, String(row.grandTotal)]
        : [row.number, row.partyName, row.date, row.status, String(row.grandTotal)];
      return cells.map((cell) => JSON.stringify(cell)).join(",");
    });
    const csv = [header.join(","), ...body].join("\n");
    downloadTextFile(csv, `${title.toLowerCase().replace(/\s+/g, "-")}.csv`);
  }

  function openLineCsvExportDialog() {
    setExportDialogOpen(true);
  }

  function handleExportClick() {
    if (lineCsv) openLineCsvExportDialog();
    else exportSummaryCsv();
  }

  function clearFilters() {
    setQuery("");
    setStatusFilter("all");
    setFbrFilter("all");
    setDateFilter("all");
    setPage(1);
  }

  function selectTab(id: DocStatusTabId) {
    const next = DOC_STATUS_TAB_FILTERS[id];
    setStatusFilter(next.status);
    setFbrFilter(next.fbr);
    setPage(1);
  }

  const activeTab = activeDocStatusTab(statusFilter, fbrFilter);
  const statusTabs = useMemo<DocStatusTab[]>(() => {
    if (!overview) return [];
    const count = (id: DocStatusTabId) =>
      filterDocumentListRows(
        rows,
        { query: "", date: "all", ...DOC_STATUS_TAB_FILTERS[id] },
        { fiscalize, t }
      ).length;
    const labels: Record<DocStatusTabId, string> = {
      all: t("common.all"),
      posted: t("common.posted"),
      draft: t("common.draft"),
      cancelled: t("common.cancelled"),
      fiscalized: t("common.fiscalized"),
      failed: t("kpi.fbrFailed"),
    };
    const order: DocStatusTabId[] = fiscalize
      ? ["all", "posted", "draft", "fiscalized", "failed"]
      : ["all", "posted", "draft", "cancelled"];
    return order.map((id) => ({ id, label: labels[id], count: count(id) }));
  }, [overview, rows, fiscalize, t]);

  const showOverview = Boolean(overview);

  const exportDisabled = !filtered.length;
  const csvMenuLabel = `${t("common.export")} CSV`;
  const csvImportLabel = `${t("common.import")} CSV`;

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <h1 className="sr-only">{localizedTitle}</h1>
      <DocumentKpiStrip
        kpis={localizedKpis}
        launchSlot={launchSlot}
        mobileLaunchSlot={mobileLaunchSlot}
        mobileHeroSparkline={mobileHeroSparkline}
        mobileCenteredMetrics={mobileCenteredMetrics}
        newButton={launchSlot || !canCreate ? undefined : newButton}
        mobileStack={mobileKpiStack}
        hideDesktop={showOverview}
        mobileSelect={
          showOverview && fiscalize
            ? {
                active: activeTab === "all" || activeTab === "posted" || activeTab === "fiscalized" ? activeTab : null,
                onSelect: selectTab,
              }
            : undefined
        }
      />
      {showOverview ? (
        <DocListOverview
          type={type}
          kpis={localizedKpis}
          tabs={statusTabs}
          active={activeTab}
          onSelect={selectTab}
          newCard={
            launchSlot ??
            (canCreate && newButton ? <NewDocumentCard href={newButton.href} label={newButton.label} hint={newHint(type, t)} /> : undefined)
          }
        />
      ) : null}

      <section className="min-w-0">
        <CollectionsTableStickyBar>
          <div className="flex flex-wrap items-center gap-2">
            <DocumentListSearchField
              className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}
              value={query}
              onChange={(value) => {
                setQuery(value);
                setPage(1);
              }}
              placeholder={searchPlaceholder}
              aria-label={t("docList.searchTitle", { title: localizedTitle })}
              inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT}
            />
            <div
              dir={rtl ? "rtl" : undefined}
              className={cn(
                "flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2 max-md:w-full max-md:flex-nowrap lg:shrink-0 lg:justify-end",
                fiscalize ? "max-md:gap-1" : "max-md:gap-2"
              )}
            >
              <ErpDropdown
                value={statusFilter}
                aria-label={t("common.filterByStatus")}
                centerLabelBelowMd
                options={toDropdownOptions(filters.status)}
                onChange={(value) => {
                  setStatusFilter(value);
                  setPage(1);
                }}
                className={cn(FILTER_CONTROL, overview && "md:hidden")}
                size="md"
                matchTriggerWidth
                compact
                truncateLabel
              />
              {fiscalize ? (
                <ErpDropdown
                  value={fbrFilter}
                  aria-label={t("common.filterByFbr")}
                  centerLabelBelowMd
                  options={toDropdownOptions(filters.fbr)}
                  onChange={(value) => {
                    setFbrFilter(value);
                    setPage(1);
                  }}
                  className={FILTER_CONTROL}
                  size="md"
                  matchTriggerWidth
                  compact
                  truncateLabel
                />
              ) : null}
              <ErpDropdown
                value={dateFilter}
                aria-label={t("common.filterByDate")}
                centerLabelBelowMd
                options={toDropdownOptions(filters.date)}
                onChange={(value) => {
                  setDateFilter(value);
                  setPage(1);
                }}
                className={FILTER_CONTROL}
                size="md"
                matchTriggerWidth
                compact
                truncateLabel
              />
              {(importHref && canCreate) || canExport ? (
                <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
              ) : null}
              {importHref && canCreate && !isBelowMd ? (
                <Link
                  href={importHref}
                  aria-label={csvImportLabel}
                  className={cn(
                    buttonVariants({ variant: "outline" }),
                    COLLECTIONS_TOOLBAR_BTN,
                    "cursor-pointer gap-1.5 active:scale-[0.96] transition-transform md:inline-flex",
                    overview && OVERVIEW_GHOST
                  )}
                >
                  <ArrowDownToLine className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                  {t("common.import")}
                </Link>
              ) : null}
              {lineCsv && isBelowMd && (canExport || (importHref && canCreate)) ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        type="button"
                        variant="outline"
                        aria-label={t("import.csvActions")}
                        className={cn(
                          COLLECTIONS_TOOLBAR_ICON_BTN,
                          "cursor-pointer active:scale-[0.96] transition-transform"
                        )}
                      />
                    }
                  >
                    <MoreHorizontal className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-44">
                    {canExport ? (
                      <DropdownMenuItem className="cursor-pointer" onClick={openLineCsvExportDialog}>
                        {csvMenuLabel}
                      </DropdownMenuItem>
                    ) : null}
                    {importHref && canCreate ? (
                      <DropdownMenuItem render={<Link href={importHref} className="cursor-pointer" />}>
                        {csvImportLabel}
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              {canExport && (!lineCsv || !isBelowMd) ? (
                <Button
                  type="button"
                  variant="outline"
                  aria-label={t("common.export")}
                  className={cn(
                    COLLECTIONS_TOOLBAR_BTN,
                    "cursor-pointer gap-1.5 active:scale-[0.96] transition-transform",
                    lineCsv
                      ? "hidden md:inline-flex"
                      : "max-md:w-11 max-md:px-0",
                    overview && OVERVIEW_GHOST
                  )}
                  onClick={handleExportClick}
                  disabled={exportDisabled}
                >
                  <ArrowUpFromLine className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                  <span className={lineCsv ? undefined : "max-md:sr-only"}>{t("common.export")}</span>
                </Button>
              ) : null}
            </div>
          </div>
        </CollectionsTableStickyBar>

        <DocumentListTable
          type={type}
          rows={filtered}
          pageRows={pageRows}
          partyLabel={localizedParty}
          fiscalize={fiscalize}
          reduceMotion={reduceMotion}
          pageKey={safePage}
          canDelete={canDelete}
          resolveDocumentHref={resolveDocumentHref}
          empty={
            overview ? (
              <DocListEmptyState
                kind={rows.length === 0 ? "first" : "filtered"}
                canCreate={canCreate}
                newHref={emptyHref}
                importHref={importHref}
                onClearFilters={clearFilters}
              />
            ) : rows.length === 0 ? (
              canCreate ? (
                <>
                  {t("common.noDocumentsYet")}{" "}
                  <Link href={emptyHref} className="font-medium text-[var(--color-violet-deep)] hover:underline">
                    {t("common.createFirst")}
                  </Link>
                </>
              ) : (
                t("common.noDocumentsYet")
              )
            ) : (
              t("common.noMatchFilters")
            )
          }
        />

        {filtered.length > 0 ? (
          <CollectionsTablePagination
            page={safePage}
            pageSize={pageSizeNum}
            total={filtered.length}
            onPage={setPage}
            onPageSize={(value) => {
              setPageSize(value);
              setPage(1);
            }}
            pageSizeLabel={t("common.rowsPerPage")}
            selectClassName={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-28 md:min-w-28")}
          />
        ) : overview ? null : (
          <p className={cn("mt-3 text-start text-sm text-muted-foreground", rows.length === 0 && "max-md:hidden")}>
            {t("common.nothingToShow")}
          </p>
        )}
      </section>

      {lineCsv && canExport ? (
        <DocumentCsvExportDialog
          open={exportDialogOpen}
          onOpenChange={setExportDialogOpen}
          type={type as (typeof DOCUMENT_LINE_EXPORT_TYPES)[number]}
          documents={filtered.map((row) => ({
            id: row.id,
            number: row.number,
            date: row.date,
            partyName: row.partyName,
            status: row.status,
            fbrStatus: row.fbrStatus,
            cancelled: row.cancelled,
            grandTotal: row.grandTotal,
          }))}
          filters={listFilters}
          partyLabel={localizedParty}
          canDeleteAfterExport={canDelete}
        />
      ) : null}
    </div>
  );
}
