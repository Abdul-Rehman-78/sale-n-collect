import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendCompanyEmail = vi.fn();
const sendWelcomeWhatsApp = vi.fn();

vi.mock("@/lib/email-center/send", () => ({
  sendCompanyEmail: (...args: unknown[]) => sendCompanyEmail(...args),
}));

vi.mock("@/lib/whatsapp/client", () => ({
  sendWelcomeWhatsApp: (...args: unknown[]) => sendWelcomeWhatsApp(...args),
}));

import { sendOnboardingWelcomeEmail } from "./send-onboarding-welcome";

const DELIVERED = {
  ok: true,
  messageId: "msg-1",
  providerMessageId: "re_1",
  rfcMessageId: "<1@x>",
  transport: "resend",
  connectionKey: "platform_resend_send",
  usedPlatformFallback: true,
};

const EMAIL_FAILED = {
  ok: false,
  messageId: null,
  code: "EMAIL_TRANSPORT_FAILED",
  message: "Email could not be sent (boom).",
  retryable: true,
};

const baseInput = {
  to: "owner@example.com",
  name: "Ayesha",
  companyName: "Acme Traders",
};

describe("sendOnboardingWelcomeEmail", () => {
  const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;

  beforeEach(() => {
    sendCompanyEmail.mockReset();
    sendWelcomeWhatsApp.mockReset();
    sendCompanyEmail.mockResolvedValue(DELIVERED);
    sendWelcomeWhatsApp.mockResolvedValue({ status: "skipped", reason: "blank" });
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
  });

  it("returns the delivery result on the system lane", async () => {
    const result = await sendOnboardingWelcomeEmail(baseInput);

    expect(result).toEqual({ sent: true });
    expect(sendCompanyEmail).toHaveBeenCalledTimes(1);
    expect(sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        lane: "system",
        to: "owner@example.com",
        subject: "You're all set on Amekit Sales and Collect",
      }),
    );
  });

  it("routes through the company when the company that was just created is passed", async () => {
    await sendOnboardingWelcomeEmail({ ...baseInput, tenantId: "tenant-new" });

    expect(sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({ lane: "system", tenantId: "tenant-new" }),
    );
  });

  it("uses the pending approval subject when pendingApproval is true", async () => {
    await sendOnboardingWelcomeEmail({ ...baseInput, pendingApproval: true });

    expect(sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({ subject: "Welcome to Amekit Sales and Collect — Acme Traders" }),
    );
  });

  it("passes name, company, pendingApproval and phone to WhatsApp", async () => {
    await sendOnboardingWelcomeEmail({
      ...baseInput,
      pendingApproval: true,
      phone: "+923001234567",
    });

    expect(sendWelcomeWhatsApp).toHaveBeenCalledWith({
      phone: "+923001234567",
      name: "Ayesha",
      companyName: "Acme Traders",
      pendingApproval: true,
      tenantId: undefined,
    });
  });

  it("still calls WhatsApp when phone is omitted (client treats it as blank)", async () => {
    await sendOnboardingWelcomeEmail(baseInput);

    expect(sendWelcomeWhatsApp).toHaveBeenCalledWith(
      expect.objectContaining({ phone: undefined, name: "Ayesha" }),
    );
  });

  it("returns sent true when WhatsApp reports failed", async () => {
    sendWelcomeWhatsApp.mockResolvedValue({
      status: "failed",
      warning: "WhatsApp message could not be sent.",
    });

    const result = await sendOnboardingWelcomeEmail({ ...baseInput, phone: "03001234567" });

    expect(result).toEqual({ sent: true });
    expect(sendWelcomeWhatsApp).toHaveBeenCalledTimes(1);
  });

  it("returns the email failure unchanged when WhatsApp also fails", async () => {
    sendCompanyEmail.mockResolvedValue(EMAIL_FAILED);
    sendWelcomeWhatsApp.mockResolvedValue({
      status: "failed",
      warning: "WhatsApp message could not be sent.",
    });

    const result = await sendOnboardingWelcomeEmail({ ...baseInput, phone: "03001234567" });

    expect(result).toEqual({
      sent: false,
      warning: "Email could not be sent (boom).",
      code: "EMAIL_TRANSPORT_FAILED",
    });
  });

  it("does not let a thrown WhatsApp error change the email result", async () => {
    sendWelcomeWhatsApp.mockRejectedValue(new Error("network down"));

    const result = await sendOnboardingWelcomeEmail({ ...baseInput, phone: "03001234567" });

    expect(result).toEqual({ sent: true });
    expect(console.warn).toHaveBeenCalled();
  });

  it("does not return the WhatsApp notice", async () => {
    sendWelcomeWhatsApp.mockResolvedValue({ status: "sent", wamid: "wamid.1" });

    const result = await sendOnboardingWelcomeEmail({ ...baseInput, phone: "03001234567" });

    expect(result).toEqual({ sent: true });
    expect(result).not.toHaveProperty("whatsapp");
  });
});
