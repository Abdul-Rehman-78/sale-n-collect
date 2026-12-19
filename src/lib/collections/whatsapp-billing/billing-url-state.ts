import { billingLogFilters, type BillingFilters, type BillingLogFilters } from "@/lib/collections/whatsapp-billing/filters";
import { filtersFromParams, filtersToParams } from "@/components/collections/whatsapp-billing/billing-filters";
import { karachiDayKey } from "@/lib/collections/whatsapp-billing/schedule";

export const BILLING_TABS = [
  { id: "pending" as const, label: "To remind", short: "Remind" },
  { id: "templates" as const, label: "Message templates", short: "Templates" },
  { id: "logs" as const, label: "Delivery history", short: "History" },
];

export type BillingTab = (typeof BILLING_TABS)[number]["id"];

/** Old bookmarks used `tab=automations`/`tab=monthly`; pages redirect those to Recurring Invoicing, and this keeps the queue as fallback. */
const LEGACY_BILLING_TABS: Record<string, BillingTab> = {
  automations: "pending",
  monthly: "pending",
};

export type BillingLocation = { tab: BillingTab; filters: BillingFilters; log: BillingLogFilters };

export function readBillingLocation(params: URLSearchParams): BillingLocation {
  const requested = params.get("tab");
  const resolved = requested ? LEGACY_BILLING_TABS[requested] ?? requested : null;
  const tab = BILLING_TABS.some((item) => item.id === resolved) ? (resolved as BillingTab) : "pending";
  return { tab, filters: filtersFromParams(params), log: billingLogFilters(params) };
}

export function billingLocationParams(location: BillingLocation): URLSearchParams {
  const params = new URLSearchParams();
  if (location.tab !== "pending") params.set("tab", location.tab);
  for (const [key, value] of Object.entries(filtersToParams(location.filters))) if (value) params.set(key, value);
  const log = location.log;
  // Today is the default, so it is not written. Only changes from the default appear in the URL.
  const today = karachiDayKey(new Date());
  if (log.all) params.set("logAll", "1");
  else if (log.from && log.from === log.to) {
    if (log.from !== today) params.set("logDay", log.from);
  } else {
    if (log.from) params.set("logFrom", log.from);
    if (log.to) params.set("logTo", log.to);
  }
  if (log.status) params.set("logStatus", log.status);
  if (log.q) params.set("logQ", log.q);
  if (log.templateId) params.set("logTemplate", log.templateId);
  if (log.source) params.set("logSource", log.source);
  if (log.page > 1) params.set("logPage", String(log.page));
  if (log.pageSize !== 25) params.set("logPageSize", String(log.pageSize));
  return params;
}
