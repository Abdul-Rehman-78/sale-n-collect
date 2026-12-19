import type { AvatarStyleId } from "@/lib/avatar-styles";
import type { FiscalizeApproval } from "@/types/database";

/** Audit entity used for every fiscalize approval event (request, resubmission, decision, withdrawal). */
export const FISCALIZE_AUDIT_ENTITY = "fiscalize_approval";

export type ApprovalThreadKind = "requested" | "resubmitted" | "approved" | "rejected" | "withdrawn";

export type ApprovalThreadEvent = {
  id: string;
  kind: ApprovalThreadKind;
  /** 1-based. A round starts with each request or resubmission. */
  round: number;
  actorId: string | null;
  actorName: string;
  actorAvatarStyle: AvatarStyleId;
  note: string;
  at: string;
};

/** Event before the actor's name and avatar are looked up. */
export type ApprovalThreadEventRaw = Omit<ApprovalThreadEvent, "actorName" | "actorAvatarStyle">;

export type AuditEventRow = { id: string; action: string; payload: string; createdAt: string };

export type ApprovalThreadSource = Pick<
  FiscalizeApproval,
  "id" | "requestedBy" | "decidedBy" | "decidedAt" | "createdAt" | "updatedAt" | "note" | "decisionNote" | "status"
>;

const THREAD_KINDS: readonly ApprovalThreadKind[] = ["requested", "resubmitted", "approved", "rejected", "withdrawn"];

function isThreadKind(action: string): action is ApprovalThreadKind {
  return (THREAD_KINDS as readonly string[]).includes(action);
}

function parsePayload(raw: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function stringField(payload: Record<string, unknown>, key: string): string | null {
  const value = payload[key];
  return typeof value === "string" ? value : null;
}

/**
 * Builds the message thread for one approval from its audit trail.
 * Approvals raised before the trail recorded requests fall back to the row's own fields.
 */
export function buildApprovalThread(row: ApprovalThreadSource, audits: AuditEventRow[]): ApprovalThreadEventRaw[] {
  const ordered = [...audits].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const events: ApprovalThreadEventRaw[] = [];
  let round = 0;

  for (const audit of ordered) {
    if (!isThreadKind(audit.action)) continue;
    const kind = audit.action;
    if (kind === "requested" || kind === "resubmitted") round += 1;
    const payload = parsePayload(audit.payload);
    const decisionKind = kind === "approved" || kind === "rejected";
    events.push({
      id: audit.id,
      kind,
      round: Math.max(round, 1),
      actorId: stringField(payload, "actorId") ?? (decisionKind ? row.decidedBy : row.requestedBy),
      note: stringField(payload, "note") ?? stringField(payload, "decisionNote") ?? "",
      at: audit.createdAt,
    });
  }

  if (events.length) {
    // Decisions made before requests were logged leave no request event behind. The row still holds the
    // original request, so restore it at the front. Once a request was reopened, its trail already has one.
    const startsRound = events.some((event) => event.kind === "requested" || event.kind === "resubmitted");
    if (!startsRound) {
      events.unshift({ id: `${row.id}:requested`, kind: "requested", round: 1, actorId: row.requestedBy, note: row.note, at: row.createdAt });
    }
    return events;
  }

  // No audit trail: rebuild the latest request and its outcome from the row.
  const fallback: ApprovalThreadEventRaw[] = [
    { id: `${row.id}:requested`, kind: "requested", round: 1, actorId: row.requestedBy, note: row.note, at: row.createdAt },
  ];
  if ((row.status === "approved" || row.status === "rejected") && row.decidedAt) {
    fallback.push({
      id: `${row.id}:decided`,
      kind: row.status,
      round: 1,
      actorId: row.decidedBy,
      note: row.decisionNote,
      at: row.decidedAt,
    });
  } else if (row.status === "cancelled") {
    fallback.push({ id: `${row.id}:withdrawn`, kind: "withdrawn", round: 1, actorId: row.requestedBy, note: "", at: row.updatedAt });
  }
  return fallback;
}
