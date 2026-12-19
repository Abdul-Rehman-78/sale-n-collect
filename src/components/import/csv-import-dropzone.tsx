"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { ArrowDownToLine, FileSpreadsheet, X } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { CSV_CLIENT_MAX_BYTES } from "@/components/import/csv-import-dialogs";
import { EXCEL_MIME, isExcelFileName } from "@/lib/csv/spreadsheet-to-csv";
import type { TFunction } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

export function formatCsvImportFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const CSV_ACCEPT = ".csv,text/csv";
const CSV_OR_EXCEL_ACCEPT = `${CSV_ACCEPT},.xlsx,${EXCEL_MIME}`;

function isCsvFile(file: File) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) return true;
  if (name.includes(".")) return false;
  return file.type.toLowerCase() === "text/csv";
}

function isImportableFile(file: File, allowExcel: boolean) {
  if (isCsvFile(file)) return true;
  return allowExcel && isExcelFileName(file.name);
}

export function CsvImportDropzone({
  fileName,
  fileSize,
  disabled,
  onFile,
  onInvalidType,
  translate,
  hero = false,
  accept,
  allowExcel = false,
  skipCsvValidation = false,
  singleFileOnly = false,
  onMultiFileDrop,
  fileKindLabel,
  fileIcon,
  dropTitle,
  dropHint,
  dropActiveTitle,
  ariaLabel,
  changeFileLabel,
  chips,
  onClear,
}: {
  fileName: string;
  fileSize: number;
  disabled?: boolean;
  onFile: (file: File) => void;
  onInvalidType?: () => void;
  /** English-only callers pass a fixed translator so dropzone copy stays English. */
  translate?: TFunction;
  /** Large spreadsheet-grid dropzone used by the inventory CSV import page. */
  hero?: boolean;
  accept?: string;
  /** Also accept .xlsx; the caller converts it to CSV text before parsing. */
  allowExcel?: boolean;
  skipCsvValidation?: boolean;
  singleFileOnly?: boolean;
  onMultiFileDrop?: () => void;
  fileKindLabel?: string;
  fileIcon?: ReactNode;
  dropTitle?: string;
  dropHint?: string;
  dropActiveTitle?: string;
  ariaLabel?: string;
  changeFileLabel?: string;
  chips?: string[];
  onClear?: () => void;
}) {
  const { t: localeT } = useI18n();
  const t = translate ?? localeT;
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const hasFile = Boolean(fileName);
  const resolvedAccept = accept ?? (allowExcel ? CSV_OR_EXCEL_ACCEPT : CSV_ACCEPT);
  const resolvedChips = chips ?? [
    allowExcel ? ".csv or .xlsx" : ".csv only",
    `Up to ${formatCsvImportFileSize(CSV_CLIENT_MAX_BYTES)}`,
    "UTF-8",
  ];

  const pickFile = useCallback(
    (file: File | undefined) => {
      if (!file || disabled) return;
      if (!skipCsvValidation && !isImportableFile(file, allowExcel)) {
        onInvalidType?.();
        return;
      }
      onFile(file);
    },
    [allowExcel, disabled, onFile, onInvalidType, skipCsvValidation],
  );

  return (
    <div className={hero ? "flex flex-1 flex-col" : "space-y-2"}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label={ariaLabel ?? t(allowExcel ? "import.wizard.dropAriaSpreadsheet" : "import.wizard.dropAria")}
        onKeyDown={(event) => {
          if (disabled) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onClick={() => {
          if (!disabled) inputRef.current?.click();
        }}
        onDragEnter={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!disabled) setDragActive(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!disabled) setDragActive(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (event.currentTarget.contains(event.relatedTarget as Node)) return;
          setDragActive(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setDragActive(false);
          if (disabled) return;
          if (singleFileOnly && event.dataTransfer.files.length !== 1) {
            onMultiFileDrop?.();
            return;
          }
          pickFile(event.dataTransfer.files?.[0]);
        }}
        className={cn(
          "relative flex cursor-pointer flex-col items-center justify-center gap-3 border-2 border-dashed px-4 py-6 text-center transition-[border-color,background-color,box-shadow] duration-150 outline-none",
          hero
            ? "min-h-[18rem] flex-1 rounded-[22px] px-6 py-8 [background-image:linear-gradient(var(--color-border-subtle)_1px,transparent_1px),linear-gradient(90deg,var(--color-border-subtle)_1px,transparent_1px)] [background-size:36px_36px] md:min-h-[23rem]"
            : "min-h-[9.5rem] rounded-[20px]",
          "focus-visible:ring-2 focus-visible:ring-[var(--color-lavender-soft)] focus-visible:ring-offset-2 focus-visible:ring-offset-card",
          disabled && "pointer-events-none opacity-60",
          hasFile && !dragActive
            ? "border-[var(--color-forest)]/35 bg-[var(--color-forest)]/[0.04]"
            : dragActive
              ? "border-[var(--color-forest)] bg-[var(--color-lavender-soft)]/40 shadow-[inset_0_0_0_1px_var(--color-forest)]"
              : "border-[var(--color-border-subtle)] bg-[var(--color-field)]/40 hover:border-[var(--color-ink)]/20 hover:bg-[var(--color-field)]/70",
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept={resolvedAccept}
          className="sr-only"
          tabIndex={-1}
          disabled={disabled}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            pickFile(file);
          }}
        />
        <div
          className={cn(
            "flex items-center justify-center transition-colors duration-150",
            hero ? "size-[76px] rounded-[22px]" : "size-12 rounded-2xl",
            hero && !hasFile && "bg-[var(--color-lavender-soft)] text-[var(--color-ink)]",
            hasFile ? "bg-[var(--color-forest)]/10 text-[var(--color-forest)]" : !hero && "bg-card text-muted-foreground",
            dragActive && "bg-card text-[var(--color-forest)]",
          )}
          aria-hidden
        >
          {hasFile ? (
            fileIcon ?? <FileSpreadsheet className={hero ? "size-9" : "size-6"} strokeWidth={1.5} />
          ) : (
            <ArrowDownToLine className={hero ? "size-9" : "size-6"} strokeWidth={1.75} />
          )}
        </div>
        {hasFile ? (
          <div className="min-w-0 max-w-full space-y-1.5">
            <p className="truncate text-sm font-medium text-[var(--color-ink)]">{fileName}</p>
            <p className="text-xs tabular-nums text-muted-foreground">
              {formatCsvImportFileSize(fileSize)}
              {fileKindLabel ? ` · ${fileKindLabel}` : ""}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <p className="text-xs font-medium text-[var(--color-forest)]">
                {changeFileLabel ?? t("import.wizard.changeFile")}
              </p>
              {onClear ? (
                <button
                  type="button"
                  aria-label="Remove file"
                  disabled={disabled}
                  onClick={(event) => {
                    event.stopPropagation();
                    onClear();
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-card px-2.5 text-xs font-medium text-muted-foreground shadow-xs transition-colors hover:text-destructive"
                >
                  <X className="size-3.5" aria-hidden />
                  Remove
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            <p className={cn("font-medium text-[var(--color-ink)]", hero ? "text-[22px] font-semibold tracking-tight" : "text-sm")}>
              {dragActive
                ? (dropActiveTitle ?? t("import.wizard.dropActive"))
                : (dropTitle ?? t(allowExcel ? "import.wizard.dropTitleSpreadsheet" : "import.wizard.dropTitle"))}
            </p>
            <p className={cn("leading-relaxed text-muted-foreground", hero ? "text-[15px]" : "text-xs")}>
              {dropHint ?? t("import.wizard.dropHint")}
            </p>
          </div>
        )}
        {hero && !hasFile ? (
          <span className="mt-1 inline-flex h-11 min-w-40 items-center justify-center rounded-[14px] bg-[var(--color-forest)] px-5 text-sm font-semibold text-[var(--color-on-forest)]">
            Browse files
          </span>
        ) : null}
        {hero ? (
          <div className="mt-1 flex flex-wrap justify-center gap-2" aria-hidden>
            {resolvedChips.map((chip) => (
              <span key={chip} className="rounded-full bg-[var(--color-field)] px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                {chip}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <p className={cn("text-center text-[11px] text-muted-foreground sm:text-start", hero && "sr-only")}>
        {t(allowExcel ? "import.wizard.maxSizeSpreadsheet" : "import.wizard.maxSize", {
          size: formatCsvImportFileSize(CSV_CLIENT_MAX_BYTES),
        })}
      </p>
    </div>
  );
}
