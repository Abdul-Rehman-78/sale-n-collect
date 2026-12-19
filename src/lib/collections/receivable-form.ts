import { normalizeNtn, validateCnic, validateNtn } from "@/lib/format";
import { INVALID_MOBILE_MESSAGE, parsePkMobile } from "@/lib/phone-pk";
import {
  validatePreviousBalanceItems,
  type PreviousBalanceItem,
} from "@/lib/collections/previous-balance";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type ReceivableFormIssue = {
  field:
    | "partyName"
    | "contactPhone"
    | "description"
    | "amountTotal"
    | "previousBalance"
    | "invoiceDate"
    | "dueDate"
    | "taxId";
  message: string;
};

export type ReceivableFormInput = {
  partyName: string;
  contactPhone: string;
  description: string;
  /** Current charges, before any previous balance. */
  amountTotal: number;
  /** Optional balance carried forward from earlier periods. Blank or 0 means none. */
  previousBalance?: number | null;
  /** Optional per-month previous balances (each month strictly before `invoiceDate`'s month). */
  previousBalanceItems?: PreviousBalanceItem[] | null;
  invoiceDate?: string | null;
  dueDate?: string | null;
  taxId?: string | null;
};

export type NormalizedReceivableForm = {
  partyName: string;
  contactPhone: string;
  description: string;
  amountTotal: number;
  previousBalance: number;
  previousBalanceItems: PreviousBalanceItem[];
  invoiceDate: string;
  dueDate: string;
  taxId: string;
};

function isRealIsoDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Blank is allowed. A typed value must be a 7-digit NTN (optional check digit) or a 13-digit CNIC. */
export function parseOptionalTaxId(
  raw: string | null | undefined,
): { ok: true; value: string } | { ok: false; message: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { ok: true, value: "" };
  const digits = trimmed.replace(/\D/g, "");
  const cnic = digits.length === 13 && validateCnic(digits);
  const ntn = (digits.length === 7 || digits.length === 8) && validateNtn(trimmed);
  if (!cnic && !ntn) {
    return { ok: false, message: "Enter a 7-digit NTN or 13-digit CNIC." };
  }
  return { ok: true, value: normalizeNtn(trimmed) };
}

export function validateReceivableForm(
  input: ReceivableFormInput,
): { ok: true; value: NormalizedReceivableForm } | { ok: false; issues: ReceivableFormIssue[] } {
  const issues: ReceivableFormIssue[] = [];

  const partyName = input.partyName.trim();
  if (!partyName) issues.push({ field: "partyName", message: "Party name is required." });

  const phoneRaw = input.contactPhone.trim();
  let contactPhone = "";
  if (!phoneRaw) {
    issues.push({ field: "contactPhone", message: "WhatsApp phone number is required." });
  } else {
    const parsed = parsePkMobile(phoneRaw);
    if (!parsed.ok || parsed.blank) {
      issues.push({
        field: "contactPhone",
        message: parsed.ok ? INVALID_MOBILE_MESSAGE : parsed.message,
      });
    } else {
      contactPhone = parsed.e164;
    }
  }

  const description = input.description.trim();
  if (!description) issues.push({ field: "description", message: "Service provided is required." });

  const amount = Number(input.amountTotal);
  if (!Number.isFinite(amount) || amount <= 0) {
    issues.push({ field: "amountTotal", message: "Amount must be a positive number." });
  }

  const invoiceDate = (input.invoiceDate ?? "").trim();
  if (!invoiceDate) issues.push({ field: "invoiceDate", message: "Date of invoice is required." });
  else if (!isRealIsoDate(invoiceDate)) {
    issues.push({ field: "invoiceDate", message: "Date of invoice must be a valid date." });
  }

  let previousBalance = 0;
  let previousBalanceItems: PreviousBalanceItem[] = [];
  if (Array.isArray(input.previousBalanceItems) && input.previousBalanceItems.length > 0) {
    const referenceMonth = isRealIsoDate(invoiceDate) ? invoiceDate.slice(0, 7) : "";
    const checkedItems = validatePreviousBalanceItems(input.previousBalanceItems, referenceMonth);
    if (!checkedItems.ok) {
      issues.push({ field: "previousBalance", message: checkedItems.message });
    } else {
      previousBalanceItems = checkedItems.items;
      previousBalance = checkedItems.total;
    }
  } else {
    const previousRaw = input.previousBalance ?? 0;
    const parsedPrev = Number(previousRaw);
    if (!Number.isFinite(parsedPrev) || parsedPrev < 0) {
      issues.push({ field: "previousBalance", message: "Previous balance cannot be negative." });
    } else {
      previousBalance = parsedPrev > 0 ? parsedPrev : 0;
    }
  }

  const dueDate = (input.dueDate ?? "").trim();
  if (!dueDate) issues.push({ field: "dueDate", message: "Due date is required." });
  else if (!isRealIsoDate(dueDate)) issues.push({ field: "dueDate", message: "Due date must be a valid date." });

  const tax = parseOptionalTaxId(input.taxId);
  let taxId = "";
  if (!tax.ok) issues.push({ field: "taxId", message: tax.message });
  else taxId = tax.value;

  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    value: {
      partyName,
      contactPhone,
      description,
      amountTotal: amount,
      previousBalance,
      previousBalanceItems,
      invoiceDate,
      dueDate,
      taxId,
    },
  };
}
