import type { RecurringCustomerOption, RecurringNewPartyInput } from "@/lib/collections/recurring/types";

/**
 * Hand-off from the receivable form ("Bill every month?") to the recurring plan dialog.
 * It lives in sessionStorage, not the URL, so customer contact details never end up in the address bar or history.
 */
export const RECURRING_PLAN_DRAFT_STORAGE_KEY = "jadeedx-recurring-plan-draft";

export type RecurringPlanDraft = {
  /** Unique per hand-off, so the dialog re-initialises for each new draft. */
  key: string;
  /** Customer picked on the receivable form, when it was an existing party. */
  partyId: string | null;
  partyName: string;
  contactEmail: string;
  contactPhone: string;
  /** CNIC or NTN as typed on the receivable form. */
  taxId: string;
  /** Receivable "Service provided" text, split back into the service chips. */
  serviceNames: string[];
  monthlyAmount: number;
  /** Receivable "Date of invoice" (YYYY-MM-DD) or empty. */
  invoiceDate: string;
};

export type RecurringPlanDraftSource = {
  partyId: string | null;
  partyName: string;
  contactEmail: string;
  contactPhone: string;
  taxId: string;
  description: string;
  invoiceDate: string;
  amountTotal: number;
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_SERVICE_NAME_LENGTH = 200;

/** Service chips are joined with ", " in the receivable form, so split on commas to restore them. */
export function splitServiceNames(description: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of description.split(",")) {
    const name = part.replace(/\s+/g, " ").trim().slice(0, MAX_SERVICE_NAME_LENGTH);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

export function buildRecurringPlanDraft(
  source: RecurringPlanDraftSource,
  key: string = crypto.randomUUID(),
): RecurringPlanDraft {
  const amount = Number(source.amountTotal);
  return {
    key,
    partyId: source.partyId || null,
    partyName: source.partyName.trim(),
    contactEmail: source.contactEmail.trim(),
    contactPhone: source.contactPhone.trim(),
    taxId: source.taxId.trim(),
    serviceNames: splitServiceNames(source.description),
    monthlyAmount: Number.isFinite(amount) && amount > 0 ? amount : 0,
    invoiceDate: ISO_DATE_RE.test(source.invoiceDate) ? source.invoiceDate : "",
  };
}

/**
 * Start date and billing day for a plan created from the draft.
 * A plan never starts in the past, so an earlier invoice date falls back to today.
 * Billing day follows the start date; days 29–31 map to "last day of month".
 */
export function planDefaultsFromDraft(
  draft: RecurringPlanDraft,
  today: string,
): { startDate: string; billingDayChoice: string } {
  const startDate = draft.invoiceDate && draft.invoiceDate > today ? draft.invoiceDate : today;
  const day = Number(startDate.slice(8, 10)) || 1;
  return { startDate, billingDayChoice: day > 28 ? "last" : String(day) };
}

export function newPartyFromDraft(draft: RecurringPlanDraft): RecurringNewPartyInput | null {
  if (!draft.partyName) return null;
  return {
    name: draft.partyName,
    email: draft.contactEmail,
    phone: draft.contactPhone,
    taxId: draft.taxId,
  };
}

function normalizeName(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Existing customer the draft refers to: the receivable's picked party first, then an exact name match.
 * Anything else becomes a new customer, which the server matches or creates when the plan is saved.
 */
export function matchRecurringCustomer(
  customers: Pick<RecurringCustomerOption, "id" | "name">[],
  draft: RecurringPlanDraft,
): string | null {
  if (draft.partyId && customers.some((c) => c.id === draft.partyId)) return draft.partyId;
  const name = normalizeName(draft.partyName);
  if (!name) return null;
  return customers.find((c) => normalizeName(c.name) === name)?.id ?? null;
}

/** Stores the draft for the next page. Returns false when the browser refuses storage. */
export function saveRecurringPlanDraft(draft: RecurringPlanDraft): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.sessionStorage.setItem(RECURRING_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** Reads and clears the stored draft. Returns null when there is none or it is unreadable. */
export function takeRecurringPlanDraft(): RecurringPlanDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(RECURRING_PLAN_DRAFT_STORAGE_KEY);
    window.sessionStorage.removeItem(RECURRING_PLAN_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RecurringPlanDraft> | null;
    if (!parsed || typeof parsed !== "object" || typeof parsed.key !== "string") return null;
    return {
      key: parsed.key,
      partyId: typeof parsed.partyId === "string" && parsed.partyId ? parsed.partyId : null,
      partyName: typeof parsed.partyName === "string" ? parsed.partyName : "",
      contactEmail: typeof parsed.contactEmail === "string" ? parsed.contactEmail : "",
      contactPhone: typeof parsed.contactPhone === "string" ? parsed.contactPhone : "",
      taxId: typeof parsed.taxId === "string" ? parsed.taxId : "",
      serviceNames: Array.isArray(parsed.serviceNames)
        ? parsed.serviceNames.filter((s): s is string => typeof s === "string")
        : [],
      monthlyAmount: typeof parsed.monthlyAmount === "number" && Number.isFinite(parsed.monthlyAmount) ? parsed.monthlyAmount : 0,
      invoiceDate: typeof parsed.invoiceDate === "string" && ISO_DATE_RE.test(parsed.invoiceDate) ? parsed.invoiceDate : "",
    };
  } catch {
    return null;
  }
}
