function padSequence(n: number, width: number) {
  return String(n).padStart(width, "0");
}

/** Highest numeric suffix for `prefix` or `prefix-YYYY`. */
export function maxReferenceSequence(values: readonly string[], prefix: string): number {
  let max = 0;
  const re = new RegExp(`^${prefix}-(?:\\d{4}-)?(\\d+)$`);
  for (const value of values) {
    const match = re.exec(value.trim());
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max;
}

/** Next `count` receivable references, skipping any value already in `existing`. */
export function allocateReceivableReferences(
  existing: readonly string[],
  count: number,
  prefix: string,
  year = new Date().getFullYear(),
): string[] {
  let seq = maxReferenceSequence(existing, prefix) + 1;
  const used = new Set(existing.map((value) => value.trim()));
  const out: string[] = [];
  while (out.length < count) {
    const candidate = `${prefix}-${year}-${padSequence(seq, 6)}`;
    seq += 1;
    if (used.has(candidate)) continue;
    used.add(candidate);
    out.push(candidate);
  }
  return out;
}

export function formatCollectionInvoiceNo(prefix: string, seq: number) {
  return `${prefix}-${padSequence(seq, 4)}`;
}
