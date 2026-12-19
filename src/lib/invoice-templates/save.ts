/**
 * Turns the template inputs from a save request into the values the document stores: header
 * columns, the meter reading, the charge line and any customer fields to keep. Pure logic.
 *
 * FBR rule: the standard invoice is unchanged. For the electricity bill the charge line is the
 * only FBR value; arrears, adjustment, income tax and surcharge are display amounts.
 */

import {
  resolveUtilityBill,
  type UtilityBillPartyData,
  type UtilityBillResolution,
} from "@/lib/invoice-templates/utility-bill/resolve";
import { isBillTemplateId, type UtilityBillConfig } from "@/lib/invoice-templates/utility-bill/config";
import { STANDARD_INVOICE_TEMPLATE_ID, isInvoiceTemplateId } from "@/lib/invoice-templates/registry";
import type { InvoiceInputValues } from "@/lib/invoice-templates/fields";

export type InvoiceHeaderTemplateColumns = {
  invoiceTemplateId: string;
  dueDate: string;
  billingPeriod: string;
  readingDate: string;
  arrearsAmount: number;
  adjustmentAmount: number;
  incomeTaxAmount: number;
  extraTaxAmount: number;
  lateSurchargeAmount: number;
  totalPayable: number;
  outletNo: string;
  advanceBroughtForward: number;
  advanceCarriedForward: number;
  unitsBroughtForward: number;
};

export type MeterReadingValues = {
  meterNo: string;
  meterType: string;
  previousReading: number;
  currentReading: number;
  consumedUnits: number;
  readingDate: string;
};

/** The single electricity line the bill saves (replaces the editor's lines). */
export type TemplateChargeLine = {
  description: string;
  hsCode: string;
  uomCode: string;
  qty: number;
  rate: number;
  taxRate: number;
  valueExSt: number;
  /** Sent to FBR as the line's extraTax / furtherTax. */
  extraTax: number;
  furtherTax: number;
};

export type InvoiceTemplateSaveResult =
  | {
      ok: true;
      columns: InvoiceHeaderTemplateColumns;
      meterReading: MeterReadingValues | null;
      line: TemplateChargeLine | null;
      issueDate: string;
      partyUpdates: { tariffCategory?: string; houseNo?: string; monthlyRent?: number };
      /** The bill settings this save used. Frozen onto the document when the bill is issued. */
      billConfig: UtilityBillConfig | null;
    }
  | { ok: false; message: string; missing: string[] };

export function standardInvoiceTemplateColumns(): InvoiceHeaderTemplateColumns {
  return {
    invoiceTemplateId: STANDARD_INVOICE_TEMPLATE_ID,
    dueDate: "",
    billingPeriod: "",
    readingDate: "",
    arrearsAmount: 0,
    adjustmentAmount: 0,
    incomeTaxAmount: 0,
    extraTaxAmount: 0,
    lateSurchargeAmount: 0,
    totalPayable: 0,
    outletNo: "",
    advanceBroughtForward: 0,
    advanceCarriedForward: 0,
    unitsBroughtForward: 0,
  };
}

export type InvoiceTemplateSaveArgs = {
  templateId: string;
  /** Typed invoice date (ISO), or "" when none was entered. */
  date: string;
  creationDate: string;
  values: InvoiceInputValues;
  openedKeys?: readonly string[];
  party: UtilityBillPartyData | null;
  config: UtilityBillConfig;
  /** Posting and updates require every visible required input. Drafts may be incomplete. */
  enforceRequired: boolean;
};

export function resolveInvoiceTemplateSave(args: InvoiceTemplateSaveArgs): InvoiceTemplateSaveResult {
  if (args.templateId === STANDARD_INVOICE_TEMPLATE_ID) {
    return {
      ok: true,
      columns: standardInvoiceTemplateColumns(),
      meterReading: null,
      line: null,
      issueDate: args.date,
      partyUpdates: {},
      billConfig: null,
    };
  }
  if (!isInvoiceTemplateId(args.templateId) || !isBillTemplateId(args.templateId)) {
    return { ok: false, message: "Unknown invoice template.", missing: [] };
  }

  const resolution: UtilityBillResolution = resolveUtilityBill({
    templateId: args.templateId,
    values: { ...args.values, "doc.date": args.date || undefined },
    openedKeys: new Set(args.openedKeys ?? []),
    creationDate: args.creationDate,
    party: args.party,
    config: args.config,
  });

  if (resolution.issues.length) {
    return { ok: false, message: resolution.issues[0], missing: [] };
  }
  if (args.enforceRequired && resolution.missing.length) {
    return { ok: false, message: `Fill in: ${resolution.missing.join(", ")}.`, missing: resolution.missing };
  }

  const r = resolution.readings;
  const hasReading = Boolean(r.meterNo.trim()) && resolution.states.some((s) => s.input.key === "meter.currentReading" && s.effectiveValue !== "");

  return {
    ok: true,
    columns: {
      invoiceTemplateId: args.templateId,
      ...resolution.columns,
    },
    meterReading: hasReading
      ? {
          meterNo: r.meterNo,
          meterType: r.meterType,
          previousReading: r.previousReading,
          currentReading: r.currentReading,
          consumedUnits: r.consumedUnits,
          readingDate: r.readingDate,
        }
      : null,
    line: { ...resolution.line },
    issueDate: resolution.issueDate,
    partyUpdates: resolution.partyUpdates,
    billConfig: args.config,
  };
}
