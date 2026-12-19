export type BillingPartyType = "" | "company" | "employee" | "individual";

export type BillingSortKey =
  | "invoiceNo"
  | "partyName"
  | "invoiceDate"
  | "dueDate"
  | "amount"
  | "balance"
  | "age"
  | "lastSent";

import { karachiDayKey } from "@/lib/collections/whatsapp-billing/schedule";

export type BillingFilters = {
  period: "all" | "weekly" | "monthly" | "quarterly" | "custom";
  dateField: "due" | "invoice";
  from: string;
  to: string;
  partyType: BillingPartyType;
  partyName: string;
  employeeName: string;
  status: string;
  overdueOnly: boolean;
  q: string;
  sort: BillingSortKey;
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
};

export type BillingSelectBy =
  | { kind: "all" }
  | { kind: "partyType"; partyType: Exclude<BillingPartyType, ""> }
  | { kind: "party"; partyName: string }
  | { kind: "age"; bucket: AgeBucket }
  | { kind: "amount"; bucket: AmountBucket };

export type AgeBucket = "current" | "1-7" | "8-30" | "31-60" | "61+";
export type AmountBucket = "under-10k" | "10k-50k" | "50k-100k" | "over-100k";

export const BILLING_PAGE_SIZES = [15, 25, 50, 100] as const;

export function defaultBillingFilters(): BillingFilters {
  return {
    period: "all",
    dateField: "due",
    from: "",
    to: "",
    partyType: "",
    partyName: "",
    employeeName: "",
    status: "",
    overdueOnly: false,
    q: "",
    sort: "dueDate",
    dir: "asc",
    page: 1,
    pageSize: 25,
  };
}

export function ageBucket(days: number): AgeBucket {
  if (days <= 0) return "current";
  if (days <= 7) return "1-7";
  if (days <= 30) return "8-30";
  if (days <= 60) return "31-60";
  return "61+";
}

export function amountBucket(balance: number): AmountBucket {
  if (balance < 10_000) return "under-10k";
  if (balance < 50_000) return "10k-50k";
  if (balance <= 100_000) return "50k-100k";
  return "over-100k";
}

/** Custom ranges must be an inclusive start then end. Empty bounds are a different validation. */
export function assertBillingCustomRange(filters: Pick<BillingFilters, "period" | "from" | "to">): void {
  if (filters.period === "custom" && filters.from && filters.to && filters.from > filters.to) {
    throw new Error("Choose a valid start and end date.");
  }
}

export function isoInRange(iso: string | null, from: string, to: string): boolean {
  if (!iso) return false;
  const day = iso.slice(0, 10);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function clampPageSize(value: number): number {
  return (BILLING_PAGE_SIZES as readonly number[]).includes(value) ? value : 25;
}

export type BillingLogFilters = {
  /** True when the view is "All time": no date bound and the list is paginated. */
  all: boolean;
  /** Inclusive Karachi calendar days (YYYY-MM-DD). Both empty when `all` is true. */
  from: string;
  to: string;
  status: string;
  q: string;
  /** A template id, or one of the LOG_TEMPLATE_* keys. Empty means every template. */
  templateId: string;
  /** manual | automation | test. Empty means every source. */
  source: string;
  page: number;
  pageSize: number;
};

/** Breakdown keys that are not template ids. */
export const LOG_TEMPLATE_THANKS = "__thanks";
export const LOG_TEMPLATE_UNKNOWN = "__unknown";
/** AI handoff alerts sent to the team when a customer chat needs a human. */
export const LOG_TEMPLATE_HANDOFF = "__handoff";
export const LOG_STATUS_KEYS = ["", "queued", "sent", "delivered", "read", "failed", "unreachable"] as const;
export const LOG_SOURCE_KEYS = ["", "automation", "manual", "test", "document"] as const;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

function dayParam(value: string | null): string {
  return value && DAY_KEY.test(value) ? value : "";
}

function oneOf<T extends string>(value: string | null, allowed: readonly T[]): T | "" {
  const candidate = value ?? "";
  return (allowed as readonly string[]).includes(candidate) ? (candidate as T) : "";
}

/**
 * Delivery-history filters from the URL. With no date params the view is today (Karachi).
 * `logDay=YYYY-MM-DD` is one day, `logFrom`/`logTo` a range, `logAll=1` all time.
 */
export function billingLogFilters(params: URLSearchParams, now: Date = new Date()): BillingLogFilters {
  const today = karachiDayKey(now);
  const all = params.get("logAll") === "1";
  const day = dayParam(params.get("logDay"));
  const fromParam = dayParam(params.get("logFrom"));
  const toParam = dayParam(params.get("logTo"));
  let from = today;
  let to = today;
  if (all) {
    from = "";
    to = "";
  } else if (day) {
    from = day;
    to = day;
  } else if (fromParam || toParam) {
    from = fromParam;
    to = toParam;
  }
  return {
    all,
    from,
    to,
    status: oneOf(params.get("logStatus"), LOG_STATUS_KEYS),
    q: (params.get("logQ") || "").slice(0, 120),
    templateId: (params.get("logTemplate") || "").slice(0, 80),
    source: oneOf(params.get("logSource"), LOG_SOURCE_KEYS),
    page: Math.max(1, Math.floor(Number(params.get("logPage")) || 1)),
    pageSize: clampPageSize(Number(params.get("logPageSize") || 25)),
  };
}

const PERIODS = new Set(["all", "weekly", "monthly", "quarterly", "custom"]);
const DATE_FIELDS = new Set(["due", "invoice"]);
const PARTY_TYPES = new Set(["", "company", "employee", "individual"]);
const SORTS = new Set([
  "invoiceNo",
  "partyName",
  "invoiceDate",
  "dueDate",
  "amount",
  "balance",
  "age",
  "lastSent",
]);

export function sanitizeBillingFilters(input: Partial<BillingFilters> | null | undefined): BillingFilters {
  const base = defaultBillingFilters();
  if (!input) return base;
  const page = Number(input.page);
  return {
    period: PERIODS.has(input.period ?? "") ? (input.period as BillingFilters["period"]) : base.period,
    dateField: DATE_FIELDS.has(input.dateField ?? "")
      ? (input.dateField as BillingFilters["dateField"])
      : base.dateField,
    from: typeof input.from === "string" ? input.from.slice(0, 10) : "",
    to: typeof input.to === "string" ? input.to.slice(0, 10) : "",
    partyType: PARTY_TYPES.has(input.partyType ?? "")
      ? (input.partyType as BillingFilters["partyType"])
      : "",
    partyName: typeof input.partyName === "string" ? input.partyName.slice(0, 160) : "",
    employeeName: typeof input.employeeName === "string" ? input.employeeName.slice(0, 160) : "",
    status: typeof input.status === "string" ? input.status.slice(0, 40) : "",
    overdueOnly: input.overdueOnly === true,
    q: typeof input.q === "string" ? input.q.slice(0, 120) : "",
    sort: SORTS.has(input.sort ?? "") ? (input.sort as BillingFilters["sort"]) : base.sort,
    dir: input.dir === "desc" ? "desc" : "asc",
    page: Number.isFinite(page) && page > 0 ? Math.floor(page) : 1,
    pageSize: clampPageSize(Number(input.pageSize)),
  };
}
