import type { FbrSubmissionLog } from "@/types/database";
import { fbrLogPhaseLabel } from "@/lib/fbr-audit-trail-text";

export type FbrLogSummary = {
  phase: string;
  outcome: "success" | "failed" | "provisional" | "unknown";
  invoiceNumber: string;
  errors: { code: string; message: string; line?: string }[];
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function summarizeFbrLog(log: FbrSubmissionLog): FbrLogSummary {
  let envelope: Record<string, unknown> = {};
  try { envelope = record(JSON.parse(log.responsePayload)); } catch { /* retain legacy raw data in technical details */ }
  const body = envelope.phase ? record(envelope.body) : envelope;
  const validation = record(body.validationResponse);
  const statuses = body.invoiceStatuses ?? validation.invoiceStatuses;
  const errors: FbrLogSummary["errors"] = (Array.isArray(statuses) ? statuses : []).map(record)
    .filter((item) => String(item.statusCode) === "01" || item.status === "Invalid" || Boolean(item.errorCode))
    .map((item) => ({ code: String(item.errorCode ?? ""), message: String(item.error ?? item.errorMessage ?? "FBR rejected this item"), ...(item.itemSNo ? { line: String(item.itemSNo) } : {}) }));
  const rootError = String(body.error ?? body.errorMessage ?? validation.error ?? validation.errorMessage ?? "");
  if (rootError && !errors.length) errors.push({ code: String(body.errorCode ?? validation.errorCode ?? body.Code ?? ""), message: rootError });
  const statusCode = String(body.statusCode ?? validation.statusCode ?? "");
  const valid = statusCode === "00" || body.status === "Valid" || validation.status === "Valid";
  const httpOk = log.httpStatus >= 200 && log.httpStatus < 300;
  const provisional = body.status === "provisional";
  const rejected = errors.length > 0 || statusCode === "01" || body.status === "Invalid" || validation.status === "Invalid";
  return {
    phase: fbrLogPhaseLabel(log),
    outcome: provisional ? "provisional" : body.status === "unknown" ? "unknown" : (!httpOk || rejected) ? "failed" : valid ? "success" : "unknown",
    invoiceNumber: String(body.invoiceNumber ?? body.fbrInvoiceNumber ?? body.invoiceNo ?? validation.invoiceNumber ?? ""),
    errors,
  };
}

export function groupFbrHistory(logs: FbrSubmissionLog[]) {
  const groups = new Map<number, { attemptNumber: number; submittedAt: string; logs: { log: FbrSubmissionLog; summary: FbrLogSummary }[] }>();
  for (const log of logs) {
    const group = groups.get(log.attemptNumber) ?? { attemptNumber: log.attemptNumber, submittedAt: log.submittedAt, logs: [] };
    group.submittedAt = log.submittedAt > group.submittedAt ? log.submittedAt : group.submittedAt;
    group.logs.push({ log, summary: summarizeFbrLog(log) });
    groups.set(log.attemptNumber, group);
  }
  return [...groups.values()].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).map((group) => ({ ...group, logs: group.logs.sort((a, b) => a.log.submittedAt.localeCompare(b.log.submittedAt)) }));
}
