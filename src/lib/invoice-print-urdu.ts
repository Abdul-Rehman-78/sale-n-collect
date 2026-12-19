import "server-only";

import { db } from "@/lib/db";
import { blankUrdu } from "@/lib/document-line-urdu";
import { loadUrduPhraseCacheStore, lookupUrduPhrase } from "@/lib/llm/urdu-phrase-cache";
import { resolveDisplayUrdu } from "@/lib/llm/resolve-display-urdu";
import { validateNameTranslationSource } from "@/lib/llm/name-translation";
import type { DocumentLine } from "@/types/database";

export type PrintedUrduFill = {
  lineUrduById: Record<string, string>;
  buyerDisplayUrdu?: string;
};

function lineEnglish(line: DocumentLine): string {
  let description = line.description?.trim() || "";
  if (!line.itemCode && description.includes(" · ")) {
    const [, ...rest] = description.split(" · ");
    description = rest.join(" · ").trim();
  }
  return description;
}

/**
 * Urdu for the print view (Urdu locale only), for a document the caller has already loaded and authorised.
 * Compared with `ensurePrintedLineUrdu` it does no document or party re-read, reads the phrase cache once for
 * every line, translates a repeated phrase once, and writes the filled lines in parallel. A document whose
 * lines all have Urdu already (the usual case) costs no database call at all.
 */
export async function fillPrintedUrdu(input: {
  tenantId: string;
  lines: DocumentLine[];
  party: { name: string; nameUr?: string | null } | null;
}): Promise<PrintedUrduFill> {
  const { tenantId, lines, party } = input;
  const blankLines = lines.filter((line) => !blankUrdu(line.descriptionUr) && lineEnglish(line));
  const buyerEnglish =
    party && !blankUrdu(party.nameUr) ? party.name?.trim() || "" : "";
  if (!blankLines.length && !buyerEnglish) return { lineUrduById: {} };

  const store = await loadUrduPhraseCacheStore(tenantId);
  const resolvedByPhrase = new Map<string, string>();
  /** After a quota, configuration or provider failure, only the cache is used for the remaining phrases. */
  let skipLlm = false;

  for (const line of blankLines) {
    const english = lineEnglish(line);
    if (resolvedByPhrase.has(english)) continue;
    const validated = validateNameTranslationSource(english);
    if (!validated.ok) continue;

    const cached = lookupUrduPhrase(store, validated.text);
    if (cached) {
      resolvedByPhrase.set(english, cached);
      continue;
    }
    if (skipLlm) continue;

    try {
      const resolved = await resolveDisplayUrdu(tenantId, english, "item");
      if (resolved.text) {
        resolvedByPhrase.set(english, resolved.text);
      } else if (resolved.code) {
        skipLlm = true;
      }
    } catch (err) {
      console.warn("[invoice-urdu] line Urdu fill skipped:", err);
      skipLlm = true;
    }
  }

  const lineUrduById: Record<string, string> = {};
  await Promise.all(
    blankLines.map(async (line) => {
      const urdu = resolvedByPhrase.get(lineEnglish(line));
      if (!urdu) return;
      try {
        await db.documentLine.update({ where: { id: line.id }, data: { descriptionUr: urdu } });
        lineUrduById[line.id] = urdu;
      } catch (err) {
        console.warn("[invoice-urdu] failed to persist line descriptionUr:", err);
      }
    }),
  );

  let buyerDisplayUrdu: string | undefined;
  if (buyerEnglish) {
    try {
      const validated = validateNameTranslationSource(buyerEnglish);
      const cached = validated.ok ? lookupUrduPhrase(store, validated.text) : null;
      const resolved = cached ? { text: cached } : await resolveDisplayUrdu(tenantId, buyerEnglish, "party");
      if (resolved.text) buyerDisplayUrdu = resolved.text;
    } catch (err) {
      console.warn("[invoice-urdu] buyer Urdu resolve skipped:", err);
    }
  }

  return { lineUrduById, ...(buyerDisplayUrdu ? { buyerDisplayUrdu } : {}) };
}
