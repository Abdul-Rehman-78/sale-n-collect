"use client";

import { useSyncExternalStore } from "react";
import { uploadPurchaseImport } from "@/actions/purchase-imports";
import { importBasePath, isDocumentImportType, type DocumentImportType, type ImportModule } from "@/lib/purchase-import/constants";
import { countSheetIssues, emptySaleSheetJob, reduceSaleSheetEvent, SHEET_STREAM_INTERRUPTED, sheetStreamInterrupted, type SaleSheetResultRow } from "@/lib/sales-import/job-state";
import type { SaleSheetProgressEvent } from "@/lib/sales-import/progress";

export type DocumentImportJob = {
  id: number;
  module: ImportModule;
  kind: "sheet" | "file";
  documentType?: DocumentImportType;
  fileName: string;
  returnHref: string;
  phase: "extracting" | "making" | "complete" | "error";
  index: number;
  total: number;
  created: number;
  issues: number;
  error: string | null;
  rows: SaleSheetResultRow[] | null;
  reviewHref: string | null;
  /** Open the review page only when the import page is still the current page. */
  autoOpen: boolean;
};

type StartInput = {
  module: ImportModule;
  kind: "sheet" | "file";
  documentType?: DocumentImportType;
  fileName: string;
  formData: FormData;
};

let job: DocumentImportJob | null = null;
let popupHidden = false;
let nextId = 1;
let running = false;
let currentPath = "";
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getDocumentImportJob() {
  return job;
}

export function isDocumentImportPopupHidden() {
  return popupHidden;
}

export function useDocumentImportJob() {
  return useSyncExternalStore(subscribe, getDocumentImportJob, () => null);
}

export function useDocumentImportPopupHidden() {
  return useSyncExternalStore(subscribe, isDocumentImportPopupHidden, () => true);
}

export function setDocumentImportPath(pathname: string) {
  currentPath = pathname;
}

export function hideDocumentImportPopup() {
  popupHidden = true;
  emit();
}

export function startDocumentImport(input: StartInput): { ok: true } | { ok: false; reason: "busy" } {
  if (running) return { ok: false, reason: "busy" };
  running = true;
  popupHidden = false;
  const id = nextId;
  nextId += 1;
  const rawType = input.formData.get("documentType");
  const documentType =
    input.documentType ?? (typeof rawType === "string" && isDocumentImportType(rawType) ? rawType : undefined);
  job = {
    id,
    module: input.module,
    kind: input.kind,
    documentType,
    fileName: input.fileName,
    returnHref: importBasePath(input.module),
    phase: "extracting",
    index: 0,
    total: 0,
    created: 0,
    issues: 0,
    error: null,
    rows: null,
    reviewHref: null,
    autoOpen: false,
  };
  emit();
  const returnHref = importBasePath(input.module);
  if (input.kind === "sheet") void runSheet(id, input.formData);
  else void runFile(id, input.formData, returnHref);
  return { ok: true };
}

export function consumeDocumentImportAutoOpen() {
  if (!job?.autoOpen) return;
  job = { ...job, autoOpen: false };
  emit();
}

function patch(id: number, next: Partial<DocumentImportJob>) {
  if (!job || job.id !== id) return;
  job = { ...job, ...next };
  emit();
}

function finish(id: number) {
  if (job?.id === id) running = false;
}

async function runFile(id: number, formData: FormData, returnHref: string) {
  try {
    const result = await uploadPurchaseImport(formData);
    const onPage = currentPath === returnHref;
    if (onPage) popupHidden = true;
    if (result.ok) {
      patch(id, { phase: "complete", reviewHref: result.href, autoOpen: onPage });
    } else {
      patch(id, {
        phase: "error",
        error: "We couldn’t extract this file. Your upload is saved; open it to retry.",
        reviewHref: result.href,
        autoOpen: false,
      });
    }
  } catch (error) {
    patch(id, {
      phase: "error",
      error: error instanceof Error ? error.message : "Upload failed. Try again.",
    });
  } finally {
    finish(id);
  }
}

async function runSheet(id: number, formData: FormData) {
  let state = emptySaleSheetJob();
  try {
    const response = await fetch("/api/sales-import/spreadsheet", { method: "POST", body: formData });
    if (!response.ok || !response.body) {
      patch(id, { phase: "error", error: "Import failed. Try again." });
      return;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const apply = (event: SaleSheetProgressEvent) => {
      state = reduceSaleSheetEvent(state, event);
      if ((state.phase === "complete" || state.phase === "error") && currentPath === job?.returnHref) {
        popupHidden = true;
      }
      patch(id, {
        phase: state.phase,
        index: state.index,
        total: state.total,
        created: state.created,
        issues: countSheetIssues(state.rows),
        error: state.error,
        rows: state.rows,
      });
    };
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        apply(JSON.parse(line) as SaleSheetProgressEvent);
      }
    }
    if (buffer.trim()) apply(JSON.parse(buffer) as SaleSheetProgressEvent);
    if (job?.id === id && sheetStreamInterrupted(state)) {
      patch(id, {
        phase: "error",
        error: SHEET_STREAM_INTERRUPTED,
        rows: state.rows,
        issues: countSheetIssues(state.rows),
      });
    }
  } catch (error) {
    patch(id, {
      phase: "error",
      error: error instanceof Error ? error.message : "Import failed. Try again.",
      rows: state.rows,
      issues: countSheetIssues(state.rows),
    });
  } finally {
    finish(id);
  }
}
