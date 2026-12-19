import { describe, expect, it, vi } from "vitest";

describe("createDiagnosticDeps Gmail access", () => {
  it("has the Gmail access loader on a cold import, without importing the send module", async () => {
    vi.resetModules();
    const { createDiagnosticDeps } = await import("./deps");
    const { getGmailAccess } = await import("@/lib/email-center/oauth/access");

    expect(createDiagnosticDeps().gmailAccess).toBe(getGmailAccess);
  });
});
