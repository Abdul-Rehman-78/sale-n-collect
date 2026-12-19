/**
 * Which sales documents create Collections receivables. Stored per company in AppSetting.
 * Only invoice types are offered: a receivable is money owed, so quotations, orders, challans and
 * returns never feed Collections.
 */
export const SALES_FEED_KEY = "collections_sales_feed_v1";

export const FEEDABLE_SALES_TYPES = [
  { type: "sale_invoice", label: "Sale invoices" },
  { type: "sale_invoice_nontax", label: "Non-tax sale invoices" },
] as const;

export type FeedableSalesType = (typeof FEEDABLE_SALES_TYPES)[number]["type"];

export type SalesFeedSettings = { feedDocumentTypes: FeedableSalesType[] };

const FEEDABLE = new Set<string>(FEEDABLE_SALES_TYPES.map((entry) => entry.type));

/** Default: sale invoices feed Collections. A company turns the others on in Settings. */
export const DEFAULT_SALES_FEED: SalesFeedSettings = { feedDocumentTypes: ["sale_invoice"] };

export function isFeedableSalesType(type: string): type is FeedableSalesType {
  return FEEDABLE.has(type);
}

/** Keeps known feedable types only, in the order they are offered, with no duplicates. */
export function sanitizeSalesFeed(input: unknown): SalesFeedSettings {
  const raw = input && typeof input === "object" ? (input as { feedDocumentTypes?: unknown }).feedDocumentTypes : null;
  if (!Array.isArray(raw)) return DEFAULT_SALES_FEED;
  const wanted = new Set(raw.filter((value): value is string => typeof value === "string"));
  return { feedDocumentTypes: FEEDABLE_SALES_TYPES.map((entry) => entry.type).filter((type) => wanted.has(type)) };
}

export function parseSalesFeed(stored: string | null | undefined): SalesFeedSettings {
  if (!stored) return DEFAULT_SALES_FEED;
  try {
    return sanitizeSalesFeed(JSON.parse(stored));
  } catch {
    return DEFAULT_SALES_FEED;
  }
}

export function salesFeedIncludes(settings: SalesFeedSettings, type: string): boolean {
  return isFeedableSalesType(type) && settings.feedDocumentTypes.includes(type);
}
