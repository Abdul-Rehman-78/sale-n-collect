export type StatementAttemptLike = { id: string; fileName: string; status: string; createdAt: string };

/**
 * A statement that could be used wins over one that failed; among equals the most recent wins.
 * Input order is most recent first, so `rows` are sorted that way before choosing.
 */
export function pickBestStatement<T extends StatementAttemptLike>(rows: T[]): T | undefined {
  return [...rows].sort(compareAttempts)[0];
}

function compareAttempts(a: StatementAttemptLike, b: StatementAttemptLike): number {
  const aFailed = a.status === "failed" ? 1 : 0;
  const bFailed = b.status === "failed" ? 1 : 0;
  if (aFailed !== bFailed) return aFailed - bFailed;
  return b.createdAt.localeCompare(a.createdAt);
}

/**
 * Groups statements that share a file name. `primary` is the one the list links to; the rest are
 * earlier or failed attempts shown under a dropdown. Groups keep the order of their first row.
 */
export function groupStatementsByFileName<T extends StatementAttemptLike>(rows: T[]): Array<{ primary: T; attempts: T[] }> {
  const byName = new Map<string, T[]>();
  for (const row of rows) {
    const bucket = byName.get(row.fileName);
    if (bucket) bucket.push(row);
    else byName.set(row.fileName, [row]);
  }
  const groups: Array<{ primary: T; attempts: T[] }> = [];
  for (const bucket of byName.values()) {
    const sorted = [...bucket].sort(compareAttempts);
    groups.push({ primary: sorted[0]!, attempts: sorted.slice(1) });
  }
  return groups;
}
