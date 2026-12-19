import { groupFbrHistory, summarizeFbrLog } from "@/lib/fbr-history";
import type { FbrSubmissionLog } from "@/types/database";

export type FbrErrorAggregate = {
  code: string;
  count: number;
  sampleMessage: string;
};

/**
 * Aggregate PRAL error codes from bounded submission logs (response payloads only).
 * Uses latest attempt per invoice via groupFbrHistory.
 */
export function aggregateFbrErrorCodes(
  logs: FbrSubmissionLog[],
  invoiceIds: Set<string>
): FbrErrorAggregate[] {
  const byInvoice = new Map<string, FbrSubmissionLog[]>();
  for (const log of logs) {
    if (!invoiceIds.has(log.invoiceId)) continue;
    const bucket = byInvoice.get(log.invoiceId) ?? [];
    bucket.push(log);
    byInvoice.set(log.invoiceId, bucket);
  }

  const tallies = new Map<string, { count: number; sampleMessage: string }>();

  for (const invoiceLogs of byInvoice.values()) {
    const groups = groupFbrHistory(invoiceLogs);
    const latest = groups[0];
    if (!latest) continue;
    for (const entry of latest.logs) {
      if (entry.summary.outcome !== "failed") continue;
      for (const err of entry.summary.errors) {
        const code = err.code || "unknown";
        const row = tallies.get(code) ?? { count: 0, sampleMessage: err.message };
        row.count += 1;
        tallies.set(code, row);
      }
      if (!entry.summary.errors.length) {
        const row = tallies.get("unknown") ?? { count: 0, sampleMessage: "FBR rejected" };
        row.count += 1;
        tallies.set("unknown", row);
      }
    }
  }

  return [...tallies.entries()]
    .map(([code, row]) => ({ code, count: row.count, sampleMessage: row.sampleMessage }))
    .sort((a, b) => b.count - a.count);
}

export function failedLogInvoiceIds(logs: FbrSubmissionLog[]) {
  const ids = new Set<string>();
  for (const log of logs) {
    const summary = summarizeFbrLog(log);
    if (summary.outcome === "failed") ids.add(log.invoiceId);
  }
  return ids;
}
