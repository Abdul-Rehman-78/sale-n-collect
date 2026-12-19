import type { FbrValidationIssue } from "@/lib/fbr-validation";

export type LineInput = {
  itemId: string;
  itemCode: string;
  /** Print the item number as a column on sales invoices. */
  showItemNumber?: boolean;
  description: string;
  descriptionUr?: string;
  uomCode: string;
  qty: number;
  rate: number;
  taxRate: number;
  hsCode: string;
  saleType?: string;
  sroScheduleNo?: string;
  sroItemSerialNo?: string;
  furtherTax?: number;
  extraTax?: number;
  fedPayable?: number;
  salesTaxWithheldAtSource?: number;
  fixedNotifiedValueOrRetailPrice?: number;
  discount?: number;
  rateId?: string;
  rateDesc?: string;
  /** Electricity bill: authoritative value excluding sales tax for the line (qty x rate when absent). */
  valueExSt?: number;
  /** Client-only: line uses catalog pack qty + pack rate (not persisted on DocumentLine). */
  useQtyPackPricing?: boolean;
  qtyPackRate?: number;
};

export type SavedInvoiceIdentity = {
  id: string;
  type: string;
  number: string;
  status: string;
  fbrStatus: string;
};

export type SaveDocumentResult =
  | { ok: true; id: string; type: string; number: string; invoiceTemplateId?: string }
  | {
      ok: false;
      message: string;
      issues?: FbrValidationIssue[];
      document?: SavedInvoiceIdentity;
      inputsSaved?: boolean;
    };

export type ReviewDocumentResult = {
  ok: boolean;
  issues: FbrValidationIssue[];
  message?: string;
};

export type SaveDocumentInput = {
  id?: string;
  sourceImportId?: string;
  type: string;
  date?: string;
  partyId?: string;
  locationId?: string;
  jobId?: string;
  poNo?: string;
  deliveryChallanNo?: string;
  notes?: string;
  quotationConfig?: string;
  discount?: number;
  taxOn?: boolean;
  lines: LineInput[];
  action: "draft" | "post" | "update" | "fiscalize" | "offline" | "cancel" | "convert";
  convertTo?: string;
  /** Sale return: the posted sale invoice it reverses (validated on save). */
  sourceId?: string | null;
  printFormatId?: string | null;
  scenarioId?: string;
  /** Sale invoice: sandbox testing vs production posting intent (tenant must be on sandbox for scenarios). */
  fbrEnvironment?: "sandbox" | "production";
  invoiceRefNo?: string;
  /** Batch CSV import: skip route revalidation until the batch finishes. */
  skipRevalidate?: boolean;
  /** Spreadsheet import reserves numbers in one query so each save does not scan every invoice. */
  number?: string;
  /** Sale invoice template (centralized invoice template id). Defaults to the standard FBR invoice. */
  invoiceTemplateId?: string;
  /** Template input values keyed by manifest input key (e.g. "doc.dueDate", "meter.number"). */
  templateInputs?: Record<string, string | number | null | undefined>;
  /** Template inputs the user opened even though they were auto-filled. */
  openedTemplateInputs?: string[];
};
