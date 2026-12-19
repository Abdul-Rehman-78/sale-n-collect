// Bank statement extraction templates. A template is a PlatformTemplate row (channel "invoice",
// module "collections", category "bank_statement") granted to a company, so each company only
// ever sees and uses the layouts it was given. This file is pure: no database access.

import { normalizeHeader, type MapOptions } from "@/lib/bank-statement/core";

export const BANK_STATEMENT_TEMPLATE_CATEGORY = "bank_statement";

export type BankStatementTemplateDefinition = {
  bankName: string;
  /** Extra header names per field, on top of the built-in ones. */
  aliases: NonNullable<MapOptions["aliases"]>;
  /** Rows without a date or amount continue the description above them. */
  continuationRows: boolean;
  /** Read Amount / Balance / Reference by cell content, for layouts where empty cells shift the columns. */
  locateByContent: boolean;
  /** Header names that identify this bank's layout, used to pick a template for an upload. */
  fingerprint: string[];
  /** Words ignored when reading a client name from a description. */
  stopWords: string[];
  /** Shorter words are ignored when matching names. */
  minWordLength: number;
};

/** Words that appear in bank narrations but never name a client. */
export const COMMON_STOP_WORDS = [
  "IBFT", "RAAST", "P2P", "FT", "CR", "DR", "PK", "PKR", "ONELINK", "INTERNET", "OTHERS", "VALUE", "DATE",
  "TRANSFER", "FUNDS", "PAYMENT", "BANK", "LIMITED", "HBL", "MZB", "CHQ", "CHEQUE", "DEPOSIT", "CASH", "TO", "FROM",
  "THE", "AND", "FOR", "OF", "ATM", "POS", "MOBILE", "APP", "ONLINE", "BILL", "ACCOUNT", "TITLE", "REF", "REFERENCE",
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
];

export const HBL_LAKECITY_DEFINITION: BankStatementTemplateDefinition = {
  bankName: "HBL",
  aliases: { reference: ["Reference Number"], amount: ["Amount"] },
  continuationRows: true,
  locateByContent: true,
  fingerprint: ["date", "description", "referencenumber", "amount", "balance"],
  stopWords: COMMON_STOP_WORDS,
  minWordLength: 3,
};

export const BANK_STATEMENT_TEMPLATE_SEEDS = [
  {
    id: "bank_stmt_lakecity_mall_hbl",
    name: "LAKECITY_MALL_HBL",
    description:
      "HBL account statement: Date, multi-line Description, Reference Number, Amount with Cr/Dr suffix, Balance.",
    definition: HBL_LAKECITY_DEFINITION,
  },
] as const;

const asStringArray = (value: unknown, fallback: string[]) =>
  Array.isArray(value) ? value.map((item) => String(item)).filter(Boolean) : fallback;

/** Reads a stored definition (platform row plus any company override) into a safe, complete shape. */
export function parseTemplateDefinition(raw: Record<string, unknown> | null | undefined): BankStatementTemplateDefinition {
  const source = raw ?? {};
  const aliases: BankStatementTemplateDefinition["aliases"] = {};
  const rawAliases = source.aliases && typeof source.aliases === "object" ? (source.aliases as Record<string, unknown>) : {};
  for (const field of ["date", "description", "reference", "debit", "credit", "balance", "amount"] as const) {
    const list = asStringArray(rawAliases[field], []);
    if (list.length) aliases[field] = list;
  }
  const min = Number(source.minWordLength);
  return {
    bankName: typeof source.bankName === "string" ? source.bankName : "",
    aliases,
    continuationRows: source.continuationRows !== false,
    locateByContent: source.locateByContent === true,
    fingerprint: asStringArray(source.fingerprint, []).map(normalizeHeader),
    stopWords: asStringArray(source.stopWords, COMMON_STOP_WORDS),
    minWordLength: Number.isFinite(min) && min >= 2 ? Math.min(6, Math.floor(min)) : 3,
  };
}

export function mapOptionsOf(definition: BankStatementTemplateDefinition): MapOptions {
  return {
    aliases: definition.aliases,
    continuationRows: definition.continuationRows,
    locateByContent: definition.locateByContent,
  };
}

/**
 * Chooses which of a company's templates fits an upload: the one whose fingerprint headers are all
 * found among the source's header cells. More specific (longer) fingerprints win; null means use the
 * generic parser.
 */
export function pickTemplateByFingerprint<T extends { id: string; definition: BankStatementTemplateDefinition }>(
  templates: T[],
  headerCells: string[],
): T | null {
  const present = new Set(headerCells.map(normalizeHeader).filter(Boolean));
  let best: T | null = null;
  for (const template of templates) {
    const fingerprint = template.definition.fingerprint;
    if (!fingerprint.length || !fingerprint.every((name) => present.has(name))) continue;
    if (!best || fingerprint.length > best.definition.fingerprint.length) best = template;
  }
  return best;
}
