import { describe, expect, it } from "vitest";
import { aggregateFbrErrorCodes } from "@/lib/analytics/fbr-log-parse";
import type { FbrSubmissionLog } from "@/types/database";

function failedLog(invoiceId: string, code: string): FbrSubmissionLog {
  return {
    id: crypto.randomUUID(),
    invoiceId,
    requestPayload: "{}",
    responsePayload: JSON.stringify({
      phase: "post",
      body: {
        validationResponse: {
          statusCode: "01",
          invoiceStatuses: [{ statusCode: "01", errorCode: code, error: `Error ${code}` }],
        },
      },
    }),
    httpStatus: 200,
    attemptNumber: 1,
    submittedAt: "2026-10-01T12:00:00Z",
  };
}

describe("fbr-log-parse", () => {
  it("aggregates error codes for bounded invoice ids", () => {
    const logs = [failedLog("a", "0052"), failedLog("b", "0300")];
    const result = aggregateFbrErrorCodes(logs, new Set(["a", "b"]));
    expect(result[0]).toMatchObject({ code: "0052", count: 1 });
    expect(result.find((r) => r.code === "0300")?.count).toBe(1);
  });
});
