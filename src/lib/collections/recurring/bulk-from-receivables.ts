import { isValidEmail } from "@/lib/document-email/recipients";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { addMonths, effectiveBillingDateForMonth } from "@/lib/collections/recurring/schedule";
import { splitServiceNames } from "@/lib/collections/recurring/plan-draft";

/**
 * Pure helpers for "Add to recurring" on the Pending Cash List.
 * A selected receivable becomes one Collections-mode recurring plan. The receivable supplies the defaults;
 * anything the plan still needs is asked for in the dialog.
 */

/** The receivable fields the dialog and the server action read. Pending Cash rows satisfy this shape. */
export type PendingCashRecurringSource = {
  id: string;
  referenceNo: string;
  partyId: string | null;
  partyName: string;
  amountTotal: number;
  /** Already included in `amountTotal`. The monthly rate starts from the current charges only. */
  previousBalance?: number;
  description: string;
  taxId: string;
  contactEmail: string;
  contactPhone: string;
};

/** One client as edited in the dialog. Amount stays a string so the input can hold partial typing. */
export type BulkRecurringClient = {
  receivableId: string;
  referenceNo: string;
  partyId: string | null;
  partyName: string;
  monthlyAmount: string;
  serviceNames: string[];
  taxId: string;
  contactEmail: string;
  contactPhone: string;
  /** Billing day override for this client: "1".."28", "last", or "" to use the batch's billing day. */
  billingChoice: string;
  excluded: boolean;
};

export type RecurringMissingField = "amount" | "services" | "email" | "phone" | "taxId";

export const RECURRING_MISSING_LABEL: Record<RecurringMissingField, string> = {
  amount: "Monthly amount",
  services: "Services",
  email: "Email",
  phone: "WhatsApp number",
  taxId: "CNIC or NTN",
};

export type BulkRecurringClientInput = {
  receivableId: string;
  monthlyAmount: number;
  serviceNames: string[];
  taxId: string;
  contactEmail: string;
  contactPhone: string;
  billingDay: number;
  isLastDayOfMonth: boolean;
};

export type BulkRecurringFromReceivablesInput = {
  clients: BulkRecurringClientInput[];
  startDate: string;
  endDate: string | null;
  status: "active" | "paused";
  sendEmailOnPost: boolean;
  sendWhatsAppOnPost: boolean;
};

export type BulkRecurringSkipped = {
  receivableId: string;
  partyName: string;
  reason: string;
};

export type BulkRecurringPlansResult = {
  ok: boolean;
  message: string;
  created: number;
  skipped: BulkRecurringSkipped[];
};

export const SKIP_REASON_ACTIVE_PLAN = "Already has an active or paused recurring plan.";
export const SKIP_REASON_DUPLICATE_CUSTOMER = "Same customer appears twice in this selection. One plan is enough.";

/** Digits only, after removing spaces and dashes. Valid NTN is 7 digits, CNIC is 13. */
export function normalizeTaxId(value: string): string {
  return value.replace(/[\s-]/g, "");
}

export function isValidTaxId(value: string): boolean {
  const digits = normalizeTaxId(value);
  return /^(\d{7}|\d{13})$/.test(digits);
}

/** Keeps digits and one decimal point, the same rule the recurring plan dialog uses for amounts. */
export function sanitizeAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const dotIdx = cleaned.indexOf(".");
  if (dotIdx === -1) return cleaned;
  return `${cleaned.slice(0, dotIdx + 1)}${cleaned.slice(dotIdx + 1).replace(/\./g, "")}`;
}

/** Thousands separators for display. Keeps a trailing decimal point while the user is typing. */
export function formatGroupedAmount(raw: string): string {
  if (!raw) return "";
  const [intPart = "", decPart] = raw.split(".");
  const cleanInt = intPart.replace(/^0+(?=\d)/, "");
  const formattedInt = cleanInt ? Number(cleanInt).toLocaleString("en-PK") : intPart === "0" ? "0" : "";
  return decPart !== undefined ? `${formattedInt || "0"}.${decPart}` : formattedInt;
}

export function parseAmount(raw: string): number {
  const value = Number(raw.replace(/,/g, ""));
  return Number.isFinite(value) ? value : 0;
}

/** Amount billed for the period itself: the receivable total less any carried-forward previous balance. */
function currentChargesOf(row: Pick<PendingCashRecurringSource, "amountTotal" | "previousBalance">): number {
  const previous = Math.max(0, Number(row.previousBalance) || 0);
  return Math.max(0, Number(row.amountTotal) - previous);
}

/** Starting values for one client, read from its receivable. */
export function clientFromReceivable(row: PendingCashRecurringSource): BulkRecurringClient {
  return {
    receivableId: row.id,
    referenceNo: row.referenceNo,
    partyId: row.partyId,
    partyName: row.partyName,
    monthlyAmount: currentChargesOf(row) > 0 ? String(currentChargesOf(row)) : "",
    serviceNames: splitServiceNames(row.description),
    taxId: row.taxId ?? "",
    contactEmail: row.contactEmail ?? "",
    contactPhone: row.contactPhone ?? "",
    billingChoice: "",
    excluded: false,
  };
}

/**
 * Billing day for one client. An empty choice uses the batch's billing day.
 * "last" means the last day of the month; numbers are 1–28.
 */
export function resolveBillingChoice(
  choice: string,
  shared: string,
): { billingDay: number; isLastDayOfMonth: boolean } {
  const effective = choice || shared;
  const isLastDayOfMonth = effective === "last";
  return { billingDay: isLastDayOfMonth ? 1 : Number(effective) || 1, isLastDayOfMonth };
}

/** Short label for a billing choice: "10th", "Last day". */
export function billingShortLabel(choice: string): string {
  if (choice === "last") return "Last day";
  const d = Number(choice) || 1;
  const suffix = d >= 11 && d <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[d % 10] ?? "th";
  return `${d}${suffix}`;
}

/**
 * Fields that stop this client from being saved. Email and WhatsApp count only when those channels are on.
 * CNIC or NTN is optional, but a value that is typed must be well formed.
 */
export function missingFieldsFor(
  client: Pick<BulkRecurringClient, "monthlyAmount" | "serviceNames" | "contactEmail" | "contactPhone" | "taxId">,
  channels: { email: boolean; whatsapp: boolean },
): RecurringMissingField[] {
  const missing: RecurringMissingField[] = [];
  if (!(parseAmount(client.monthlyAmount) > 0)) missing.push("amount");
  if (client.serviceNames.length === 0) missing.push("services");
  if (channels.email && !isValidEmail(client.contactEmail.trim())) missing.push("email");
  if (channels.whatsapp && !isValidPhone(client.contactPhone.trim())) missing.push("phone");
  if (client.taxId.trim() && !isValidTaxId(client.taxId)) missing.push("taxId");
  return missing;
}

/** Phone as stored on the party: normalized when valid, otherwise trimmed as typed. */
export function contactPhoneForSave(phone: string): string {
  const trimmed = phone.trim();
  return trimmed && isValidPhone(trimmed) ? normalizePhone(trimmed) : trimmed;
}

/** First of next month. The receivable already covers the current billing period, so new plans start after it. */
export function defaultRecurringStartDate(today: string): string {
  return `${addMonths(today.slice(0, 7), 1)}-01`;
}

/** The first billing date a plan would produce from this start date, or null when there is none. */
export function firstBillingDate(
  startDate: string,
  billingDay: number,
  isLastDayOfMonth: boolean,
): string | null {
  if (!startDate) return null;
  const plan = {
    startDate,
    endDate: null,
    billingDay: isLastDayOfMonth ? 1 : billingDay,
    isLastDayOfMonth,
    status: "active" as const,
  };
  let ym = startDate.slice(0, 7);
  for (let i = 0; i < 24; i += 1) {
    const date = effectiveBillingDateForMonth(plan, ym);
    if (date) return date;
    ym = addMonths(ym, 1);
  }
  return null;
}

/**
 * True when the first invoice would be dated in the same month as today.
 * That invoice would sit next to the pending receivable for the same period, so the dialog warns about it.
 */
export function firstInvoiceOverlapsCurrentMonth(
  startDate: string,
  billingDay: number,
  isLastDayOfMonth: boolean,
  today: string,
): boolean {
  const first = firstBillingDate(startDate, billingDay, isLastDayOfMonth);
  return Boolean(first && first.slice(0, 7) === today.slice(0, 7));
}

/**
 * Decides which clients become plans. A party with an active or paused plan is skipped, and so is a second
 * client for the same party in this batch. Cancelled plans do not block.
 */
export type RecurringBatchItem = { key: string; partyId: string; partyName: string };

export function planRecurringBatch(
  items: ReadonlyArray<RecurringBatchItem>,
  activePartyIds: ReadonlySet<string>,
): { accepted: RecurringBatchItem[]; skipped: BulkRecurringSkipped[] } {
  const accepted: RecurringBatchItem[] = [];
  const skipped: BulkRecurringSkipped[] = [];
  const seenInBatch = new Set<string>();
  for (const item of items) {
    if (activePartyIds.has(item.partyId)) {
      skipped.push({ receivableId: item.key, partyName: item.partyName, reason: SKIP_REASON_ACTIVE_PLAN });
      continue;
    }
    if (seenInBatch.has(item.partyId)) {
      skipped.push({ receivableId: item.key, partyName: item.partyName, reason: SKIP_REASON_DUPLICATE_CUSTOMER });
      continue;
    }
    seenInBatch.add(item.partyId);
    accepted.push(item);
  }
  return { accepted, skipped };
}
