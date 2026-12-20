import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendCompanyEmail = vi.fn();
const sendPasswordResetOtpWhatsApp = vi.fn();
const sendPasswordChangedWhatsApp = vi.fn();

vi.mock("@/lib/email-center/send", () => ({
  sendCompanyEmail: (...args: unknown[]) => sendCompanyEmail(...args),
}));

vi.mock("@/lib/whatsapp/client", () => ({
  sendPasswordResetOtpWhatsApp: (...args: unknown[]) => sendPasswordResetOtpWhatsApp(...args),
  sendPasswordChangedWhatsApp: (...args: unknown[]) => sendPasswordChangedWhatsApp(...args),
}));

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/tenant-scope", () => ({ runUnscoped: (fn: () => unknown) => fn() }));

import { sendPasswordChangedNotificationEmail, sendPasswordResetOtpEmail } from "./send-password-reset";

const CODE = "123456";
const PHONE = "+923001234567";

const DELIVERED = {
  ok: true,
  messageId: "msg-1",
  providerMessageId: "re_1",
  rfcMessageId: "<1@x>",
  transport: "resend",
  connectionKey: "platform_resend_send",
  usedPlatformFallback: true,
};

const NOT_CONFIGURED = {
  ok: false,
  messageId: null,
  code: "EMAIL_CONFIGURATION_REQUIRED",
  message: "Email was not sent (email is not configured).",
  retryable: false,
};

describe("sendPasswordResetOtpEmail", () => {
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    sendCompanyEmail.mockReset();
    sendPasswordResetOtpWhatsApp.mockReset();
    sendPasswordChangedWhatsApp.mockReset();
    sendCompanyEmail.mockResolvedValue(DELIVERED);
    sendPasswordResetOtpWhatsApp.mockResolvedValue({ status: "sent", wamid: "wamid.1" });
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  it("returns only the email result with no whatsapp field", async () => {
    const result = await sendPasswordResetOtpEmail({
      to: "user@example.com",
      code: CODE,
      expiresInMinutes: 10,
      phone: PHONE,
    });

    expect(result).toEqual({ sent: true });
    expect(result).not.toHaveProperty("whatsapp");
  });

  it("sends on the system lane with no tenant, since the user is not signed in yet", async () => {
    await sendPasswordResetOtpEmail({ to: "user@example.com", code: CODE, expiresInMinutes: 10 });

    const input = sendCompanyEmail.mock.calls[0][0];
    expect(input.lane).toBe("system");
    expect(input.tenantId).toBeUndefined();
    expect(input.purpose).toBe("password_reset_otp");
  });

  it("emails the 6-digit code and expiry, with no reset link", async () => {
    await sendPasswordResetOtpEmail({ to: "user@example.com", code: CODE, expiresInMinutes: 10 });

    expect(sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "user@example.com",
        subject: "Your Amekit Sales and Collect password reset code",
        text: expect.stringContaining(`Your reset code is: ${CODE}`),
        html: expect.stringContaining(CODE),
      }),
    );
    expect(sendCompanyEmail.mock.calls[0][0].text).toContain("expires in 10 minutes");
    expect(sendCompanyEmail.mock.calls[0][0].text).not.toContain("http");
  });

  it("sends the code over WhatsApp with the salesflow_auth-backed sender", async () => {
    await sendPasswordResetOtpEmail({
      to: "user@example.com",
      code: CODE,
      expiresInMinutes: 10,
      phone: PHONE,
    });

    expect(sendPasswordResetOtpWhatsApp).toHaveBeenCalledWith(PHONE, CODE);
  });

  it("returns the email result unchanged when WhatsApp fails", async () => {
    sendPasswordResetOtpWhatsApp.mockResolvedValue({ status: "failed", warning: "WhatsApp message could not be sent." });

    const result = await sendPasswordResetOtpEmail({
      to: "user@example.com",
      code: CODE,
      expiresInMinutes: 10,
      phone: PHONE,
    });

    expect(result).toEqual({ sent: true });
  });

  it("returns the email failure unchanged when WhatsApp succeeds", async () => {
    sendCompanyEmail.mockResolvedValue(NOT_CONFIGURED);

    const result = await sendPasswordResetOtpEmail({
      to: "user@example.com",
      code: CODE,
      expiresInMinutes: 10,
      phone: PHONE,
    });

    expect(result).toEqual({
      sent: false,
      warning: "Email was not sent (email is not configured).",
      code: "EMAIL_CONFIGURATION_REQUIRED",
    });
  });

  it("still returns the email result when the WhatsApp call throws", async () => {
    sendPasswordResetOtpWhatsApp.mockRejectedValue(new Error("boom"));

    const result = await sendPasswordResetOtpEmail({
      to: "user@example.com",
      code: CODE,
      expiresInMinutes: 10,
      phone: PHONE,
    });

    expect(result).toEqual({ sent: true });
  });

  it("logs the WhatsApp notice without the code, phone, or email", async () => {
    sendPasswordResetOtpWhatsApp.mockResolvedValue({ status: "skipped", reason: "blank" });

    await sendPasswordResetOtpEmail({ to: "user@example.com", code: CODE, expiresInMinutes: 10 });

    const logged = logSpy.mock.calls.map((call: unknown[]) => String(call[0])).join("\n");
    expect(logged).toContain("whatsapp_notice");
    expect(logged).toContain("password_reset");
    expect(logged).toContain("blank");
    expect(logged).not.toContain(CODE);
    expect(logged).not.toContain("user@example.com");
    expect(logged).not.toContain(PHONE);
  });
});

describe("sendPasswordChangedNotificationEmail", () => {
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    sendCompanyEmail.mockReset();
    sendPasswordResetOtpWhatsApp.mockReset();
    sendPasswordChangedWhatsApp.mockReset();
    sendCompanyEmail.mockResolvedValue(DELIVERED);
    sendPasswordChangedWhatsApp.mockResolvedValue({ status: "sent" });
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  it("returns the email result and sends WhatsApp with the admin flag", async () => {
    const result = await sendPasswordChangedNotificationEmail({
      to: "user@example.com",
      changedByAdmin: true,
      phone: PHONE,
      name: "Moiz",
    });

    expect(result).toEqual({ sent: true });
    expect(result).not.toHaveProperty("whatsapp");
    expect(sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "user@example.com",
        subject: "Your Amekit Sales and Collect password was updated",
        text: expect.stringContaining("Your company administrator reset your Amekit Sales and Collect password."),
      }),
    );
    expect(sendPasswordChangedWhatsApp).toHaveBeenCalledWith({
      phone: PHONE,
      name: "Moiz",
      companyName: "",
    });
  });

  it("routes through the user's company when tenantId is known, with platform fallback", async () => {
    await sendPasswordChangedNotificationEmail({ to: "user@example.com", tenantId: "tenant-a" });

    const input = sendCompanyEmail.mock.calls[0][0];
    expect(input.lane).toBe("system");
    expect(input.tenantId).toBe("tenant-a");
  });

  it("uses the self-service copy when not changed by an admin", async () => {
    await sendPasswordChangedNotificationEmail({ to: "user@example.com" });

    expect(sendCompanyEmail.mock.calls[0][0].text).toContain("Your Amekit Sales and Collect password was changed successfully.");
    expect(sendPasswordChangedWhatsApp).toHaveBeenCalledWith({
      phone: undefined,
      name: "",
      companyName: "",
    });
  });

  it("returns the email result unchanged when WhatsApp fails", async () => {
    sendPasswordChangedWhatsApp.mockResolvedValue({
      status: "failed",
      warning: "WhatsApp message could not be sent.",
    });

    const result = await sendPasswordChangedNotificationEmail({
      to: "user@example.com",
      phone: PHONE,
    });

    expect(result).toEqual({ sent: true });
  });

  it("still returns the email result when the WhatsApp call throws", async () => {
    sendPasswordChangedWhatsApp.mockRejectedValue(new Error("boom"));

    const result = await sendPasswordChangedNotificationEmail({
      to: "user@example.com",
      phone: PHONE,
    });

    expect(result).toEqual({ sent: true });
  });
});
