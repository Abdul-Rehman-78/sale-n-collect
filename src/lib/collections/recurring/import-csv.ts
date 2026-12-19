import {
  normalizePartyNameKey,
  splitCollectionTaxId,
} from "@/lib/collections/party-sync-rules";
import { parseOptionalTaxId } from "@/lib/collections/receivable-form";
import { roundPkr } from "@/lib/collections/merge-invoices";
import {
  formatBillingPeriodLabel,
  formatScheduleLabel,
} from "@/lib/collections/recurring/schedule";
import type { RecurringPlanInput } from "@/lib/collections/recurring/types";
import {
  computeSalePlanTotals,
  saveRecurringPlanSchema,
} from "@/lib/collections/recurring/validation";
import {
  parseCsv,
  parseWesternNumber,
  serializeCsv,
  stripFormulaGuard,
} from "@/lib/csv/tabular-file";
import { isValidEmail } from "@/lib/document-email/recipients";
import { DEFAULT_LINE_UOM } from "@/lib/documents";
import { isFbrSandboxBuyerName } from "@/lib/fbr-sandbox-buyers";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import { normalizeNtn, pkr } from "@/lib/format";
import { isValidPhone } from "@/lib/phone";
import type {
  Party,
  RecurringBillingRun,
  RecurringInvoiceMode,
  RecurringPlan,
  RecurringPlanService,
  RecurringPlanStatus,
  RecurringPostingBehavior,
} from "@/types/database";

const DEFAULT_RECURRING_SALE_TYPE = "Services";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const RECURRING_IMPORT_MAX_ROWS = 1000;

export const RECURRING_PLAN_IMPORT_FIELDS = [
  { key: "customer_name", label: "Customer name", required: true },
  { key: "services", label: "Services", required: true },
  { key: "monthly_amount", label: "Monthly amount (PKR)", required: true },
  { key: "start_date", label: "Start date", required: true },
  { key: "billing_day", label: "Billing day", required: true },
  { key: "tax_id", label: "CNIC or NTN", required: false },
  { key: "invoice_mode", label: "Invoice type", required: false },
  { key: "end_date", label: "End date", required: false },
  { key: "status", label: "Status", required: false },
  { key: "description", label: "Invoice note", required: false },
  { key: "posting_behavior", label: "Posting behavior", required: false },
  { key: "submit_to_fbr", label: "Submit to FBR", required: false },
  { key: "send_email", label: "Send email", required: false },
  { key: "send_whatsapp", label: "Send WhatsApp", required: false },
  { key: "qty", label: "Qty", required: false },
  { key: "tax_rate", label: "Tax %", required: false },
  { key: "plan_id", label: "Plan ID", required: false },
] as const;

export type RecurringPlanImportFieldKey = (typeof RECURRING_PLAN_IMPORT_FIELDS)[number]["key"];

export const RECURRING_PLAN_TEMPLATE_FIELDS = RECURRING_PLAN_IMPORT_FIELDS.slice(0, 14);

export const RECURRING_PLAN_REQUIRED_HEADERS: string[] = [
  "Customer name",
  "Services",
  "Monthly amount (PKR)",
  "Start date",
  "Billing day",
];

/** Sample rows showing Collections with blank optionals and Sale invoice with explicit options. */
export const RECURRING_PLAN_SAMPLE_ROWS: string[][] = [
  [
    "Alpha Traders (Pvt) Ltd",
    "Monthly Retainership Fee",
    "25000",
    "2026-12-01",
    "5",
    "",
    "Collections",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
  ],
  [
    "Beta Services (Pvt) Ltd",
    "IT Support Retainer",
    "50000",
    "2026-12-01",
    "last",
    "1234567-8",
    "Sale invoice",
    "",
    "active",
    "Monthly SLA retainer",
    "draft",
    "no",
    "no",
    "no",
  ],
];

export function recurringPlansImportTemplateHeaders(): string[] {
  return RECURRING_PLAN_TEMPLATE_FIELDS.map((field) => field.label);
}

export function recurringPlansImportTemplateCsv(): string {
  return serializeCsv(recurringPlansImportTemplateHeaders(), RECURRING_PLAN_SAMPLE_ROWS);
}

function headerAlias(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/%/g, " percent ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function autoMapRecurringHeaders(
  headers: string[],
): (RecurringPlanImportFieldKey | null)[] {
  const synonyms: Record<string, RecurringPlanImportFieldKey> = {
    customer: "customer_name",
    party: "customer_name",
    party_name: "customer_name",
    client: "customer_name",
    client_name: "customer_name",
    company: "customer_name",
    service: "services",
    service_names: "services",
    service_name: "services",
    items: "services",
    item: "services",
    amount: "monthly_amount",
    amount_pkr: "monthly_amount",
    monthly_fee: "monthly_amount",
    fee: "monthly_amount",
    rate: "monthly_amount",
    monthly_rate: "monthly_amount",
    start: "start_date",
    billing_start: "start_date",
    bill_on: "billing_day",
    bill_day: "billing_day",
    day: "billing_day",
    billing_date_day: "billing_day",
    taxid: "tax_id",
    tax_id: "tax_id",
    cnic: "tax_id",
    ntn: "tax_id",
    cnic_or_ntn: "tax_id",
    type: "invoice_mode",
    mode: "invoice_mode",
    plan_type: "invoice_mode",
    end: "end_date",
    note: "description",
    notes: "description",
    remarks: "description",
    posting: "posting_behavior",
    post_mode: "posting_behavior",
    fbr: "submit_to_fbr",
    email_invoice: "send_email",
    auto_email: "send_email",
    whatsapp_invoice: "send_whatsapp",
    auto_whatsapp: "send_whatsapp",
    quantity: "qty",
    tax: "tax_rate",
    tax_percent: "tax_rate",
    id: "plan_id",
  };
  for (const field of RECURRING_PLAN_IMPORT_FIELDS) {
    synonyms[headerAlias(field.key)] = field.key;
    synonyms[headerAlias(field.label)] = field.key;
  }
  const used = new Set<RecurringPlanImportFieldKey>();
  return headers.map((header) => {
    const key = synonyms[headerAlias(header)];
    if (!key || used.has(key)) return null;
    used.add(key);
    return key;
  });
}

export function isIsoCalendarDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function parseBillingDayCell(
  raw: string,
): { ok: true; billingDay: number; isLastDayOfMonth: boolean } | { ok: false; message: string } {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) {
    return { ok: false, message: "Billing day is required (1–28 or 'last')." };
  }
  if (
    trimmed === "last" ||
    trimmed === "last day" ||
    trimmed === "last day of month" ||
    trimmed === "end of month" ||
    trimmed === "eom"
  ) {
    return { ok: true, billingDay: 1, isLastDayOfMonth: true };
  }
  const normalized = trimmed.replace(/(st|nd|rd|th)$/i, "").replace(/\s+of\s+month$/i, "").trim();
  if (!/^\d+$/.test(normalized)) {
    return { ok: false, message: "Billing day must be 1–28 or 'last' for the last day of the month." };
  }
  const day = Number(normalized);
  if (!Number.isInteger(day) || day < 1 || day > 28) {
    return { ok: false, message: "Billing day must be 1–28 or 'last' for the last day of the month." };
  }
  return { ok: true, billingDay: day, isLastDayOfMonth: false };
}

function parseInvoiceModeCell(
  raw: string,
): { ok: true; value: RecurringInvoiceMode | undefined } | { ok: false; message: string } {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return { ok: true, value: undefined };
  if (
    trimmed === "collections" ||
    trimmed === "collection" ||
    trimmed === "collection_receivable" ||
    trimmed === "collection receivable"
  ) {
    return { ok: true, value: "collection_receivable" };
  }
  if (
    trimmed === "sale invoice" ||
    trimmed === "fbr sale invoice" ||
    trimmed === "sale_invoice" ||
    trimmed === "sale" ||
    trimmed === "fbr"
  ) {
    return { ok: true, value: "sale_invoice" };
  }
  return { ok: false, message: "Invoice type must be 'Collections' or 'Sale invoice'." };
}

function parseStatusCell(
  raw: string,
): { ok: true; value: RecurringPlanStatus | undefined } | { ok: false; message: string } {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return { ok: true, value: undefined };
  if (trimmed === "active") return { ok: true, value: "active" };
  if (trimmed === "paused") return { ok: true, value: "paused" };
  if (trimmed === "cancelled" || trimmed === "canceled") return { ok: true, value: "cancelled" };
  return { ok: false, message: "Status must be 'active', 'paused', or 'cancelled'." };
}

function parsePostingBehaviorCell(
  raw: string,
): { ok: true; value: RecurringPostingBehavior | undefined } | { ok: false; message: string } {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return { ok: true, value: undefined };
  if (trimmed === "draft" || trimmed === "save as draft") return { ok: true, value: "draft" };
  if (trimmed === "post" || trimmed === "post automatically" || trimmed === "auto") {
    return { ok: true, value: "post" };
  }
  return { ok: false, message: "Posting behavior must be 'draft' or 'post'." };
}

function parseOptionalBoolCell(
  raw: string,
  label: string,
): { ok: true; value: boolean | undefined } | { ok: false; message: string } {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return { ok: true, value: undefined };
  if (["yes", "y", "true", "1", "on"].includes(trimmed)) return { ok: true, value: true };
  if (["no", "n", "false", "0", "off"].includes(trimmed)) return { ok: true, value: false };
  return { ok: false, message: `${label} must be 'yes' or 'no' (or left blank).` };
}

function isClearKeyword(raw: string): boolean {
  const t = raw.trim().toLowerCase();
  return t === "clear" || t === "none";
}

function splitServiceTokens(raw: string): string[] {
  const parts = raw
    .split(/[;|]/)
    .map((part) => stripFormulaGuard(part).trim())
    .filter(Boolean);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const key = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(part);
  }
  return out;
}

export type RecurringCsvServiceCatalogItem = {
  id: string;
  sku: string;
  name: string;
  hsCode: string;
  uomCode: string;
  saleRate: number;
  taxRate: number;
};

export type RecurringCsvCustomerIndex = {
  byNameAll: Map<string, Party[]>;
  byNameAndNtn: Map<string, Party[]>;
  byNameAndCnic: Map<string, Party[]>;
  byNameBlankTax: Map<string, Party[]>;
  byNtn: Map<string, Party[]>;
  byCnic: Map<string, Party[]>;
};

function pushPartyBucket(map: Map<string, Party[]>, key: string, party: Party) {
  const list = map.get(key);
  if (list) list.push(party);
  else map.set(key, [party]);
}

function partyNtnKey(raw: string | null | undefined): string {
  const norm = normalizeNtn((raw ?? "").trim());
  return /[A-Za-z]/.test(norm) ? norm.toUpperCase() : norm;
}

function partyCnicDigits(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\D/g, "");
}

export function buildRecurringCustomerIndex(parties: ReadonlyArray<Party>): RecurringCsvCustomerIndex {
  const byNameAll = new Map<string, Party[]>();
  const byNameAndNtn = new Map<string, Party[]>();
  const byNameAndCnic = new Map<string, Party[]>();
  const byNameBlankTax = new Map<string, Party[]>();
  const byNtn = new Map<string, Party[]>();
  const byCnic = new Map<string, Party[]>();

  for (const party of parties) {
    if (party.kind !== "customer") continue;
    const nameKey = normalizePartyNameKey(party.name);
    if (!nameKey) continue;
    pushPartyBucket(byNameAll, nameKey, party);
    const ntn = partyNtnKey(party.ntn);
    const cnic = partyCnicDigits(party.cnic);
    if (ntn) {
      pushPartyBucket(byNameAndNtn, `${nameKey}|${ntn}`, party);
      pushPartyBucket(byNtn, ntn, party);
    }
    if (cnic) {
      pushPartyBucket(byNameAndCnic, `${nameKey}|${cnic}`, party);
      pushPartyBucket(byCnic, cnic, party);
    }
    if (!ntn && !cnic) {
      pushPartyBucket(byNameBlankTax, nameKey, party);
    }
  }

  return { byNameAll, byNameAndNtn, byNameAndCnic, byNameBlankTax, byNtn, byCnic };
}

export function matchExistingRecurringCustomer(
  args: { customerName: string; taxId?: string; isSuperadmin?: boolean },
  index: RecurringCsvCustomerIndex,
): { ok: true; party: Party } | { ok: false; message: string } {
  const trimmedName = stripFormulaGuard(args.customerName).trim();
  if (!trimmedName) {
    return { ok: false, message: "Customer name is required." };
  }
  if (!args.isSuperadmin && isFbrSandboxBuyerName(trimmedName)) {
    return { ok: false, message: "Sandbox fixture customers cannot be used for recurring plans." };
  }

  const taxCheck = parseOptionalTaxId(args.taxId);
  if (!taxCheck.ok) {
    return { ok: false, message: taxCheck.message };
  }

  const nameKey = normalizePartyNameKey(trimmedName);
  const split = splitCollectionTaxId(taxCheck.value);
  const ntn = split.ntn ? partyNtnKey(split.ntn) : "";
  const cnic = split.cnic ? partyCnicDigits(split.cnic) : "";

  if (ntn) {
    const exact = index.byNameAndNtn.get(`${nameKey}|${ntn}`) ?? [];
    if (exact.length === 1) return { ok: true, party: exact[0]! };
    if (exact.length > 1) {
      return { ok: false, message: "Multiple customers match this name and NTN. Clean up duplicates in Maintain → Customers first." };
    }
    const blank = index.byNameBlankTax.get(nameKey) ?? [];
    if (blank.length === 1) return { ok: true, party: blank[0]! };
    const sameName = index.byNameAll.get(nameKey) ?? [];
    if (sameName.length > 0) {
      return { ok: false, message: "Customer name exists, but CNIC/NTN does not match the customer on file." };
    }
    const byTax = index.byNtn.get(ntn) ?? [];
    if (byTax.length > 0) {
      return { ok: false, message: `CNIC/NTN belongs to a different customer ('${byTax[0]!.name}'). Check the customer name.` };
    }
    return { ok: false, message: "Customer does not exist. Add this customer in Maintain → Customers first." };
  }

  if (cnic) {
    const exact = index.byNameAndCnic.get(`${nameKey}|${cnic}`) ?? [];
    if (exact.length === 1) return { ok: true, party: exact[0]! };
    if (exact.length > 1) {
      return { ok: false, message: "Multiple customers match this name and CNIC. Clean up duplicates in Maintain → Customers first." };
    }
    const blank = index.byNameBlankTax.get(nameKey) ?? [];
    if (blank.length === 1) return { ok: true, party: blank[0]! };
    const sameName = index.byNameAll.get(nameKey) ?? [];
    if (sameName.length > 0) {
      return { ok: false, message: "Customer name exists, but CNIC/NTN does not match the customer on file." };
    }
    const byTax = index.byCnic.get(cnic) ?? [];
    if (byTax.length > 0) {
      return { ok: false, message: `CNIC/NTN belongs to a different customer ('${byTax[0]!.name}'). Check the customer name.` };
    }
    return { ok: false, message: "Customer does not exist. Add this customer in Maintain → Customers first." };
  }

  const all = index.byNameAll.get(nameKey) ?? [];
  if (all.length === 0) {
    return { ok: false, message: "Customer does not exist. Add this customer in Maintain → Customers first." };
  }
  if (all.length > 1) {
    return { ok: false, message: "Multiple customers share this name — add CNIC or NTN to identify the right customer." };
  }
  return { ok: true, party: all[0]! };
}

export type RecurringConflictPolicy = "skip" | "update";

export type RecurringPlanCsvWrite = {
  row: number;
  action: "create" | "update";
  planId?: string;
  expectedUpdatedAt?: string;
  changesSummary?: string;
  input: RecurringPlanInput;
};

export type RecurringPlanCsvPreviewRow = {
  row: number;
  status: "ready" | "skipped";
  action: "create" | "update" | "skip";
  name: string;
  subtitle: string;
  amount: string;
  reason?: string;
  warning?: string;
};

export type RecurringPlanCsvPlanResult =
  | {
      ok: true;
      totalRows: number;
      createCount: number;
      updateCount: number;
      skipCount: number;
      warningsCount: number;
      writes: RecurringPlanCsvWrite[];
      previewRows: RecurringPlanCsvPreviewRow[];
      errorReportRows: Array<[number, string, string, string]>;
      errorReportCsv: string;
    }
  | { ok: false; message: string };

export type RecurringPlanCsvContext = {
  parties: ReadonlyArray<Party>;
  serviceItems: ReadonlyArray<RecurringCsvServiceCatalogItem>;
  existingPlans: ReadonlyArray<RecurringPlan>;
  existingServicesByPlan: ReadonlyMap<string, ReadonlyArray<RecurringPlanService>>;
  runsByPlan: ReadonlyMap<string, ReadonlyArray<RecurringBillingRun>>;
  currentMonth: string;
  isSuperadmin?: boolean;
  maxRows?: number;
};

function parseServiceNamesList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
  }
  return [];
}

function normalizedServicesSignature(
  mode: RecurringInvoiceMode,
  serviceNames: ReadonlyArray<string>,
  saleLines?: ReadonlyArray<{ itemName: string }>,
): string {
  const names =
    mode === "sale_invoice" && saleLines?.length
      ? saleLines.map((l) => l.itemName.trim().toLowerCase()).filter(Boolean)
      : serviceNames.map((s) => s.trim().toLowerCase()).filter(Boolean);
  return `${mode}:${[...names].sort().join("|")}`;
}

function resolveCatalogServiceMatch(
  token: string,
  bySku: Map<string, RecurringCsvServiceCatalogItem[]>,
  byName: Map<string, RecurringCsvServiceCatalogItem[]>,
): { ok: true; item: RecurringCsvServiceCatalogItem } | { ok: false; message: string } {
  const key = token.trim().toLowerCase();
  const skuMatches = bySku.get(key) ?? [];
  if (skuMatches.length === 1) return { ok: true, item: skuMatches[0]! };
  if (skuMatches.length > 1) {
    return { ok: false, message: `Multiple catalog services share SKU '${token}'.` };
  }
  const nameMatches = byName.get(key) ?? [];
  if (nameMatches.length === 1) return { ok: true, item: nameMatches[0]! };
  if (nameMatches.length > 1) {
    return { ok: false, message: `Multiple catalog services share name '${token}' — use the service SKU instead.` };
  }
  return {
    ok: false,
    message: `Service '${token}' was not found in Maintain → Items (must be a Service item).`,
  };
}

function resolveServiceTokensToNames(
  tokens: ReadonlyArray<string>,
  bySku: Map<string, RecurringCsvServiceCatalogItem[]>,
  byName: Map<string, RecurringCsvServiceCatalogItem[]>,
): string[] {
  return tokens.map((token) => {
    const res = resolveCatalogServiceMatch(token, bySku, byName);
    return res.ok ? res.item.name : token;
  });
}

function sameServicesLines(
  existing: ReadonlyArray<RecurringPlanService>,
  next: RecurringPlanInput["services"],
): boolean {
  if (existing.length !== next.length) return false;
  return next.every((line, idx) => {
    const cur = existing[idx];
    if (!cur) return false;
    return (
      cur.itemId === line.itemId &&
      roundPkr(Number(cur.rate) || 0) === roundPkr(line.rate) &&
      Number(cur.qty) === Number(line.qty) &&
      Number(cur.taxRate) === Number(line.taxRate) &&
      (cur.uomCode || DEFAULT_LINE_UOM) === (line.uomCode || DEFAULT_LINE_UOM) &&
      (cur.saleType || DEFAULT_RECURRING_SALE_TYPE) === (line.saleType || DEFAULT_RECURRING_SALE_TYPE)
    );
  });
}

function computePlanUpdateDiff(args: {
  existing: RecurringPlan;
  existingServices: ReadonlyArray<RecurringPlanService>;
  next: RecurringPlanInput;
  nextMonthlyAmount: number;
}): string[] {
  const { existing, existingServices, next, nextMonthlyAmount } = args;
  const changes: string[] = [];

  if (existing.status !== next.status) {
    changes.push(`Status ${existing.status} → ${next.status}`);
  }
  if (existing.invoiceMode !== next.invoiceMode) {
    changes.push(
      `Type ${existing.invoiceMode === "sale_invoice" ? "Sale invoice" : "Collections"} → ${next.invoiceMode === "sale_invoice" ? "Sale invoice" : "Collections"}`,
    );
  }
  const prevAmt = roundPkr(Number(existing.monthlyAmount) || 0);
  const newAmt = roundPkr(nextMonthlyAmount);
  if (prevAmt !== newAmt) {
    changes.push(`Amount ${pkr(prevAmt)} → ${pkr(newAmt)}`);
  }
  const prevSched = formatScheduleLabel(Number(existing.billingDay) || 1, Boolean(existing.isLastDayOfMonth));
  const nextSched = formatScheduleLabel(next.billingDay, next.isLastDayOfMonth);
  if (prevSched !== nextSched) {
    changes.push(`Bill on ${prevSched} → ${nextSched}`);
  }
  const prevStart = String(existing.startDate).slice(0, 10);
  if (prevStart !== next.startDate) {
    changes.push(`Start ${prevStart} → ${next.startDate}`);
  }
  const prevEnd = existing.endDate ? String(existing.endDate).slice(0, 10) : null;
  if (prevEnd !== (next.endDate || null)) {
    changes.push(`End ${prevEnd ?? "ongoing"} → ${next.endDate ?? "ongoing"}`);
  }
  if ((existing.description ?? "").trim() !== next.description.trim()) {
    changes.push("Invoice note updated");
  }
  if (next.invoiceMode === "collection_receivable") {
    const prevSvcs = parseServiceNamesList(existing.serviceNames).join(", ");
    const nextSvcs = next.serviceNames.join(", ");
    if (prevSvcs.toLowerCase() !== nextSvcs.toLowerCase()) {
      changes.push("Services updated");
    }
  } else if (!sameServicesLines(existingServices, next.services)) {
    changes.push("Service lines updated");
  }
  if (existing.postingBehavior !== next.postingBehavior) {
    changes.push(`Posting ${existing.postingBehavior} → ${next.postingBehavior}`);
  }
  if (Boolean(existing.submitToFbr) !== Boolean(next.submitToFbr)) {
    changes.push(`FBR ${existing.submitToFbr ? "on" : "off"} → ${next.submitToFbr ? "on" : "off"}`);
  }
  if (Boolean(existing.sendEmailOnPost) !== Boolean(next.sendEmailOnPost)) {
    changes.push(`Email ${existing.sendEmailOnPost ? "on" : "off"} → ${next.sendEmailOnPost ? "on" : "off"}`);
  }
  if (Boolean(existing.sendWhatsAppOnPost) !== Boolean(next.sendWhatsAppOnPost)) {
    changes.push(`WhatsApp ${existing.sendWhatsAppOnPost ? "on" : "off"} → ${next.sendWhatsAppOnPost ? "on" : "off"}`);
  }

  return changes;
}

export function planRecurringPlansCsvImport(
  csvText: string,
  conflictPolicy: RecurringConflictPolicy,
  context: RecurringPlanCsvContext,
): RecurringPlanCsvPlanResult {
  const parsed = parseCsv(csvText);
  if (!parsed.ok) return parsed;

  const mapping = autoMapRecurringHeaders(parsed.headers);
  const mappedKeys = new Set(mapping.filter((k): k is RecurringPlanImportFieldKey => Boolean(k)));

  const missingCoreHeaders: string[] = [];
  for (const reqKey of ["customer_name", "services", "start_date", "billing_day"] as const) {
    if (!mappedKeys.has(reqKey)) {
      const label = RECURRING_PLAN_IMPORT_FIELDS.find((f) => f.key === reqKey)?.label ?? reqKey;
      missingCoreHeaders.push(label);
    }
  }
  if (missingCoreHeaders.length) {
    return {
      ok: false,
      message: `Missing required column(s): ${missingCoreHeaders.join(", ")}. Download the template to see expected columns.`,
    };
  }

  const maxRows = context.maxRows ?? RECURRING_IMPORT_MAX_ROWS;
  const nonBlankIndices: number[] = [];
  parsed.rows.forEach((cells, index) => {
    if (cells.some((c) => c.trim() !== "")) nonBlankIndices.push(index);
  });
  if (nonBlankIndices.length === 0) {
    return { ok: false, message: "No data rows found in this CSV." };
  }
  if (nonBlankIndices.length > maxRows) {
    return {
      ok: false,
      message: `Import is limited to ${maxRows.toLocaleString("en-PK")} rows per batch.`,
    };
  }

  const customerIndex = buildRecurringCustomerIndex(context.parties);

  const serviceBySku = new Map<string, RecurringCsvServiceCatalogItem[]>();
  const serviceByName = new Map<string, RecurringCsvServiceCatalogItem[]>();
  for (const item of context.serviceItems) {
    const skuKey = item.sku.trim().toLowerCase();
    if (skuKey) {
      const list = serviceBySku.get(skuKey) ?? [];
      list.push(item);
      serviceBySku.set(skuKey, list);
    }
    const nameKey = item.name.trim().toLowerCase();
    if (nameKey) {
      const list = serviceByName.get(nameKey) ?? [];
      list.push(item);
      serviceByName.set(nameKey, list);
    }
  }

  const planById = new Map<string, RecurringPlan>();
  const plansByParty = new Map<string, RecurringPlan[]>();
  for (const plan of context.existingPlans) {
    planById.set(plan.id, plan);
    const list = plansByParty.get(plan.partyId) ?? [];
    list.push(plan);
    plansByParty.set(plan.partyId, list);
  }

  const seenKeys = new Map<string, number>();
  const writes: RecurringPlanCsvWrite[] = [];
  const previewRows: RecurringPlanCsvPreviewRow[] = [];
  const errorReportRows: Array<[number, string, string, string]> = [];
  let createCount = 0;
  let updateCount = 0;
  let skipCount = 0;
  let warningsCount = 0;

  for (const index of nonBlankIndices) {
    const cells = parsed.rows[index]!;
    const rowNumber = index + 2;
    const rawValues: Partial<Record<RecurringPlanImportFieldKey, string>> = {};
    mapping.forEach((key, colIdx) => {
      if (key) rawValues[key] = stripFormulaGuard(cells[colIdx] ?? "").trim();
    });

    const customerNameDisplay = rawValues.customer_name || "—";
    const rowErrors: string[] = [];
    const rowWarnings: string[] = [];

    // 1. Customer existence & identity check
    const customerMatch = matchExistingRecurringCustomer(
      {
        customerName: rawValues.customer_name ?? "",
        taxId: rawValues.tax_id ?? "",
        isSuperadmin: context.isSuperadmin,
      },
      customerIndex,
    );
    if (!customerMatch.ok) {
      rowErrors.push(customerMatch.message);
    }

    // 2. Required schedule & services check
    const startDate = rawValues.start_date ?? "";
    if (!startDate) {
      rowErrors.push("Start date is required (YYYY-MM-DD).");
    } else if (!isIsoCalendarDate(startDate)) {
      rowErrors.push("Start date must be a valid YYYY-MM-DD date.");
    }

    const billingParsed = parseBillingDayCell(rawValues.billing_day ?? "");
    if (!billingParsed.ok) {
      rowErrors.push(billingParsed.message);
    }

    const serviceTokens = splitServiceTokens(rawValues.services ?? "");
    if (serviceTokens.length === 0) {
      rowErrors.push("Services is required.");
    } else if (serviceTokens.some((s) => s.length > 200)) {
      rowErrors.push("Each service name must be 200 characters or fewer.");
    }

    // 3. Parse optional fields
    const modeParsed = parseInvoiceModeCell(rawValues.invoice_mode ?? "");
    if (!modeParsed.ok) rowErrors.push(modeParsed.message);

    const statusParsed = parseStatusCell(rawValues.status ?? "");
    if (!statusParsed.ok) rowErrors.push(statusParsed.message);

    const postingParsed = parsePostingBehaviorCell(rawValues.posting_behavior ?? "");
    if (!postingParsed.ok) rowErrors.push(postingParsed.message);

    const fbrParsed = parseOptionalBoolCell(rawValues.submit_to_fbr ?? "", "Submit to FBR");
    if (!fbrParsed.ok) rowErrors.push(fbrParsed.message);

    const emailParsed = parseOptionalBoolCell(rawValues.send_email ?? "", "Send email");
    if (!emailParsed.ok) rowErrors.push(emailParsed.message);

    const waParsed = parseOptionalBoolCell(rawValues.send_whatsapp ?? "", "Send WhatsApp");
    if (!waParsed.ok) rowErrors.push(waParsed.message);

    const endRaw = rawValues.end_date ?? "";
    const endIsClear = isClearKeyword(endRaw);
    if (endRaw && !endIsClear && !isIsoCalendarDate(endRaw)) {
      rowErrors.push("End date must be YYYY-MM-DD (or left blank).");
    }

    const qtyRaw = rawValues.qty ?? "";
    let parsedQty: number | undefined;
    if (qtyRaw) {
      const n = parseWesternNumber(qtyRaw);
      if (n === null || n === undefined || !Number.isFinite(n) || n <= 0) {
        rowErrors.push("Qty must be a positive number.");
      } else {
        parsedQty = n;
      }
    }

    const taxRaw = rawValues.tax_rate ?? "";
    let parsedTaxRate: number | undefined;
    if (taxRaw) {
      const n = parseWesternNumber(taxRaw);
      if (n === null || n === undefined || !Number.isFinite(n) || n < 0 || n > 100) {
        rowErrors.push("Tax % must be between 0 and 100.");
      } else {
        parsedTaxRate = n;
      }
    }

    const amountRaw = rawValues.monthly_amount ?? "";
    let parsedAmount: number | undefined;
    if (amountRaw) {
      const n = parseWesternNumber(amountRaw);
      if (n === null || n === undefined || !Number.isFinite(n) || n <= 0) {
        rowErrors.push("Monthly amount (PKR) must be a positive number.");
      } else {
        parsedAmount = roundPkr(n);
      }
    }

    const fallbackSubtitle = serviceTokens.length
      ? serviceTokens.join(", ")
      : rawValues.start_date || "—";

    if (rowErrors.length || !customerMatch.ok || !billingParsed.ok) {
      skipCount += 1;
      const reason = rowErrors.join("; ");
      errorReportRows.push([rowNumber, customerNameDisplay, amountRaw, reason]);
      previewRows.push({
        row: rowNumber,
        status: "skipped",
        action: "skip",
        name: customerMatch.ok ? customerMatch.party.name : customerNameDisplay,
        subtitle: fallbackSubtitle,
        amount: parsedAmount ? parsedAmount.toLocaleString("en-PK") : amountRaw,
        reason,
      });
      continue;
    }

    const party = customerMatch.party;

    // 4. Match existing plan (with multi-plan & cancelled precautions)
    let matchedPlan: RecurringPlan | null = null;
    const explicitPlanId = rawValues.plan_id ?? "";
    const partyPlans = plansByParty.get(party.id) ?? [];

    if (explicitPlanId) {
      const found = planById.get(explicitPlanId);
      if (!found || found.partyId !== party.id) {
        rowErrors.push("Plan ID not found for this customer.");
      } else {
        matchedPlan = found;
      }
    } else {
      const activeOrPaused = partyPlans.filter((p) => p.status !== "cancelled");
      if (activeOrPaused.length === 0) {
        if (partyPlans.some((p) => p.status === "cancelled")) {
          rowWarnings.push("Customer has a previous cancelled plan; a new plan will be created.");
        }
      } else if (activeOrPaused.length === 1) {
        const single = activeOrPaused[0]!;
        if (conflictPolicy === "update") {
          matchedPlan = single;
        } else {
          const resolvedNames = resolveServiceTokensToNames(serviceTokens, serviceBySku, serviceByName);
          const candidateServicesKey = [...resolvedNames.map((s) => s.toLowerCase())].sort().join("|");
          const existingServices = context.existingServicesByPlan.get(single.id) ?? [];
          const existingSig = normalizedServicesSignature(
            single.invoiceMode,
            parseServiceNamesList(single.serviceNames),
            existingServices,
          );
          const explicitMode = modeParsed.ok ? modeParsed.value : undefined;
          const samePlan = explicitMode
            ? existingSig === `${explicitMode}:${candidateServicesKey}`
            : (existingSig.split(":")[1] ?? "") === candidateServicesKey;
          if (samePlan) {
            matchedPlan = single;
          } else {
            rowWarnings.push("Customer already has another recurring plan; creating an additional plan.");
          }
        }
      } else {
        const resolvedNames = resolveServiceTokensToNames(serviceTokens, serviceBySku, serviceByName);
        const candidateServicesKey = [...resolvedNames.map((s) => s.toLowerCase())].sort().join("|");
        const explicitMode = modeParsed.ok ? modeParsed.value : undefined;
        const matches = activeOrPaused.filter((plan) => {
          const planServices = context.existingServicesByPlan.get(plan.id) ?? [];
          const sig = normalizedServicesSignature(
            plan.invoiceMode,
            parseServiceNamesList(plan.serviceNames),
            planServices,
          );
          if (explicitMode) {
            return sig === `${explicitMode}:${candidateServicesKey}`;
          }
          return (sig.split(":")[1] ?? "") === candidateServicesKey;
        });
        if (matches.length === 1) {
          matchedPlan = matches[0]!;
        } else {
          rowErrors.push(
            conflictPolicy === "update"
              ? "Customer has multiple active/paused plans — include Plan ID to update a specific plan."
              : "Customer already has multiple recurring plans — include Plan ID and enable updates to modify one.",
          );
        }
      }
    }

    if (matchedPlan && conflictPolicy === "skip" && rowErrors.length === 0) {
      rowErrors.push(
        "Customer already has a matching recurring plan — enable 'Update matching plans' to modify it.",
      );
    }

    // 5. Update-mode safety locks & omitted-field preservation
    const isUpdate = Boolean(matchedPlan && conflictPolicy === "update");
    const existingRuns = matchedPlan ? (context.runsByPlan.get(matchedPlan.id) ?? []) : [];

    if (isUpdate && matchedPlan && rowErrors.length === 0) {
      if (existingRuns.some((r) => r.status === "generating")) {
        rowErrors.push("A billing run is currently in progress for this plan.");
      }
    }

    const resolvedMode: RecurringInvoiceMode =
      modeParsed.ok && modeParsed.value
        ? modeParsed.value
        : isUpdate && matchedPlan
          ? matchedPlan.invoiceMode
          : "collection_receivable";

    if (
      isUpdate &&
      matchedPlan &&
      existingRuns.some((r) => r.status === "generated") &&
      resolvedMode !== matchedPlan.invoiceMode
    ) {
      rowErrors.push("Cannot change invoice type after invoices have been generated for this plan.");
    }

    const resolvedStatus: RecurringPlanStatus =
      statusParsed.ok && statusParsed.value
        ? statusParsed.value
        : isUpdate && matchedPlan
          ? matchedPlan.status
          : "active";

    if (isUpdate && matchedPlan && matchedPlan.status === "cancelled" && resolvedStatus === "active") {
      rowWarnings.push("Reactivating a previously cancelled plan.");
    }

    const resolvedEndDate: string | null = endIsClear
      ? null
      : endRaw
        ? endRaw
        : isUpdate && matchedPlan
          ? (matchedPlan.endDate ? String(matchedPlan.endDate).slice(0, 10) : null)
          : null;

    if (resolvedEndDate && resolvedEndDate < startDate) {
      rowErrors.push("End date must be on or after the start date.");
    }

    const noteRaw = rawValues.description ?? "";
    const resolvedDescription = isClearKeyword(noteRaw)
      ? ""
      : noteRaw
        ? noteRaw
        : isUpdate && matchedPlan
          ? (matchedPlan.description ?? "")
          : "";

    let resolvedPosting: RecurringPostingBehavior;
    if (resolvedMode === "collection_receivable") {
      if (postingParsed.ok && postingParsed.value === "draft") {
        rowWarnings.push("Collections plans always post automatically; 'draft' was ignored.");
      }
      resolvedPosting = "post";
    } else {
      resolvedPosting =
        postingParsed.ok && postingParsed.value
          ? postingParsed.value
          : isUpdate && matchedPlan && matchedPlan.invoiceMode === "sale_invoice"
            ? matchedPlan.postingBehavior
            : "draft";
    }

    let resolvedSubmitToFbr =
      fbrParsed.ok && fbrParsed.value !== undefined
        ? fbrParsed.value
        : isUpdate && matchedPlan && matchedPlan.invoiceMode === resolvedMode
          ? Boolean(matchedPlan.submitToFbr)
          : false;

    let resolvedSendEmail =
      emailParsed.ok && emailParsed.value !== undefined
        ? emailParsed.value
        : isUpdate && matchedPlan
          ? Boolean(matchedPlan.sendEmailOnPost)
          : false;

    let resolvedSendWhatsApp =
      waParsed.ok && waParsed.value !== undefined
        ? waParsed.value
        : isUpdate && matchedPlan
          ? Boolean(matchedPlan.sendWhatsAppOnPost)
          : false;

    if (resolvedMode === "collection_receivable") {
      if (fbrParsed.ok && fbrParsed.value === true) {
        rowErrors.push("Submit to FBR is only available for Sale Invoice plans.");
      }
      resolvedSubmitToFbr = false;
    } else if (resolvedPosting === "draft") {
      if (
        (fbrParsed.ok && fbrParsed.value === true) ||
        (emailParsed.ok && emailParsed.value === true) ||
        (waParsed.ok && waParsed.value === true)
      ) {
        rowErrors.push(
          "Submit to FBR, Email, and WhatsApp require Posting behavior = post for Sale Invoice plans.",
        );
      }
      // Draft sale invoices never submit to FBR or auto-send; keep preview and commit identical.
      resolvedSubmitToFbr = false;
      resolvedSendEmail = false;
      resolvedSendWhatsApp = false;
    }

    // 6. Mode-specific service resolution & totals
    let saleLines: RecurringPlanInput["services"] = [];
    let serviceNames: string[] = [];
    let monthlyAmount = 0;

    if (resolvedMode === "collection_receivable") {
      if (parsedAmount === undefined) {
        rowErrors.push("Monthly amount (PKR) is required for Collections plans.");
      } else {
        monthlyAmount = parsedAmount;
      }
      serviceNames = serviceTokens;
    } else {
      if (serviceTokens.length > 1 && parsedAmount !== undefined) {
        rowErrors.push(
          "For multi-service Sale Invoice plans, leave Monthly amount blank to use catalog rates.",
        );
      }
      const existingPlanServices = matchedPlan
        ? (context.existingServicesByPlan.get(matchedPlan.id) ?? [])
        : [];
      const existingByItemId = new Map(existingPlanServices.map((s) => [s.itemId, s]));

      const matchedItems: RecurringCsvServiceCatalogItem[] = [];
      for (const token of serviceTokens) {
        const res = resolveCatalogServiceMatch(token, serviceBySku, serviceByName);
        if (!res.ok) {
          rowErrors.push(res.message);
        } else {
          matchedItems.push(res.item);
        }
      }

      if (matchedItems.length === serviceTokens.length) {
        saleLines = matchedItems.map((item) => {
          const prevLine = isUpdate ? existingByItemId.get(item.id) : undefined;
          const rate =
            serviceTokens.length === 1 && parsedAmount !== undefined
              ? parsedAmount
              : prevLine && parsedAmount === undefined
                ? roundPkr(Number(prevLine.rate) || Number(item.saleRate) || 0)
                : roundPkr(Number(item.saleRate) || 0);
          const qty = parsedQty ?? (prevLine ? Number(prevLine.qty) || 1 : 1);
          const taxRate =
            parsedTaxRate ??
            (prevLine ? Number(prevLine.taxRate) : Number(item.taxRate ?? 18));
          if (!(rate > 0)) {
            rowErrors.push(
              `Service '${item.name}' needs a positive rate (set Monthly amount or catalog sale rate).`,
            );
          }
          return {
            itemId: item.id,
            itemName: item.name,
            description: prevLine?.description?.trim() || item.name,
            hsCode: normalizeFbrHsCode(prevLine?.hsCode || item.hsCode || ""),
            uomCode: prevLine?.uomCode || item.uomCode || DEFAULT_LINE_UOM,
            qty,
            rate,
            taxRate,
            saleType: prevLine?.saleType || DEFAULT_RECURRING_SALE_TYPE,
          };
        });
        monthlyAmount = computeSalePlanTotals(saleLines).monthlyAmount;
        serviceNames = saleLines.map((l) => l.itemName);
      }
    }

    const candidateInput: RecurringPlanInput = {
      ...(isUpdate && matchedPlan ? { id: matchedPlan.id } : {}),
      partyId: party.id,
      invoiceMode: resolvedMode,
      description: resolvedDescription,
      startDate,
      endDate: resolvedEndDate,
      billingDay: billingParsed.billingDay,
      isLastDayOfMonth: billingParsed.isLastDayOfMonth,
      status: resolvedStatus,
      postingBehavior: resolvedPosting,
      submitToFbr: resolvedSubmitToFbr,
      sendEmailOnPost: resolvedSendEmail,
      sendWhatsAppOnPost: resolvedSendWhatsApp,
      services: saleLines,
      serviceNames,
      monthlyAmount,
    };

    if (rowErrors.length === 0) {
      const schemaCheck = saveRecurringPlanSchema.safeParse(candidateInput);
      if (!schemaCheck.success) {
        rowErrors.push(schemaCheck.error.issues[0]?.message ?? "Check the recurring plan fields.");
      }
    }

    // 7. Within-file duplicate check
    const dedupeKey =
      isUpdate && matchedPlan
        ? `update:${matchedPlan.id}`
        : `create:${normalizedServicesSignature(resolvedMode, serviceNames, saleLines)}:${party.id}`;

    if (rowErrors.length === 0) {
      const seenRow = seenKeys.get(dedupeKey);
      if (seenRow !== undefined) {
        rowErrors.push(`Duplicate row in this file (matches row ${seenRow}).`);
      } else {
        seenKeys.set(dedupeKey, rowNumber);
      }
    }

    // 8. No-op check & diff summary for updates
    let changesSummary: string | undefined;
    if (rowErrors.length === 0 && isUpdate && matchedPlan) {
      const existingServices = context.existingServicesByPlan.get(matchedPlan.id) ?? [];
      const diffs = computePlanUpdateDiff({
        existing: matchedPlan,
        existingServices,
        next: candidateInput,
        nextMonthlyAmount: monthlyAmount,
      });
      if (diffs.length === 0) {
        rowErrors.push("No changes — plan already matches these values.");
      } else {
        changesSummary = diffs.join("; ");
        if (
          existingRuns.some(
            (run) => run.status === "generated" && run.billingMonth === context.currentMonth,
          )
        ) {
          rowWarnings.push(
            `Already billed for ${formatBillingPeriodLabel(context.currentMonth)} — changes apply to future invoices only.`,
          );
        }
      }
    }

    const scheduleText = formatScheduleLabel(billingParsed.billingDay, billingParsed.isLastDayOfMonth);
    const modeLabel = resolvedMode === "sale_invoice" ? "Sale invoice" : "Collections";
    const serviceDisplay = (serviceNames.length ? serviceNames : serviceTokens).join(", ");
    const subtitle = `${modeLabel} · ${serviceDisplay} · ${scheduleText}`;
    const formattedAmount = monthlyAmount > 0 ? monthlyAmount.toLocaleString("en-PK") : amountRaw;

    if (rowErrors.length > 0) {
      skipCount += 1;
      const reason = rowErrors.join("; ");
      errorReportRows.push([rowNumber, party.name, formattedAmount, reason]);
      previewRows.push({
        row: rowNumber,
        status: "skipped",
        action: "skip",
        name: party.name,
        subtitle,
        amount: formattedAmount,
        reason,
      });
      continue;
    }

    // 9. Non-blocking contact & FBR readiness warnings
    if (resolvedSendEmail && !isValidEmail(party.email ?? "")) {
      rowWarnings.push("Customer has no valid email on file.");
    }
    if (resolvedSendWhatsApp && !isValidPhone(party.phone ?? "")) {
      rowWarnings.push("Customer has no valid WhatsApp phone on file.");
    }
    if (
      resolvedSubmitToFbr &&
      ((!(party.ntn ?? "").trim() && !(party.cnic ?? "").trim()) ||
        !(party.address ?? "").trim() ||
        !(party.province ?? "").trim())
    ) {
      rowWarnings.push("Customer is missing FBR details (NTN/CNIC, address, or province).");
    }

    const warningText = rowWarnings.length ? rowWarnings.join(" ") : undefined;
    if (warningText) warningsCount += 1;

    if (isUpdate && matchedPlan) {
      updateCount += 1;
      writes.push({
        row: rowNumber,
        action: "update",
        planId: matchedPlan.id,
        expectedUpdatedAt: matchedPlan.updatedAt,
        changesSummary,
        input: candidateInput,
      });
      previewRows.push({
        row: rowNumber,
        status: "ready",
        action: "update",
        name: party.name,
        subtitle,
        amount: formattedAmount,
        reason: changesSummary,
        warning: warningText,
      });
    } else {
      createCount += 1;
      writes.push({
        row: rowNumber,
        action: "create",
        input: candidateInput,
      });
      previewRows.push({
        row: rowNumber,
        status: "ready",
        action: "create",
        name: party.name,
        subtitle,
        amount: formattedAmount,
        warning: warningText,
      });
    }
  }

  return {
    ok: true,
    totalRows: nonBlankIndices.length,
    createCount,
    updateCount,
    skipCount,
    warningsCount,
    writes,
    previewRows,
    errorReportRows,
    errorReportCsv: serializeCsv(["row", "customer_name", "monthly_amount", "errors"], errorReportRows),
  };
}
