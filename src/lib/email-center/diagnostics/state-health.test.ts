import { describe, expect, it } from "vitest";

import { healthForFailure } from "./state";

describe("healthForFailure", () => {
  it("returns a rejected or under-scoped Resend send key to needs_verification, not blocked", () => {
    expect(healthForFailure("AUTH_REJECTED", "resend_send")).toBe("needs_verification");
    expect(healthForFailure("AUTH_EXPIRED", "resend_send")).toBe("needs_verification");
    expect(healthForFailure("SCOPE_MISSING", "resend_send")).toBe("needs_verification");
    expect(healthForFailure("FROM_DOMAIN_PERMISSION_DENIED", "resend_send")).toBe("needs_verification");
  });

  it("keeps blocking for the other routes and when no key is given", () => {
    expect(healthForFailure("AUTH_REJECTED", "gmail_send")).toBe("blocked");
    expect(healthForFailure("SMTP_AUTH_FAILED", "smtp_send")).toBe("blocked");
    expect(healthForFailure("AUTH_REJECTED")).toBe("blocked");
  });

  it("keeps a plain transport failure at needs_verification everywhere", () => {
    expect(healthForFailure("EMAIL_TRANSPORT_FAILED", "smtp_send")).toBe("needs_verification");
  });
});
