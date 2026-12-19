import { cacheMeterHooks } from "@/lib/cpu-meter";
import { createTtlCache } from "@/lib/ttl-cache";

// Per-tenant history scan behind the receivable service autocomplete. Saving a receivable clears this instance's entry.
export const usedServiceNamesCache = createTtlCache<string[]>(60_000, 100, Date.now, cacheMeterHooks("receivable-used-services"));
