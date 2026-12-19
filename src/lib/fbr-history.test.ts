import { describe, expect, it } from "vitest";
import { groupFbrHistory, summarizeFbrLog } from "@/lib/fbr-history";
import type { FbrSubmissionLog } from "@/types/database";

function log(body: unknown, phase = "post", httpStatus = 200): FbrSubmissionLog {
  return { id: "a", invoiceId: "invoice", requestPayload: "{}", responsePayload: JSON.stringify({ phase, body }), httpStatus, attemptNumber: 3, submittedAt: "2026-10-05T14:26:16.340Z" };
}

describe("FBR history", () => {
  it("does not mistake HTTP 200 rejection for success and retains item errors", () => {
    const summary = summarizeFbrLog(log({ validationResponse: { statusCode: "01", invoiceStatuses: [{ statusCode: "01", itemSNo: "2", errorCode: "0052", error: "HS does not match sale type" }] } }));
    expect(summary.outcome).toBe("failed");
    expect(summary.errors).toEqual([{ code: "0052", message: "HS does not match sale type", line: "2" }]);
  });
  it("reads successful phase envelopes and provisional legacy rows", () => {
    expect(summarizeFbrLog(log({ invoiceNumber: "FBR-123", validationResponse: { statusCode: "00", status: "Valid" } }))).toMatchObject({ outcome: "success", invoiceNumber: "FBR-123", phase: "Post" });
    expect(summarizeFbrLog({ ...log({}), responsePayload: JSON.stringify({ status: "provisional", localRef: "PROV-SI-1" }), httpStatus: 0 }).outcome).toBe("provisional");
  });
  it("tolerates malformed legacy responses without inventing success", () => {
    expect(summarizeFbrLog({ ...log({}), responsePayload: "upstream unavailable" }).outcome).toBe("unknown");
    expect(summarizeFbrLog({ ...log({}), responsePayload: "upstream unavailable", httpStatus: 503 }).outcome).toBe("failed");
    expect(summarizeFbrLog(log({ validationResponse: { statusCode: "00" } }, "validate", 500)).outcome).toBe("failed");
  });
  it("groups validate/post together, preserves attempt numbers, and sorts newest first", () => {
    const validate = { ...log({ validationResponse: { statusCode: "00" } }, "validate"), id: "v", submittedAt: "2026-10-05T14:26:15.340Z" };
    const old = { ...log({}), id: "old", attemptNumber: 1, submittedAt: "2026-10-04T14:00:00Z" };
    const groups = groupFbrHistory([validate, old, log({ validationResponse: { statusCode: "00" } })]);
    expect(groups.map((g) => g.attemptNumber)).toEqual([3, 1]);
    expect(groups[0].logs.map((l) => l.summary.phase)).toEqual(["Validate", "Post"]);
  });
});
