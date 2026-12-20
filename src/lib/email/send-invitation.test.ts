import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/email-center/send", () => ({
  sendCompanyEmail: vi.fn(),
}));

vi.mock("@/lib/whatsapp/client", () => ({
  sendInviteWhatsApp: vi.fn(),
}));

import { sendCompanyEmail } from "@/lib/email-center/send";
import { sendInviteWhatsApp } from "@/lib/whatsapp/client";
import { sendInvitationEmail } from "./send-invitation";

const DELIVERED = {
  ok: true as const,
  messageId: "msg-1",
  providerMessageId: "re_1",
  rfcMessageId: "<1@x>",
  transport: "resend" as const,
  connectionKey: "managed_send",
  usedPlatformFallback: false,
};

const baseInput = {
  to: "invitee@example.com",
  companyName: "Acme Traders",
  acceptPath: "/accept-invitation/tok_abc123",
  expiresAt: "2026-10-16T12:30:00.000Z",
};

describe("sendInvitationEmail", () => {
  beforeEach(() => {
    vi.mocked(sendCompanyEmail).mockReset();
    vi.mocked(sendInviteWhatsApp).mockReset();
    vi.mocked(sendCompanyEmail).mockResolvedValue(DELIVERED);
    vi.mocked(sendInviteWhatsApp).mockResolvedValue({ status: "sent", wamid: "wamid.1" });
  });

  it("sends the email with the existing copy and returns sent plus whatsapp", async () => {
    const result = await sendInvitationEmail({ ...baseInput, phone: "03001234567", role: "staff" });

    expect(result).toEqual({ sent: true, whatsapp: { status: "sent", wamid: "wamid.1" } });
    expect(sendCompanyEmail).toHaveBeenCalledTimes(1);
    const mail = vi.mocked(sendCompanyEmail).mock.calls[0][0];
    expect(mail.to).toBe("invitee@example.com");
    expect(mail.subject).toBe("Amekit Sales and Collect: Set up your account for Acme Traders");
    expect(mail.text).toContain("expires 2026-10-16 12:30");
    expect(mail.text).toContain("/accept-invitation/tok_abc123");
    expect(mail.html).toContain("Set up account");
    expect(mail.html).not.toContain("Team invitation");
  });

  it("uses the system lane and routes through the company when tenantId is given", async () => {
    await sendInvitationEmail({ ...baseInput, tenantId: "tenant-a" });

    const mail = vi.mocked(sendCompanyEmail).mock.calls[0][0];
    expect(mail.lane).toBe("system");
    expect(mail.tenantId).toBe("tenant-a");
    expect(mail.purpose).toBe("invitation");
  });

  it("never sends an invitation on the manual or automation lanes", async () => {
    await sendInvitationEmail(baseInput);

    const mail = vi.mocked(sendCompanyEmail).mock.calls[0][0];
    expect(["manual", "automation"]).not.toContain(mail.lane);
  });

  it("passes the last accept path segment as the token and forwards phone and role", async () => {
    await sendInvitationEmail({ ...baseInput, phone: "03001234567", role: "admin" });

    expect(sendInviteWhatsApp).toHaveBeenCalledWith({
      phone: "03001234567",
      companyName: "Acme Traders",
      role: "admin",
      token: "tok_abc123",
      tenantId: undefined,
    });
  });

  it("keeps email sent when WhatsApp returns failed, and still includes whatsapp", async () => {
    vi.mocked(sendInviteWhatsApp).mockResolvedValue({
      status: "failed",
      warning: "This number is not reachable on WhatsApp.",
    });

    const result = await sendInvitationEmail({ ...baseInput, phone: "03001234567" });

    expect(result).toEqual({
      sent: true,
      whatsapp: { status: "failed", warning: "This number is not reachable on WhatsApp." },
    });
  });

  it("keeps email sent when the WhatsApp call throws", async () => {
    vi.mocked(sendInviteWhatsApp).mockRejectedValue(new Error("boom"));

    const result = await sendInvitationEmail({ ...baseInput, phone: "03001234567" });

    expect(result.sent).toBe(true);
    expect(result.whatsapp).toEqual({
      status: "failed",
      warning: "WhatsApp message could not be sent.",
    });
  });

  it("reports a skipped WhatsApp notice without changing the email result", async () => {
    vi.mocked(sendInviteWhatsApp).mockResolvedValue({ status: "skipped", reason: "blank" });

    const result = await sendInvitationEmail(baseInput);

    expect(result).toEqual({ sent: true, whatsapp: { status: "skipped", reason: "blank" } });
  });

  it("maps a not-configured route to the copy-link warning and still returns whatsapp", async () => {
    vi.mocked(sendCompanyEmail).mockResolvedValue({
      ok: false,
      messageId: null,
      code: "EMAIL_CONFIGURATION_REQUIRED",
      message: "Email is not configured. Ask an administrator to set up email sending.",
      retryable: false,
    });

    const result = await sendInvitationEmail({ ...baseInput, phone: "03001234567" });

    expect(result).toEqual({
      sent: false,
      warning: "Email was not sent (email is not configured). Copy the invitation link instead.",
      whatsapp: { status: "sent", wamid: "wamid.1" },
    });
  });

  it("appends the copy-link hint to other email failures and still attempts WhatsApp", async () => {
    vi.mocked(sendCompanyEmail).mockResolvedValue({
      ok: false,
      messageId: "msg-2",
      code: "EMAIL_TRANSPORT_FAILED",
      message: "Email could not be sent (network down).",
      retryable: true,
    });

    const result = await sendInvitationEmail(baseInput);

    expect(result).toEqual({
      sent: false,
      warning: "Email could not be sent (network down). Copy the invitation link instead.",
      whatsapp: { status: "sent", wamid: "wamid.1" },
    });
    expect(sendInviteWhatsApp).toHaveBeenCalledTimes(1);
  });
});
