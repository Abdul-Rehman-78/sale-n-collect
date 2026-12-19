/**
 * Sync keyword filter. Applies to IMAP and Gmail sync and to Resend inbound alike.
 * Pure.
 */

/** Trim, drop empties. Keeps order. */
export function normalizeKeywords(keywords: readonly string[] | null | undefined): string[] {
  return (keywords ?? []).map((k) => k.trim()).filter(Boolean);
}

/**
 * Case-insensitive substring match against subject and body.
 * An empty keyword list means import everything.
 */
export function matchesKeywords(
  keywords: readonly string[] | null | undefined,
  subject: string,
  bodyText: string,
): boolean {
  const list = normalizeKeywords(keywords);
  if (list.length === 0) return true;
  const haystack = `${subject ?? ""}\n${bodyText ?? ""}`.toLowerCase();
  return list.some((keyword) => haystack.includes(keyword.toLowerCase()));
}
