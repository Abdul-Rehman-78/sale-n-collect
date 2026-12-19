"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, FileImage, FileSpreadsheet, FileText } from "lucide-react";
import { previewSalesSpreadsheet, readSalesSpreadsheetGrid } from "@/actions/sales-spreadsheet-import";
import { CsvGridPreview } from "@/components/import/csv-grid-preview";
import { CsvImportDropzone, formatCsvImportFileSize } from "@/components/import/csv-import-dropzone";
import { downloadTextFile } from "@/components/import/csv-import-dialogs";
import type { CsvImportWizardStep, ImportReviewRow } from "@/components/import/csv-import-wizard-types";
import type { DocumentImportTabMeta } from "@/components/import/document-import-meta";
import {
  ImportConfirmSummary,
  ImportResultsHero,
  ImportReviewTable,
  ImportStatTiles,
  ImportStepTrack,
  ImportTemplatePanel,
} from "@/components/import/inventory-csv-import-ui";
import { AppLink as Link } from "@/components/loading/app-link";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { PurchaseImportExtractStatusRow } from "@/components/purchase-import/extract-status-row";
import {
  consumeDocumentImportAutoOpen,
  startDocumentImport,
  useDocumentImportJob,
} from "@/components/sales-import/document-import-job";
import { SalesSheetProgressRow } from "@/components/sales-import/spreadsheet-progress";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { parseCsv } from "@/lib/csv/tabular-file";
import {
  MAX_PURCHASE_PDF_BYTES,
  PURCHASE_IMPORT_FILE_ACCEPT,
  type ImportModule,
  isPurchaseImportImageMime,
  purchaseImportSourceKindLabel,
  resolvePurchaseImportMimeType,
} from "@/lib/purchase-import/constants";
import { SALE_SHEET_MAX_BYTES, saleSheetTooLarge } from "@/lib/sales-import/limits";
import type { SalesSpreadsheetPreviewResult } from "@/lib/sales-import/preview-spreadsheet-import";
import { isSalesSpreadsheetName, salesSheetTemplateConfig } from "@/lib/sales-import/spreadsheet";
import { cn } from "@/lib/utils";

type ReadyPreview = Extract<SalesSpreadsheetPreviewResult, { ok: true }>;

const FILE_PREVIEW_MAX_ROWS = 50;
const ACCEPTED_IMPORT_TYPES = `${PURCHASE_IMPORT_FILE_ACCEPT},.csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`;

function describeFile(file: File) {
  if (isSalesSpreadsheetName(file.name)) {
    return {
      isSpreadsheet: true,
      isImage: false,
      kindLabel: file.name.toLowerCase().endsWith(".xlsx") ? "Excel" : "CSV",
    };
  }
  const mime = resolvePurchaseImportMimeType(file) ?? "application/pdf";
  return {
    isSpreadsheet: false,
    isImage: isPurchaseImportImageMime(mime),
    kindLabel: purchaseImportSourceKindLabel(mime),
  };
}

export function DocumentImportWizard({
  module,
  tab,
  disabled = false,
}: {
  module: ImportModule;
  tab: DocumentImportTabMeta;
  disabled?: boolean;
}) {
  const router = useRouter();
  const job = useDocumentImportJob();
  const mine = job && job.module === module ? job : null;
  const running = Boolean(mine && (mine.phase === "extracting" || mine.phase === "making"));

  const [step, setStep] = useState<CsvImportWizardStep>(1);
  const [file, setFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState("");
  const [dismissedJobId, setDismissedJobId] = useState<number | null>(null);

  const [gridPending, setGridPending] = useState(false);
  const [gridHeaders, setGridHeaders] = useState<string[]>([]);
  const [gridRows, setGridRows] = useState<string[][]>([]);
  const [gridTotalRows, setGridTotalRows] = useState(0);

  const [previewPending, setPreviewPending] = useState(false);
  const [preview, setPreview] = useState<ReadyPreview | null>(null);

  const refreshedJobId = useRef<number | null>(null);

  const template = useMemo(() => salesSheetTemplateConfig(tab.id), [tab.id]);
  const templateNotes = useMemo(() => {
    const partyHeader = module === "purchase" ? "Vendor name" : "Customer name";
    const partyNoun = module === "purchase" ? "vendor" : "customer";
    const dateHeader = tab.id === "sale_invoice" ? "Invoice date" : "Date";
    return [
      `${partyHeader}, ${dateHeader}, Item name, Qty, and Rate are required.`,
      `Rows with the same NTN and date merge into one draft ${tab.singular}, and one row can list multiple items.`,
      `Or drop a ${partyNoun} PDF or image to extract lines with AI and review before creating the draft ${tab.singular}.`,
    ];
  }, [module, tab.id, tab.singular]);

  const jobForThisTab = Boolean(mine && (!mine.documentType || mine.documentType === tab.id));
  const showJobOutcome = Boolean(mine && jobForThisTab && mine.id !== dismissedJobId);

  const progress =
    running && mine?.kind === "sheet"
      ? mine.phase === "making"
        ? { phase: "making" as const, index: mine.index, total: mine.total }
        : { phase: "extracting" as const }
      : null;
  const pdfPending = Boolean(running && mine?.kind === "file");

  const failedHref = showJobOutcome && mine?.phase === "error" ? mine.reviewHref : null;
  const error = localError || (showJobOutcome && mine?.phase === "error" ? mine.error || "" : "");

  useEffect(() => {
    if (!mine?.autoOpen || !mine.reviewHref) return;
    const href = mine.reviewHref;
    consumeDocumentImportAutoOpen();
    router.push(href);
  }, [mine?.autoOpen, mine?.id, mine?.reviewHref, router]);

  useEffect(() => {
    if (!showJobOutcome || !mine || mine.kind !== "sheet" || mine.phase !== "complete") return;
    setStep(5);
    if (refreshedJobId.current !== mine.id) {
      refreshedJobId.current = mine.id;
      router.refresh({ feedback: "silent" });
    }
  }, [mine, router, showJobOutcome]);

  const reviewRows: ImportReviewRow[] = useMemo(() => {
    if (!preview) return [];
    return preview.rows.map((row) => ({
      kind: "party_item",
      key: row.key,
      row: row.rowNumber,
      name: row.customerName || "—",
      subtitle: [row.ntn ? `NTN ${row.ntn}` : "", row.date, row.itemName].filter(Boolean).join(" · "),
      amount: row.amountPkr,
      action: row.action,
      reason: row.reason,
    }));
  }, [preview]);

  const { createdLinks, skippedResultLines, createdCount } = useMemo(() => {
    const rows = mine?.rows ?? [];
    const map = new Map<string, { number: string; href: string; subtitle: string; rowCount: number }>();
    const skipped: { key: string; text: string }[] = [];
    for (const row of rows) {
      if (row.message) {
        skipped.push({ key: `skip-${row.rowNumber}`, text: `Row ${row.rowNumber}: ${row.message}` });
      }
      if (!row.invoiceHref || !row.invoiceNumber) continue;
      const existing = map.get(row.invoiceNumber);
      if (existing) {
        existing.rowCount += 1;
        existing.subtitle = `${row.customerName || "—"} · ${existing.rowCount} rows`;
      } else {
        map.set(row.invoiceNumber, {
          number: row.invoiceNumber,
          href: row.invoiceHref,
          subtitle: `${row.customerName || "—"} · 1 row`,
          rowCount: 1,
        });
      }
    }
    const links = [...map.values()].map(({ number, href, subtitle }) => ({ number, href, subtitle }));
    return {
      createdLinks: links,
      skippedResultLines: skipped,
      createdCount: mine?.created || links.length,
    };
  }, [mine?.created, mine?.rows]);

  function resetWizard() {
    if (mine) setDismissedJobId(mine.id);
    setStep(1);
    setFile(null);
    setLocalError("");
    setGridHeaders([]);
    setGridRows([]);
    setGridTotalRows(0);
    setPreview(null);
  }

  function selectFile(next: File | null) {
    if (running || gridPending || previewPending) return;
    if (mine) setDismissedJobId(mine.id);
    setLocalError("");
    setGridHeaders([]);
    setGridRows([]);
    setGridTotalRows(0);
    setPreview(null);
    if (!next) {
      setFile(null);
      return;
    }
    if (isSalesSpreadsheetName(next.name)) {
      if (saleSheetTooLarge(next.size)) {
        setFile(null);
        setLocalError("Choose a spreadsheet between 1 byte and 2 MB.");
        return;
      }
      setFile(next);
      return;
    }
    if (!resolvePurchaseImportMimeType(next)) {
      setFile(null);
      setLocalError("Choose a PDF, image (JPEG, PNG, WebP, or GIF), CSV, or Excel file to continue.");
      return;
    }
    const maxMb = MAX_PURCHASE_PDF_BYTES / (1024 * 1024);
    if (!next.size || next.size > MAX_PURCHASE_PDF_BYTES) {
      setFile(null);
      setLocalError(`Choose a file between 1 byte and ${maxMb} MB.`);
      return;
    }
    setFile(next);
  }

  function startPdfOrImageExtract() {
    if (!file || disabled || running) return;
    if (mine) setDismissedJobId(mine.id);
    setLocalError("");
    const formData = new FormData();
    formData.set("documentType", tab.id);
    formData.set("file", file);
    const started = startDocumentImport({
      module,
      kind: "file",
      documentType: tab.id,
      fileName: file.name,
      formData,
    });
    if (!started.ok) {
      setLocalError("An import is already running.");
      return;
    }
    setDismissedJobId(null);
    setFile(null);
  }

  async function goToPreviewStep() {
    if (!file || disabled || running || gridPending) return;
    setLocalError("");
    setGridPending(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase();
      if (ext === "csv") {
        const text = await file.text();
        if (!text.trim()) {
          setLocalError("Choose a non-empty file.");
          return;
        }
        const parsed = parseCsv(text);
        if (!parsed.ok) {
          setLocalError(parsed.message || "Could not read this CSV file.");
          return;
        }
        setGridHeaders(parsed.headers);
        setGridTotalRows(parsed.rows.length);
        setGridRows(parsed.rows.slice(0, FILE_PREVIEW_MAX_ROWS));
        setStep(2);
        return;
      }

      const formData = new FormData();
      formData.set("documentType", tab.id);
      formData.set("file", file);
      const res = await readSalesSpreadsheetGrid(formData);
      if (!res.ok) {
        setLocalError(res.message);
        return;
      }
      setGridHeaders(res.headers);
      setGridRows(res.rows);
      setGridTotalRows(res.totalRows);
      setStep(2);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Could not read this spreadsheet.");
    } finally {
      setGridPending(false);
    }
  }

  async function goToReviewStep() {
    if (!file || disabled || running || previewPending) return;
    setLocalError("");
    setPreviewPending(true);
    try {
      const formData = new FormData();
      formData.set("documentType", tab.id);
      formData.set("file", file);
      const res = await previewSalesSpreadsheet(formData);
      if (!res.ok) {
        setLocalError(res.message);
        return;
      }
      setPreview(res);
      setStep(3);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Could not validate this spreadsheet.");
    } finally {
      setPreviewPending(false);
    }
  }

  function startSpreadsheetImport() {
    if (!file || !preview || preview.readyDocuments <= 0 || disabled || running) return;
    setLocalError("");
    const formData = new FormData();
    formData.set("documentType", tab.id);
    formData.set("file", file);
    const started = startDocumentImport({
      module,
      kind: "sheet",
      documentType: tab.id,
      fileName: file.name,
      formData,
    });
    if (!started.ok) {
      setLocalError("An import is already running.");
      return;
    }
    setDismissedJobId(null);
  }

  const fileInfo = file ? describeFile(file) : null;
  const isPdfOrImage = Boolean(file && !fileInfo?.isSpreadsheet);
  const busy = running || gridPending || previewPending;

  const dropzoneFileIcon = fileInfo?.isSpreadsheet ? (
    <FileSpreadsheet className="size-9" strokeWidth={1.5} />
  ) : fileInfo?.isImage ? (
    <FileImage className="size-9" strokeWidth={1.5} />
  ) : (
    <FileText className="size-9" strokeWidth={1.5} />
  );

  const primaryDisabled =
    disabled ||
    busy ||
    (step === 1 && (!file || Boolean(failedHref))) ||
    (step === 3 && (!preview || preview.readyDocuments <= 0)) ||
    (step === 4 && (!file || !preview || preview.readyDocuments <= 0));

  const primaryLabel =
    step === 1
      ? isPdfOrImage
        ? "Extract"
        : "Continue"
      : step === 4
        ? "Import"
        : "Next";

  function handlePrimary() {
    if (step === 1) {
      if (isPdfOrImage) startPdfOrImageExtract();
      else void goToPreviewStep();
      return;
    }
    if (step === 2) {
      void goToReviewStep();
      return;
    }
    if (step === 3) {
      setLocalError("");
      setStep(4);
      return;
    }
    if (step === 4) {
      startSpreadsheetImport();
    }
  }

  return (
    <section
      aria-label={tab.title}
      className="w-full space-y-7 rounded-[24px] bg-card p-5 shadow-none [zoom:0.9] sm:p-8 lg:px-10 lg:py-9"
    >
      <div className="shrink-0 space-y-7 text-start">
        <div className="space-y-1.5">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-[30px]">
            {tab.title}
          </h2>
        </div>
        <ImportStepTrack step={step} />
      </div>

      <div className="min-h-0">
        {step === 1 ? (
          <div className="flex flex-wrap items-stretch gap-6">
            <div className="flex min-w-0 flex-[1.4_1_360px] flex-col gap-3">
              <CsvImportDropzone
                hero
                fileName={file?.name ?? ""}
                fileSize={file?.size ?? 0}
                disabled={disabled || busy}
                accept={ACCEPTED_IMPORT_TYPES}
                skipCsvValidation
                singleFileOnly
                onMultiFileDrop={() => setLocalError("Choose one file at a time.")}
                fileKindLabel={fileInfo?.kindLabel}
                fileIcon={dropzoneFileIcon}
                dropTitle="Drop your file here"
                dropHint="PDF, image, CSV, or Excel — or click to browse"
                dropActiveTitle="Drop to upload"
                ariaLabel="Drop a PDF, image, CSV, or Excel file here or browse"
                changeFileLabel="Click or drop to change file"
                chips={[
                  `.csv, .xlsx (up to ${formatCsvImportFileSize(SALE_SHEET_MAX_BYTES)})`,
                  `PDF / Image (up to ${formatCsvImportFileSize(MAX_PURCHASE_PDF_BYTES)})`,
                  "UTF-8",
                ]}
                onFile={(next) => selectFile(next)}
                onClear={() => selectFile(null)}
              />
              {error ? (
                <div
                  role="alert"
                  className="rounded-xl bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-destructive"
                >
                  <p>{error}</p>
                  {failedHref ? (
                    <Link
                      href={failedHref}
                      className="mt-2 inline-flex min-h-10 items-center gap-2 font-medium underline"
                    >
                      Open saved import <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </div>
            <div className="flex min-w-0 flex-[1_1_340px] flex-col [&>aside]:flex-1">
              <ImportTemplatePanel
                title="Your Excel file should look like this"
                headers={template.headers}
                rows={template.sampleRows}
                requiredHeaders={template.requiredHeaders}
                emptyCellText="leave blank"
                scrollable
                numericHeaders={["qty", "rate", "tax", "discount"]}
                notes={templateNotes}
                onDownload={() => downloadTextFile(template.csv, template.filename)}
              />
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="flex min-h-0 flex-col gap-2">
            <CsvGridPreview
              headers={gridHeaders}
              rows={gridRows}
              maxHeight="min(55vh, 520px)"
              stackBelowMd
            />
            <p className="text-xs text-muted-foreground">
              {gridTotalRows > FILE_PREVIEW_MAX_ROWS
                ? `Showing first ${FILE_PREVIEW_MAX_ROWS} of ${gridTotalRows} rows.`
                : `${gridTotalRows} ${gridTotalRows === 1 ? "row" : "rows"} in this file.`}
            </p>
            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 3 && preview ? (
          <div className="space-y-6">
            <ImportStatTiles
              mode={tab.id}
              create={preview.readyDocuments}
              update={0}
              skip={preview.skipRows}
              linesCount={preview.totalLines}
              newClientsCount={preview.newCustomers}
              readyRowsCount={preview.readyRows}
            />
            {preview.readyDocuments <= 0 ? (
              <p className="text-sm text-muted-foreground">
                No ready {tab.plural} to import. Fix the highlighted rows and upload again.
              </p>
            ) : null}
            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
            <ImportReviewTable
              mode={tab.id}
              rows={reviewRows}
              localizeReason={(reason) => reason}
            />
          </div>
        ) : null}

        {step === 4 && preview ? (
          <div className="space-y-4">
            <ImportConfirmSummary
              mode={tab.id}
              create={preview.readyDocuments}
              update={0}
              skip={preview.skipRows}
              linesCount={preview.totalLines}
              newClientsCount={preview.newCustomers}
              readyRowsCount={preview.readyRows}
            />
            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 5 ? (
          <ImportResultsHero
            mode={tab.id}
            written={createdCount}
            skipped={skippedResultLines.length}
            lines={skippedResultLines}
            createdLinks={createdLinks}
            maintainHref={tab.listHref}
            onViewItems={() => router.push(tab.listHref)}
            onDone={resetWizard}
          />
        ) : null}
      </div>

      {step <= 4 ? (
        <div
          className={cn(
            "shrink-0 border-t border-[var(--color-border-subtle)] pt-4 sm:pt-6",
            (progress || pdfPending) && "rounded-b-2xl bg-[color-mix(in_oklab,var(--color-chart-sales)_7%,var(--card))] px-4 pb-4",
          )}
        >
          {progress ? (
            <SalesSheetProgressRow progress={progress} />
          ) : pdfPending ? (
            <PurchaseImportExtractStatusRow active module={module} />
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center sm:justify-end sm:gap-3">
              <p className="flex min-w-0 items-center gap-2.5 text-sm text-muted-foreground max-sm:order-last sm:mr-auto">
                <span
                  className={cn(
                    "size-2.5 shrink-0 rounded-full",
                    file ? "bg-[var(--color-forest)]" : "bg-[var(--color-ink-3)]",
                  )}
                  aria-hidden
                />
                <span className="truncate">
                  {file && fileInfo
                    ? `${file.name} · ${formatCsvImportFileSize(file.size)} · ${fileInfo.kindLabel}`
                    : "No file selected yet"}
                </span>
              </p>
              {step > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 rounded-[14px] px-5"
                  disabled={busy}
                  onClick={() => {
                    setLocalError("");
                    setStep((prev) => (prev - 1) as CsvImportWizardStep);
                  }}
                >
                  Back
                </Button>
              ) : null}
              <Button
                type="button"
                className="h-12 min-w-36 gap-2 rounded-[14px] bg-[var(--color-forest)] px-5 font-semibold text-[var(--color-on-forest)] hover:bg-[var(--color-forest)]/90 disabled:bg-[var(--color-border-subtle)] disabled:text-muted-foreground disabled:opacity-100"
                disabled={primaryDisabled}
                aria-busy={busy}
                onClick={handlePrimary}
              >
                {busy ? <Spinner className="size-4" aria-hidden /> : null}
                {primaryLabel}
                {!busy ? <ArrowRight className="size-[18px]" aria-hidden /> : null}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
