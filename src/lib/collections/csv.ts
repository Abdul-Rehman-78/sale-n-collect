import { parseOptionalTaxId } from "@/lib/collections/receivable-form";
import { parseCsv, parseWesternNumber, serializeCsv, stripFormulaGuard } from "@/lib/csv/tabular-file";
import { parsePkMobile } from "@/lib/phone-pk";

/** Canonical import fields (CSV headers for the downloadable template). */
export const COLLECTIONS_IMPORT_FIELDS = [
  { key: "party_name", label: "Party name", required: true },
  { key: "amount", label: "Amount (PKR)", required: true },
  { key: "description", label: "Description", required: false },
  { key: "party_type", label: "Party type (company/employee/individual)", required: false },
  { key: "contact_name", label: "Contact name", required: false },
  { key: "contact_email", label: "Contact email", required: false },
  { key: "contact_phone", label: "WhatsApp phone", required: false },
  { key: "tax_id", label: "CNIC or NTN", required: false },
  { key: "work_date", label: "Work date (YYYY-MM-DD)", required: false },
  { key: "due_date", label: "Due date", required: false },
  { key: "project_ref", label: "Project ref", required: false },
  { key: "notes", label: "Notes", required: false },
] as const;

export type CollectionsImportFieldKey = (typeof COLLECTIONS_IMPORT_FIELDS)[number]["key"];

/** Columns on the spreadsheet and the CSV template. CNIC or NTN is optional. */
export const COLLECTIONS_GRID_FIELDS = [
  "party_name",
  "amount",
  "description",
  "contact_email",
  "contact_phone",
  "due_date",
  "tax_id",
] as const satisfies readonly CollectionsImportFieldKey[];

export type ParsedImportRow = {
  rowNumber: number;
  values: Partial<Record<CollectionsImportFieldKey, string>>;
  errors: string[];
  warnings: string[];
  /** Normalised numeric amount when valid. */
  amount: number;
};

/** Example row for the downloadable template. Tax id is blank on purpose. */
export const COLLECTIONS_IMPORT_SAMPLE_ROWS: string[][] = [
  [
    "Alpha Traders (Pvt) Ltd",
    "250000",
    "Website development milestone 2",
    "accounts@alphatraders.pk",
    "03001234567",
    "2026-10-15",
    "",
  ],
];

export function collectionsImportTemplateHeaders(): string[] {
  return COLLECTIONS_GRID_FIELDS.map((key) => {
    const field = COLLECTIONS_IMPORT_FIELDS.find((item) => item.key === key);
    return field?.label ?? key;
  });
}

export function collectionsImportTemplateCsv(): string {
  return serializeCsv(collectionsImportTemplateHeaders(), COLLECTIONS_IMPORT_SAMPLE_ROWS);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Lowercase alias: strips parenthetical hints so "Amount (PKR)" matches "amount". */
function headerAlias(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Auto-map CSV headers to canonical fields (labels, keys, and synonyms). */
export function autoMapHeaders(headers: string[]): (CollectionsImportFieldKey | null)[] {
  const synonyms: Record<string, CollectionsImportFieldKey> = {
    party: "party_name",
    company: "party_name",
    name: "party_name",
    customer: "party_name",
    amount_pkr: "amount",
    total: "amount",
    outstanding: "amount",
    balance: "amount",
    details: "description",
    work: "description",
    type: "party_type",
    contact: "contact_name",
    email: "contact_email",
    phone: "contact_phone",
    whatsapp: "contact_phone",
    mobile: "contact_phone",
    taxid: "tax_id",
    cnic: "tax_id",
    ntn: "tax_id",
    cnic_or_ntn: "tax_id",
    date: "work_date",
    due: "due_date",
    project: "project_ref",
    remarks: "notes",
  };
  for (const field of COLLECTIONS_IMPORT_FIELDS) {
    synonyms[headerAlias(field.key)] = field.key;
    synonyms[headerAlias(field.label)] = field.key;
  }
  const used = new Set<CollectionsImportFieldKey>();
  return headers.map((header) => {
    const key = synonyms[headerAlias(header)];
    if (!key || used.has(key)) return null;
    used.add(key);
    return key;
  });
}

export function validateImportRow(
  rowNumber: number,
  values: Partial<Record<CollectionsImportFieldKey, string>>,
): ParsedImportRow {
  const errors: string[] = [];
  const warnings: string[] = [];

  const partyName = stripFormulaGuard((values.party_name ?? "").trim());
  if (!partyName) errors.push("Party name is required.");

  const amountRaw = (values.amount ?? "").trim();
  const amount = parseWesternNumber(amountRaw);
  if (amount === undefined || amount === null || !Number.isFinite(amount) || amount <= 0) {
    errors.push("Amount must be a positive number.");
  }

  const email = (values.contact_email ?? "").trim();
  if (email && !EMAIL_RE.test(email)) warnings.push("Email looks invalid.");

  const phone = (values.contact_phone ?? "").trim();
  if (phone) {
    const parsed = parsePkMobile(phone);
    if (!parsed.ok) warnings.push("Phone is not a valid mobile number (include country code, e.g. +92 or +971).");
  }

  for (const key of ["work_date", "due_date"] as const) {
    const v = (values[key] ?? "").trim();
    if (v && !DATE_RE.test(v)) errors.push(`${key === "work_date" ? "Work date" : "Due date"} must be YYYY-MM-DD.`);
  }

  const partyType = (values.party_type ?? "").trim().toLowerCase();
  if (partyType && !["company", "employee", "individual"].includes(partyType)) {
    warnings.push("Party type should be company, employee, or individual — defaulted to company.");
  }

  const tax = parseOptionalTaxId(values.tax_id);
  let taxId = (values.tax_id ?? "").trim();
  if (!tax.ok) errors.push(tax.message);
  else taxId = tax.value;

  return {
    rowNumber,
    values: { ...values, party_name: partyName, tax_id: taxId },
    errors,
    warnings,
    amount: typeof amount === "number" && Number.isFinite(amount) ? amount : 0,
  };
}

export function parseCollectionsImportCsv(text: string):
  | { ok: true; headers: string[]; rows: string[][]; mapping: (CollectionsImportFieldKey | null)[] }
  | { ok: false; message: string } {
  const parsed = parseCsv(text);
  if (!parsed.ok) return parsed;
  return { ...parsed, mapping: autoMapHeaders(parsed.headers) };
}

export function buildErrorReportCsv(rows: ParsedImportRow[]): string {
  const bad = rows.filter((r) => r.errors.length > 0);
  return serializeCsv(
    ["row", "party_name", "amount", "errors"],
    bad.map((r) => [r.rowNumber, r.values.party_name ?? "", r.values.amount ?? "", r.errors.join("; ")]),
  );
}
