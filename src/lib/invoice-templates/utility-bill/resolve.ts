/**
 * Electricity backup generation bill: resolves every input from what the user typed, the party,
 * the company template config and the document date, then runs the bill calculations.
 *
 * Pure and shared by the form (preview) and the server (save). Nothing computed here touches
 * the FBR payload directly: the charge line goes to the document as one electricity line, and
 * the arrears, adjustment, income tax and surcharge are stored as non-FBR header amounts.
 */

import { amountInWordsPkr } from "@/lib/number-to-words";
import {
  autoFilledInputStates,
  missingRequiredInputKeys,
  resolveInputStates,
  visibleInputStates,
  type InvoiceInputState,
  type InvoiceInputValues,
} from "@/lib/invoice-templates/fields";
import { billManifestFor } from "@/lib/invoice-templates/utility-bill/manifest";
import {
  UTILITY_BILL_TEMPLATE_ID,
  isBackupBillTemplateId,
  isRentalBillTemplateId,
  type UtilityBillConfig,
} from "@/lib/invoice-templates/utility-bill/config";
import { computeCommercialTaxes } from "@/lib/invoice-templates/utility-bill/commercial-tax";
import { formatMoney, roundPaisa, roundRupees } from "@/lib/invoice-templates/utility-bill/format";
import { PENDING_HISTORY_MAX_ROWS, type PendingBillHistoryRow } from "@/lib/invoice-templates/utility-bill/pending-history";

/** Category an electricity bill uses until the customer's own or a typed one replaces it. */
const DEFAULT_BILL_CATEGORY = "Commercial";

export type UtilityBillPartyData = {
  name: string;
  cnic: string;
  ntn: string;
  address: string;
  houseNo: string;
  /** Saved default monthly rent for this client (used by the Monthly Rental Bill). */
  monthlyRent?: number | null;
  tariffCategory: string;
  /** Buyer's FBR registration ("Registered" or "Unregistered"). Unregistered buyers pay further tax. */
  registrationType?: string;
  /** Latest meter data from this customer's previous electricity bill, when one exists. */
  meter: { number: string; type: string; previousReading: number | null };
  /** Earlier bills still owed, newest first (backup generation bill history table). Empty when none. */
  history?: PendingBillHistoryRow[];
};

/** Auto values for the history inputs: the bill rows the customer still owes, blank past the last one. */
function historySources(rows: readonly PendingBillHistoryRow[]): Record<string, string> {
  const sources: Record<string, string> = {};
  for (let i = 0; i < PENDING_HISTORY_MAX_ROWS; i += 1) {
    const row = rows[i];
    sources[`party.history.${i}.month`] = row?.month ?? "";
    sources[`party.history.${i}.pending`] = row ? formatMoney(row.pending) : "";
    sources[`party.history.${i}.units`] = row ? String(row.units) : "";
  }
  return sources;
}

export type UtilityBillResolveArgs = {
  /** User-entered input values keyed by manifest key. "doc.date" is the invoice date control. */
  values: InvoiceInputValues;
  /** Auto-filled inputs the user opened for editing. */
  openedKeys: ReadonlySet<string>;
  /** Invoice creation date (ISO) used when no invoice date is entered. */
  creationDate: string;
  party: UtilityBillPartyData | null;
  config: UtilityBillConfig;
  /** Bill template. The rental bill has no meter readings and bills a fixed monthly quantity of 1. */
  templateId?: string;
};

export type UtilityBillCalc = {
  consumedUnits: number;
  qty: number;
  rate: number;
  taxRate: number;
  valueExSt: number;
  salesTax: number;
  lineTotal: number;
  energyCharges: number;
  gstAmount: number;
  extraTax: number;
  furtherTax: number;
  incomeTax: number;
  currentBill: number;
  arrears: number;
  adjustment: number;
  totalPayable: number;
  lateSurcharge: number;
  /** Administrative fee printed on the bill: the backup bill's PKR fee, else the arrears figure as before. */
  adminFee: number;
  payableAfterDueDate: number;
  amountInWords: string;
};

export type UtilityBillResolution = {
  states: InvoiceInputState[];
  /** Effective value for a manifest key (typed, else automatic, else default). */
  effective: (key: string) => string;
  issueDate: string;
  calc: UtilityBillCalc;
  /** Single electricity charge line saved on the document. */
  line: {
    description: string;
    hsCode: string;
    uomCode: string;
    qty: number;
    rate: number;
    taxRate: number;
    valueExSt: number;
    /** Extra tax and further tax on the line (FBR fields). Income tax has no FBR field and stays off the line. */
    extraTax: number;
    furtherTax: number;
  };
  readings: { meterNo: string; meterType: string; previousReading: number; currentReading: number; consumedUnits: number; readingDate: string };
  /** Header values stored on the document. */
  columns: {
    dueDate: string;
    billingPeriod: string;
    readingDate: string;
    arrearsAmount: number;
    adjustmentAmount: number;
    incomeTaxAmount: number;
    extraTaxAmount: number;
    lateSurchargeAmount: number;
    totalPayable: number;
    /** Backup generation bill only; other bills keep the empty defaults. */
    outletNo: string;
    advanceBroughtForward: number;
    advanceCarriedForward: number;
    unitsBroughtForward: number;
  };
  /** Required fields still empty. Enforced on post and update only. */
  missing: string[];
  /** Input values that cannot form a valid bill (for example a reading that goes backwards). */
  issues: string[];
  visible: InvoiceInputState[];
  autoFilled: InvoiceInputState[];
  /** Customer fields typed on this bill that the customer record should keep. */
  partyUpdates: { tariffCategory?: string; houseNo?: string; monthlyRent?: number };
};

function numberOrUndefined(value: InvoiceInputValues[string]): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string") {
    const trimmed = value.replace(/,/g, "").trim();
    if (trimmed === "") return undefined;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function textOf(value: InvoiceInputValues[string]): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

/** Stored figure from a typed bill input; an empty or non-numeric entry stores 0. */
function numberFrom(text: string): number {
  return numberOrUndefined(text) ?? 0;
}

/** Resolves all inputs and runs the calculations in dependency order. */
export function resolveUtilityBill(args: UtilityBillResolveArgs): UtilityBillResolution {
  const { values, openedKeys, creationDate, party, config } = args;
  const templateId = args.templateId ?? UTILITY_BILL_TEMPLATE_ID;
  const rental = isRentalBillTemplateId(templateId);

  // Invoice date: the typed invoice date, else the creation date.
  const issueUser = textOf(values["doc.date"]);
  const issueDate = issueUser || creationDate;

  // Meter: typed values win; the customer's last bill fills the gaps.
  const issues: string[] = [];
  // The bill prints one shared A/C title above the bank rows, so every account must have it.
  if (new Set(config.bankAccounts.map((account) => account.accountTitle.trim())).size > 1) {
    issues.push("All bank accounts on the bill must share one A/C title.");
  }
  const previousTyped = numberOrUndefined(values["meter.previousReading"]);
  const previousReading = previousTyped ?? party?.meter.previousReading ?? undefined;
  const currentReading = numberOrUndefined(values["meter.currentReading"]);
  let consumed = 0;
  if (previousReading !== undefined && currentReading !== undefined) {
    if (currentReading < previousReading) {
      issues.push("Current reading cannot be less than the previous reading.");
    } else {
      consumed = currentReading - previousReading;
    }
  }

  // Charge line: company tariff for electricity; client's saved monthly rent for rental bills
  // (never defaulted from company settings).
  const partyMonthlyRent =
    party?.monthlyRent !== null &&
    party?.monthlyRent !== undefined &&
    Number.isFinite(party.monthlyRent) &&
    party.monthlyRent > 0
      ? party.monthlyRent
      : undefined;
  const typedRate = numberOrUndefined(values["lines.rate"]);
  const rate = typedRate ?? (rental ? (partyMonthlyRent ?? 0) : config.electricity.rate);
  const taxRate = numberOrUndefined(values["lines.taxRate"]) ?? config.electricity.taxRate;
  // Meter bills: the quantity is the units consumed times the multiplying factor (default 1). The factor is
  // not printed; the quantity it produces is what the invoice shows.
  const typedMultiplier = numberOrUndefined(values["meter.multiplier"]);
  const multiplier = typedMultiplier !== undefined && typedMultiplier > 0 ? typedMultiplier : 1;
  const qty = numberOrUndefined(values["lines.qty"]) ?? (rental ? 1 : consumed * multiplier);
  const valueAuto = roundPaisa(qty * rate);
  // The backup bill has no rate: its value excluding sales tax is typed, and the taxes are computed from it.
  const backup = isBackupBillTemplateId(templateId);
  const valueExSt = backup
    ? (numberOrUndefined(values["lines.valueExSt"]) ?? 0)
    : (numberOrUndefined(values["lines.valueExSt"]) ?? valueAuto);
  const lineRate = backup ? (qty > 0 ? roundPaisa(valueExSt / qty) : 0) : rate;
  // Sales tax is always computed from the line's tax rate, so the stored line and the printed bill agree.
  const salesTaxAuto = roundPaisa((valueExSt * taxRate) / 100);

  const unregisteredBuyer = !!party && party.registrationType === "Unregistered";
  const typedDueDays = numberOrUndefined(values["doc.dueDays"]);
  const typedExtraTax = numberOrUndefined(values["totals.extraTax"]);
  const typedFurtherTax = numberOrUndefined(values["totals.furtherTax"]);
  const typedIncomeTax = numberOrUndefined(values["totals.incomeTax"]);
  const arrears = numberOrUndefined(values["totals.arrears"]) ?? 0;
  const adjustment = numberOrUndefined(values["totals.adjustment"]) ?? 0;

  // Commercial electricity bills use the commercial tax rules (GST, Extra, Further, Income)
  // computed from the value excluding tax; amounts typed on the bill replace the computed ones.
  // Other categories and the rental bill keep the simple rules: GST from the line, further tax
  // from the company default or the unregistered percentage, other taxes only when typed.
  // The electricity bill's category defaults to Commercial until one is chosen; the rental bill has none.
  const defaultCategory = rental ? "" : DEFAULT_BILL_CATEGORY;
  const category = (textOf(values["meter.type"]) || party?.tariffCategory || defaultCategory).trim().toLowerCase();
  const commercial = !rental && category === "commercial";
  let gstAmount = salesTaxAuto;
  let extraTax: number;
  let furtherTax: number;
  let incomeTax: number;
  let currentBill: number;
  let autoExtraTax = 0;
  let autoIncomeTax = 0;
  let autoFurtherTax =
    config.furtherTax > 0
      ? config.furtherTax
      : !rental && unregisteredBuyer
        ? roundPaisa((valueExSt * config.unregisteredFurtherTaxPercent) / 100)
        : 0;
  if (!commercial) {
    extraTax = typedExtraTax ?? 0;
    furtherTax = typedFurtherTax ?? autoFurtherTax;
    incomeTax = typedIncomeTax ?? 0;
    currentBill = roundRupees(valueExSt + salesTaxAuto + extraTax + furtherTax + incomeTax);
  } else {
    const base = {
      nonTaxCharges: valueExSt,
      unregistered: unregisteredBuyer,
      gstPercent: taxRate,
      furtherTaxPercent: config.unregisteredFurtherTaxPercent,
    };
    const auto = computeCommercialTaxes({
      ...base,
      overrides: config.furtherTax > 0 ? { furtherTax: config.furtherTax } : undefined,
    });
    autoExtraTax = auto.extraTax;
    autoFurtherTax = auto.furtherTax;
    const extraAndFurther = { extraTax: typedExtraTax ?? auto.extraTax, furtherTax: typedFurtherTax ?? auto.furtherTax };
    autoIncomeTax = computeCommercialTaxes({ ...base, overrides: extraAndFurther }).incomeTax;
    const taxes = computeCommercialTaxes({ ...base, overrides: { ...extraAndFurther, incomeTax: typedIncomeTax } });
    gstAmount = taxes.gst;
    extraTax = taxes.extraTax;
    furtherTax = taxes.furtherTax;
    incomeTax = taxes.incomeTax;
    currentBill = roundRupees(taxes.currentBill);
  }
  const totalPayable = currentBill + arrears + adjustment;
  // Backup and rental bills: the administrative fee in PKR, charged after the due date. The typed figure
  // wins, else the company default. Its printed value is the late charge.
  const adminFeeBill = isBackupBillTemplateId(templateId) || rental;
  const adminFee = adminFeeBill ? numberOrUndefined(values["totals.adminFee"]) ?? config.adminFee : arrears;
  // Electricity bill: late payment surcharge, a percentage of the electricity charge (value excluding sales
  // tax). The percentage comes from the company default unless this bill overrides it. Always calculated.
  const lateSurchargePercent = numberOrUndefined(values["totals.lateSurchargePercent"]) ?? config.lateSurchargePercent;
  const lateSurcharge = adminFeeBill ? roundRupees(adminFee) : roundRupees((valueExSt * lateSurchargePercent) / 100);
  const payableAfterDueDate = totalPayable + lateSurcharge;

  // Automatic sources the input rules read from (dotted paths match the manifest).
  const sources: Record<string, string | number> = {
    "doc.creationDate": creationDate,
    "doc.date": issueDate,
    // The rental bill's billing month is the invoice date's month (YYYY-MM).
    "doc.billingMonth": issueDate.slice(0, 7),
    "doc.calculatedLine.qty": qty,
    "doc.calculatedLine.valueExSt": valueAuto,
    "doc.calculatedLine.salesTax": salesTaxAuto,
    "doc.calculatedLateSurcharge": lateSurcharge,
    "company.lateSurchargePercent": config.lateSurchargePercent,
    "company.adminFee": config.adminFee,
    // Company default further tax (zero when none). It sits in the card until the bill needs it.
    "company.dueDays": config.dueDays,
    "company.furtherTax": autoFurtherTax,
    // Commercial tax rules: extra and income tax computed from the bill (customer registration, slabs).
    "doc.calculatedExtraTax": autoExtraTax,
    "doc.calculatedIncomeTax": autoIncomeTax,
    "party.tariffCategory": party?.tariffCategory || defaultCategory,
    "party.houseNo": party?.houseNo ?? "",
    "party.monthlyRent": partyMonthlyRent ?? "",
    "party.meter.number": party?.meter.number ?? "",
    "party.meter.type": party?.meter.type ?? "",
    "party.meter.previousReading": party?.meter.previousReading ?? "",
    "company.electricity.description": config.electricity.description,
    "company.electricity.hsCode": config.electricity.hsCode,
    "company.electricity.uom": config.electricity.uom,
    // Monthly rent is entered per bill, never auto-filled from company defaults.
    "company.electricity.rate": rental ? "" : config.electricity.rate,
    "company.electricity.taxRate": config.electricity.taxRate,
    ...historySources(party?.history ?? []),
  };

  const states = resolveInputStates(billManifestFor(templateId), {
    values: { ...values, "doc.date": issueUser || undefined },
    sources,
    companySettings: { dueDays: typedDueDays ?? config.dueDays },
    openedKeys,
  });

  const effective = (key: string) => states.find((s) => s.input.key === key)?.effectiveValue ?? "";

  const missingKeys = missingRequiredInputKeys(states);
  const missing = states.filter((s) => missingKeys.includes(s.input.key)).map((s) => s.input.label);
  // The electricity tariff is a company default. The rent is typed on each bill, so its
  // required rate input covers it.
  if (!rental && !backup && (!config.electricity.rate || config.electricity.rate <= 0)) {
    missing.push("Electricity tariff rate (set it in the invoice template)");
  }
  if (!party) missing.push("Customer");

  const meterNo = effective("meter.number");
  const readings = {
    meterNo,
    meterType: effective("meter.type"),
    previousReading: previousReading ?? 0,
    currentReading: currentReading ?? 0,
    // A saved bill prints the units consumed stored with it, which can be corrected after posting.
    consumedUnits: numberOrUndefined(values["meter.consumedUnits"]) ?? consumed,
    readingDate: effective("doc.readingDate"),
  };

  const calc: UtilityBillCalc = {
    consumedUnits: consumed,
    qty,
    rate: lineRate,
    taxRate,
    valueExSt,
    salesTax: salesTaxAuto,
    lineTotal: roundPaisa(valueExSt + salesTaxAuto),
    energyCharges: valueExSt,
    gstAmount,
    extraTax,
    furtherTax,
    incomeTax,
    currentBill,
    arrears,
    adjustment,
    totalPayable,
    lateSurcharge,
    adminFee,
    payableAfterDueDate,
    amountInWords: totalPayable > 0 ? amountInWordsPkr(totalPayable) : "",
  };

  return {
    states,
    effective,
    issueDate,
    calc,
    line: {
      description: effective("lines.description") || config.electricity.description,
      hsCode: effective("lines.hsCode") || config.electricity.hsCode,
      uomCode: effective("lines.uom"),
      qty,
      rate: lineRate,
      taxRate,
      valueExSt,
      extraTax,
      furtherTax,
    },
    readings,
    columns: {
      dueDate: effective("doc.dueDate"),
      billingPeriod: effective("doc.billingPeriod"),
      readingDate: effective("doc.readingDate"),
      arrearsAmount: arrears,
      adjustmentAmount: adjustment,
      incomeTaxAmount: incomeTax,
      extraTaxAmount: extraTax,
      lateSurchargeAmount: lateSurcharge,
      totalPayable,
      outletNo: effective("outlet.number"),
      advanceBroughtForward: numberFrom(effective("advance.bf")),
      advanceCarriedForward: numberFrom(effective("advance.cf")),
      unitsBroughtForward: numberFrom(effective("advance.unitsBf")),
    },
    missing,
    issues,
    visible: visibleInputStates(states),
    autoFilled: autoFilledInputStates(states),
    partyUpdates: {
      ...(party && textOf(values["meter.type"]) && textOf(values["meter.type"]) !== party.tariffCategory.trim()
        ? { tariffCategory: textOf(values["meter.type"]) }
        : {}),
      // The optional property number typed on a rental bill is kept on the customer record.
      ...(rental && party && textOf(values["buyer.houseNo"]) && textOf(values["buyer.houseNo"]) !== party.houseNo.trim()
        ? { houseNo: textOf(values["buyer.houseNo"]) }
        : {}),
      // The monthly rent typed or updated on a rental bill is kept on the customer record.
      ...(rental &&
      party &&
      typedRate !== undefined &&
      typedRate > 0 &&
      (partyMonthlyRent === undefined || Math.abs(roundPaisa(typedRate) - partyMonthlyRent) >= 0.005)
        ? { monthlyRent: roundPaisa(typedRate) }
        : {}),
    },
  };
}
