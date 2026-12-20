import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendCompanyEmail = vi.fn();
const sendSignupOtpWhatsApp = vi.fn();

vi.mock("@/lib/email-center/send", () => ({
  sendCompanyEmail: (...args: unknown[]) => sendCompanyEmail(...args),
}));

vi.mock("@/lib/whatsapp/client", () => ({
  sendSignupOtpWhatsApp: (...args: unknown[]) => sendSignupOtpWhatsApp(...args),
}));

import { sendSignupOtpEmail } from "./send-signup-otp";

const EMAIL = "owner@example.com";
const CODE = "482913";
const PHONE = "03001234567";

const DELIVERED = {
  ok: true,
  messageId: "msg-1",
  providerMessageId: "re_1",
  rfcMessageId: "<1@x>",
  transport: "resend",
  connectionKey: "platform_resend_send",
  usedPlatformFallback: true,
};

describe("sendSignupOtpEmail", () => {
  let infoSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    sendCompanyEmail.mockReset();
    sendSignupOtpWhatsApp.mockReset();
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    infoSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it("sends email on the system lane with no tenant, and WhatsApp with the code and phone", async () => {
    vi.stubEnv("NODE_ENV", "production");
    sendCompanyEmail.mockResolvedValue(DELIVERED);
    sendSignupOtpWhatsApp.mockResolvedValue({ status: "sent", wamid: "wamid.1" });

    const result = await sendSignupOtpEmail(EMAIL, CODE, PHONE);

    expect(result).toEqual({ delivered: true, devMode: false });
    expect(sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        lane: "system",
        tenantId: undefined,
        to: EMAIL,
        subject: "Your Amekit Sales and Collect verification code",
      }),
    );
    expect(sendSignupOtpWhatsApp).toHaveBeenCalledWith(PHONE, CODE);
  });

  it("never routes sign-up OTP through the quota lanes", async () => {
    vi.stubEnv("NODE_ENV", "production");
    sendCompanyEmail.mockResolvedValue(DELIVERED);
    sendSignupOtpWhatsApp.mockResolvedValue({ status: "skipped", reason: "blank" });

    await sendSignupOtpEmail(EMAIL, CODE);

    const input = sendCompanyEmail.mock.calls[0][0] as { lane: string };
    expect(input.lane).toBe("system");
    expect(["manual", "automation"]).not.toContain(input.lane);
  });

  it("still succeeds when WhatsApp fails, and does not log the code", async () => {
    vi.stubEnv("NODE_ENV", "production");
    sendCompanyEmail.mockResolvedValue(DELIVERED);
    sendSignupOtpWhatsApp.mockResolvedValue({
      status: "failed",
      warning: "WhatsApp message could not be sent.",
    });

    const result = await sendSignupOtpEmail(EMAIL, CODE, PHONE);

    expect(result).toEqual({ delivered: true, devMode: false });
    const logged = [...infoSpy.mock.calls, ...warnSpy.mock.calls]
      .map((call) => call.join(" "))
      .join("\n");
    expect(logged).not.toContain(CODE);
    expect(logged).toContain("signup_otp_whatsapp");
    expect(logged).toContain("failed");
  });

  it("treats a missing phone as null for WhatsApp", async () => {
    vi.stubEnv("NODE_ENV", "production");
    sendCompanyEmail.mockResolvedValue(DELIVERED);
    sendSignupOtpWhatsApp.mockResolvedValue({ status: "skipped", reason: "blank" });

    const result = await sendSignupOtpEmail(EMAIL, CODE);

    expect(result).toEqual({ delivered: true, devMode: false });
    expect(sendSignupOtpWhatsApp).toHaveBeenCalledWith(null, CODE);
  });

  it("throws in production when email fails, even if WhatsApp succeeds", async () => {
    vi.stubEnv("NODE_ENV", "production");
    sendCompanyEmail.mockResolvedValue({
      ok: false,
      messageId: null,
      code: "EMAIL_TRANSPORT_FAILED",
      message: "Email could not be sent (boom).",
      retryable: true,
    });
    sendSignupOtpWhatsApp.mockResolvedValue({ status: "sent" });

    await expect(sendSignupOtpEmail(EMAIL, CODE, PHONE)).rejects.toThrow(
      "Email could not be sent (boom).",
    );
  });

  it("returns devMode in development when email fails and prints the code", async () => {
    vi.stubEnv("NODE_ENV", "development");
    sendCompanyEmail.mockResolvedValue({
      ok: false,
      messageId: null,
      code: "EMAIL_CONFIGURATION_REQUIRED",
      message: "Email was not sent (email is not configured).",
      retryable: false,
    });
    sendSignupOtpWhatsApp.mockResolvedValue({ status: "skipped", reason: "disabled" });

    const result = await sendSignupOtpEmail(EMAIL, CODE);

    expect(result).toEqual({
      delivered: false,
      devMode: true,
      warning: "Email was not sent (email is not configured).",
    });
    const printed = infoSpy.mock.calls.map((call: unknown[]) => call.join(" ")).join("\n");
    expect(printed).toContain(CODE);
  });

  it("does not print the code in development when WhatsApp failed", async () => {
    vi.stubEnv("NODE_ENV", "development");
    sendCompanyEmail.mockResolvedValue({
      ok: false,
      messageId: null,
      code: "EMAIL_CONFIGURATION_REQUIRED",
      message: "Email was not sent (email is not configured).",
      retryable: false,
    });
    sendSignupOtpWhatsApp.mockResolvedValue({
      status: "failed",
      warning: "WhatsApp message could not be sent.",
    });

    const result = await sendSignupOtpEmail(EMAIL, CODE, PHONE);

    expect(result).toMatchObject({ delivered: false, devMode: true });
    const logged = [...infoSpy.mock.calls, ...warnSpy.mock.calls]
      .map((call) => call.join(" "))
      .join("\n");
    expect(logged).not.toContain(CODE);
  });
});
