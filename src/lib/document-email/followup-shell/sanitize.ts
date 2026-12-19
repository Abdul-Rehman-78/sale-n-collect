const ALLOWED_TAGS = new Set(["p", "br", "strong", "em", "a"]);

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Allowlist-sanitize follow-up middle HTML (p, br, strong, em, a[http/https/mailto] only).
 * Strips tables, images, and shell markup that might appear outside extract.
 */
export function sanitizeFollowupMiddleHtml(html: string): string {
  let s = String(html ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<table[\s\S]*?<\/table>/gi, "")
    .replace(
      /<\/?(?:iframe|object|embed|form|input|button|meta|link|base|svg|math|ul|ol|li|span|div|table|tr|td|th|img)\b[^>]*>/gi,
      "",
    );

  s = s.replace(
    /\s(?:on\w+|style|srcdoc|formaction|xlink:href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
    "",
  );

  s = s.replace(
    /<\/?([a-z0-9:-]+)(\s[^>]*)?>/gi,
    (match, rawTag: string, rawAttrs?: string) => {
      const tag = rawTag.toLowerCase();
      const isClose = match.startsWith("</");
      if (!ALLOWED_TAGS.has(tag)) {
        return "";
      }
      if (isClose) {
        return tag === "br" ? "" : `</${tag}>`;
      }
      if (tag === "br") {
        return "<br>";
      }
      if (tag === "a") {
        const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(
          rawAttrs ?? "",
        );
        const href = (
          hrefMatch?.[1] ??
          hrefMatch?.[2] ??
          hrefMatch?.[3] ??
          ""
        ).trim();
        if (!/^(https?:|mailto:)/i.test(href)) {
          return "";
        }
        if (/^\s*(javascript|data|vbscript):/i.test(href)) {
          return "";
        }
        return `<a href="${escapeAttr(href)}">`;
      }
      return `<${tag}>`;
    },
  );

  return s.trim();
}
