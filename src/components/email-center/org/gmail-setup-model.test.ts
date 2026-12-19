import { describe, expect, it } from "vitest";

import { gmailMailboxConfigured, gmailNeedsReconnect } from "./gmail-setup-model";

describe("gmailNeedsReconnect", () => {
  it("offers reconnect for a blocked route or a grant failure code", () => {
    expect(gmailNeedsReconnect({ health: "blocked", failureCode: "" })).toBe(true);
    expect(gmailNeedsReconnect({ health: "needs_verification", failureCode: "AUTH_REJECTED" })).toBe(true);
    expect(gmailNeedsReconnect({ health: "needs_verification", failureCode: "SCOPE_MISSING" })).toBe(true);
  });

  it("does not offer reconnect for healthy or transient states", () => {
    expect(gmailNeedsReconnect({ health: "ready", failureCode: "" })).toBe(false);
    expect(gmailNeedsReconnect({ health: "verifying", failureCode: "" })).toBe(false);
    expect(gmailNeedsReconnect({ health: "needs_verification", failureCode: "EMAIL_TRANSPORT_FAILED" })).toBe(false);
  });
});

describe("gmailMailboxConfigured", () => {
  it("treats a saved route as configured for Reconnect and Remove", () => {
    expect(gmailMailboxConfigured(null)).toBe(false);
    expect(gmailMailboxConfigured("not_configured")).toBe(false);
    expect(gmailMailboxConfigured("ready")).toBe(true);
  });
});
