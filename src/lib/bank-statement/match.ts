// Finds the client named in a bank narration. Pure: callers pass the candidate names.

import { suggestReceivableMatch, type MatchCandidate } from "@/lib/bank-statement/core";
import { COMMON_STOP_WORDS } from "@/lib/bank-statement/template";

/** Company suffixes carry no identity, so they are ignored on both sides. */
const COMPANY_WORDS = ["PVT", "PRIVATE", "LTD", "LIMITED", "SMC", "LLC", "INC", "CO", "COMPANY"];

export type NameCandidate = { id: string; name: string };

export type NameMatchOptions = { stopWords?: string[]; minWordLength?: number };

/** Upper-case words of a narration, with numbers, short words and stop words removed. */
export function nameWords(text: string, options: NameMatchOptions = {}): string[] {
  const stop = new Set((options.stopWords ?? COMMON_STOP_WORDS).map((word) => word.toUpperCase()));
  const min = options.minWordLength ?? 3;
  const seen = new Set<string>();
  const words: string[] = [];
  for (const raw of text.toUpperCase().split(/[^A-Z0-9]+/)) {
    if (!raw || /\d/.test(raw) || raw.length < min || stop.has(raw)) continue;
    if (seen.has(raw)) continue;
    seen.add(raw);
    words.push(raw);
  }
  return words;
}

function identityWords(name: string, options: NameMatchOptions): string[] {
  const company = new Set(COMPANY_WORDS);
  const words = nameWords(name, { ...options, stopWords: [] });
  const core = words.filter((word) => !company.has(word));
  return core.length ? core : words;
}

export type NameMatch = { id: string; name: string; score: number };

export type CreditSuggestion = { clientName: string; partyId: string | null; receivableId: string | null };

/**
 * Suggests the client and, when one fits, the open receivable for each credit. Order of trust:
 * 1. a client named in the description who has open receivables (amount or invoice number picks one),
 * 2. a client named in the description from the customers master (no open receivable),
 * 3. a single open receivable with exactly the credited amount.
 * A receivable is suggested to one credit only.
 */
export function suggestForCredits(
  credits: { credit: number; description: string; reference: string; ignored?: boolean }[],
  receivables: (MatchCandidate & { partyName: string; partyId?: string | null })[],
  parties: NameCandidate[],
  options: NameMatchOptions = {},
): CreditSuggestion[] {
  const claimed = new Set<string>();
  const receivableNames = [...new Set(receivables.map((r) => r.partyName).filter(Boolean))].map((name) => ({ id: name, name }));
  return credits.map((txn) => {
    const none: CreditSuggestion = { clientName: "", partyId: null, receivableId: null };
    if (txn.ignored || txn.credit <= 0) return none;
    const text = `${txn.description} ${txn.reference}`;
    const open = receivables.filter((r) => !claimed.has(r.id));

    const byReceivable = matchClientByName(text, receivableNames, options);
    if (byReceivable) {
      const group = open.filter((r) => r.partyName === byReceivable.name);
      const picked = suggestReceivableMatch(txn, group) ?? (group.length === 1 ? group[0]!.id : null);
      if (picked) claimed.add(picked);
      const pickedPartyId =
        (picked ? group.find((r) => r.id === picked)?.partyId : group[0]?.partyId) ??
        receivables.find((r) => r.partyName === byReceivable.name && r.partyId)?.partyId ??
        null;
      return { clientName: byReceivable.name, partyId: pickedPartyId, receivableId: picked };
    }
    const byParty = matchClientByName(text, parties, options);
    if (byParty) return { clientName: byParty.name, partyId: byParty.id, receivableId: null };

    const byAmount = suggestReceivableMatch(txn, open);
    if (byAmount) {
      claimed.add(byAmount);
      const found = receivables.find((r) => r.id === byAmount);
      return { clientName: found?.partyName ?? "", partyId: found?.partyId ?? null, receivableId: byAmount };
    }
    return none;
  });
}

/**
 * Best client for a narration, or null when nothing fits or two clients fit equally well.
 * A client matches when most of its identity words appear in the narration (all of them for a
 * single-word name, at least two for longer names).
 */
export function matchClientByName(
  description: string,
  candidates: NameCandidate[],
  options: NameMatchOptions = {},
): NameMatch | null {
  const narration = new Set(nameWords(description, { ...options, stopWords: options.stopWords ?? COMMON_STOP_WORDS }));
  if (!narration.size) return null;
  const scored: (NameMatch & { shared: number; ratio: number })[] = [];
  for (const candidate of candidates) {
    const words = identityWords(candidate.name, options);
    if (!words.length) continue;
    const shared = words.filter((word) => narration.has(word)).length;
    const needed = words.length === 1 ? 1 : 2;
    if (shared < needed) continue;
    const ratio = shared / words.length;
    scored.push({ id: candidate.id, name: candidate.name, score: shared + ratio, shared, ratio });
  }
  if (!scored.length) return null;
  // More shared words wins; a tie on shared words falls back to how much of the name was found.
  scored.sort((a, b) => b.shared - a.shared || b.ratio - a.ratio);
  const [top, next] = scored;
  if (next && next.shared === top!.shared && Math.abs(next.ratio - top!.ratio) < 0.05 && next.name !== top!.name) return null;
  return { id: top!.id, name: top!.name, score: top!.score };
}
