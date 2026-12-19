"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Download, FileSpreadsheet, PenLine, Plus, Repeat, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  commitCollectionsImport,
  listCollectionImportBatches,
  rollbackCollectionImportBatch,
  type ImportBatchRow,
} from "@/actions/collections-import";
import { useCollectionsImport } from "@/components/collections/collections-import-runner";
import { DatePickerField } from "@/components/date-picker-field";
import { downloadTextFile } from "@/components/import/csv-import-dialogs";
import { CsvImportWizardDialog } from "@/components/import/csv-import-wizard-dialog";
import { ImportHeaderTabs, type ImportHeaderTabItem } from "@/components/import/import-header-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  COLLECTIONS_GRID_FIELDS,
  COLLECTIONS_IMPORT_FIELDS,
  type CollectionsImportFieldKey,
} from "@/lib/collections/csv";
import { parseOptionalTaxId } from "@/lib/collections/receivable-form";
import { formatNtnOrCnicInputAsYouType } from "@/lib/format";
import { cn } from "@/lib/utils";

type GridRow = Partial<Record<CollectionsImportFieldKey, string>>;
type ImportEntryMode = "csv" | "grid" | "recurring";

const EMPTY_ROW: GridRow = { party_type: "company" };

function formatBatchDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function hasErrorReportRows(errorReport: string | null | undefined): boolean {
  if (!errorReport) return false;
  return errorReport.trim().split(/\r?\n/).length > 1;
}

function BatchStatusBadge({ status }: { status: string }) {
  if (status === "rolled_back") {
    return (
      <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
        Rolled back
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex shrink-0 items-center rounded-full bg-destructive/12 px-2.5 py-0.5 text-[11px] font-semibold text-destructive">
        Failed
      </span>
    );
  }
  if (status === "processing") {
    return (
      <span className="inline-flex shrink-0 items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
        Processing
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
      Done
    </span>
  );
}

const GRID_INPUT = "h-10 rounded-lg border-transparent bg-[var(--color-field)] px-3 text-sm shadow-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:bg-card focus-visible:ring-3 focus-visible:ring-ring/50";

const GRID_COLUMN_WIDTH: Partial<Record<CollectionsImportFieldKey, string>> = {
  party_name: "min-w-[220px]",
  amount: "min-w-[140px]",
  description: "min-w-[280px]",
  contact_email: "min-w-[220px]",
  contact_phone: "min-w-[160px]",
  due_date: "min-w-[130px]",
  tax_id: "min-w-[180px]",
};

const GRID_PLACEHOLDER: Partial<Record<CollectionsImportFieldKey, string>> = {
  party_name: "e.g. Sindh Associates (Pvt) Ltd",
  amount: "0",
  description: "Service or month",
  contact_email: "accounts@company.pk",
  contact_phone: "03001234567",
  due_date: "YYYY-MM-DD",
  tax_id: "7-digit NTN or 13-digit CNIC",
};

export function CollectionsImportWorkspace({
  initialBatches,
  initialEntry = "csv",
  canCommit,
  canManage = false,
  canViewRecurring = true,
  canManageRecurring = false,
}: {
  initialBatches: ImportBatchRow[];
  initialEntry?: ImportEntryMode;
  canCommit: boolean;
  canManage?: boolean;
  canViewRecurring?: boolean;
  canManageRecurring?: boolean;
}) {
  const safeInitialEntry: ImportEntryMode =
    initialEntry === "recurring" && !canViewRecurring ? "csv" : initialEntry;
  const [entry, setEntry] = useState<ImportEntryMode>(safeInitialEntry);
  useEffect(() => {
    setEntry(safeInitialEntry);
  }, [safeInitialEntry]);

  const tabs = useMemo<ImportHeaderTabItem<ImportEntryMode>[]>(
    () => [
      { id: "csv", label: "Import from CSV", icon: FileSpreadsheet },
      { id: "grid", label: "Manual", icon: PenLine },
      ...(canViewRecurring
        ? [{ id: "recurring" as const, label: "Recurring Plans", icon: Repeat }]
        : []),
    ],
    [canViewRecurring],
  );

  function handleTabChange(next: ImportEntryMode) {
    setEntry(next);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next === "recurring") url.searchParams.set("tab", "recurring");
    else if (next === "grid") url.searchParams.set("tab", "manual");
    else url.searchParams.delete("tab");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }
  const [gridRows, setGridRows] = useState<GridRow[]>([EMPTY_ROW, EMPTY_ROW, EMPTY_ROW]);
  const [showTaxErrors, setShowTaxErrors] = useState(false);
  const [batches, setBatches] = useState(initialBatches);
  useEffect(() => {
    setBatches(initialBatches);
  }, [initialBatches]);
  const [pending, startTransition] = useTransition();
  const [suggestGroups, setSuggestGroups] = useState(false);
  const collectionsImport = useCollectionsImport();
  const filledRowCount = gridRows.filter((row) => (row.party_name ?? "").trim()).length;

  function setGridCell(idx: number, key: CollectionsImportFieldKey, raw: string) {
    const value = key === "tax_id" ? formatNtnOrCnicInputAsYouType(raw) : raw;
    setGridRows((rows) => {
      const next = [...rows];
      next[idx] = { ...next[idx], [key]: value };
      return next;
    });
  }

  function removeGridRow(idx: number) {
    setGridRows((rows) => {
      const next = rows.filter((_, i) => i !== idx);
      return next.length ? next : [EMPTY_ROW];
    });
  }

  async function refreshBatches() {
    try {
      setBatches(await listCollectionImportBatches());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not refresh import batches.");
    }
  }

  function saveGrid() {
    const rows = gridRows.filter((row) => (row.party_name ?? "").trim());
    for (const row of rows) {
      const tax = parseOptionalTaxId(row.tax_id);
      if (!tax.ok) {
        setShowTaxErrors(true);
        toast.error(`${(row.party_name ?? "").trim()}: ${tax.message}`);
        return;
      }
    }
    setShowTaxErrors(false);
    if (!canCommit) {
      toast.error("You do not have permission to import.");
      return;
    }
    startTransition(async () => {
      const res = await commitCollectionsImport({
        fileName: "Manual entry",
        rows,
        duplicateHandling: "skip",
        source: "manual",
      });
      if (res.ok) {
        toast.success(res.message);
        setSuggestGroups(false);
      } else toast.error(res.message);
      if (res.ok && canManage && suggestGroups && res.createdIds?.length) {
        collectionsImport?.queueGroupReview(res.createdIds);
      }
      await refreshBatches();
    });
  }

  return (
    <div className="erp-english-only-pane w-full space-y-6 pb-8" dir="ltr" lang="en">
      <ImportHeaderTabs
        tabs={tabs}
        activeTab={entry}
        onChange={handleTabChange}
        ariaLabel="Import method"
        idPrefix="collections-import"
      />
      <div
        role="tabpanel"
        id={`collections-import-panel-${entry}`}
        aria-labelledby={`collections-import-tab-${entry}`}
      >
        {entry === "csv" ? (
          <CsvImportWizardDialog
            key="collections"
            embedded
            englishOnly
            open
            onOpenChange={() => {
              /* Embedded on this page; Done resets inside the wizard. */
            }}
            config={{ mode: "collections" }}
            title="Import receivables"
            commitDisabled={!canCommit}
            allowParentGrouping={canManage}
            onImported={() => {
              void refreshBatches();
            }}
          />
        ) : entry === "recurring" ? (
          <CsvImportWizardDialog
            key="recurring_plans"
            embedded
            englishOnly
            open
            onOpenChange={() => {
              /* Embedded on this page; Done resets inside the wizard. */
            }}
            config={{ mode: "recurring_plans" }}
            title="Import recurring plans"
            commitDisabled={!(canCommit && canManageRecurring)}
            onImported={() => {
              void refreshBatches();
            }}
          />
        ) : (
        <section className="w-full space-y-5 rounded-[24px] bg-card p-5 shadow-none sm:p-8 lg:px-10 lg:py-9">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-[30px]">
              Manual entry
            </h2>
            <p className="text-xs text-muted-foreground">
              Party name and amount are required. CNIC or NTN is optional — leave it blank and the collection invoice omits it.
            </p>
          </div>
          <ul className="space-y-3 md:hidden">
            {gridRows.map((row, idx) => (
              <li key={idx} className="space-y-2 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-field)]/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-muted-foreground">Row {idx + 1}</p>
                  <button
                    type="button"
                    aria-label={`Remove row ${idx + 1}`}
                    className="inline-flex size-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive active:scale-[0.96]"
                    onClick={() => removeGridRow(idx)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
                {COLLECTIONS_GRID_FIELDS.map((key) => {
                  const field = COLLECTIONS_IMPORT_FIELDS.find((item) => item.key === key);
                  const taxIssue = key === "tax_id" && showTaxErrors ? parseOptionalTaxId(row.tax_id) : null;
                  const taxMessage = taxIssue && !taxIssue.ok ? taxIssue.message : "";
                  return (
                    <label key={key} className="block text-xs font-medium text-muted-foreground">
                      {field?.label}
                      {field?.required ? <span className="text-destructive"> *</span> : null}
                      {key === "due_date" ? (
                        <DatePickerField
                          value={row.due_date ?? ""}
                          onChange={(iso) => setGridCell(idx, "due_date", iso)}
                          futureYears={10}
                          className={cn(GRID_INPUT, "mt-1 min-h-11 w-full")}
                        />
                      ) : (
                        <Input
                          className={cn(GRID_INPUT, "mt-1 min-h-11 w-full")}
                          aria-label={field?.label}
                          value={row[key] ?? ""}
                          inputMode={key === "amount" ? "decimal" : key === "tax_id" ? "numeric" : key === "contact_phone" ? "tel" : key === "contact_email" ? "email" : undefined}
                          placeholder={GRID_PLACEHOLDER[key]}
                          aria-invalid={key === "tax_id" ? Boolean(taxMessage) : undefined}
                          onChange={(event) => setGridCell(idx, key, event.target.value)}
                        />
                      )}
                      {taxMessage ? <span className="mt-1 block text-xs text-destructive">{taxMessage}</span> : null}
                    </label>
                  );
                })}
              </li>
            ))}
          </ul>
          <div className="erp-table-scroll hidden overflow-x-auto rounded-2xl border border-[var(--color-border-subtle)] bg-card md:block">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border-subtle)] bg-[var(--color-field)]/50">
                  <th className="w-10 px-3 py-2 text-right text-xs font-medium text-muted-foreground" aria-label="Row number">#</th>
                  {COLLECTIONS_GRID_FIELDS.map((key) => {
                    const field = COLLECTIONS_IMPORT_FIELDS.find((item) => item.key === key);
                    return (
                      <th key={key} className="px-2 py-2 text-left text-xs font-medium text-muted-foreground">
                        {field?.label}
                        {field?.required ? <span className="text-destructive"> *</span> : null}
                      </th>
                    );
                  })}
                  <th className="w-12 px-2 py-2"><span className="sr-only">Remove row</span></th>
                </tr>
              </thead>
              <tbody>
                {gridRows.map((row, idx) => (
                  <tr key={idx} className="border-b border-[var(--color-border-subtle)]/60 last:border-0 transition-colors hover:bg-muted/40">
                    <td className="px-3 py-1.5 text-right text-xs tabular-nums text-muted-foreground">{idx + 1}</td>
                    {COLLECTIONS_GRID_FIELDS.map((key) => {
                      const taxIssue = key === "tax_id" && showTaxErrors ? parseOptionalTaxId(row.tax_id) : null;
                      const taxMessage = taxIssue && !taxIssue.ok ? taxIssue.message : "";
                      return (
                        <td key={key} className="p-1.5 align-top">
                          {key === "due_date" ? (
                            <DatePickerField
                              value={row.due_date ?? ""}
                              onChange={(iso) => setGridCell(idx, "due_date", iso)}
                              futureYears={10}
                              className={cn(GRID_INPUT, GRID_COLUMN_WIDTH.due_date)}
                            />
                          ) : (
                            <Input
                              className={cn(
                                GRID_INPUT,
                                GRID_COLUMN_WIDTH[key],
                                key === "amount" && "text-right tabular-nums",
                              )}
                              value={row[key] ?? ""}
                              inputMode={key === "amount" ? "decimal" : key === "tax_id" ? "numeric" : key === "contact_phone" ? "tel" : key === "contact_email" ? "email" : undefined}
                              placeholder={GRID_PLACEHOLDER[key]}
                              aria-label={`Row ${idx + 1} ${COLLECTIONS_IMPORT_FIELDS.find((item) => item.key === key)?.label ?? key}`}
                              aria-invalid={key === "tax_id" ? Boolean(taxMessage) : undefined}
                              onChange={(event) => setGridCell(idx, key, event.target.value)}
                            />
                          )}
                          {taxMessage ? (
                            <span className="mt-1 block text-xs text-destructive">{taxMessage}</span>
                          ) : null}
                        </td>
                      );
                    })}
                    <td className="p-1.5 align-top">
                      <button
                        type="button"
                        aria-label={`Remove row ${idx + 1}`}
                        disabled={pending}
                        className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50"
                        onClick={() => removeGridRow(idx)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-2 border-t border-[var(--color-border-subtle)] pt-4 sm:flex-row sm:items-center">
            <p className="text-xs text-muted-foreground sm:me-auto">
              {filledRowCount.toLocaleString("en-PK")} of {gridRows.length.toLocaleString("en-PK")} {gridRows.length === 1 ? "row" : "rows"} will be saved
            </p>
            <div className="flex gap-2 max-sm:grid max-sm:grid-cols-1">
              {canManage ? (
                <label className="flex min-h-11 items-center gap-3 text-sm sm:mr-auto">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--color-forest)]"
                    checked={suggestGroups}
                    onChange={(event) => setSuggestGroups(event.target.checked)}
                  />
                  Suggest parent groups for these rows
                </label>
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="h-11 flex-1 rounded-xl sm:flex-none sm:px-5"
                onClick={() => setGridRows((rows) => [...rows, EMPTY_ROW])}
              >
                <Plus className="size-4" aria-hidden /> Add row
              </Button>
              <Button className="h-11 flex-1 rounded-xl sm:flex-none sm:px-8" disabled={pending || !canCommit || !filledRowCount} onClick={saveGrid}>
                {pending ? "Saving…" : "Save all"}
              </Button>
            </div>
          </div>
        </section>
        )}
      </div>

      <section className="space-y-3 rounded-[24px] bg-card p-5 shadow-none sm:p-6 lg:px-8">
        <h2 className="text-lg font-semibold text-[var(--color-ink)]">Recent batches</h2>
        {batches.length ? (
          <ul className="divide-y divide-[var(--color-border-subtle)] overflow-hidden rounded-xl border border-[var(--color-border-subtle)]">
            {batches.map((batch) => (
              <li key={batch.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm max-md:flex-col max-md:items-stretch">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <BatchStatusBadge status={batch.status} />
                  <span className="min-w-0 break-words">
                    {batch.fileName} · {batch.validRows}/{batch.totalRows} valid · {formatBatchDate(batch.createdAt)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 max-md:w-full">
                  {hasErrorReportRows(batch.errorReport) ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-11 rounded-xl max-md:flex-1"
                      onClick={() => {
                        const slug = (batch.fileName || "import").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "import";
                        downloadTextFile(batch.errorReport, `${slug}-errors.csv`);
                      }}
                    >
                      <Download className="me-1.5 size-3.5" aria-hidden />
                      Errors CSV
                    </Button>
                  ) : null}
                  {batch.canRollback && canCommit ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-11 rounded-xl max-md:flex-1"
                      disabled={pending}
                      onClick={() => {
                        startTransition(async () => {
                          const res = await rollbackCollectionImportBatch(batch.id);
                          if (res.ok) toast.success(res.message);
                          else toast.error(res.message);
                          await refreshBatches();
                        });
                      }}
                    >
                      Rollback
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No imports yet.</p>
        )}
      </section>
    </div>
  );
}
