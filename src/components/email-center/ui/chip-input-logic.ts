/**
 * Pure tag-list helpers behind EmailChipInput. No React here, so they can be tested directly.
 */

/** Trim and collapse internal whitespace. Returns "" for blank input. */
export function normalizeTag(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** Case-insensitive membership check. Expects tags that are already normalized. */
export function hasTag(tags: readonly string[], tag: string): boolean {
  const needle = tag.toLowerCase();
  return tags.some((existing) => existing.toLowerCase() === needle);
}

/**
 * Removes duplicates case-insensitively, keeping the first spelling seen.
 * Also normalizes every entry and drops blanks.
 */
export function dedupeTags(tags: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of tags) {
    const tag = normalizeTag(raw);
    if (!tag || hasTag(out, tag)) continue;
    out.push(tag);
  }
  return out;
}

/**
 * Adds one tag. Returns the same array reference when nothing changes
 * (blank input, duplicate, or the maxItems limit is already reached).
 */
export function addTag(
  tags: readonly string[],
  raw: string,
  maxItems?: number
): string[] {
  const tag = normalizeTag(raw);
  if (!tag) return tags as string[];
  if (hasTag(tags, tag)) return tags as string[];
  if (maxItems !== undefined && tags.length >= maxItems) return tags as string[];
  return [...tags, tag];
}

/** Adds several raw values in order (for example a pasted "a, b, c" list). */
export function addTags(
  tags: readonly string[],
  raws: readonly string[],
  maxItems?: number
): string[] {
  let next = tags as string[];
  for (const raw of raws) next = addTag(next, raw, maxItems);
  return next;
}

/** Removes the last tag. Returns the same reference when the list is empty. */
export function removeLastTag(tags: readonly string[]): string[] {
  if (tags.length === 0) return tags as string[];
  return tags.slice(0, -1);
}

/** Removes the tag at an index. Returns the same reference when the index is out of range. */
export function removeTagAt(tags: readonly string[], index: number): string[] {
  if (index < 0 || index >= tags.length) return tags as string[];
  return tags.filter((_, i) => i !== index);
}

/** Splits typed or pasted text on commas and line breaks into raw tag candidates. */
export function splitTagText(text: string): string[] {
  return text.split(/[,\n\r]/);
}
