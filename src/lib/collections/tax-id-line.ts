import { escapeHtml } from "@/lib/document-email/escape";
import { parseOptionalTaxId } from "@/lib/collections/receivable-form";

export type CollectionTaxIdLine = {
  label: "NTN" | "CNIC";
  value: string;
};

/**
 * Blank, whitespace, and values that are not a 7-digit NTN or 13-digit CNIC
 * produce no line. A stored value is labeled from its digit length.
 */
export function collectionTaxIdLine(raw: string | null | undefined): CollectionTaxIdLine | null {
  const parsed = parseOptionalTaxId(raw);
  if (!parsed.ok || !parsed.value) return null;
  const digits = parsed.value.replace(/\D/g, "");
  if (digits.length === 13) return { label: "CNIC", value: parsed.value };
  return { label: "NTN", value: parsed.value };
}

/** First saved NTN or CNIC. Blank entries are skipped. */
export function pickCollectionTaxId(values: Array<string | null | undefined>): string {
  for (const value of values) {
    const line = collectionTaxIdLine(value);
    if (line) return line.value;
  }
  return "";
}

/** Invoice HTML for the tax id. Empty when there is nothing to show. */
export function collectionTaxIdMarkup(raw: string | null | undefined): string {
  const line = collectionTaxIdLine(raw);
  if (!line) return "";
  return `<div class="tax-id">${escapeHtml(line.label)} ${escapeHtml(line.value)}</div>`;
}
