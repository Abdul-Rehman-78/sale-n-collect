import { MAX_SAVED_SERVICES, MAX_SERVICE_LENGTH } from "./receivable-settings";

/**
 * Services to suggest in "Service provided", most used first. Every receivable description counts as one use
 * (case and spacing ignored); the saved list is included even when unused. Ties keep the saved order, then
 * newest first. Long free text is skipped and the first spelling seen is kept.
 */
export function mergeUsedServices(saved: string[], usedDescriptions: string[], limit = MAX_SAVED_SERVICES): string[] {
  const entries = new Map<string, { text: string; uses: number; order: number }>();
  const clean = (raw: unknown) => (typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "");
  let order = 0;
  for (const raw of saved) {
    const text = clean(raw);
    if (!text || text.length > MAX_SERVICE_LENGTH) continue;
    const key = text.toLowerCase();
    if (!entries.has(key)) entries.set(key, { text, uses: 0, order: order++ });
  }
  for (const raw of usedDescriptions) {
    const text = clean(raw);
    if (!text || text.length > MAX_SERVICE_LENGTH) continue;
    const key = text.toLowerCase();
    const entry = entries.get(key);
    if (entry) entry.uses += 1;
    else entries.set(key, { text, uses: 1, order: order++ });
  }
  return [...entries.values()]
    .sort((a, b) => b.uses - a.uses || a.order - b.order)
    .slice(0, limit)
    .map((entry) => entry.text);
}
