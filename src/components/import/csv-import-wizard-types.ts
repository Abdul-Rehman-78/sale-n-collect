import type { PartyCsvKind } from "@/actions/party-csv";
import type { DocumentCsvReadySummary } from "@/actions/document-csv-import";
import type { DocumentLineExportType } from "@/lib/document-csv/export";

export type CsvImportWizardStep = 1 | 2 | 3 | 4 | 5;

export type ImportReviewAction = "create" | "update" | "skip" | "new_draft";

export type ImportReviewRow =
  | {
      kind: "party_item";
      key: string;
      row: number;
      name: string;
      sku?: string;
      amount?: string;
      subtitle?: string;
      action: ImportReviewAction;
      reason?: string;
      warning?: string;
    }
  | {
      kind: "document_ready";
      key: string;
      groupKey: string;
      date: string;
      partyName: string;
      lineCount: number;
      action: "new_draft";
    }
  | {
      kind: "document_skipped";
      key: string;
      groupKey: string;
      action: "skip";
      reason: string;
      message?: string;
    };

export type CsvImportWizardMode =
  | { mode: "party"; kind: PartyCsvKind; includeRental?: boolean }
  | { mode: "item"; source?: "inventory" }
  | { mode: "document"; type: DocumentLineExportType }
  | { mode: "collections" }
  | { mode: "recurring_plans" };

export type DocumentPreviewState = {
  readyCount: number;
  skipCount: number;
  createCount: number;
  updateCount: number;
  token: string;
  reviewRows: ImportReviewRow[];
  readySummaries: DocumentCsvReadySummary[];
};

export type PartyItemPreviewState = {
  readyCount: number;
  skipCount: number;
  createCount: number;
  updateCount: number;
  token: string;
  reviewRows: ImportReviewRow[];
};
