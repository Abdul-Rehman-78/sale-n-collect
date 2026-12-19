/**
 * Unified placeholder parser and renderer across all template channels
 * (Email, WhatsApp, Invoice/Print).
 *
 * Supports both `{{variable}}` double-brace syntax and `{variable}` single-brace
 * syntax so existing templates in Sales/Purchases (`{{party_name}}`),
 * Collections Dispatch (`{{partyName}}`), and Collections Email Billing (`{client_name}`)
 * render through one consistent engine.
 */

export type PlaceholderValues = Record<string, string | number | null | undefined>;

export interface RenderTemplateOptions {
  /**
   * When true (default), single-brace `{key}` tokens are also replaced when `key`
   * exists in `values`. Double-brace `{{key}}` tokens are always replaced.
   */
  allowSingleBrace?: boolean;
  /**
   * How to handle unknown placeholders that are not present in `values`.
   * - `"empty"` (default for double-brace): replaces unknown `{{key}}` with `""`.
   * - `"preserve"`: leaves unknown placeholders untouched in the output.
   */
  unknownBehavior?: "empty" | "preserve";
}

/**
 * Extracts all unique placeholder variable names from a template string.
 * Recognizes `{{variable}}` and optionally `{variable}`.
 */
export function extractTemplateVariables(
  template: string,
  opts: { allowSingleBrace?: boolean } = {},
): string[] {
  if (!template) return [];
  const seen = new Set<string>();
  const doubleRe = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = doubleRe.exec(template)) !== null) {
    if (match[1]) seen.add(match[1]);
  }
  if (opts.allowSingleBrace !== false) {
    const singleRe = /(?<!\{)\{\s*([a-zA-Z0-9_]+)\s*\}(?!\})/g;
    while ((match = singleRe.exec(template)) !== null) {
      if (match[1]) seen.add(match[1]);
    }
  }
  return Array.from(seen);
}

/**
 * Renders a template string with the provided `values`, supporting both
 * `{{key}}` and `{key}` tokens.
 */
export function renderTemplateString(
  template: string,
  values: PlaceholderValues,
  opts: RenderTemplateOptions = {},
): string {
  if (!template) return "";
  const allowSingle = opts.allowSingleBrace !== false;
  const unknownBehavior = opts.unknownBehavior ?? "empty";

  // 1. Replace double-brace `{{key}}` first so single-brace pass never strips outer braces.
  let result = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) => {
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      const val = values[key];
      return val === null || val === undefined ? "" : String(val);
    }
    return unknownBehavior === "preserve" ? full : "";
  });

  // 2. Replace single-brace `{key}` when `key` is a known key in `values`
  // (avoids clobbering CSS blocks if HTML is passed).
  if (allowSingle) {
    result = result.replace(/(?<!\{)\{\s*([a-zA-Z0-9_]+)\s*\}(?!\})/g, (full, key: string) => {
      if (Object.prototype.hasOwnProperty.call(values, key)) {
        const val = values[key];
        return val === null || val === undefined ? "" : String(val);
      }
      return full;
    });
  }

  return result;
}

/**
 * Normalizes a plain-text template body into safe HTML paragraphs / line breaks.
 */
export function plainTextToHtmlBody(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\n/g, "<br />\n");
}
