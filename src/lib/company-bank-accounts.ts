/** Up to four deposit accounts a company keeps for recording bank-transfer payments. Pure helpers, safe on client and server. */

export const MAX_COMPANY_BANK_ACCOUNTS = 4;

/** Payment method prefix for a bank transfer tied to a saved account; the rest is a readable snapshot label. */
export const BANK_ACCOUNT_METHOD_PREFIX = "bank_transfer|";

export type CompanyBankAccount = {
  id: string;
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban: string;
};

const MAX_FIELD_LENGTH = 120;
const MAX_IBAN_LENGTH = 64;

const LEGACY_LABELS = {
  bankName: /^(?:bank(?:\s+name)?)\s*:\s*/i,
  accountTitle: /^(?:account\s+)?title\s*:\s*/i,
  accountNumber: /^(?:account\s+)?(?:number|no\.?)\s*:\s*/i,
  iban: /^(?:iban(?:\s*(?:number|no\.?))?|international\s+bank\s+account\s+number)\s*:\s*/i,
} as const;

const STANDALONE_IBAN_RE = /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/i;

function clean(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, MAX_FIELD_LENGTH) : "";
}

function cleanIban(value: unknown) {
  return typeof value === "string"
    ? value.trim().replace(/\s+/g, "").toUpperCase().slice(0, MAX_IBAN_LENGTH)
    : "";
}

/** Normalise stored or submitted accounts: trim fields, drop empty rows, preserve priority order, cap at four. */
export function sanitizeCompanyBankAccounts(input: unknown): CompanyBankAccount[] {
  if (!Array.isArray(input)) return [];
  const out: CompanyBankAccount[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const bankName = clean(row.bankName);
    const accountTitle = clean(row.accountTitle);
    const accountNumber = clean(row.accountNumber);
    const iban = cleanIban(row.iban);
    if (!bankName && !accountTitle && !accountNumber && !iban) continue;
    out.push({
      id: clean(row.id) || `acct-${out.length + 1}`,
      bankName,
      accountTitle,
      accountNumber,
      iban,
    });
    if (out.length === MAX_COMPANY_BANK_ACCOUNTS) break;
  }
  return out;
}

/** Every saved account needs a bank name and at least an account number, IBAN, or account title. */
export function validateCompanyBankAccounts(accounts: CompanyBankAccount[]): string | null {
  if (accounts.length > MAX_COMPANY_BANK_ACCOUNTS) return `You can save up to ${MAX_COMPANY_BANK_ACCOUNTS} bank accounts.`;
  for (const [index, account] of accounts.entries()) {
    if (!account.bankName) return `Account ${index + 1}: enter the bank name.`;
    if (!account.accountNumber && !account.iban && !account.accountTitle) {
      return `Account ${index + 1}: enter an account number, IBAN, or account title.`;
    }
  }
  return null;
}

/** Move an account up or down in priority order without mutating the input array. */
export function moveCompanyBankAccount(
  accounts: CompanyBankAccount[],
  index: number,
  direction: "up" | "down",
): CompanyBankAccount[] {
  const target = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || index >= accounts.length || target < 0 || target >= accounts.length) {
    return [...accounts];
  }
  const next = [...accounts];
  const current = next[index]!;
  next[index] = next[target]!;
  next[target] = current;
  return next;
}

/** Payment method stored on a receivable payment for a bank transfer into this account. */
export function bankAccountPaymentMethod(account: CompanyBankAccount): string {
  const identifier = account.accountNumber || account.iban || account.accountTitle;
  return `${BANK_ACCOUNT_METHOD_PREFIX}${account.bankName}${identifier ? ` · ${identifier}` : ""}`;
}

/** Format Priority #1 account as multi-line text for collection invoices, WhatsApp templates, and AI replies. */
export function formatPrimaryBankAccountAsText(accounts: CompanyBankAccount[]): string {
  const primary = accounts[0];
  if (!primary) return "";
  const lines = [primary.bankName];
  if (primary.accountTitle) lines.push(`Title: ${primary.accountTitle}`);
  if (primary.accountNumber) lines.push(`Account Number: ${primary.accountNumber}`);
  if (primary.iban) lines.push(`IBAN Number: ${primary.iban}`);
  return lines.filter(Boolean).join("\n");
}

/** Parse legacy multi-line CompanyBankDetails.bankDetails text into a structured primary account when possible. */
export function parseLegacyBankDetailsText(raw: string): CompanyBankAccount[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.replace(/\t/g, " ").replace(/ {5,}/g, " ").trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const readLabeled = (pattern: RegExp) => {
    const line = lines.find((entry) => pattern.test(entry));
    return line ? line.replace(pattern, "").trim() : "";
  };

  const labeledBankName = readLabeled(LEGACY_LABELS.bankName);
  const accountTitle = clean(readLabeled(LEGACY_LABELS.accountTitle));
  const accountNumber = clean(readLabeled(LEGACY_LABELS.accountNumber));
  const labeledIban = cleanIban(readLabeled(LEGACY_LABELS.iban));
  const standaloneIbanLine = !labeledIban
    ? lines.find((entry) => {
        if (Object.values(LEGACY_LABELS).some((p) => p.test(entry))) return false;
        return STANDALONE_IBAN_RE.test(entry.replace(/\s+/g, ""));
      })
    : undefined;
  const iban = labeledIban || (standaloneIbanLine ? cleanIban(standaloneIbanLine) : "");

  const fallbackBankName =
    labeledBankName ||
    lines.find((entry) => {
      if (Object.values(LEGACY_LABELS).some((p) => p.test(entry))) return false;
      if (STANDALONE_IBAN_RE.test(entry.replace(/\s+/g, ""))) return false;
      return true;
    }) ||
    "";
  const bankName = clean(fallbackBankName);

  if (!bankName || (!accountNumber && !iban)) return [];

  return [
    {
      id: "legacy-primary",
      bankName,
      accountTitle,
      accountNumber,
      iban,
    },
  ];
}
