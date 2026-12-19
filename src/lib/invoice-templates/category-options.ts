/**
 * Customer categories shared by every company's electricity bills (meter type and tariff category).
 * Stored once as a platform-wide list, so a category added by one company is available to all.
 * Pure helpers only: the server action in src/actions/invoice-template-options.ts does the I/O.
 */

export const INVOICE_CATEGORY_OPTIONS_KEY = "invoice_category_options";

export const DEFAULT_INVOICE_CATEGORY_OPTIONS = [
  "Residential",
  "Commercial",
  "Industrial",
  "Agricultural",
  "Government",
  "Bulk",
] as const;

export const CATEGORY_LABEL_MAX = 60;
export const CATEGORY_OPTIONS_MAX = 100;

/** Trims and collapses spaces. Returns "" when the label is empty or too long. */
export function normalizeCategoryLabel(input: unknown): string {
  if (typeof input !== "string") return "";
  const label = input.replace(/\s+/g, " ").trim();
  return label.length >= 1 && label.length <= CATEGORY_LABEL_MAX ? label : "";
}

/** Reads the stored JSON list. Falls back to the defaults when nothing usable is stored. */
export function parseCategoryOptions(raw: string | null | undefined): string[] {
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const cleaned = dedupeCategories(parsed.map(normalizeCategoryLabel).filter(Boolean));
        if (cleaned.length) return cleaned;
      }
    } catch {
      // Malformed value: use the defaults.
    }
  }
  return [...DEFAULT_INVOICE_CATEGORY_OPTIONS];
}

/** Appends a label unless it is already listed (case-insensitive) or the list is full. */
export function withCategoryAdded(list: readonly string[], label: string): string[] {
  const lower = label.toLowerCase();
  if (list.some((item) => item.toLowerCase() === lower)) return [...list];
  if (list.length >= CATEGORY_OPTIONS_MAX) return [...list];
  return [...list, label];
}

function dedupeCategories(labels: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const label of labels) {
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length >= CATEGORY_OPTIONS_MAX) break;
  }
  return out;
}
