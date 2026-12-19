import { cacheMeterHooks } from "@/lib/cpu-meter";
import { createTtlCache } from "@/lib/ttl-cache";

// A WhatsApp billing send renders one invoice per message, and each render used to re-read the same per-tenant
// lookups (custom template row, flyer grant, central heading override) from the database. They change only
// when a template or flyer is edited, so they are reused for a short time. Writers call clearCollectionPrintCaches
// so this instance sees an edit at once; other instances catch up within the TTL.
const PRINT_LOOKUP_TTL_MS = 20_000;
const bypass = () => process.env.VITEST === "true";

const templateRowCache = createTtlCache<unknown>(PRINT_LOOKUP_TTL_MS, 300, Date.now, cacheMeterHooks("collection-print-template"));
const flyerGrantCache = createTtlCache<unknown>(PRINT_LOOKUP_TTL_MS, 100, Date.now, cacheMeterHooks("collection-flyer-grant"));
const headingCache = createTtlCache<string>(PRINT_LOOKUP_TTL_MS, 300, Date.now, cacheMeterHooks("collection-template-heading"));

/** Custom collection template row (or null) for a tenant and template id. */
export function cachedTemplateRow<T>(tenantId: string, templateId: string, load: () => Promise<T>): Promise<T> {
  if (bypass()) return load();
  return templateRowCache.get(`${tenantId}|${templateId}`, load) as Promise<T>;
}

/** The company's assigned flyer id (or null). */
export function cachedFlyerGrant<T>(tenantId: string, load: () => Promise<T>): Promise<T> {
  if (bypass()) return load();
  return flyerGrantCache.get(tenantId, load) as Promise<T>;
}

/** Heading text from the central template engine ("" when none). */
export function cachedTemplateHeading(tenantId: string, centralId: string, load: () => Promise<string>): Promise<string> {
  if (bypass()) return load();
  return headingCache.get(`${tenantId}|${centralId}`, load);
}

export function clearCollectionPrintCaches(tenantId?: string): void {
  const scope = tenantId?.trim() || undefined;
  templateRowCache.invalidate(scope ? `${scope}|` : undefined);
  flyerGrantCache.invalidate(scope);
  headingCache.invalidate(scope ? `${scope}|` : undefined);
}
