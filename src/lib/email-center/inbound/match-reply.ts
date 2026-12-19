/**
 * Match an inbound reply to the outbound message or business object it answers.
 *
 * Order: thread (In-Reply-To, then References nearest-first, against rfcMessageId),
 * then a token in the subject such as "[SI-0024]" that the document email embeds.
 * Pure apart from the injected lookup.
 */

import type { EmailMessageRow } from "@/lib/email-center/contracts";

export type ReplyHeaders = {
  inReplyTo?: string | null;
  /** Raw References header (space separated <id> values). */
  references?: string | null;
  subject?: string | null;
};

export type ReplyMatch =
  | { kind: "thread"; messageRow: EmailMessageRow }
  | { kind: "token"; token: string };

/** Looks up an outbound ledger row by its RFC Message-ID (without angle brackets). */
export type LookupByRfcId = (rfcMessageId: string) => Promise<EmailMessageRow | null>;

/** Subject token, e.g. "[SI-0024]". Group 1 is the token without brackets. */
const SUBJECT_TOKEN_PATTERN = /\[([A-Z]{1,6}-\d{3,})\]/;

/** Strip angle brackets and whitespace from one Message-ID. */
export function normalizeRfcMessageId(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.trim().replace(/^<+/, "").replace(/>+$/, "").trim();
}

/**
 * Message-IDs in a header, in order. Accepts "<a@b> <c@d>" and bare "a@b c@d".
 */
export function parseMessageIdList(header: string | null | undefined): string[] {
  if (!header) return [];
  const angled = [...header.matchAll(/<([^<>\s]+)>/g)].map((m) => m[1]);
  const source = angled.length > 0 ? angled : header.split(/\s+/);
  return source.map((id) => normalizeRfcMessageId(id)).filter((id) => id.length > 0);
}

/** Token embedded in a subject, or null. */
export function extractReplyToken(subject: string | null | undefined): string | null {
  if (!subject) return null;
  const match = subject.match(SUBJECT_TOKEN_PATTERN);
  return match ? match[1] : null;
}

/**
 * Thread match first (In-Reply-To, then References from the nearest ancestor back),
 * then the subject token. Returns null when neither applies.
 */
export async function matchOutboundReply(
  headers: ReplyHeaders,
  lookupByRfcId: LookupByRfcId,
): Promise<ReplyMatch | null> {
  const candidates: string[] = [];
  const inReplyTo = parseMessageIdList(headers.inReplyTo);
  candidates.push(...inReplyTo);
  // References is oldest first; the closest parent is the last entry.
  candidates.push(...parseMessageIdList(headers.references).reverse());

  const seen = new Set<string>();
  for (const id of candidates) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const row = await lookupByRfcId(id);
    if (row) {
      return { kind: "thread", messageRow: row };
    }
  }

  const token = extractReplyToken(headers.subject);
  if (token) {
    return { kind: "token", token };
  }
  return null;
}
