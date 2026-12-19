"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { ArrowUpFromLine } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { exportDocumentLinesCsv } from "@/actions/document-csv-export";
import {
  downloadTextFile,
  mapImportErrorMessage,
} from "@/components/import/csv-import-dialogs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { ErpFormDialog } from "@/components/ui/erp-form-dialog";
import {
  ErpAsideBubble,
  ErpAsideChip,
  ErpAsideFooter,
  ErpAsideIdentity,
  ErpAsideProgress,
  ErpAsideStat,
  ErpAsideStatus,
} from "@/components/ui/erp-dialog-aside";
import { useI18n } from "@/components/language-provider";
import { CsvGridPreview } from "@/components/import/csv-grid-preview";
import { parseCsv } from "@/lib/csv/tabular-file";
import {
  isDocumentLineExportType,
  type DocumentLineExportType,
} from "@/lib/document-csv/export";
import type { DocumentListFilterState } from "@/lib/document-list-filters";
import { isEligibleForLineExportPurge } from "@/lib/document-delete";
import { cn } from "@/lib/utils";

const PREVIEW_MAX_ROWS = 50;

export type DocumentCsvExportPickerRow = {
  id: string;
  number: string;
  date: string;
  partyName: string;
  status: string;
  fbrStatus: string;
  cancelled: boolean;
  grandTotal: number;
};

function pickerDeleteState(row: DocumentCsvExportPickerRow) {
  return {
    status: row.status,
    fbrStatus: row.fbrStatus,
    cancelled: row.cancelled,
  };
}

function formatPickerDate(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PK", { day: "numeric", month: "short" });
}

function formatPickerTotal(n: number) {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 }).format(n || 0);
}

function statusLabel(status: string, t: (key: string) => string) {
  if (status === "posted") return t("common.posted");
  if (status === "draft") return t("common.draft");
  if (status === "cancelled") return t("common.cancelled");
  return status;
}

const EMPTY_LIST_FILTERS: DocumentListFilterState = {
  query: "",
  status: "all",
  fbr: "all",
  date: "all",
};

export function DocumentCsvExportDialog({
  open,
  onOpenChange,
  type,
  documents,
  filters,
  partyLabel,
  canDeleteAfterExport = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: DocumentLineExportType;
  documents: DocumentCsvExportPickerRow[];
  filters: DocumentListFilterState;
  partyLabel?: string;
  /** User has delete permission for this document type (admin/staff with *.delete). */
  canDeleteAfterExport?: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [removeAfterExport, setRemoveAfterExport] = useState(false);
  const [previewHeaders, setPreviewHeaders] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewPending, setPreviewPending] = useState(false);
  const [exportPending, startExport] = useTransition();
  const previewSeq = useRef(0);

  const documentIds = useMemo(() => documents.map((row) => row.id), [documents]);
  const allSelected =
    documentIds.length > 0 && documentIds.every((id) => selectedIds.has(id));
  const someSelected = documentIds.some((id) => selectedIds.has(id));

  const resetSelection = useCallback(() => {
    setSelectedIds(new Set(documentIds));
    setRemoveAfterExport(false);
  }, [documentIds]);

  useEffect(() => {
    if (open) resetSelection();
  }, [open, resetSelection]);

  const selectedArray = useMemo(
    () => documentIds.filter((id) => selectedIds.has(id)),
    [documentIds, selectedIds],
  );
  const selectedKey = selectedArray.join("\0");

  const selectedRows = useMemo(
    () => documents.filter((row) => selectedIds.has(row.id)),
    [documents, selectedIds],
  );
  const ineligibleSelectedCount = useMemo(
    () => selectedRows.filter((row) => !isEligibleForLineExportPurge(pickerDeleteState(row))).length,
    [selectedRows],
  );

  useEffect(() => {
    if (!open) return;
    if (!selectedArray.length) {
      setPreviewHeaders([]);
      setPreviewRows([]);
      setPreviewError(null);
      setPreviewPending(false);
      return;
    }

    const seq = ++previewSeq.current;
    setPreviewPending(true);
    setPreviewError(null);

    const timer = window.setTimeout(() => {
      void (async () => {
        const result = await exportDocumentLinesCsv(type, {
          ...filters,
          documentIds: selectedArray,
        });
        if (seq !== previewSeq.current) return;
        if (!result.ok) {
          setPreviewHeaders([]);
          setPreviewRows([]);
          setPreviewError(mapImportErrorMessage(result.message, t));
          setPreviewPending(false);
          return;
        }
        const parsed = parseCsv(result.csv);
        if (!parsed.ok) {
          setPreviewHeaders([]);
          setPreviewRows([]);
          setPreviewError(t("import.parseFailed"));
          setPreviewPending(false);
          return;
        }
        setPreviewHeaders(parsed.headers);
        setPreviewRows(parsed.rows.slice(0, PREVIEW_MAX_ROWS));
        setPreviewError(null);
        setPreviewPending(false);
      })();
    }, 200);

    return () => window.clearTimeout(timer);
  }, [open, type, filters, selectedKey, selectedArray, t]);

  function toggleOne(id: string, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    setSelectedIds(checked ? new Set(documentIds) : new Set());
  }

  function handleExport() {
    if (!selectedArray.length || exportPending) return;
    startExport(async () => {
      const result = await exportDocumentLinesCsv(type, {
        ...filters,
        documentIds: selectedArray,
        deleteAfterExport: canDeleteAfterExport && removeAfterExport,
      });
      if (!result.ok) {
        setPreviewError(mapImportErrorMessage(result.message, t));
        return;
      }
      downloadTextFile(result.csv, result.filename);
      if (result.purge && (result.purge.deletedCount > 0 || result.purge.skippedCount > 0)) {
        toast.message(
          t("export.purgeToast", {
            deleted: String(result.purge.deletedCount),
            skipped: String(result.purge.skippedCount),
          }),
        );
        if (result.purge.deletedCount > 0) {
          router.refresh({ feedback: "silent" });
        }
      }
      onOpenChange(false);
    });
  }

  const exportBlocked = !selectedArray.length || Boolean(previewError) || previewPending;

  const pct = documentIds.length ? (selectedArray.length / documentIds.length) * 100 : 0;
  const totalSelected = selectedRows.reduce((sum, row) => sum + (row.grandTotal || 0), 0);

  return (
    <ErpFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("export.previewTitle")}
      description={t("export.selectDocuments")}
      size="xl"
      tall
      fillBody
      busy={exportPending}
      submitDisabled={exportBlocked}
      submitIcon={exportPending ? <Spinner className="size-4" aria-hidden /> : <ArrowUpFromLine className="size-[18px]" aria-hidden />}
      submitLabel={t("export.exportSelected")}
      busyLabel={t("export.exportSelected")}
      cancelLabel={t("common.cancel")}
      onSubmit={handleExport}
      aside={
        <>
          <ErpAsideIdentity
            name={selectedArray.length === 1 ? selectedRows[0]?.number ?? "" : `${selectedArray.length} documents`}
            sub={selectedArray.length === 1 ? selectedRows[0]?.partyName : t("export.selectedCount", { selected: String(selectedArray.length), total: String(documentIds.length) })}
            avatar={
              selectedRows.length === 1
                ? <PartyAvatar name={selectedRows[0]!.partyName} className="size-11" />
                : <ErpAsideBubble>{selectedArray.length}</ErpAsideBubble>
            }
          />
          <ErpAsideStat label={t("common.total")} value={formatPickerTotal(totalSelected)} />
          <div className="flex flex-wrap gap-2">
            <ErpAsideChip active={allSelected} disabled={!documentIds.length} onClick={() => toggleAll(true)}>{t("export.selectAll")}</ErpAsideChip>
            <ErpAsideChip active={!someSelected} disabled={!someSelected} onClick={() => toggleAll(false)}>{t("export.clearSelection")}</ErpAsideChip>
          </div>
          {canDeleteAfterExport ? (
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-white/10 p-3.5">
              <Checkbox
                checked={removeAfterExport}
                className="mt-0.5 size-5 shrink-0 border-white/60 data-checked:border-[var(--color-lime)] data-checked:bg-[var(--color-lime)] data-checked:text-[#1d2b24]"
                onCheckedChange={(checked) => setRemoveAfterExport(checked === true)}
              />
              <span className="space-y-1 text-[13px]">
                <span className="block font-semibold leading-snug">{t("export.removeAfterExport")}</span>
                <span className="block leading-snug text-white/80">{t("export.removeAfterExportWarning")}</span>
              </span>
            </label>
          ) : null}
          <ErpAsideFooter>
            <ErpAsideProgress value={pct} label={t("export.selectDocuments")} />
            <ErpAsideStatus tone={removeAfterExport && ineligibleSelectedCount > 0 ? "part" : selectedArray.length ? "ok" : "idle"}>
              {removeAfterExport && ineligibleSelectedCount > 0
                ? t("export.removeAfterExportIneligible", { count: String(ineligibleSelectedCount) })
                : selectedArray.length
                  ? t("export.selectedCount", { selected: String(selectedArray.length), total: String(documentIds.length) })
                  : t("export.noSelection")}
            </ErpAsideStatus>
          </ErpAsideFooter>
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 md:overflow-y-auto scrollbar-hide">
        <div className="erp-table-scroll max-h-[min(30vh,240px)] shrink-0 overflow-auto rounded-2xl border border-border">
          <table className="w-full min-w-[520px] border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-[var(--color-field)]">
              <tr className="border-b border-border">
                <th className="w-12 px-3 py-2.5">
                  <Checkbox
                    checked={allSelected}
                    aria-label={t("export.selectAll")}
                    className="size-5"
                    onCheckedChange={(checked) => toggleAll(checked === true)}
                  />
                </th>
                <th className="px-3 py-2.5 text-[13px] font-semibold">{t("common.number")}</th>
                <th className="px-3 py-2.5 text-[13px] font-semibold">{t("common.date")}</th>
                <th className="px-3 py-2.5 text-[13px] font-semibold">{partyLabel ?? t("party.customer")}</th>
                <th className="px-3 py-2.5 text-[13px] font-semibold">{t("common.status")}</th>
                <th className="px-3 py-2.5 text-end text-[13px] font-semibold">{t("common.total")}</th>
              </tr>
            </thead>
            <tbody>
              {documents.map((row) => {
                const checked = selectedIds.has(row.id);
                return (
                  <tr
                    key={row.id}
                    className={cn("border-b border-border last:border-b-0", checked && "bg-[color-mix(in_oklab,var(--color-forest)_6%,var(--card))]")}
                  >
                    <td className="px-3 py-1.5">
                      <label className="flex min-h-11 cursor-pointer items-center">
                        <Checkbox
                          checked={checked}
                          className="size-5"
                          onCheckedChange={(next) => toggleOne(row.id, next === true)}
                        />
                      </label>
                    </td>
                    <td className="px-3 py-1.5 font-semibold tabular-nums text-[var(--color-ink)]">
                      {row.number}
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5 tabular-nums text-muted-foreground">
                      {formatPickerDate(row.date)}
                    </td>
                    <td className="max-w-[14rem] px-3 py-1.5 text-[var(--color-ink)]" title={row.partyName}>
                      <span className="flex items-center gap-2.5">
                        <PartyAvatar name={row.partyName} className="size-7" />
                        <span className="truncate">{row.partyName}</span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5 text-muted-foreground">
                      {statusLabel(row.status, t)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5 text-end font-semibold tabular-nums text-[var(--color-ink)]">
                      {formatPickerTotal(row.grandTotal)}
                    </td>
                  </tr>
                );
              })}
              {documents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-sm text-muted-foreground">
                    {t("common.noMatchFilters")}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <p className="shrink-0 text-[13px] font-semibold text-foreground">{t("export.previewTab")}</p>
          {!selectedArray.length ? (
            <p className="text-sm text-muted-foreground">{t("export.noSelection")}</p>
          ) : previewPending ? (
            <div className="flex min-h-[120px] items-center justify-center gap-2 text-sm text-muted-foreground">
              <Spinner className="size-4" aria-hidden />
              {t("export.previewLoading")}
            </div>
          ) : (
            <CsvGridPreview
              className="min-h-[180px] flex-1 pb-3 [&_th]:py-2.5 [&_td]:py-2"
              headers={previewHeaders}
              rows={previewRows}
              error={previewError}
            />
          )}
        </div>
      </div>
    </ErpFormDialog>
  );
}

export function DocumentLineCsvExportButton({
  type,
  document,
  filters = EMPTY_LIST_FILTERS,
  partyLabel,
  className,
  disabled,
  canDeleteAfterExport = false,
}: {
  type: string;
  document: DocumentCsvExportPickerRow;
  filters?: DocumentListFilterState;
  partyLabel?: string;
  className?: string;
  disabled?: boolean;
  canDeleteAfterExport?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  if (!isDocumentLineExportType(type)) return null;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        aria-label={t("common.export")}
        className={cn(
          "invoice-button max-md:size-11 max-md:shrink-0 max-md:rounded-xl max-md:px-0",
          className,
        )}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <ArrowUpFromLine className="size-4 shrink-0" aria-hidden />
        <span className="hidden md:inline">{t("common.export")}</span>
      </Button>
      <DocumentCsvExportDialog
        open={open}
        onOpenChange={setOpen}
        type={type}
        documents={[document]}
        filters={filters}
        partyLabel={partyLabel}
        canDeleteAfterExport={canDeleteAfterExport}
      />
    </>
  );
}
