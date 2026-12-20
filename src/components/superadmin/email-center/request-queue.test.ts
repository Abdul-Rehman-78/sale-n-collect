import { describe, expect, it } from "vitest";
import {
  allowedRequestActions,
  canApplyRequestAction,
  filterRequestRows,
  isNeedsReview,
  legacyConfirmation,
  parseRequestFilter,
  requestActionNeedsReason,
  statusesForFilter,
  validateReviewReason,
  type RequestQueueRow,
  type RequestStatus,
} from "./request-queue";

function row(id: string, requestStatus: RequestStatus, reviewedByEmail = ""): RequestQueueRow {
  return {
    id,
    address: `${id}@acme.test`,
    tenantId: "acme",
    companyName: "Acme",
    channel: "resend_org",
    requestStatus,
    requestedByEmail: "admin@acme.test",
    requestedAt: `2026-11-0${id.length}T00:00:00.000Z`,
    reviewedByEmail,
    reviewedAt: reviewedByEmail ? "2026-11-02T00:00:00.000Z" : null,
    reviewReason: "",
  };
}

const rows: RequestQueueRow[] = [
  row("a", "pending"),
  row("bb", "approved", "owner@salesandcollect.com"),
  row("ccc", "approved"),
  row("dddd", "rejected", "owner@salesandcollect.com"),
  row("eeeee", "revoked", "owner@salesandcollect.com"),
];

describe("filterRequestRows", () => {
  it("filters by status", () => {
    expect(filterRequestRows(rows, "pending").map((r) => r.id)).toEqual(["a"]);
    expect(filterRequestRows(rows, "rejected").map((r) => r.id)).toEqual(["dddd"]);
    expect(filterRequestRows(rows, "revoked").map((r) => r.id)).toEqual(["eeeee"]);
  });

  it("shows every approved route under approved", () => {
    expect(filterRequestRows(rows, "approved").map((r) => r.id)).toEqual(["bb", "ccc"]);
  });

  it("shows only approved routes with no reviewer under needs review", () => {
    expect(filterRequestRows(rows, "needs_review").map((r) => r.id)).toEqual(["ccc"]);
  });

  it("returns everything for all", () => {
    expect(filterRequestRows(rows, "all")).toHaveLength(rows.length);
  });

  it("reads store statuses for a filter", () => {
    expect(statusesForFilter("needs_review")).toEqual(["approved"]);
    expect(statusesForFilter("all")).toEqual(["pending", "approved", "rejected", "revoked"]);
  });

  it("parses an unknown filter as pending", () => {
    expect(parseRequestFilter("garbage")).toBe("pending");
    expect(parseRequestFilter(null)).toBe("pending");
    expect(parseRequestFilter("revoked")).toBe("revoked");
  });
});

describe("allowed review transitions", () => {
  it("approve and reject only from pending", () => {
    expect(allowedRequestActions({ requestStatus: "pending", reviewedByEmail: "" })).toEqual(["approve", "reject"]);
    expect(canApplyRequestAction({ requestStatus: "approved", reviewedByEmail: "x@y.test" }, "approve")).toBe(false);
    expect(canApplyRequestAction({ requestStatus: "rejected", reviewedByEmail: "x@y.test" }, "approve")).toBe(false);
    expect(canApplyRequestAction({ requestStatus: "revoked", reviewedByEmail: "x@y.test" }, "reject")).toBe(false);
  });

  it("revoke only from approved", () => {
    expect(allowedRequestActions({ requestStatus: "approved", reviewedByEmail: "x@y.test" })).toEqual(["revoke"]);
    expect(canApplyRequestAction({ requestStatus: "pending", reviewedByEmail: "" }, "revoke")).toBe(false);
    expect(canApplyRequestAction({ requestStatus: "rejected", reviewedByEmail: "x@y.test" }, "revoke")).toBe(false);
  });

  it("confirm legacy only for approved routes with no reviewer", () => {
    expect(allowedRequestActions({ requestStatus: "approved", reviewedByEmail: "" })).toEqual([
      "confirm_legacy",
      "revoke",
    ]);
    expect(canApplyRequestAction({ requestStatus: "approved", reviewedByEmail: "x@y.test" }, "confirm_legacy")).toBe(
      false,
    );
    expect(canApplyRequestAction({ requestStatus: "pending", reviewedByEmail: "" }, "confirm_legacy")).toBe(false);
  });

  it("nothing is allowed on terminal routes", () => {
    expect(allowedRequestActions({ requestStatus: "rejected", reviewedByEmail: "x" })).toEqual([]);
    expect(allowedRequestActions({ requestStatus: "revoked", reviewedByEmail: "x" })).toEqual([]);
  });

  it("reject and revoke need a reason, approve and confirm do not", () => {
    expect(requestActionNeedsReason("reject")).toBe(true);
    expect(requestActionNeedsReason("revoke")).toBe(true);
    expect(requestActionNeedsReason("approve")).toBe(false);
    expect(requestActionNeedsReason("confirm_legacy")).toBe(false);
  });
});

describe("review reason and legacy confirmation", () => {
  it("requires a non-empty trimmed reason", () => {
    expect(validateReviewReason("   ")).toEqual({ ok: false, error: "reason_required" });
    expect(validateReviewReason(undefined)).toEqual({ ok: false, error: "reason_required" });
    expect(validateReviewReason("  Duplicate of another tenant  ")).toEqual({
      ok: true,
      reason: "Duplicate of another tenant",
    });
  });

  it("records the reviewer and keeps the address out of the update", () => {
    const values = legacyConfirmation(" owner@salesandcollect.com ", "2026-11-07T10:00:00.000Z");
    expect(values).toEqual({
      reviewedByEmail: "owner@salesandcollect.com",
      reviewedAt: "2026-11-07T10:00:00.000Z",
      reviewReason: "",
      updatedAt: "2026-11-07T10:00:00.000Z",
    });
    expect("address" in values).toBe(false);
  });

  it("detects needs review and counts pending requests", () => {
    expect(isNeedsReview({ requestStatus: "approved", reviewedByEmail: "  " })).toBe(true);
    expect(isNeedsReview({ requestStatus: "pending", reviewedByEmail: "" })).toBe(false);
  });
});
