import { mergeAddressLists } from "@/lib/email-center/company-mail-defaults";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  const v = email.trim();
  return v.length > 3 && v.length <= 254 && EMAIL_RE.test(v);
}

/** True when the browser likely copied the To address into Subject during autofill. */
export function subjectLooksLikeRecipientAutofill(
  subject: string,
  to: string,
  intendedSubject: string,
): boolean {
  const s = subject.trim();
  const t = to.trim();
  const intended = intendedSubject.trim();
  if (!s || !t) return false;
  if (s.toLowerCase() === t.toLowerCase()) return true;
  if (
    isValidEmail(s) &&
    intended &&
    s.toLowerCase() !== intended.toLowerCase() &&
    !isValidEmail(intended)
  ) {
    return true;
  }
  return false;
}

export function parseRecipientList(raw: string): string[] {
  return raw
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter((s) => isValidEmail(s));
}

export function resolvePrimaryRecipient(partyEmail: string | null | undefined, override: string): {
  to: string[];
  skipped: boolean;
  reason?: string;
} {
  const manual = parseRecipientList(override);
  if (manual.length > 0) {
    return { to: manual, skipped: false };
  }
  const party = partyEmail?.trim() ?? "";
  if (party && isValidEmail(party)) {
    return { to: [party], skipped: false };
  }
  return { to: [], skipped: true, reason: "Skipped – no email" };
}

/** Most CC addresses one email may carry. Matches the limit on the company's default CC list. */
export const MAX_CC_ADDRESSES = 20;

export type CcListResult = { ok: true; cc: string[] } | { ok: false; message: string };

/**
 * Cleans the CC list a send dialog submits: trims, rejects invalid addresses (never drops them
 * silently), removes duplicates, and removes anyone who is already a To recipient.
 */
export function normalizeCcList(raw: readonly string[], to: string | readonly string[]): CcListResult {
  const entries = raw.map((a) => a.trim()).filter(Boolean);
  const invalid = entries.filter((a) => !isValidEmail(a));
  if (invalid.length > 0) {
    return { ok: false, message: `Fix the CC address: ${invalid.slice(0, 3).join(", ")}` };
  }
  const toKeys = new Set((typeof to === "string" ? parseRecipientList(to) : to).map((a) => a.trim().toLowerCase()));
  const cc = mergeAddressLists(entries).filter((a) => !toKeys.has(a.toLowerCase()));
  if (cc.length > MAX_CC_ADDRESSES) {
    return { ok: false, message: `CC is limited to ${MAX_CC_ADDRESSES} addresses.` };
  }
  return { ok: true, cc };
}

/** Most To addresses one email may carry: a client's saved addresses plus a few one-off additions. */
export const MAX_TO_ADDRESSES = 20;

export type ToListResult = { ok: true; to: string[] } | { ok: false; message: string };

/**
 * Checks the To field a send dialog submits (comma or semicolon separated). Unlike
 * `parseRecipientList` it rejects an invalid address instead of dropping it, so a typo never
 * means a client silently misses the invoice.
 */
export function normalizeToList(raw: string): ToListResult {
  const entries = raw.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  if (entries.length === 0) return { ok: false, message: "Enter a valid recipient email." };
  const invalid = entries.filter((a) => !isValidEmail(a));
  if (invalid.length > 0) {
    return { ok: false, message: `Fix the recipient address: ${invalid.slice(0, 3).join(", ")}` };
  }
  const to = mergeAddressLists(entries);
  if (to.length > MAX_TO_ADDRESSES) {
    return { ok: false, message: `An email can go to at most ${MAX_TO_ADDRESSES} recipients.` };
  }
  return { ok: true, to };
}
