import { escapeHtml } from "@/lib/document-email/escape";
import type { TemplateContext } from "@/lib/document-email/types";

const PLACEHOLDER_RE = /\{\{(\w+)\}\}/g;

export function renderTemplateString(template: string, ctx: TemplateContext): string {
  return template.replace(PLACEHOLDER_RE, (_, key: string) => {
    const value = ctx[key]?.trim() ?? "";
    return value;
  });
}

/** Plain-text body: never inject HTML item tables into the editor. */
export function renderTemplateBodyText(template: string, ctx: TemplateContext): string {
  const plain = template.replace(/\{\{items_table\}\}/g, "{{items_table_text}}");
  return renderTemplateString(plain, ctx);
}

export function plainTextToEmailHtml(text: string): string {
  return text
    .split("\n")
    .map((line) => (line.trim() ? escapeHtml(line) : ""))
    .join("<br />\n");
}

export function renderTemplateHtml(template: string, ctx: TemplateContext): string {
  return template.replace(PLACEHOLDER_RE, (_, key: string) => {
    const value = ctx[key]?.trim() ?? "";
    if (!value) return "";
    return escapeHtml(value);
  });
}

/** Remove lines that become empty after placeholder substitution (e.g. PO/DC missing). */
export function omitEmptyLines(text: string): string {
  return text
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (/against Purchase Order\s*,?\s*and Delivery Challan\s*,?/i.test(trimmed)) return false;
      if (/PO\s*{{|DC\s*{{|against Purchase Order\s*$/i.test(trimmed)) return false;
      return !/^\s*(Purchase Order|Delivery Challan|PO No|DC No)\s*[:\-]?\s*$/i.test(trimmed);
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function buildItemsTableHtml(rows: { name: string; qty: string; uom: string; rate: string; amount: string }[]): string {
  if (rows.length === 0) return "";
  const head = `<tr><th align="left" style="padding:6px 8px;border:1px solid #ddd;">Item</th><th align="right" style="padding:6px 8px;border:1px solid #ddd;">Qty</th><th style="padding:6px 8px;border:1px solid #ddd;">UOM</th><th align="right" style="padding:6px 8px;border:1px solid #ddd;">Rate</th><th align="right" style="padding:6px 8px;border:1px solid #ddd;">Amount</th></tr>`;
  const body = rows
    .map(
      (r) =>
        `<tr><td style="padding:6px 8px;border:1px solid #ddd;">${escapeHtml(r.name)}</td><td align="right" style="padding:6px 8px;border:1px solid #ddd;">${escapeHtml(r.qty)}</td><td style="padding:6px 8px;border:1px solid #ddd;">${escapeHtml(r.uom)}</td><td align="right" style="padding:6px 8px;border:1px solid #ddd;">${escapeHtml(r.rate)}</td><td align="right" style="padding:6px 8px;border:1px solid #ddd;">${escapeHtml(r.amount)}</td></tr>`
    )
    .join("");
  return `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:13px;">${head}${body}</table>`;
}

export function buildItemsTablePlain(rows: { name: string; qty: string; uom: string; rate: string; amount: string }[]): string {
  if (rows.length === 0) return "";
  return rows.map((r) => `${r.name} | ${r.qty} ${r.uom} @ ${r.rate} = ${r.amount}`).join("\n");
}
