export type DeliveryStatusFilter = "all" | "sent" | "failed" | "skipped";
export type DeliveryChannelFilter = "all" | "email" | "whatsapp";

export type DeliveryFilters = {
  status?: DeliveryStatusFilter;
  channel?: DeliveryChannelFilter;
  /** Inclusive Karachi calendar days, YYYY-MM-DD. */
  from?: string;
  to?: string;
  /** Billing month the invoice belongs to, YYYY-MM. */
  billingMonth?: string;
  /** Customer name or invoice number. */
  search?: string;
};

type CreatedAtRange = { gte?: string; lte?: string };

export type DeliveryQuery = {
  where: Record<string, string | CreatedAtRange>;
  search?: { columns: string[]; term: string };
};

export const DELIVERY_PAGE_SIZE = 50;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Start of a Karachi calendar day as an ISO instant. Karachi has no daylight saving (UTC+5). */
function karachiDayStart(day: string): string | null {
  const d = new Date(`${day}T00:00:00+05:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function karachiDayEnd(day: string): string | null {
  const d = new Date(`${day}T23:59:59.999+05:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Turns the filter bar into a database query. Bad or empty values are ignored rather than failing the page. */
export function buildDeliveryQuery(filters: DeliveryFilters): DeliveryQuery {
  const where: DeliveryQuery["where"] = {};
  if (filters.status === "sent" || filters.status === "failed" || filters.status === "skipped") {
    where.status = filters.status;
  }
  if (filters.channel === "email" || filters.channel === "whatsapp") where.channel = filters.channel;
  if (filters.billingMonth && MONTH_RE.test(filters.billingMonth)) where.billingMonth = filters.billingMonth;

  const range: CreatedAtRange = {};
  if (filters.from && DAY_RE.test(filters.from)) {
    const start = karachiDayStart(filters.from);
    if (start) range.gte = start;
  }
  if (filters.to && DAY_RE.test(filters.to)) {
    const end = karachiDayEnd(filters.to);
    if (end) range.lte = end;
  }
  if (range.gte || range.lte) where.createdAt = range;

  const term = filters.search?.trim() ?? "";
  return {
    where,
    ...(term ? { search: { columns: ["partyName", "documentNo"], term: term.slice(0, 80) } } : {}),
  };
}
