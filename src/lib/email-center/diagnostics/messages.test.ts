import { describe, expect, it } from "vitest";
import { EMAIL_FAILURE_MESSAGES } from "@/lib/email-center/copy";
import { FAILURE_CODES } from "@/lib/email-center/contracts";
import { classifyImapError, classifySmtpError } from "./probes";
import { VERIFICATION_ONLY_CODES, verificationMessage } from "./messages";

describe("verificationMessage", () => {
  it("returns plain-English copy for every failure code the verification flow can produce", () => {
    for (const code of FAILURE_CODES) {
      expect(verificationMessage(code)).toBe(EMAIL_FAILURE_MESSAGES[code]);
    }
  });

  it("gives the permission copy for FROM_DOMAIN_PERMISSION_DENIED, not the unverified copy", () => {
    expect(verificationMessage("FROM_DOMAIN_PERMISSION_DENIED")).toMatch(/does not allow sending from this address/);
    expect(verificationMessage("FROM_DOMAIN_PERMISSION_DENIED")).not.toBe(verificationMessage("FROM_DOMAIN_UNVERIFIED"));
  });

  it("has a non-empty message for every verification-only code", () => {
    for (const code of VERIFICATION_ONLY_CODES) {
      expect(verificationMessage(code).length).toBeGreaterThan(10);
    }
  });
});

describe("probe error classification", () => {
  it("treats SMTP auth rejections as SMTP_AUTH_FAILED and everything else as transport", () => {
    expect(classifySmtpError({ code: "EAUTH" })).toBe("SMTP_AUTH_FAILED");
    expect(classifySmtpError({ responseCode: 535 })).toBe("SMTP_AUTH_FAILED");
    expect(classifySmtpError({ code: "ECONNREFUSED" })).toBe("EMAIL_TRANSPORT_FAILED");
    expect(classifySmtpError(new Error("timeout"))).toBe("EMAIL_TRANSPORT_FAILED");
  });

  it("maps IMAP authentication failures through the sync engine mapping", () => {
    expect(classifyImapError({ authenticationFailed: true }, false)).toBe("IMAP_AUTH_FAILED");
    expect(classifyImapError({ message: "Invalid credentials" }, true)).toBe("AUTH_EXPIRED");
    expect(classifyImapError(new Error("getaddrinfo ENOTFOUND"), false)).toBe("EMAIL_TRANSPORT_FAILED");
  });
});
