import type { Conversation } from "./types";

export type InboxSearchMatchSource = "name" | "phone" | "preview" | "message";

export type NormalizedInboxSearchQuery = {
  trimmed: string;
  lower: string;
  tokens: string[];
  rawDigits: string;
  phoneDigits: string;
};

/**
 * Normalizes phone digits to international digit form (no leading `+`) so local
 * Pakistani (`03xx...`), Saudi (`05xx...`), and `00`-prefixed numbers match
 * WhatsApp `recipient` values like `923454378830` or `966512345678`.
 */
export function normalizeWhatsAppSearchDigits(raw: string): string {
  const digits = raw.replace(/\D+/g, "");
  if (!digits) return "";
  if (digits.startsWith("00") && digits.length >= 6) return digits.slice(2);
  if (digits.startsWith("03") && digits.length >= 4 && digits.length <= 11) return `92${digits.slice(1)}`;
  if (digits.startsWith("05") && digits.length >= 4 && digits.length <= 10) return `966${digits.slice(1)}`;
  return digits;
}

export function normalizeInboxSearchQuery(raw: string): NormalizedInboxSearchQuery {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  const tokens = lower ? lower.split(/\s+/).filter(Boolean).slice(0, 5) : [];
  const rawDigits = trimmed.replace(/\D+/g, "");
  const isPhoneLike = /^[0-9+\-\s().]+$/.test(trimmed) && rawDigits.length >= 3;
  const phoneDigits = isPhoneLike ? normalizeWhatsAppSearchDigits(trimmed) : "";
  return { trimmed, lower, tokens, rawDigits, phoneDigits };
}

/**
 * Returns the best display name for a conversation row, falling back to the
 * linked ERP Party name when WhatsApp `profileName` is blank or punctuation-only
 * (e.g. `.` or `-`), and finally to `+<recipient>`.
 */
export function conversationDisplayName(c: Pick<Conversation, "profileName" | "partyName" | "recipient">): string {
  const profile = (c.profileName ?? "").trim();
  if (profile && !/^[.\-_\s]+$/.test(profile)) return profile;
  const party = (c.partyName ?? "").trim();
  if (party) return party;
  return c.recipient ? `+${c.recipient}` : profile;
}

export function matchConversationLocally(
  c: Pick<Conversation, "profileName" | "partyName" | "recipient" | "preview" | "matchedSnippet">,
  rawQuery: string,
): { matched: boolean; rank: number; source: InboxSearchMatchSource | null } {
  const parsed = normalizeInboxSearchQuery(rawQuery);
  if (!parsed.trimmed) return { matched: true, rank: 0, source: null };

  const profile = (c.profileName ?? "").toLowerCase();
  const party = (c.partyName ?? "").toLowerCase();
  const recipient = (c.recipient ?? "").toLowerCase();
  const preview = (c.preview ?? "").toLowerCase();
  const snippet = (c.matchedSnippet ?? "").toLowerCase();

  const phoneMatches =
    (parsed.phoneDigits.length > 0 && recipient.includes(parsed.phoneDigits)) ||
    (parsed.rawDigits.length >= 3 && recipient.includes(parsed.rawDigits));

  const nameMatchesAll = parsed.tokens.every(
    (tok) => profile.includes(tok) || party.includes(tok),
  );
  const nameOrPhoneMatchesAll = parsed.tokens.every(
    (tok) => profile.includes(tok) || party.includes(tok) || recipient.includes(tok),
  );
  const headerOrPreviewMatchesAll = parsed.tokens.every(
    (tok) => profile.includes(tok) || party.includes(tok) || recipient.includes(tok) || preview.includes(tok),
  );
  const snippetMatchesAll =
    snippet.length > 0 &&
    parsed.tokens.every((tok) => snippet.includes(tok) || profile.includes(tok) || party.includes(tok));

  if (!phoneMatches && !headerOrPreviewMatchesAll && !snippetMatchesAll) {
    return { matched: false, rank: 99, source: null };
  }

  const exactOrPrefix =
    profile.startsWith(parsed.lower) ||
    party.startsWith(parsed.lower) ||
    (parsed.phoneDigits.length > 0 && (recipient === parsed.phoneDigits || recipient.startsWith(parsed.phoneDigits)));

  const source: InboxSearchMatchSource = phoneMatches
    ? "phone"
    : nameMatchesAll
      ? "name"
      : headerOrPreviewMatchesAll
        ? "preview"
        : "message";

  const rank = exactOrPrefix
    ? 1
    : phoneMatches || nameOrPhoneMatchesAll
      ? 2
      : headerOrPreviewMatchesAll
        ? 3
        : 4;

  return { matched: true, rank, source };
}

export function filterAndRankConversationsLocally(
  conversations: Conversation[],
  rawQuery: string,
  options: {
    unreadOnly?: boolean;
    needsHumanOnly?: boolean;
    assignmentFilter?: "all" | "mine" | "unassigned" | "notOnWhatsApp";
    currentUserId?: string | null;
  } = {},
): Conversation[] {
  const trimmed = rawQuery.trim();
  const scored: Array<{ conversation: Conversation; rank: number }> = [];

  for (const c of conversations) {
    if (options.unreadOnly && c.unread <= 0) continue;
    if (options.needsHumanOnly && !c.needsHuman) continue;
    if (options.assignmentFilter === "mine" && c.assignedTo !== options.currentUserId) continue;
    if (options.assignmentFilter === "unassigned" && c.assignedTo) continue;
    if (options.assignmentFilter === "notOnWhatsApp" && !c.notOnWhatsAppAt) continue;

    if (!trimmed) {
      scored.push({ conversation: c, rank: 0 });
      continue;
    }

    const res = matchConversationLocally(c, trimmed);
    if (!res.matched) continue;
    scored.push({
      conversation: res.source ? { ...c, matchSource: c.matchSource ?? res.source } : c,
      rank: res.rank,
    });
  }

  scored.sort(
    (a, b) =>
      a.rank - b.rank ||
      Date.parse(b.conversation.lastMessageAt) - Date.parse(a.conversation.lastMessageAt) ||
      a.conversation.id.localeCompare(b.conversation.id),
  );
  return scored.map((entry) => entry.conversation);
}

export type HighlightSegment = { text: string; highlight: boolean };

/**
 * Splits `text` into highlighted and non-highlighted segments for safe rendering.
 * Matches all search tokens case-insensitively, plus normalized phone digits.
 */
export function highlightSearchSegments(text: string, rawQuery: string): HighlightSegment[] {
  if (!text) return [];
  const parsed = normalizeInboxSearchQuery(rawQuery);
  if (!parsed.trimmed) return [{ text, highlight: false }];

  const needles = new Set<string>();
  for (const tok of parsed.tokens) {
    if (tok.length >= 1) needles.add(tok);
  }
  if (parsed.phoneDigits.length >= 3) needles.add(parsed.phoneDigits);
  if (parsed.rawDigits.length >= 3) needles.add(parsed.rawDigits);

  const sortedNeedles = [...needles].sort((a, b) => b.length - a.length);
  if (sortedNeedles.length === 0) return [{ text, highlight: false }];

  const escaped = sortedNeedles.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(regex);
  if (parts.length <= 1) return [{ text, highlight: false }];

  const lowerNeedles = new Set(sortedNeedles.map((n) => n.toLowerCase()));
  const segments: HighlightSegment[] = [];
  for (const part of parts) {
    if (!part) continue;
    const isHit = lowerNeedles.has(part.toLowerCase());
    const prev = segments.at(-1);
    if (prev && prev.highlight === isHit) {
      prev.text += part;
    } else {
      segments.push({ text: part, highlight: isHit });
    }
  }
  return segments;
}

/** Client name shown in the list, for prefilling templates; empty when only a phone number is known. */
export function templateCustomerName(c: Pick<Conversation, "profileName" | "partyName" | "recipient"> | null | undefined): string {
  if (!c) return "";
  const name = conversationDisplayName(c);
  return name.startsWith("+") ? "" : name;
}

type SentMessageLike = { direction: string; payload: { text?: string; caption?: string; template?: { components: unknown[] } } };

/** Document number of the latest document this business sent in the chat (from the template's `document_number` parameter). */
export function latestSentInvoiceNumber(messages: readonly SentMessageLike[] | undefined): string {
  for (let i = (messages?.length ?? 0) - 1; i >= 0; i--) {
    const m = messages![i];
    if (m.direction !== "outbound") continue;
    for (const component of (m.payload.template?.components ?? []) as { parameters?: { parameter_name?: string; text?: string }[] }[]) {
      for (const parameter of component?.parameters ?? []) {
        const value = parameter?.text?.trim();
        if (parameter?.parameter_name === "document_number" && value) return value;
      }
    }
    const text = `${m.payload.text ?? ""}\n${m.payload.caption ?? ""}`;
    const found = /\b[A-Za-z]{2,}[A-Za-z0-9]*\s?-\s?\d[\w-]*/.exec(text);
    if (found) return found[0].trim();
  }
  return "";
}
