/**
 * Inbound address request queue: filters and allowed review transitions. PURE.
 *
 * Store rules (inbound-route-store.ts) are enforced again on the server:
 * approve only from pending, reject only from pending, revoke only from approved,
 * and reject and revoke need a non-empty reason.
 *
 * "Needs review" is an approved route with no recorded reviewer. Those are
 * legacy routes that predate the request workflow. Confirm legacy keeps the
 * address and records the reviewer.
 */

export type RequestStatus = "pending" | "approved" | "rejected" | "revoked";

export const REQUEST_FILTERS = ["pending", "needs_review", "approved", "rejected", "revoked", "all"] as const;
export type RequestFilter = (typeof REQUEST_FILTERS)[number];

export const REQUEST_STATUSES: readonly RequestStatus[] = ["pending", "approved", "rejected", "revoked"];

export type RequestQueueRow = {
  id: string;
  address: string;
  tenantId: string;
  companyName: string;
  channel: string;
  requestStatus: RequestStatus;
  requestedByEmail: string;
  requestedAt: string;
  reviewedByEmail: string;
  reviewedAt: string | null;
  reviewReason: string;
};

export type RequestAction = "approve" | "reject" | "revoke" | "confirm_legacy";

export function isRequestFilter(value: unknown): value is RequestFilter {
  return typeof value === "string" && (REQUEST_FILTERS as readonly string[]).includes(value);
}

export function parseRequestFilter(value: string | null | undefined): RequestFilter {
  return isRequestFilter(value) ? value : "pending";
}

export function isNeedsReview(row: Pick<RequestQueueRow, "requestStatus" | "reviewedByEmail">): boolean {
  return row.requestStatus === "approved" && row.reviewedByEmail.trim() === "";
}

/** Store statuses to read for a filter. needs_review reads approved routes and filters them in memory. */
export function statusesForFilter(filter: RequestFilter): RequestStatus[] {
  switch (filter) {
    case "pending":
      return ["pending"];
    case "needs_review":
    case "approved":
      return ["approved"];
    case "rejected":
      return ["rejected"];
    case "revoked":
      return ["revoked"];
    case "all":
      return [...REQUEST_STATUSES];
  }
}

export function filterRequestRows(rows: readonly RequestQueueRow[], filter: RequestFilter): RequestQueueRow[] {
  if (filter === "all") return [...rows];
  if (filter === "needs_review") return rows.filter(isNeedsReview);
  const allowed = statusesForFilter(filter);
  return rows.filter((row) => allowed.includes(row.requestStatus));
}

/** The review actions a row may take. Anything not listed is refused. */
export function allowedRequestActions(
  row: Pick<RequestQueueRow, "requestStatus" | "reviewedByEmail">,
): RequestAction[] {
  if (row.requestStatus === "pending") return ["approve", "reject"];
  if (row.requestStatus === "approved") {
    return isNeedsReview(row) ? ["confirm_legacy", "revoke"] : ["revoke"];
  }
  return [];
}

export function canApplyRequestAction(
  row: Pick<RequestQueueRow, "requestStatus" | "reviewedByEmail">,
  action: RequestAction,
): boolean {
  return allowedRequestActions(row).includes(action);
}

export function requestActionNeedsReason(action: RequestAction): boolean {
  return action === "reject" || action === "revoke";
}

export type ReviewReasonResult = { ok: true; reason: string } | { ok: false; error: "reason_required" };

/** A reject or revoke reason must contain text once trimmed. */
export function validateReviewReason(reason: unknown): ReviewReasonResult {
  const trimmed = typeof reason === "string" ? reason.trim() : "";
  return trimmed ? { ok: true, reason: trimmed } : { ok: false, error: "reason_required" };
}

/** Column values for confirming a legacy route: the address stays, the reviewer is recorded. */
export function legacyConfirmation(reviewer: string, now: string): {
  reviewedByEmail: string;
  reviewedAt: string;
  reviewReason: string;
  updatedAt: string;
} {
  return { reviewedByEmail: reviewer.trim(), reviewedAt: now, reviewReason: "", updatedAt: now };
}
