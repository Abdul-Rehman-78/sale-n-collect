/**
 * Pure field-visibility rules for centralized invoice templates.
 *
 * A template's manifest lists the inputs a user fills in when creating an invoice. An input
 * with `auto` is hidden while its value is already known from party or company data, unless
 * the user opens it. Nothing here touches the DB, React or the network.
 */

export type InvoiceInputControl = "text" | "number" | "money" | "date" | "month" | "select";

export type InvoiceTemplateInput = {
  key: string;
  label: string;
  control: InvoiceInputControl;
  required: boolean;
  section: string;
  default?: number | string;
  /** Keep the input visible (showing its computed value) instead of folding it into the auto-filled summary. */
  alwaysVisible?: boolean;
  /** Calculated from other inputs and read-only: the value always comes from the calculation, never from typing. */
  computed?: boolean;
  /** Fixed choices for a `select` control. */
  options?: string[];
  /** Choices shared platform-wide and extendable by users (see category-options.ts). */
  optionsFrom?: "invoiceCategories";
  auto?: { from: string; addDays?: number; companySetting?: string };
};

export type InvoiceTemplateManifest = {
  key: string;
  label: string;
  inputs: InvoiceTemplateInput[];
};

export type InvoiceInputValue = string | number | null | undefined;

/** Values the user typed, keyed by manifest input key (e.g. "doc.dueDate"). */
export type InvoiceInputValues = Record<string, InvoiceInputValue>;

/** Values known from the document, party and company, keyed by path (e.g. "doc.date", "party.tariffCategory"). */
export type InvoiceAutoSources = Record<string, InvoiceInputValue>;

export type InvoiceCompanySettings = Record<string, InvoiceInputValue>;

export type InvoiceInputState = {
  input: InvoiceTemplateInput;
  /** Value derived from party, company or document data. Empty when none. */
  autoValue: string;
  /** What is saved or printed: the user value, else the auto value, else the input default. */
  effectiveValue: string;
  /** Auto-filled and not opened by the user, so the field is collapsed into the summary. */
  hidden: boolean;
  /** Required and no effective value. */
  missing: boolean;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDaysIso(iso: string, days: number): string | null {
  if (!isIsoDate(iso) || !Number.isFinite(days)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Math.trunc(days)));
  return dt.toISOString().slice(0, 10);
}

function text(value: InvoiceInputValue): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

/** Auto value for one input, or "" when the source has nothing. */
export function autoValueFor(
  input: InvoiceTemplateInput,
  sources: InvoiceAutoSources,
  companySettings: InvoiceCompanySettings = {},
): string {
  if (!input.auto) return "";
  const { from, addDays, companySetting } = input.auto;
  if (addDays !== undefined) {
    const base = text(sources[from]);
    if (!isIsoDate(base)) return "";
    const configured = companySetting ? companySettings[companySetting] : undefined;
    const days = configured !== undefined && text(configured) !== "" ? Number(configured) : addDays;
    return addDaysIso(base, days) ?? "";
  }
  return text(sources[from]);
}

export function resolveInputStates(
  manifest: InvoiceTemplateManifest,
  args: {
    values: InvoiceInputValues;
    sources: InvoiceAutoSources;
    companySettings?: InvoiceCompanySettings;
    /** Input keys the user opened, which keeps an auto-filled input visible. */
    openedKeys?: ReadonlySet<string>;
  },
): InvoiceInputState[] {
  const opened = args.openedKeys ?? new Set<string>();
  return manifest.inputs.map((input) => {
    const autoValue = autoValueFor(input, args.sources, args.companySettings);
    const userValue = input.computed ? "" : text(args.values[input.key]);
    const fallback = input.default !== undefined ? String(input.default) : "";
    const effectiveValue = userValue || autoValue || fallback;
    // A value the user typed stays visible, so an override can be seen and changed.
    const hidden =
      Boolean(input.auto) && !input.alwaysVisible && autoValue !== "" && userValue === "" && !opened.has(input.key);
    return {
      input,
      autoValue,
      effectiveValue,
      hidden,
      missing: input.required && effectiveValue === "",
    };
  });
}

export function visibleInputStates(states: InvoiceInputState[]): InvoiceInputState[] {
  return states.filter((state) => !state.hidden);
}

export function autoFilledInputStates(states: InvoiceInputState[]): InvoiceInputState[] {
  return states.filter((state) => state.hidden);
}

export function missingRequiredInputKeys(states: InvoiceInputState[]): string[] {
  return states.filter((state) => state.missing).map((state) => state.input.key);
}

/** Manifest inputs that write to Document header columns. */
export const INVOICE_HEADER_INPUT_COLUMNS = {
  "doc.billingPeriod": "billingPeriod",
  "doc.dueDate": "dueDate",
  "doc.readingDate": "readingDate",
  "totals.arrears": "arrearsAmount",
  "totals.adjustment": "adjustmentAmount",
  "totals.incomeTax": "incomeTaxAmount",
  "totals.extraTax": "extraTaxAmount",
} as const;

/** Manifest inputs that write to DocumentMeterReading columns. */
export const METER_INPUT_FIELDS = {
  "meter.number": "meterNo",
  "meter.type": "meterType",
  "meter.previousReading": "previousReading",
  "meter.currentReading": "currentReading",
} as const;
