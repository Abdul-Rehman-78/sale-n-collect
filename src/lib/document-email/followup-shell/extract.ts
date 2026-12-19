/** Extract editable middle body from a full Salesflow-style platform document. */

export function looksLikeDocumentFollowupFullDocument(html: string): boolean {
  const t = html.trim();
  if (!t) return false;
  return (
    /<!DOCTYPE\s+html/i.test(t) ||
    /class=["'][^"']*sf-plat-card[^"']*["']/i.test(t) ||
    (/cid:/i.test(t) && /sf-plat-/i.test(t))
  );
}

export function extractDocumentFollowupMiddleBody(html: string): string {
  const trimmed = html.trim();
  if (!looksLikeDocumentFollowupFullDocument(trimmed)) return trimmed;

  const marked =
    /<td\b[^>]*class=["'][^"']*sf-plat-body[^"']*["'][^>]*>([\s\S]*?)<\/td>/i.exec(
      trimmed,
    );
  if (marked?.[1] != null) return marked[1].trim();

  const bodyCell =
    /<td\b[^>]*class=["'][^"']*sf-plat-card-pad[^"']*["'][^>]*style=["'][^"']*padding:\s*24px\s+24px\s+8px\s+24px[^"']*["'][^>]*>([\s\S]*?)<\/td>/i.exec(
      trimmed,
    );
  if (bodyCell?.[1] != null) return bodyCell[1].trim();

  const firstPad =
    /<td\b[^>]*class=["'][^"']*sf-plat-card-pad[^"']*["'][^>]*>([\s\S]*?)<\/td>/i.exec(
      trimmed,
    );
  if (firstPad?.[1] != null) return firstPad[1].trim();

  return trimmed;
}
