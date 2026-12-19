import { escapeHtml } from "@/lib/document-email/escape";
import { renderTemplateString } from "@/lib/document-email/placeholders";
import type { TemplateContext } from "@/lib/document-email/types";

const TOKEN_RE = /\{\{(\w+)\}\}/g;

/** Scalar placeholders escaped; unknown tokens removed; items_table only from server context. */
export function mergeFollowupSubject(subject: string, ctx: TemplateContext): string {
  return mergeFollowupMiddleHtml(subject, ctx, { allowItemsTable: false });
}

export function mergeFollowupMiddleHtml(
  template: string,
  ctx: TemplateContext,
  options?: { allowItemsTable?: boolean },
): string {
  const allowItemsTable = options?.allowItemsTable ?? true;
  let working = template;

  if (allowItemsTable) {
    const tableHtml = ctx.items_table?.trim() ?? "";
    working = working.replace(/\{\{\s*items_table\s*\}\}/g, tableHtml);
  } else {
    working = working.replace(/\{\{\s*items_table\s*\}\}/g, "");
  }

  working = working.replace(TOKEN_RE, (match, key: string) => {
    if (key === "items_table" || key === "items_table_text") {
      return "";
    }
    const value = ctx[key]?.trim() ?? "";
    if (!value) return "";
    return escapeHtml(value);
  });

  return working.trim();
}

export function mergeFollowupPlainBody(template: string, ctx: TemplateContext): string {
  const plain = template.replace(/\{\{\s*items_table\s*\}\}/g, "{{items_table_text}}");
  return renderTemplateString(plain, ctx).trim();
}
