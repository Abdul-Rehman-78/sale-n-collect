"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { useMemo, useRef, useState, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { ArrowRight, FileText, History, RotateCcw } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { retryPurchaseImport } from "@/actions/purchase-imports";
import { documentHref } from "@/lib/document-routes";
import { DOCUMENT_META } from "@/lib/nav";
import { PURCHASE_IMPORT_TYPES, SALE_IMPORT_TYPES, importBasePath, type ImportModule } from "@/lib/purchase-import/constants";
import type { PurchaseDocumentImportSummary } from "@/types/database";
import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { PLATFORM_DEFAULT_PAGE_SIZE } from "@/components/platform/platform-list-toolbar";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PlatformMobileCardList } from "@/components/platform/platform-table";
import {
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
  COLLECTIONS_TOOLBAR_CONTROL,
  COLLECTIONS_TOOLBAR_SEARCH_INPUT,
  COLLECTIONS_TOOLBAR_SEARCH_WRAP,
  CollectionsStatusPill,
  CollectionsTableBodyShell,
  CollectionsTablePagination,
  CollectionsTableStateBox,
  CollectionsTableStickyBar,
  collectionsTableRowClass,
  type CollectionsStatusTone,
} from "@/components/collections/collections-table";
import { cn } from "@/lib/utils";
import { usePurchaseImportStatusPoll } from "@/components/purchase-import/use-import-status-poll";

const STATUS = [
  { value: "", label: "All statuses", shortLabel: "Status" },
  { value: "needs_review", label: "Needs review" },
  { value: "processing", label: "Extracting" },
  { value: "failed", label: "Extraction failed" },
  { value: "linked", label: "Draft created" },
];

function importStatus(row: PurchaseDocumentImportSummary): { label: string; tone: CollectionsStatusTone } {
  switch (row.extractionStatus) {
    case "linked":
      return { label: "Draft created", tone: "success" };
    case "needs_review":
      return { label: "Needs review", tone: "warning" };
    case "failed":
      return { label: "Extraction failed", tone: "danger" };
    default:
      return { label: "Extracting", tone: "muted" };
  }
}

const importedDate = (row: PurchaseDocumentImportSummary) =>
  new Date(row.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Karachi" });

export function PurchaseImportList({
  rows,
  canRetry = false,
  module = "purchase",
}: {
  rows: PurchaseDocumentImportSummary[];
  canRetry?: boolean;
  module?: ImportModule;
}) {
  const partyNoun = module === "sale" ? "customer" : "vendor";
  const partyMissing = module === "sale" ? "Customer not selected" : "Vendor not selected";
  const basePath = importBasePath(module);
  const typeOptions = module === "sale" ? SALE_IMPORT_TYPES : PURCHASE_IMPORT_TYPES;
  const partyName = (row: PurchaseDocumentImportSummary) => row.vendorDisplayName || row.extractedData?.vendorName || partyMissing;
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [filter, setFilter] = useState("");
  const [pageSize, setPageSize] = useState(PLATFORM_DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(1);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  usePurchaseImportStatusPoll(rows);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return rows.filter(
      (row) =>
        (!type || row.documentType === type) &&
        (!filter || row.extractionStatus === filter || (filter === "processing" && row.extractionStatus === "pending")) &&
        (!search ||
          [row.fileName, partyName(row), row.documentNumber, DOCUMENT_META[row.documentType]?.title].some((value) =>
            value?.toLowerCase().includes(search),
          )),
    );
  }, [rows, query, type, filter, module, partyMissing, partyName]);
  const size = Number(pageSize);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / size)));
  const visible = filtered.slice((currentPage - 1) * size, currentPage * size);

  function retry(id: string) {
    if (busy.current) return;
    busy.current = true;
    setRetryingId(id);
    setError("");
    startTransition(async () => {
      try {
        const result = await retryPurchaseImport(id);
        router.push(result.href);
        router.refresh({ feedback: "silent" });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not retry extraction");
      } finally {
        setRetryingId(null);
        busy.current = false;
      }
    });
  }

  function action(row: PurchaseDocumentImportSummary) {
    if (row.documentId && row.documentNumber) {
      return (
        <Link href={documentHref(row.documentType, { id: row.documentId, number: row.documentNumber })} className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap text-sm font-medium hover:underline">
          Open draft <ArrowRight className="size-3.5" />
        </Link>
      );
    }
    if (row.extractionStatus === "failed" && canRetry) {
      return (
        <Button type="button" size="sm" variant="outline" className="min-h-9 rounded-[10px] shadow-none" disabled={pending} onClick={() => retry(row.id)}>
          {retryingId === row.id ? <Spinner className="size-3.5" /> : <RotateCcw className="size-3.5" />}
          Retry extraction
        </Button>
      );
    }
    return (
      <Link href={`${basePath}/${row.id}`} className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap text-sm font-medium hover:underline">
        {row.extractionStatus === "needs_review" ? "Continue review" : "View import"}
        <ArrowRight className="size-3.5" />
      </Link>
    );
  }

  return (
    <section aria-labelledby="history-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="history-heading" className="text-base font-medium">Recent imports</h2>
        <span className="text-xs text-muted-foreground">Latest 100 imports</span>
      </div>
      {!rows.length ? (
        <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card px-5 py-5">
          <History className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.5} />
          <div>
            <p className="text-sm font-medium">No imports yet</p>
            <p className="mt-0.5 text-sm text-muted-foreground">Your saved reviews and created drafts will appear here.</p>
          </div>
        </div>
      ) : (
        <div className="min-w-0">
          <CollectionsTableStickyBar>
            <div className="flex flex-wrap items-center gap-2">
              <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
                <PlatformSearchField
                  value={query}
                  onChange={(value) => {
                    setQuery(value);
                    setPage(1);
                  }}
                  placeholder={`Search file, ${partyNoun}…`}
                  aria-label="Search recent imports"
                  inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT}
                />
              </div>
              <ErpDropdown
                value={type}
                onChange={(value) => {
                  setType(value);
                  setPage(1);
                }}
                options={[{ value: "", label: "All document types", shortLabel: "Document" }, ...typeOptions]}
                aria-label="Filter document type"
                centerLabelBelowMd
                className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-36 flex-1 md:flex-none md:shrink-0 max-md:text-xs")}
                matchTriggerWidth
                compact
                truncateLabel
              />
              <ErpDropdown
                value={filter}
                onChange={(value) => {
                  setFilter(value);
                  setPage(1);
                }}
                options={STATUS}
                aria-label="Filter import status"
                centerLabelBelowMd
                className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-32 flex-1 md:flex-none md:shrink-0 max-md:text-xs")}
                matchTriggerWidth
                compact
                truncateLabel
              />
            </div>
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          </CollectionsTableStickyBar>

          {!visible.length ? (
            <CollectionsTableStateBox className="p-8 text-center">
              <p className="text-sm text-muted-foreground">No imports match these filters.</p>
              <Button
                type="button"
                variant="ghost"
                className="mt-2 rounded-[12px]"
                onClick={() => {
                  setQuery("");
                  setType("");
                  setFilter("");
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            </CollectionsTableStateBox>
          ) : (
            <>
              <CollectionsTableBodyShell minWidth={720} ariaLabel={module === "sale" ? "Recent sales imports" : "Recent purchase imports"}>
                <thead className={COLLECTIONS_TABLE_THEAD}>
                  <tr>
                    <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "px-4")}>File / {partyNoun}</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Document type</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Imported</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Status</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>ERP no.</th>
                    <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <tr key={row.id} className={collectionsTableRowClass(false)}>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "px-4")}>
                        <div className="flex items-start gap-2.5">
                          <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.6} />
                          <div className="min-w-0">
                            <Link href={`${basePath}/${row.id}`} className="break-all font-medium hover:underline">
                              {row.fileName}
                            </Link>
                            <p className="mt-0.5 text-xs text-muted-foreground">{partyName(row)}</p>
                          </div>
                        </div>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        {DOCUMENT_META[row.documentType]?.title || row.documentType}
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap text-xs tabular-nums text-muted-foreground")}>
                        {importedDate(row)}
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <CollectionsStatusPill {...importStatus(row)} />
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap tabular-nums")}>
                        {row.documentNumber || "—"}
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>{action(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </CollectionsTableBodyShell>

              <PlatformMobileCardList className="rounded-t-none border-t-0">
                {visible.map((row) => (
                  <article key={row.id} className="space-y-3 p-4">
                    <div className="flex items-start gap-2.5">
                      <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <Link href={`${basePath}/${row.id}`} className="break-all text-sm font-medium">
                          {row.fileName}
                        </Link>
                        <p className="mt-1 text-xs text-muted-foreground">{partyName(row)}</p>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {DOCUMENT_META[row.documentType]?.title} · {importedDate(row)}
                      {row.documentNumber ? ` · ${row.documentNumber}` : ""}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CollectionsStatusPill {...importStatus(row)} />
                      {action(row)}
                    </div>
                  </article>
                ))}
              </PlatformMobileCardList>
            </>
          )}

          <CollectionsTablePagination
            page={currentPage}
            pageSize={size}
            total={filtered.length}
            onPage={setPage}
            onPageSize={(value) => {
              setPageSize(value);
              setPage(1);
            }}
          />
        </div>
      )}
    </section>
  );
}
