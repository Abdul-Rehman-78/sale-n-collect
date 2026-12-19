import { beforeEach, describe, expect, it, vi } from "vitest";

const sendCompanyEmail = vi.hoisted(() => vi.fn());

vi.mock("@/lib/email-center/send", () => ({
  sendCompanyEmail: (...args: unknown[]) => sendCompanyEmail(...args),
}));

import { sendSystemMail, toEmailAttachments, toMailResult } from "./company-mail";

const OK = {
  ok: true as const,
  messageId: "msg-1",
  providerMessageId: "re_1",
  rfcMessageId: "<1@x>",
  transport: "resend" as const,
  connectionKey: "platform_resend_send",
  usedPlatformFallback: true,
};

describe("sendSystemMail", () => {
  beforeEach(() => {
    sendCompanyEmail.mockReset();
    sendCompanyEmail.mockResolvedValue(OK);
  });

  it("always sends on the system lane, never manual or automation", async () => {
    await sendSystemMail({ purpose: "otp", to: "a@example.com", subject: "S", text: "t", html: "<p>h</p>" });

    const input = sendCompanyEmail.mock.calls[0][0];
    expect(input.lane).toBe("system");
    expect(["manual", "automation"]).not.toContain(input.lane);
  });

  it("omits the tenant for sign-up, login and password flows, so the platform route applies", async () => {
    await sendSystemMail({ purpose: "signup_otp", to: "a@example.com", subject: "S", text: "t", html: "h" });

    const input = sendCompanyEmail.mock.calls[0][0];
    expect(input.tenantId).toBeUndefined();
  });

  it("passes the tenant through when the mail belongs to a company", async () => {
    await sendSystemMail({
      tenantId: "tenant-a",
      purpose: "invitation",
      to: "a@example.com",
      subject: "S",
      text: "t",
      html: "h",
    });

    expect(sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant-a", lane: "system", purpose: "invitation" }),
    );
  });

  it("does not set a From or Reply-To override on system mail", async () => {
    await sendSystemMail({ tenantId: "tenant-a", purpose: "otp", to: "a@example.com", subject: "S", text: "t", html: "h" });

    const input = sendCompanyEmail.mock.calls[0][0];
    expect(input.fromOverride).toBeUndefined();
    expect(input.replyToOverride).toBeUndefined();
  });

  it("returns sent true on delivery and the gateway copy on failure", async () => {
    await expect(
      sendSystemMail({ purpose: "otp", to: "a@example.com", subject: "S", text: "t", html: "h" }),
    ).resolves.toEqual({ sent: true });

    sendCompanyEmail.mockResolvedValue({
      ok: false,
      messageId: null,
      code: "EMAIL_CONFIGURATION_REQUIRED",
      message: "Email is not configured. Ask an administrator to set up email sending.",
      retryable: false,
    });
    await expect(
      sendSystemMail({ purpose: "otp", to: "a@example.com", subject: "S", text: "t", html: "h" }),
    ).resolves.toEqual({
      sent: false,
      warning: "Email is not configured. Ask an administrator to set up email sending.",
      code: "EMAIL_CONFIGURATION_REQUIRED",
    });
  });
});

describe("toMailResult", () => {
  it("maps a failure to the warning and failure code without raw provider text", () => {
    expect(
      toMailResult({
        ok: false,
        messageId: "m",
        code: "EMAIL_TRANSPORT_FAILED",
        message: "The email could not be sent right now. Try again in a few minutes.",
        retryable: true,
      }),
    ).toEqual({
      sent: false,
      warning: "The email could not be sent right now. Try again in a few minutes.",
      code: "EMAIL_TRANSPORT_FAILED",
    });
  });
});

describe("toEmailAttachments", () => {
  it("encodes bytes as base64 and keeps the inline content id and content type", () => {
    const [attachment] = toEmailAttachments([
      { filename: "logo.png", content: Buffer.from("logo"), contentId: "logo-cid", contentType: "image/png" },
    ]);

    expect(attachment).toEqual({
      filename: "logo.png",
      contentBase64: Buffer.from("logo").toString("base64"),
      contentType: "image/png",
      contentId: "logo-cid",
    });
  });

  it("returns an empty list when there are no attachments", () => {
    expect(toEmailAttachments(undefined)).toEqual([]);
    expect(toEmailAttachments([])).toEqual([]);
  });
});
