"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowRight, Download } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { toast } from "sonner";
import {
  commitRecurringPlansCsv,
  previewRecurringPlansCsv,
} from "@/actions/collections-recurring-import";
import { commitDocumentCsvImport, previewDocumentCsvImport } from "@/actions/document-csv-import";
import { commitItemCsv, previewItemCsv } from "@/actions/item-csv";
import { commitPartyCsv, previewPartyCsv } from "@/actions/party-csv";
import {
  parseCollectionsImportCsv,
  validateImportRow,
  type CollectionsImportFieldKey,
} from "@/lib/collections/csv";
import {
  RECURRING_PLAN_REQUIRED_HEADERS,
  type RecurringConflictPolicy,
} from "@/lib/collections/recurring/import-csv";
import { CsvImportDropzone } from "@/components/import/csv-import-dropzone";
import {
  ImportConfirmSummary,
  ImportResultsHero,
  ImportReviewTable,
  ImportStatTiles,
  ImportStepTrack,
  ImportTemplatePanel,
  type ImportRedesignMode,
} from "@/components/import/inventory-csv-import-ui";
import { useCollectionsImport } from "@/components/collections/collections-import-runner";
import { CsvGridPreview } from "@/components/import/csv-grid-preview";
import {
  buildPreviewSkipLines,
  CSV_CLIENT_MAX_BYTES,
  downloadTextFile,
  mapImportErrorMessage,
  type CsvImportResultLine,
} from "@/components/import/csv-import-dialogs";
import type {
  CsvImportWizardMode,
  CsvImportWizardStep,
  ImportReviewRow,
  PartyItemPreviewState,
} from "@/components/import/csv-import-wizard-types";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { useI18n } from "@/components/language-provider";
import { createTranslator } from "@/lib/i18n/translate";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { parseCsv } from "@/lib/csv/tabular-file";
import { excelFileToCsvText, isExcelFileName } from "@/lib/csv/spreadsheet-to-csv";
import {
  buildImportTemplateCsv,
  importTemplateFilename,
  importTemplateHeaders,
  importTemplateSampleRows,
  type ImportTemplateConfig,
} from "@/lib/csv/import-templates";
import { cn } from "@/lib/utils";

const FILE_PREVIEW_MAX_ROWS = 50;

const REASON_KEYS: Record<string, string> = {
  duplicate_ntn: "import.reason.duplicate_ntn",
  duplicate_cnic: "import.reason.duplicate_cnic",
  duplicate_name: "import.reason.duplicate_name",
  party: "import.reason.party",
  item: "import.reason.item",
  header_mismatch: "import.reason.header_mismatch",
  permission_denied: "import.reason.permission_denied",
  missing_name: "import.reason.missing_name",
  invalid_registration: "import.reason.invalid_registration",
  sandbox_fixture: "import.reason.sandbox_fixture",
  misc_sku: "import.reason.misc_sku",
  misc_item: "import.reason.misc_item",
  already_in_catalog: "import.reason.already_in_catalog",
  unknown_unit: "import.reason.unknown_unit",
  missing_unit: "import.reason.missing_unit",
  invalid_tax: "import.reason.invalid_tax",
  invalid_sale_rate: "import.reason.invalid_sale_rate",
  invalid_purchase_rate: "import.reason.invalid_purchase_rate",
  invalid_reorder_level: "import.reason.invalid_reorder_level",
  bad_line_no: "import.reason.bad_line_no",
  unit: "import.reason.unit",
  invalid_field: "import.reason.invalid_field",
  invalid_province: "import.reason.invalid_province",
};

const PARTY_REASON_KEYS: Record<string, string> = {
  duplicate_ntn: "import.reason.party_duplicate_ntn",
  duplicate_cnic: "import.reason.party_duplicate_cnic",
  duplicate_name: "import.reason.party_duplicate_name",
};

export function localizeImportReason(
  reason: string,
  t: (key: string) => string,
  mode?: CsvImportWizardMode["mode"],
): string {
  const key = (mode === "party" ? PARTY_REASON_KEYS[reason] : undefined) ?? REASON_KEYS[reason];
  if (!key) return reason;
  const translated = t(key);
  return translated === key ? reason : translated;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildPartyItemReviewRows(
  rows: Array<
    | { row: number; status: "ready"; action: "create" | "update"; name: string; sku?: string }
    | { row: number; status: "skipped"; name: string; reason: string; sku?: string }
  >,
  includeSku: boolean,
): ImportReviewRow[] {
  return rows.map((row) => {
    if (row.status === "ready") {
      return {
        kind: "party_item",
        key: `ready-${row.row}`,
        row: row.row,
        name: row.name,
        sku: includeSku ? row.sku : undefined,
        action: row.action,
      };
    }
    return {
      kind: "party_item",
      key: `skip-${row.row}`,
      row: row.row,
      name: row.name,
      sku: includeSku ? row.sku : undefined,
      action: "skip",
      reason: row.reason,
    };
  });
}

function buildDocumentReviewRows(
  ready: Array<{
    groupKey: string;
    date: string;
    partyName: string;
    lineCount: number;
  }>,
  skipped: Array<{ groupKey: string; reason: string; message?: string }>,
): ImportReviewRow[] {
  const readyRows: ImportReviewRow[] = ready.map((row) => ({
    kind: "document_ready",
    key: `ready-${row.groupKey}`,
    groupKey: row.groupKey,
    date: row.date,
    partyName: row.partyName,
    lineCount: row.lineCount,
    action: "new_draft",
  }));
  const skippedRows: ImportReviewRow[] = skipped.map((row, index) => ({
    kind: "document_skipped",
    key: `skip-${row.groupKey}-${index}`,
    groupKey: row.groupKey,
    action: "skip",
    reason: row.reason,
    message: row.message,
  }));
  return [...readyRows, ...skippedRows];
}

function StepIndicator({ step, t }: { step: CsvImportWizardStep; t: (key: string) => string }) {
  const steps: { n: CsvImportWizardStep; labelKey: string }[] = [
    { n: 1, labelKey: "import.wizard.step.upload" },
    { n: 2, labelKey: "import.wizard.step.preview" },
    { n: 3, labelKey: "import.wizard.step.review" },
    { n: 4, labelKey: "import.wizard.step.confirm" },
    { n: 5, labelKey: "import.wizard.step.results" },
  ];
  return (
    <ol className="flex flex-wrap gap-1 text-[10px] sm:gap-2 sm:text-xs" aria-label={t("import.wizard.title")}>
      {steps.map(({ n, labelKey }) => (
        <li
          key={n}
          aria-current={step === n ? "step" : undefined}
          aria-label={`${n}. ${t(labelKey)}`}
          className={cn(
            "rounded-full px-2 py-1 tabular-nums",
            step === n
              ? "bg-[var(--color-lavender-soft)] font-semibold text-[var(--color-ink)]"
              : step > n
                ? "text-[var(--color-ink)]"
                : "text-muted-foreground",
          )}
        >
          <span className="md:hidden tabular-nums" aria-hidden>{n}</span>
          <span className="hidden md:inline">
            {n}. {t(labelKey)}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function CsvImportWizardDialog({
  open,
  onOpenChange,
  config,
  embedded = false,
  englishOnly = false,
  title,
  maintainHref,
  onImported,
  commitDisabled = false,
  allowParentGrouping = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: CsvImportWizardMode;
  /** Full-page masters / collections import: render card UI instead of modal. */
  embedded?: boolean;
  /** Collections / Maintain import: English copy on every wizard string. */
  englishOnly?: boolean;
  title?: string;
  /** After import, link to Maintain → Clients, Vendors, Items, or Inventory. */
  maintainHref?: string;
  /** Collections page refreshes recent batches after a commit. */
  onImported?: () => void;
  /** Hide the final import action when the user cannot commit. */
  commitDisabled?: boolean;
  /** Collections import: optional parent-group review after the rows are saved. */
  allowParentGrouping?: boolean;
}) {
  const { t: localeT } = useI18n();
  const redesignMode: ImportRedesignMode | null = useMemo(() => {
    if (!embedded) return null;
    if (config.mode === "collections") return "collections";
    if (config.mode === "recurring_plans") return "recurring_plans";
    if (config.mode === "party") return config.kind === "customer" ? "clients" : "vendors";
    if (config.mode === "item") return config.source === "inventory" ? "inventory" : "items";
    return null;
  }, [embedded, config]);
  const redesign = redesignMode !== null;
  const isCollectionsRedesign = redesignMode === "collections";
  const isRecurringPlansRedesign = redesignMode === "recurring_plans";
  const forceEnglish = redesign || englishOnly;
  /**
   * Masters (clients, vendors, items, inventory) and receivables / recurring plans also accept .xlsx.
   * Document-line imports stay CSV-only.
   */
  const excelImportEnabled =
    config.mode === "party" ||
    config.mode === "item" ||
    config.mode === "collections" ||
    config.mode === "recurring_plans";
  const invalidFileTypeKey = excelImportEnabled
    ? "import.wizard.invalidFileTypeSpreadsheet"
    : "import.wizard.invalidFileType";
  const t = useMemo(
    () => (forceEnglish ? createTranslator("en") : localeT),
    [forceEnglish, localeT],
  );
  const router = useRouter();
  const [step, setStep] = useState<CsvImportWizardStep>(1);
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState(0);
  const [csvText, setCsvText] = useState("");
  const [parseError, setParseError] = useState<string | null>(null);
  const [gridHeaders, setGridHeaders] = useState<string[]>([]);
  const [gridRows, setGridRows] = useState<string[][]>([]);
  const [gridTotalRows, setGridTotalRows] = useState(0);

  const [previewPending, setPreviewPending] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [partyItemPreview, setPartyItemPreview] = useState<PartyItemPreviewState | null>(null);
  const [documentPreview, setDocumentPreview] = useState<{
    readyCount: number;
    skipCount: number;
    token: string;
    reviewRows: ImportReviewRow[];
  } | null>(null);
  const [collectionsPreview, setCollectionsPreview] = useState<{
    createCount: number;
    skipCount: number;
    warningsCount: number;
    reviewRows: ImportReviewRow[];
    rows: Partial<Record<CollectionsImportFieldKey, string>>[];
  } | null>(null);
  const [recurringPreview, setRecurringPreview] = useState<{
    createCount: number;
    updateCount: number;
    skipCount: number;
    warningsCount: number;
    token: string;
    reviewRows: ImportReviewRow[];
  } | null>(null);
  const [conflictPolicy, setConflictPolicy] = useState<RecurringConflictPolicy>("skip");
  const [confirmUpdatesChecked, setConfirmUpdatesChecked] = useState(false);
  const recurringPreviewReqRef = useRef(0);

  const [resultSummary, setResultSummary] = useState("");
  const [resultCounts, setResultCounts] = useState({ written: 0, skipped: 0 });
  const [resultFinished, setResultFinished] = useState(true);
  const [resultLines, setResultLines] = useState<CsvImportResultLine[] | undefined>();
  const [commitPending, startCommit] = useTransition();
  const [awaitingRelease, setAwaitingRelease] = useState(false);
  const [suggestGroups, setSuggestGroups] = useState(false);
  const collectionsImport = useCollectionsImport();

  const writeCount = useMemo(() => {
    if (config.mode === "document") return documentPreview?.readyCount ?? 0;
    if (config.mode === "collections") return collectionsPreview?.createCount ?? 0;
    if (config.mode === "recurring_plans") {
      return (recurringPreview?.createCount ?? 0) + (recurringPreview?.updateCount ?? 0);
    }
    if (!partyItemPreview) return 0;
    return partyItemPreview.createCount + partyItemPreview.updateCount;
  }, [config.mode, collectionsPreview, documentPreview, partyItemPreview, recurringPreview]);

  const importTemplate = useMemo(() => {
    const templateConfig = config as ImportTemplateConfig;
    return {
      headers: importTemplateHeaders(templateConfig),
      sampleRows: importTemplateSampleRows(templateConfig),
      filename: importTemplateFilename(templateConfig),
      csv: buildImportTemplateCsv(templateConfig),
    };
  }, [config]);

  const skipCount = useMemo(() => {
    if (config.mode === "document") return documentPreview?.skipCount ?? 0;
    if (config.mode === "collections") return collectionsPreview?.skipCount ?? 0;
    if (config.mode === "recurring_plans") return recurringPreview?.skipCount ?? 0;
    return partyItemPreview?.skipCount ?? 0;
  }, [config.mode, collectionsPreview, documentPreview, partyItemPreview, recurringPreview]);

  const pendingToken = useMemo(() => {
    if (config.mode === "document") return documentPreview?.token ?? null;
    if (config.mode === "collections") return collectionsPreview ? "collections" : null;
    if (config.mode === "recurring_plans") return recurringPreview?.token ?? null;
    return partyItemPreview?.token ?? null;
  }, [config.mode, collectionsPreview, documentPreview, partyItemPreview, recurringPreview]);

  const resetWizard = useCallback(() => {
    setSuggestGroups(false);
    setConflictPolicy("skip");
    setConfirmUpdatesChecked(false);
    setStep(1);
    setFileName("");
    setFileSize(0);
    setCsvText("");
    setParseError(null);
    setGridHeaders([]);
    setGridRows([]);
    setGridTotalRows(0);
    setPreviewPending(false);
    setPreviewError(null);
    setPartyItemPreview(null);
    setDocumentPreview(null);
    setCollectionsPreview(null);
    setRecurringPreview(null);
    setResultSummary("");
    setResultCounts({ written: 0, skipped: 0 });
    setResultFinished(true);
    setResultLines(undefined);
  }, []);

  useEffect(() => {
    if (!open) resetWizard();
  }, [open, resetWizard]);

  function handleOpenChange(next: boolean) {
    if (commitPending || awaitingRelease) return;
    if (!next) resetWizard();
    onOpenChange(next);
  }

  const forceCloseWizard = useCallback(() => {
    resetWizard();
    onOpenChange(false);
  }, [onOpenChange, resetWizard]);

  const clearPickedFile = useCallback(() => {
    setFileName("");
    setFileSize(0);
    setCsvText("");
    setPreviewError(null);
    setGridHeaders([]);
    setGridRows([]);
    setGridTotalRows(0);
    setPartyItemPreview(null);
    setDocumentPreview(null);
    setCollectionsPreview(null);
    setRecurringPreview(null);
    setConfirmUpdatesChecked(false);
  }, []);

  async function handleFilePick(file: File) {
    setParseError(null);
    setPreviewError(null);
    const name = file.name.toLowerCase();
    const isExcel = excelImportEnabled && isExcelFileName(name);
    const isValidCsv =
      name.endsWith(".csv") || (!name.includes(".") && file.type.toLowerCase() === "text/csv");
    if (!isValidCsv && !isExcel) {
      clearPickedFile();
      setParseError(t(invalidFileTypeKey));
      return;
    }
    if (file.size > CSV_CLIENT_MAX_BYTES) {
      clearPickedFile();
      setParseError(t("import.tooLarge"));
      return;
    }
    try {
      let text: string;
      if (isExcel) {
        // Excel is converted to CSV text here, so every later step is the CSV path.
        const converted = await excelFileToCsvText(file);
        if (!converted.ok) {
          clearPickedFile();
          setParseError(t("import.parseFailedExcel"));
          return;
        }
        text = converted.text;
      } else {
        text = await file.text();
      }
      if (text.trim().length === 0) {
        clearPickedFile();
        setParseError(t("import.parseFailed"));
        return;
      }
      setFileName(file.name);
      setFileSize(file.size);
      setCsvText(text);
      setPartyItemPreview(null);
      setDocumentPreview(null);
      setCollectionsPreview(null);
      setRecurringPreview(null);
      setConfirmUpdatesChecked(false);
    } catch {
      clearPickedFile();
      setParseError(t("import.parseFailed"));
    }
  }

  function goToFilePreview() {
    setParseError(null);
    setPreviewError(null);
    const parsed = parseCsv(csvText);
    if (!parsed.ok) {
      setParseError(parsed.message || t("import.parseFailed"));
      return;
    }
    setGridHeaders(parsed.headers);
    setGridTotalRows(parsed.rows.length);
    setGridRows(parsed.rows.slice(0, FILE_PREVIEW_MAX_ROWS));
    setStep(2);
  }

  function runCollectionsPreview() {
    const parsed = parseCollectionsImportCsv(csvText);
    if (!parsed.ok) {
      setPreviewError(parsed.message || t("import.parseFailed"));
      return;
    }
    const mappedRows: Partial<Record<CollectionsImportFieldKey, string>>[] = [];
    const reviewRows: ImportReviewRow[] = [];
    let createCount = 0;
    let skipped = 0;
    let warningsCount = 0;
    parsed.rows.forEach((cells, index) => {
      const values: Partial<Record<CollectionsImportFieldKey, string>> = {};
      parsed.mapping.forEach((key, colIdx) => {
        if (key) values[key] = cells[colIdx] ?? "";
      });
      const validated = validateImportRow(index + 2, values);
      const formattedAmount =
        validated.amount > 0
          ? validated.amount.toLocaleString("en-PK")
          : (values.amount ?? "").trim();
      mappedRows.push(validated.values);
      if (validated.errors.length) {
        skipped += 1;
        reviewRows.push({
          kind: "party_item",
          key: `skip-${validated.rowNumber}`,
          row: validated.rowNumber,
          name: values.party_name?.trim() || "—",
          amount: formattedAmount,
          action: "skip",
          reason: validated.errors.join("; "),
        });
        return;
      }
      createCount += 1;
      if (validated.warnings.length) warningsCount += 1;
      reviewRows.push({
        kind: "party_item",
        key: `ready-${validated.rowNumber}`,
        row: validated.rowNumber,
        name: validated.values.party_name?.trim() || "—",
        amount: formattedAmount,
        action: "create",
        reason: validated.warnings[0],
      });
    });
    setPartyItemPreview(null);
    setDocumentPreview(null);
    setCollectionsPreview({ createCount, skipCount: skipped, warningsCount, reviewRows, rows: mappedRows });
    setStep(3);
  }

  async function runRecurringPlansPreview(nextPolicy: RecurringConflictPolicy, manageLoading = false) {
    const reqId = recurringPreviewReqRef.current + 1;
    recurringPreviewReqRef.current = reqId;
    if (manageLoading) {
      setPreviewPending(true);
      setPreviewError(null);
    }
    try {
      const result = await previewRecurringPlansCsv(csvText, {
        fileName: fileName || "recurring-plans.csv",
        conflictPolicy: nextPolicy,
      });
      if (recurringPreviewReqRef.current !== reqId) return;
      if (!result.ok) {
        setPreviewError(result.message);
        return;
      }
      const mappedReviewRows: ImportReviewRow[] = result.data.rows.map((row) => ({
        kind: "party_item",
        key: `${row.action}-${row.row}`,
        row: row.row,
        name: row.name,
        subtitle: row.subtitle,
        amount: row.amount,
        action: row.action,
        reason: row.reason,
        warning: row.warning,
      }));
      setPartyItemPreview(null);
      setDocumentPreview(null);
      setCollectionsPreview(null);
      setConfirmUpdatesChecked(false);
      setConflictPolicy(nextPolicy);
      setRecurringPreview({
        createCount: result.data.createCount,
        updateCount: result.data.updateCount,
        skipCount: result.data.skipCount,
        warningsCount: result.data.warningsCount,
        token: result.data.token,
        reviewRows: mappedReviewRows,
      });
      setStep(3);
    } catch (error) {
      if (recurringPreviewReqRef.current === reqId) {
        setPreviewError(error instanceof Error ? error.message : t("import.parseFailed"));
      }
    } finally {
      if (manageLoading && recurringPreviewReqRef.current === reqId) setPreviewPending(false);
    }
  }

  async function runServerPreview() {
    setPreviewPending(true);
    setPreviewError(null);
    try {
      if (config.mode === "collections") {
        runCollectionsPreview();
        return;
      }
      if (config.mode === "recurring_plans") {
        await runRecurringPlansPreview(conflictPolicy);
        return;
      }
      if (config.mode === "party") {
        const result = await previewPartyCsv(config.kind, csvText);
        if (!result.ok) {
          setPreviewError(mapImportErrorMessage(result.message, t));
          return;
        }
        setPartyItemPreview({
          createCount: result.data.createCount,
          updateCount: result.data.updateCount,
          skipCount: result.data.skipCount,
          readyCount: result.data.createCount + result.data.updateCount,
          token: result.data.token,
          reviewRows: buildPartyItemReviewRows(result.data.rows, false),
        });
        setDocumentPreview(null);
        setStep(3);
        return;
      }
      if (config.mode === "item") {
        const result = await previewItemCsv(
          csvText,
          config.source === "inventory" ? { source: "inventory" } : undefined,
        );
        if (!result.ok) {
          setPreviewError(mapImportErrorMessage(result.message, t));
          return;
        }
        setPartyItemPreview({
          createCount: result.data.createCount,
          updateCount: result.data.updateCount,
          skipCount: result.data.skipCount,
          readyCount: result.data.createCount + result.data.updateCount,
          token: result.data.token,
          reviewRows: buildPartyItemReviewRows(result.data.rows, true),
        });
        setDocumentPreview(null);
        setStep(3);
        return;
      }
      const result = await previewDocumentCsvImport(config.type, csvText);
      if (!result.ok) {
        setPreviewError(mapImportErrorMessage(result.message, t));
        return;
      }
      setPartyItemPreview(null);
      setDocumentPreview({
        readyCount: result.readyCount,
        skipCount: result.skipCount,
        token: result.token,
        reviewRows: buildDocumentReviewRows(result.ready, result.skipped),
      });
      setStep(3);
    } catch (error) {
      setPreviewError(
        error instanceof Error ? error.message : t("import.parseFailed"),
      );
    } finally {
      setPreviewPending(false);
    }
  }

  function finishCommit(params: {
    written: number;
    skipped: number;
    failed: number;
    failureLines: CsvImportResultLine[];
    previewLines?: CsvImportResultLine[];
    refresh?: boolean;
  }) {
    const { written, skipped, failed, failureLines, previewLines, refresh = true } = params;
    const localizeReason = (code: string) => localizeImportReason(code, t, config.mode);
    const skipLines =
      previewLines ??
      (config.mode === "document"
        ? buildPreviewSkipLines(
            (documentPreview?.reviewRows.filter((r) => r.kind === "document_skipped") ?? []).map((r) =>
              r.kind === "document_skipped"
                ? { groupKey: r.groupKey, reason: r.reason, message: r.message }
                : { reason: "" },
            ),
            t,
            localizeReason,
          )
        : config.mode === "recurring_plans"
          ? buildPreviewSkipLines(
              (recurringPreview?.reviewRows ?? [])
                .filter((r) => r.kind === "party_item" && r.action === "skip")
                .map((r) =>
                  r.kind === "party_item" ? { row: r.row, reason: r.reason ?? "" } : { reason: "" },
                ),
              t,
              localizeReason,
            )
          : buildPreviewSkipLines(
              (partyItemPreview?.reviewRows ?? [])
                .filter((r) => r.kind === "party_item" && r.action === "skip")
                .map((r) =>
                  r.kind === "party_item" ? { row: r.row, reason: r.reason ?? "" } : { reason: "" },
                ),
              t,
              localizeReason,
            ));

    if (skipped === 0 && failed === 0) {
      toast.success(t("import.success", { count: String(written) }));
      if (refresh) router.refresh({ feedback: "silent" });
      if (redesign) {
        setResultSummary(
          t("import.resultSummary", {
            created: String(written),
            skipped: "0",
          }),
        );
        setResultLines(undefined);
        setResultCounts({ written, skipped: 0 });
        setStep(5);
        return;
      }
      forceCloseWizard();
      return;
    }
    const lines = [...skipLines, ...failureLines];
    setResultSummary(
      t("import.resultSummary", {
        created: String(written),
        skipped: String(skipped + failed),
      }),
    );
    setResultLines(lines.length ? lines : undefined);
    setResultCounts({ written, skipped: skipped + failed });
    setStep(5);
    if (refresh) router.refresh({ feedback: "silent" });
  }

  const importBusy = commitPending || awaitingRelease;

  async function runCollectionsCommit() {
    if (!collectionsPreview) return;
    if (!collectionsImport) {
      setPreviewError("Import could not start.");
      return;
    }
    const rows = collectionsPreview.rows;
    setAwaitingRelease(true);
    try {
      const release = await collectionsImport.start({
        fileName: fileName || "import.csv",
        rows,
        suggestGroups: allowParentGrouping && suggestGroups,
      });
      if (!release.ok && release.created === 0 && release.errors.length === 0) {
        setPreviewError(release.message);
        setStep(4);
        return;
      }
      const failureLines: CsvImportResultLine[] = [
        ...(release.skippedDuplicates
          ? [{ key: "collections-duplicates", text: `${release.skippedDuplicates} duplicate(s) skipped.` }]
          : []),
        ...release.errors.flatMap((row) =>
          row.errors.map((reason, index) => ({
            key: `collections-fail-${row.rowNumber}-${index}`,
            text: t("import.rowSkipped", { row: String(row.rowNumber), reason }),
          })),
        ),
      ];
      setResultSummary(release.message);
      setResultCounts({
        written: release.created,
        skipped: release.finished
          ? release.skippedDuplicates + release.errors.length
          : Math.max(collectionsPreview.skipCount, release.skippedDuplicates + release.errors.length),
      });
      setResultFinished(release.finished);
      setResultLines(failureLines.length ? failureLines : undefined);
      setStep(5);
      onImported?.();
    } catch (error) {
      setPreviewError(error instanceof Error ? error.message : t("import.parseFailed"));
      setStep(4);
    } finally {
      setAwaitingRelease(false);
    }
  }

  function handleImportCommit() {
    if (!pendingToken || writeCount <= 0) return;
    setPreviewError(null);
    if (config.mode === "collections") {
      void runCollectionsCommit();
      return;
    }
    startCommit(async () => {
      try {
      if (config.mode === "party") {
        const result = await commitPartyCsv(config.kind, pendingToken);
        if (!result.ok) {
          setPreviewError(mapImportErrorMessage(result.message, t));
          setStep(3);
          return;
        }
        const written = result.data.created + result.data.updated;
        const failureLines: CsvImportResultLine[] = result.data.rows
          .filter((row) => row.status === "failed")
          .map((row, index) => ({
            key: `fail-${row.row}-${index}`,
            text: t("import.rowSkipped", {
              row: String(row.row),
              reason: row.message
                ? localizeImportReason(row.message, t, config.mode)
                : row.status,
            }),
          }));
        finishCommit({
          written,
          skipped: skipCount,
          failed: failureLines.length,
          failureLines,
        });
        return;
      }
      if (config.mode === "recurring_plans") {
        const result = await commitRecurringPlansCsv(pendingToken);
        if (!result.ok) {
          setPreviewError(result.message);
          setStep(3);
          return;
        }
        const failureLines: CsvImportResultLine[] = result.data.rows
          .filter((row) => row.status === "failed")
          .map((row, index) => ({
            key: `recurring-fail-${row.row}-${index}`,
            text: t("import.rowSkipped", {
              row: String(row.row),
              reason: row.message ?? row.status,
            }),
          }));
        finishCommit({
          written: result.data.created + result.data.updated,
          skipped: skipCount,
          failed: result.data.failed,
          failureLines,
        });
        onImported?.();
        return;
      }
      if (config.mode === "item") {
        const result = await commitItemCsv(pendingToken);
        if (!result.ok) {
          setPreviewError(mapImportErrorMessage(result.message, t));
          setStep(3);
          return;
        }
        const failureLines: CsvImportResultLine[] = result.data.rows
          .filter((row) => row.status === "failed")
          .map((row, index) => ({
            key: `item-fail-${row.row}-${index}`,
            text: t("import.rowSkipped", {
              row: String(row.row),
              reason: row.message
                ? localizeImportReason(row.message, t, config.mode)
                : row.status,
            }),
          }));
        finishCommit({
          written: result.data.created + result.data.updated,
          skipped: skipCount,
          failed: result.data.failed,
          failureLines,
        });
        return;
      }
      const result = await commitDocumentCsvImport(config.type, pendingToken);
      if (!result.ok) {
        setPreviewError(mapImportErrorMessage(result.message, t));
        setStep(3);
        return;
      }
      const failureLines: CsvImportResultLine[] = result.results
        .filter((row) => row.status === "failed")
        .map((row, index) => ({
          key: `doc-fail-${row.groupKey}-${index}`,
          text: t("import.rowSkipped", {
            row: row.groupKey,
            reason: row.message
              ? localizeImportReason(row.message, t)
              : row.status,
          }),
        }));
      finishCommit({
        written: result.created,
        skipped: skipCount,
        failed: result.failed,
        failureLines,
      });
      } catch (error) {
        setPreviewError(
          error instanceof Error ? error.message : t("import.parseFailed"),
        );
        setStep(3);
      }
    });
  }

  const reviewRows =
    config.mode === "document"
      ? (documentPreview?.reviewRows ?? [])
      : config.mode === "collections"
        ? (collectionsPreview?.reviewRows ?? [])
        : config.mode === "recurring_plans"
          ? (recurringPreview?.reviewRows ?? [])
          : (partyItemPreview?.reviewRows ?? []);

  const createChipCount =
    config.mode === "document"
      ? documentPreview?.readyCount ?? 0
      : config.mode === "collections"
        ? collectionsPreview?.createCount ?? 0
        : config.mode === "recurring_plans"
          ? recurringPreview?.createCount ?? 0
          : partyItemPreview?.createCount ?? 0;
  const updateChipCount =
    config.mode === "document" || config.mode === "collections"
      ? 0
      : config.mode === "recurring_plans"
        ? recurringPreview?.updateCount ?? 0
        : partyItemPreview?.updateCount ?? 0;

  const footerPrimaryDisabled =
    importBusy ||
    previewPending ||
    (step === 1 && (!csvText || Boolean(parseError))) ||
    (step === 3 && writeCount <= 0) ||
    (step === 4 &&
      (commitDisabled ||
        writeCount <= 0 ||
        !pendingToken ||
        (config.mode === "recurring_plans" && updateChipCount > 0 && !confirmUpdatesChecked)));

  const wideWizardStep =
    step === 2 ||
    step === 3 ||
    step === 5 ||
    (step === 1 && config.mode === "document");

  const wizardTitle = title ?? t("import.wizard.title");
  const redesignTitles: Record<ImportRedesignMode, string> = {
    clients: "Import clients",
    vendors: "Import vendors",
    items: "Import items/products",
    inventory: "Import inventory",
    collections: "Import receivables",
    recurring_plans: "Import recurring plans",
    sale_invoice: "Import sale invoices",
    sale_order: "Import sale orders",
    delivery_challan: "Import delivery challans",
    sale_quotation: "Import quotations",
    purchase_invoice: "Import purchase invoices",
    purchase_order: "Import purchase orders",
    goods_receipt: "Import goods receipts",
  };
  const defaultMaintainHref: Record<ImportRedesignMode, string> = {
    clients: "/maintain/clients",
    vendors: "/maintain/vendors",
    items: "/maintain/items",
    inventory: "/add-inventory",
    collections: "/collections/receivables",
    recurring_plans: "/collections/recurring?tab=plans",
    sale_invoice: "/docs/sale_invoice",
    sale_order: "/docs/sale_order",
    delivery_challan: "/docs/delivery_challan",
    sale_quotation: "/docs/sale_quotation",
    purchase_invoice: "/docs/purchase_invoice",
    purchase_order: "/docs/purchase_order",
    goods_receipt: "/docs/goods_receipt",
  };
  const resolvedMaintainHref = maintainHref ?? (redesignMode ? defaultMaintainHref[redesignMode] : undefined);

  const templatePanelProps = useMemo(() => {
    if (redesignMode === "recurring_plans") {
      return {
        requiredHeaders: RECURRING_PLAN_REQUIRED_HEADERS,
        emptyCellText: "leave blank",
        scrollable: true,
        numericHeaders: ["amount", "rate", "day"],
        notes: [
          "Customer name, Services, Start date, and Billing day are required. Monthly amount (PKR) is required for Collections (leave blank for multi-service Sale Invoice plans to use catalog rates).",
          "Customers must already exist in Maintain → Customers; missing customers are flagged and skipped.",
          "Existing matching plans are skipped by default — enable updates during Review, or add optional Plan ID, Qty, and Tax % columns when needed.",
        ],
      };
    }
    if (redesignMode === "collections") {
      return {
        requiredHeaders: ["Party name", "Amount (PKR)"],
        emptyCellText: "leave blank",
        scrollable: true,
        notes: [
          "Party name and amount (PKR) are required; other fields are optional.",
          "Leave CNIC or NTN blank to omit it, or enter a 7-digit NTN or 13-digit CNIC.",
          "Duplicates matching party, amount, and work date are skipped automatically.",
        ],
      };
    }
    if (redesignMode === "clients" || redesignMode === "vendors") {
      const noun = redesignMode === "clients" ? "client" : "vendor";
      return {
        requiredHeaders: ["Name"],
        emptyCellText: "leave blank",
        scrollable: true,
        numericHeaders: [] as string[],
        notes: [
          "Name is required; all other columns are optional.",
          `Rows matching an existing ${noun} by NTN, CNIC, or name update it instead of creating a duplicate.`,
          "Enter a valid Pakistan province (e.g. Punjab, Sindh, ICT) or leave blank.",
        ],
      };
    }
    if (redesignMode === "inventory") {
      return {
        notes: [
          "No SKU on a row? We generate one for you, and HS codes are auto-matched.",
          "Creates new inventory items only — existing catalog items are skipped.",
          "Older full exports with extra columns still import.",
        ],
      };
    }
    return {
      notes: [
        "No SKU on a row? We generate one for you.",
        "Rows matching an existing SKU or name update the item's sale rate.",
        "Older full exports with extra columns still import.",
      ],
    };
  }, [redesignMode]);

  const shellClassName = cn(
    "rounded-[24px] bg-card p-4 sm:p-6",
    embedded
      ? "w-full space-y-7 p-5 shadow-none [zoom:0.9] sm:p-8 lg:px-10 lg:py-9"
      : cn(
          "flex max-h-[min(92vh,720px)] flex-col gap-4",
          wideWizardStep ? "sm:max-w-4xl" : "sm:max-w-xl",
          "max-md:fixed max-md:inset-0 max-md:h-dvh max-md:max-h-none max-md:max-w-none max-md:translate-none max-md:rounded-none max-md:top-0 max-md:left-0",
        ),
  );

  const header = (
    <div className={cn("shrink-0 text-start", redesign ? "space-y-7" : "space-y-3")}>
      {redesign ? (
        <>
          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-[30px]">
              {title ?? redesignTitles[redesignMode]}
            </h2>
          </div>
          <ImportStepTrack step={step} />
        </>
      ) : (
        <>
          <DialogHeader className="space-y-3 p-0 text-start">
            <DialogTitle className="text-lg">{wizardTitle}</DialogTitle>
            <DialogDescription className="sr-only">{wizardTitle}</DialogDescription>
          </DialogHeader>
          <StepIndicator step={step} t={t} />
        </>
      )}
    </div>
  );

  const footer = (
    <div
      className={cn(
        "shrink-0 grid grid-cols-1 gap-2 sm:grid-cols-2",
        redesign && "border-t border-[var(--color-border-subtle)] pt-4 sm:flex sm:items-center sm:justify-end sm:gap-3 sm:pt-6",
      )}
    >
      {redesign && step <= 4 ? (
        <p className="flex min-w-0 items-center gap-2.5 text-sm text-muted-foreground max-sm:order-last sm:mr-auto">
          <span
            className={cn("size-2.5 shrink-0 rounded-full", fileName ? "bg-[var(--color-forest)]" : "bg-[var(--color-ink-3)]")}
            aria-hidden
          />
          <span className="truncate">
            {fileName ? `${fileName} · ${formatFileSize(fileSize)}` : "No file selected yet"}
          </span>
        </p>
      ) : null}
      {step === 5 && redesign ? null : step === 5 ? (
        <Button
          type="button"
          className="h-11 rounded-xl sm:col-span-2"
          onClick={() => handleOpenChange(false)}
        >
          {t("import.wizard.done")}
        </Button>
      ) : (
        <>
          {!(redesign && step <= 1) ? (
          <Button
            type="button"
            variant="outline"
            className={cn("h-11 rounded-xl", redesign && "h-12 rounded-[14px] px-5")}
            disabled={importBusy || previewPending}
            onClick={() => {
              if (step <= 1) handleOpenChange(false);
              else setStep((previous) => (previous - 1) as CsvImportWizardStep);
            }}
          >
            {step <= 1 ? t("common.cancel") : t("import.wizard.back")}
          </Button>
          ) : null}
          <Button
            type="button"
            className={cn(
              "h-11 rounded-xl",
              redesign &&
                "h-12 min-w-36 gap-2 rounded-[14px] bg-[var(--color-forest)] px-5 font-semibold text-[var(--color-on-forest)] hover:bg-[var(--color-forest)]/90 disabled:bg-[var(--color-border-subtle)] disabled:text-muted-foreground disabled:opacity-100",
            )}
            disabled={footerPrimaryDisabled}
            aria-busy={importBusy || previewPending}
            onClick={() => {
              if (step === 1) goToFilePreview();
              else if (step === 2) void runServerPreview();
              else if (step === 3) setStep(4);
              else if (step === 4) handleImportCommit();
            }}
          >
            {importBusy || previewPending ? (
              <Spinner className="size-4" aria-hidden />
            ) : null}
            {step === 4 ? t("import.wizard.import") : redesign && step === 1 ? "Continue" : t("import.wizard.next")}
            {redesign && !(importBusy || previewPending) ? <ArrowRight className="size-[18px]" aria-hidden /> : null}
          </Button>
        </>
      )}
    </div>
  );

  const body = (
    <>
      {header}

        <div
          className={cn(
            embedded
              ? "min-h-0"
              : "erp-table-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          )}
        >
          {step === 1 && redesign ? (
            <div className="flex flex-wrap items-stretch gap-6">
              <div className="flex min-w-0 flex-[1.4_1_360px] flex-col gap-3">
                <CsvImportDropzone
                  hero
                  fileName={fileName}
                  fileSize={fileSize}
                  disabled={importBusy}
                  translate={t}
                  allowExcel={excelImportEnabled}
                  onFile={(file) => void handleFilePick(file)}
                  onInvalidType={() => {
                    clearPickedFile();
                    setParseError(t(invalidFileTypeKey));
                  }}
                />
                {parseError ? (
                  <p className="text-sm text-destructive" role="alert">
                    {parseError}
                  </p>
                ) : null}
              </div>
              <div className="flex min-w-0 flex-[1_1_340px] flex-col [&>aside]:flex-1">
                <ImportTemplatePanel
                  headers={importTemplate.headers}
                  rows={importTemplate.sampleRows}
                  onDownload={() => downloadTextFile(importTemplate.csv, importTemplate.filename)}
                  {...templatePanelProps}
                />
              </div>
            </div>
          ) : null}

          {step === 1 && !redesign ? (
            <div className="space-y-4">
              <CsvImportDropzone
                fileName={fileName}
                fileSize={fileSize}
                disabled={importBusy}
                translate={forceEnglish ? t : undefined}
                allowExcel={excelImportEnabled}
                onFile={(file) => void handleFilePick(file)}
                onInvalidType={() => {
                  clearPickedFile();
                  setParseError(t(invalidFileTypeKey));
                }}
              />
              {parseError ? (
                <p className="text-sm text-destructive" role="alert">
                  {parseError}
                </p>
              ) : null}
              <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-[var(--color-ink)]">
                    {t("import.wizard.templateTitle")}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 shrink-0 gap-2 rounded-xl px-3 text-sm"
                    onClick={() => downloadTextFile(importTemplate.csv, importTemplate.filename)}
                  >
                    <Download className="size-4" aria-hidden />
                    {t("import.wizard.downloadTemplate")}
                  </Button>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t("import.wizard.templateHint")}
                </p>
                <CsvGridPreview
                  headers={importTemplate.headers}
                  rows={importTemplate.sampleRows}
                  maxHeight="min(28vh, 220px)"
                />
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="flex min-h-0 flex-col gap-2">
              <CsvGridPreview headers={gridHeaders} rows={gridRows} maxHeight="min(55vh, 520px)" stackBelowMd={config.mode === "collections" || config.mode === "recurring_plans"} />
              <p className="text-xs text-muted-foreground">
                {gridTotalRows > FILE_PREVIEW_MAX_ROWS
                  ? t("import.wizard.previewNote")
                  : `${gridTotalRows} ${gridTotalRows === 1 ? "row" : "rows"} in this file.`}
              </p>
              {previewError ? (
                <p className="text-sm text-destructive" role="alert">
                  {previewError}
                </p>
              ) : null}
            </div>
          ) : null}

          {step === 3 && redesign && redesignMode ? (
            <div className="space-y-6">
              <ImportStatTiles
                create={createChipCount}
                update={updateChipCount}
                skip={skipCount}
                warnings={
                  isCollectionsRedesign
                    ? (collectionsPreview?.warningsCount ?? 0)
                    : isRecurringPlansRedesign
                      ? (recurringPreview?.warningsCount ?? 0)
                      : 0
                }
                mode={redesignMode}
              />
              {writeCount <= 0 ? (
                <p className="text-sm text-muted-foreground">{t("import.nothingToImport")}</p>
              ) : null}
              {previewError ? (
                <p className="text-sm text-destructive" role="alert">
                  {previewError}
                </p>
              ) : null}
              {isRecurringPlansRedesign ? (
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-field)]/50 px-4 py-1 text-sm font-medium text-[var(--color-ink)]">
                  <span className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--color-forest)]"
                      disabled={previewPending}
                      checked={conflictPolicy === "update"}
                      onChange={(event) => {
                        const nextPolicy: RecurringConflictPolicy = event.target.checked ? "update" : "skip";
                        void runRecurringPlansPreview(nextPolicy, true);
                      }}
                    />
                    Update existing matching plans (future invoices only)
                  </span>
                  {previewPending ? <Spinner className="size-4 text-muted-foreground" aria-hidden /> : null}
                </label>
              ) : null}
              <ImportReviewTable
                rows={reviewRows}
                localizeReason={(reason) => localizeImportReason(reason, t, config.mode)}
                mode={redesignMode}
              />
            </div>
          ) : null}

          {step === 3 && !redesign ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 text-xs">
                {createChipCount > 0 ? (
                  <span className="rounded-full bg-emerald-500/10 px-3 py-1 font-medium text-emerald-800 dark:text-emerald-200">
                    {t("import.wizard.reviewDrafts", { count: String(createChipCount) })}
                  </span>
                ) : null}
                {skipCount > 0 ? (
                  <span className="rounded-full bg-amber-500/10 px-3 py-1 font-medium text-amber-900 dark:text-amber-100">
                    {t("import.wizard.reviewSkips", { count: String(skipCount) })}
                  </span>
                ) : null}
              </div>
              {writeCount <= 0 ? (
                <p className="text-sm text-muted-foreground">{t("import.nothingToImport")}</p>
              ) : null}
              {previewError ? (
                <p className="text-sm text-destructive" role="alert">
                  {previewError}
                </p>
              ) : null}
              <div className="erp-table-scroll max-h-[min(50vh,420px)] overflow-auto rounded-xl border border-[var(--color-border-subtle)]">
                <table className="w-full min-w-[480px] border-collapse text-left text-sm">
                  <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm">
                    <tr className="border-b border-[var(--color-border-subtle)]">
                      <th className="px-3 py-2 font-medium">{t("import.wizard.colDocumentGroup")}</th>
                      <th className="px-3 py-2 font-medium">{t("common.date")}</th>
                      <th className="px-3 py-2 font-medium">{t("import.wizard.colParty")}</th>
                      <th className="px-3 py-2 font-medium">{t("import.wizard.colLines")}</th>
                      <th className="px-3 py-2 font-medium">{t("import.wizard.colAction")}</th>
                      <th className="px-3 py-2 font-medium">{t("import.wizard.colReason")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reviewRows.map((row) => {
                      if (row.kind === "document_ready") {
                        return (
                          <tr key={row.key} className="border-b border-[var(--color-border-subtle)]">
                            <td className="px-3 py-2 font-medium">{row.groupKey}</td>
                            <td className="whitespace-nowrap px-3 py-2 tabular-nums">{row.date}</td>
                            <td className="max-w-[12rem] truncate px-3 py-2">{row.partyName}</td>
                            <td className="px-3 py-2 tabular-nums">{row.lineCount}</td>
                            <td className="px-3 py-2">{t("import.wizard.actionNewDraft")}</td>
                            <td className="px-3 py-2 text-muted-foreground">—</td>
                          </tr>
                        );
                      }
                      if (row.kind === "document_skipped") {
                        const reasonText = row.message ?? localizeImportReason(row.reason, t);
                        return (
                          <tr key={row.key} className="border-b border-[var(--color-border-subtle)]">
                            <td className="px-3 py-2 font-medium">{row.groupKey}</td>
                            <td className="px-3 py-2 text-muted-foreground">—</td>
                            <td className="px-3 py-2 text-muted-foreground">—</td>
                            <td className="px-3 py-2 text-muted-foreground">—</td>
                            <td className="px-3 py-2">{t("import.wizard.actionSkip")}</td>
                            <td className="px-3 py-2 text-muted-foreground">{reasonText}</td>
                          </tr>
                        );
                      }
                      return null;
                    })}
                    {reviewRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                          {t("import.nothingToImport")}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {step === 4 ? (
            <div className="space-y-4">
              {redesign && redesignMode ? (
                <ImportConfirmSummary
                  create={createChipCount}
                  update={updateChipCount}
                  skip={skipCount}
                  warnings={
                    isCollectionsRedesign
                      ? (collectionsPreview?.warningsCount ?? 0)
                      : isRecurringPlansRedesign
                        ? (recurringPreview?.warningsCount ?? 0)
                        : 0
                  }
                  mode={redesignMode}
                />
              ) : null}
              {isRecurringPlansRedesign && updateChipCount > 0 ? (
                <div className="space-y-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    Update precautions ({updateChipCount} existing {updateChipCount === 1 ? "plan" : "plans"})
                  </p>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-amber-900/90 dark:text-amber-200/90">
                    <li>Updates apply to future billing runs only — invoices already generated are never modified.</li>
                    <li>Blank optional columns preserve each plan&apos;s current values.</li>
                    <li>Plans currently generating an invoice or switching invoice type after billing were excluded.</li>
                  </ul>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 pt-1 text-sm font-medium text-[var(--color-ink)]">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--color-forest)]"
                      checked={confirmUpdatesChecked}
                      onChange={(event) => setConfirmUpdatesChecked(event.target.checked)}
                    />
                    I reviewed the changes and confirm updating {updateChipCount} existing recurring {updateChipCount === 1 ? "plan" : "plans"}.
                  </label>
                </div>
              ) : null}
              {!redesign ? (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t("import.confirmBody", {
                    createCount: String(writeCount),
                    skipCount: String(skipCount),
                  })}
                </p>
              ) : null}
              {commitDisabled ? (
                <p className="text-sm text-destructive" role="alert">
                  You do not have permission to import.
                </p>
              ) : null}
              {previewError ? (
                <p className="text-sm text-destructive" role="alert">
                  {previewError}
                </p>
              ) : null}
              {config.mode === "collections" && allowParentGrouping ? (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-field)]/50 px-4 py-1 text-sm font-medium text-[var(--color-ink)]">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--color-forest)]"
                    checked={suggestGroups}
                    onChange={(event) => setSuggestGroups(event.target.checked)}
                  />
                  Suggest parent groups for these rows
                </label>
              ) : null}
            </div>
          ) : null}

          {step === 5 && redesign && redesignMode ? (
            <ImportResultsHero
              written={resultCounts.written}
              skipped={resultCounts.skipped}
              lines={resultLines}
              maintainHref={resolvedMaintainHref}
              onViewItems={resolvedMaintainHref ? () => router.push(resolvedMaintainHref) : undefined}
              onDone={resetWizard}
              mode={redesignMode}
              inProgress={isCollectionsRedesign && !resultFinished}
            />
          ) : null}

          {step === 5 && !redesign ? (
            <div className="space-y-4">
              <p className="text-sm">{resultSummary}</p>
              {resultLines && resultLines.length > 0 ? (
                <ul className="max-h-[min(50vh,400px)] space-y-2 overflow-y-auto text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {resultLines.map((line) => (
                    <li key={line.key} className="text-muted-foreground break-words">
                      {line.text}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      {redesign && step === 5 ? null : footer}
    </>
  );

  const firstBatchCount = Math.min(50, collectionsPreview?.rows.length ?? writeCount);
  const importLoader = awaitingRelease ? (
    <JadeedXLoader
      variant="overlay"
      message={t("loading.importingCsvFirst", {
        count: String(firstBatchCount),
        total: String(collectionsPreview?.rows.length ?? writeCount),
      })}
    />
  ) : commitPending ? (
    <JadeedXLoader
      variant="overlay"
      message={t("loading.importingCsv", { count: String(writeCount) })}
    />
  ) : null;

  if (embedded) {
    if (!open) return null;
    return (
      <>
        {importLoader}
        <section className={shellClassName} aria-label={wizardTitle}>
          {body}
        </section>
      </>
    );
  }

  return (
    <>
      {importLoader}
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent showCloseButton={!importBusy} className={shellClassName}>
          {body}
        </DialogContent>
      </Dialog>
    </>
  );
}
