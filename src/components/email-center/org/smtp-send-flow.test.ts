import { describe, expect, it } from "vitest";

import { smtpFailureCopyKey, usesSmtpForm } from "./smtp-send-flow";

describe("smtpFailureCopyKey", () => {
  it("maps a sign-in failure to the salesflow sign-in copy key", () => {
    expect(smtpFailureCopyKey("SMTP_AUTH_FAILED")).toBe("emailOrg.smtp.error.authFailed");
  });

  it("maps a connection failure to the host, port and TLS copy key", () => {
    expect(smtpFailureCopyKey("EMAIL_TRANSPORT_FAILED")).toBe("emailOrg.smtp.error.connect");
  });

  it("leaves other codes to the generic route copy", () => {
    expect(smtpFailureCopyKey("FROM_DOMAIN_UNVERIFIED")).toBeNull();
    expect(smtpFailureCopyKey(undefined)).toBeNull();
  });
});

describe("usesSmtpForm", () => {
  it("is true for custom SMTP and for a legacy Outlook row", () => {
    expect(usesSmtpForm("smtp_send")).toBe(true);
    expect(usesSmtpForm("outlook_send")).toBe(true);
  });

  it("is false for the other send routes", () => {
    expect(usesSmtpForm("resend_send")).toBe(false);
    expect(usesSmtpForm("gmail_send")).toBe(false);
    expect(usesSmtpForm("managed_send")).toBe(false);
  });
});
