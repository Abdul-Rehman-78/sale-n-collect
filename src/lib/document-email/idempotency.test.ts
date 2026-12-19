import { describe, expect, it } from "vitest";
import { buildEmailEventKey, buildManualEmailEventKey } from "@/lib/document-email/idempotency";

describe("document email idempotency", () => {
  it("uses stable key for automation", () => {
    expect(buildEmailEventKey({ trigger: "on_fbr_fiscalized" })).toBe("auto:on_fbr_fiscalized");
  });

  it("uses stable key from client idempotency token", () => {
    expect(buildManualEmailEventKey("u1", "  key-abc  ")).toBe("manual:u1:key-abc");
  });

  it("uses unique key for manual resend", () => {
    const a = buildEmailEventKey({ trigger: "manual", manualResend: true, userId: "u1" });
    const b = buildEmailEventKey({ trigger: "manual", manualResend: true, userId: "u1" });
    expect(a).not.toBe(b);
  });
});
