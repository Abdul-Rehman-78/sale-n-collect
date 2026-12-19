import { loadFbrHsReferenceRows, type FbrHsReferenceRow } from "@/lib/fbr-hs-reference";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import { selectHsCodeWithAi } from "@/lib/llm/hs-code-selection";

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "item",
  "goods",
  "service",
  "services",
  "other",
  "not",
  "elsewhere",
  "specified",
  "included",
  "parts",
  "thereof",
]);

/** Strip SKU prefix (`ITM-0004 · …`) and noise for matching. */
export function normalizeItemNameForHsLookup(name: string) {
  return name
    .replace(/^[A-Za-z]{2,5}-\d+\s*·\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Material words describe the item. They must not outrank the product noun. */
const MODIFIER_WORDS = new Set([
  "brass",
  "steel",
  "iron",
  "copper",
  "aluminum",
  "aluminium",
  "plastic",
  "wooden",
  "wood",
  "rubber",
  "pvc",
  "nylon",
  "glass",
  "ceramic",
  "bronze",
  "zinc",
  "lead",
  "tin",
  "metal",
  "stainless",
  "cotton",
  "leather",
]);

const TOKEN_ALIASES: Record<string, string[]> = {
  gas: ["cng", "lpg", "lng", "gases"],
  cylinder: ["cylinders", "cylindrical"],
  chambers: ["chamber", "cylinder", "cylinders"],
  chamber: ["cylinder", "cylinders", "chambers"],
};

function tokenVariants(token: string): string[] {
  const variants = new Set<string>([token]);
  if (token.endsWith("ies") && token.length > 4) variants.add(`${token.slice(0, -3)}y`);
  else if (token.endsWith("es") && token.length > 4) variants.add(token.slice(0, -2));
  else if (token.endsWith("s") && token.length > 4) variants.add(token.slice(0, -1));
  else variants.add(`${token}s`);
  if (token.endsWith("y") && token.length > 4) variants.add(`${token.slice(0, -1)}ies`);
  for (const alias of TOKEN_ALIASES[token] || []) variants.add(alias);
  return [...variants];
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function tokenPattern(token: string) {
  const body = tokenVariants(token)
    .filter((variant) => variant.length >= 3)
    .map(escapeRegExp)
    .join("|");
  return new RegExp(`\\b(?:${body})\\b`, "i");
}

function hsHeading(hsCode: string) {
  return hsCode.replace(/\D/g, "").slice(0, 4);
}

export function tokenizeItemNameForHsLookup(name: string): string[] {
  const normalized = normalizeItemNameForHsLookup(name).toLowerCase();
  const tokens = normalized
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
  return [...new Set(tokens)];
}

type HsCandidate = {
  hsCode: string;
  description: string;
  score: number;
  matchedTokens: number;
  tokens: string[];
};

function collectHsCandidates(
  itemName: string,
  rows: FbrHsReferenceRow[],
): { candidates: HsCandidate[]; scoreTokens: string[] } | null {
  const query = normalizeItemNameForHsLookup(itemName);
  if (query.length < 3) return null;
  const tokens = tokenizeItemNameForHsLookup(query);
  if (tokens.length === 0) return null;

  const queryLower = query.toLowerCase();
  const queryMentionsScrap = /\b(scrap|waste)\b/.test(queryLower);
  const productTokens = tokens.filter((token) => !MODIFIER_WORDS.has(token));
  const scoreTokens = productTokens.length ? productTokens : tokens;
  const patterns = new Map(scoreTokens.map((token) => [token, tokenPattern(token)]));
  const candidates: HsCandidate[] = [];

  for (const row of rows) {
    const desc = row.description.toLowerCase();
    let score = 0;
    const matched: string[] = [];
    for (const token of scoreTokens) {
      if (!patterns.get(token)?.test(desc)) continue;
      matched.push(token);
      score += token.length >= 6 ? 3 : 2;
    }
    if (matched.length >= 2) score += 4;
    if (scoreTokens.length >= 2 && matched.length === scoreTokens.length) score += 6;
    const snippet = queryLower.slice(0, Math.min(queryLower.length, 28));
    if (snippet.length >= 8 && desc.includes(snippet)) score += 5;
    if (!queryMentionsScrap && /\b(waste|scrap)\b/.test(desc)) score -= 6;
    if (score <= 0 || matched.length === 0) continue;
    candidates.push({
      hsCode: row.hsCode,
      description: row.description,
      score,
      matchedTokens: matched.length,
      tokens: matched,
    });
  }

  return { candidates, scoreTokens };
}

export function findBestHsMatch(
  itemName: string,
  rows: FbrHsReferenceRow[],
): { hsCode: string; description: string; score: number } | null {
  const collected = collectHsCandidates(itemName, rows);
  if (!collected) return null;
  const { candidates, scoreTokens } = collected;

  const best = candidates.reduce<HsCandidate | null>((top, row) => {
    if (!top || row.score > top.score) return row;
    if (row.score === top.score && row.description.length < top.description.length) return row;
    return top;
  }, null);
  if (!best || best.matchedTokens === 0 || best.score < 2) return null;
  const top = candidates.filter((row) => row.score === best.score);
  const weakSingleToken =
    scoreTokens.length >= 2 &&
    best.matchedTokens === 1 &&
    best.score < 3 &&
    !top.some((row) => row.tokens.some((token) => token.length >= 5));
  if (weakSingleToken) return null;
  if (top.length > 1 && top.every((row) => row.matchedTokens === 1)) {
    return residualHeadingMatch(top, rows);
  }
  return { hsCode: best.hsCode, description: best.description, score: best.score };
}

export type HsCodeSuggestion = {
  hsCode: string;
  description: string;
  score: number;
  /** Share of the item's product words found in this tariff line (0–1). */
  coverage: number;
};

/**
 * Words whose meaning keyword matching gets wrong, mapped to the PDF tariff line that is correct.
 * "electricity" must not reach the meter lines (9028.x) that also contain the word.
 */
const CURATED_HS_TERMS: Record<string, string> = {
  electricity: "2716.0000",
  "electric energy": "2716.0000",
  "electrical energy": "2716.0000",
};

function curatedHsCode(itemName: string): string {
  const key = itemName.toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();
  return CURATED_HS_TERMS[key] ?? "";
}

/** Upper bound on candidates returned, so the AI selector can see more than the four shown in Quick entry. */
const MAX_HS_SUGGESTIONS = 10;

/** Ranked tariff lines for the Quick entry menu. Empty when auto-fill would also refuse a match. */
export function findHsSuggestions(
  itemName: string,
  rows: FbrHsReferenceRow[],
  limit = 4,
): HsCodeSuggestion[] {
  if (!findBestHsMatch(itemName, rows)) return [];
  const collected = collectHsCandidates(itemName, rows);
  if (!collected) return [];

  const byCode = new Map<string, HsCandidate>();
  for (const row of collected.candidates) {
    if (row.score < 2) continue;
    const current = byCode.get(row.hsCode);
    if (
      !current ||
      row.score > current.score ||
      (row.score === current.score && row.description.length < current.description.length)
    ) {
      byCode.set(row.hsCode, row);
    }
  }

  const cap = Math.min(MAX_HS_SUGGESTIONS, Math.max(1, Math.floor(limit) || 1));
  return [...byCode.values()]
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.description.length - right.description.length ||
        left.hsCode.localeCompare(right.hsCode),
    )
    .slice(0, cap)
    .map(({ hsCode, description, score, matchedTokens }) => ({
      hsCode,
      description,
      score,
      coverage: matchedTokens / collected.scoreTokens.length,
    }));
}

/** When only a product noun matches, use the general "Other" line of that heading. */
function residualHeadingMatch(
  tied: { hsCode: string; description: string; score: number; tokens: string[] }[],
  rows: FbrHsReferenceRow[],
) {
  let rareToken = tied[0]?.tokens[0] ?? "";
  let rareCount = Infinity;
  const tokens = [...new Set(tied.flatMap((row) => row.tokens))];
  for (const token of tokens) {
    const count = tied.filter((row) => row.tokens.includes(token)).length;
    if (count > 0 && count < rareCount) {
      rareCount = count;
      rareToken = token;
    }
  }
  const cluster = tied.filter((row) => row.tokens.includes(rareToken));
  const counts = new Map<string, number>();
  for (const row of cluster) {
    const heading = hsHeading(row.hsCode);
    counts.set(heading, (counts.get(heading) ?? 0) + 1);
  }
  let heading = "";
  let headingCount = 0;
  for (const [key, count] of counts) {
    if (count > headingCount) {
      heading = key;
      headingCount = count;
    }
  }
  if (headingCount >= 2) {
    const other = rows.find(
      (row) => hsHeading(row.hsCode) === heading && row.description.trim().toLowerCase() === "other",
    );
    if (other) return { hsCode: other.hsCode, description: other.description, score: cluster[0]?.score ?? 0 };
  }
  const shortest = cluster.reduce((left, right) =>
    right.description.length < left.description.length ? right : left,
  );
  return { hsCode: shortest.hsCode, description: shortest.description, score: shortest.score };
}

/**
 * Auto-fill HS code for an item name. The deterministic PDF-based match is always computed first.
 * When `tenantId` is given (user-facing line/item lookups), an AI provider may choose among the
 * PDF-backed candidates; it can never produce a code outside them, and the deterministic match is the fallback.
 */
export async function resolveHsCodeForItemName(itemName: string, tenantId?: string): Promise<string> {
  const trimmed = normalizeItemNameForHsLookup(itemName);
  if (trimmed.length < 3) return "";
  const curated = curatedHsCode(trimmed);
  if (curated) return normalizeFbrHsCode(curated);
  const rows = await loadFbrHsReferenceRows();
  const match = findBestHsMatch(trimmed, rows);
  if (!match) return "";
  const fallback = normalizeFbrHsCode(match.hsCode);
  if (!tenantId) return fallback;

  const candidates = findHsSuggestions(trimmed, rows, MAX_HS_SUGGESTIONS).map((row) => ({
    hsCode: row.hsCode,
    description: row.description,
  }));
  const picked = await selectHsCodeWithAi(tenantId, trimmed, candidates);
  return picked ? normalizeFbrHsCode(picked) : fallback;
}

export type HsOptionTier = "best" | "likely" | "weak";

export type HsOption = {
  hsCode: string;
  description: string;
  /** best: the auto-filled line (green). likely: shares most product words (yellow). weak: shares few (red). */
  tier: HsOptionTier;
};

const MAX_HS_OPTIONS = 6;

/**
 * Ranked HS options for the user to choose from. The first option is always the auto-filled code,
 * so the list agrees with what the field fills in. Every option comes from the PDF-backed reference.
 */
export async function resolveHsOptionsForItemName(itemName: string, tenantId?: string): Promise<HsOption[]> {
  const trimmed = normalizeItemNameForHsLookup(itemName);
  if (trimmed.length < 3) return [];
  const rows = await loadFbrHsReferenceRows();
  const auto = await resolveHsCodeForItemName(trimmed, tenantId);
  const suggestions = findHsSuggestions(trimmed, rows, MAX_HS_SUGGESTIONS);

  const ordered: { hsCode: string; description: string; coverage: number }[] = [];
  if (auto) {
    const hit = suggestions.find((row) => normalizeFbrHsCode(row.hsCode) === auto);
    const reference = rows.find((row) => normalizeFbrHsCode(row.hsCode) === auto);
    ordered.push({
      hsCode: auto,
      description: hit?.description ?? reference?.description ?? "",
      coverage: hit?.coverage ?? 1,
    });
  }
  for (const row of suggestions) {
    const code = normalizeFbrHsCode(row.hsCode);
    if (!code || ordered.some((option) => option.hsCode === code)) continue;
    ordered.push({ hsCode: code, description: row.description, coverage: row.coverage });
  }

  return ordered.slice(0, MAX_HS_OPTIONS).map((option, index) => ({
    hsCode: option.hsCode,
    description: option.description,
    tier:
      index === 0 && auto
        ? "best"
        : option.coverage >= 1 && index === 0
          ? "best"
          : option.coverage >= 0.5
            ? "likely"
            : "weak",
  }));
}
