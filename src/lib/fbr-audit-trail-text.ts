import type { FbrSubmissionLog } from "@/types/database";

export function fbrLogPhaseLabel(log: FbrSubmissionLog): string {
  try {
    const parsed = JSON.parse(log.responsePayload) as { phase?: string };
    if (parsed.phase === "validate") return "Validate";
    if (parsed.phase === "post") return "Post";
    if (parsed.phase) return "Submit";
  } catch {
    /* legacy log rows */
  }
  return "FBR";
}

function prettyJson(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return text;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return text;
  }
}

export function fbrLogResponseText(log: FbrSubmissionLog): string {
  try {
    const parsed = JSON.parse(log.responsePayload) as { phase?: string; body?: unknown };
    if (parsed.phase) {
      return JSON.stringify(parsed.body ?? parsed, null, 2);
    }
  } catch {
    /* legacy log rows */
  }
  return prettyJson(log.responsePayload);
}

export function formatFbrAuditTrailText(logs: FbrSubmissionLog[]): string {
  if (!logs.length) return "";

  return logs
    .map((log) => {
      const phase = fbrLogPhaseLabel(log);
      const header = `#${log.attemptNumber} · ${phase} · HTTP ${log.httpStatus} · ${log.submittedAt}`;
      const request = prettyJson(log.requestPayload);
      const response = fbrLogResponseText(log);
      return `${header}\n\nRequest\n${request}\n\nResponse\n${response}`;
    })
    .join("\n\n---\n\n");
}
