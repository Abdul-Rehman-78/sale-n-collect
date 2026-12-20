import { describe, expect, it } from "vitest";
import { detectChallenge } from "./challenge";

describe("detectChallenge", () => {
  it("recognises the mailbox sync check subject", () => {
    expect(detectChallenge({ subject: "[Amekit Sales and Collect] Mailbox sync check" })).toEqual({
      kind: "mailbox_sync_check",
    });
  });

  it("recognises a delivery code subject and returns the code", () => {
    expect(detectChallenge({ subject: "[Amekit Sales and Collect] Your verification code: 482901" })).toEqual({
      kind: "delivery_code",
      token: "482901",
    });
  });

  it("recognises the diagnostic subject and returns its token", () => {
    expect(detectChallenge({ subject: "[Amekit Sales and Collect Email Diagnostic] abc123" })).toEqual({
      kind: "resend_receiving",
      token: "abc123",
    });
  });

  it("prefers the diagnostic header token over the subject", () => {
    expect(
      detectChallenge({
        subject: "Re: whatever",
        headers: { "X-JadeedX-Email-Diagnostic": "hdr-token" },
      }),
    ).toEqual({ kind: "resend_receiving", token: "hdr-token" });
  });

  it("matches the header name case-insensitively", () => {
    expect(
      detectChallenge({ subject: "", headers: { "x-jadeedx-email-diagnostic": " tok " } }),
    ).toEqual({ kind: "resend_receiving", token: "tok" });
  });

  it("returns kind null for ordinary mail", () => {
    expect(detectChallenge({ subject: "Question about invoice", headers: {} })).toEqual({ kind: null });
    expect(detectChallenge({})).toEqual({ kind: null });
  });

  it("does not treat a subject that only mentions the check as a challenge", () => {
    expect(detectChallenge({ subject: "Re: Mailbox sync check question" })).toEqual({ kind: null });
  });
});
