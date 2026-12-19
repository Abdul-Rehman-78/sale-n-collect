import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveCompanyWhatsAppSendingAccount = vi.fn();

vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: (...args: unknown[]) => resolveCompanyWhatsAppSendingAccount(...args),
}));

import { sendInviteWhatsApp, sendSignupOtpWhatsApp, sendWelcomeWhatsApp } from "./client";

describe("company WhatsApp send routing", () => {
  beforeEach(() => {
    resolveCompanyWhatsAppSendingAccount.mockReset();
    vi.stubEnv("WHATSAPP_ENABLED", "true");
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "platform-token");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "111");
    vi.stubEnv("WHATSAPP_LINK_URL_BASE", "https://app.example.com");
    vi.stubEnv("WHATSAPP_INVITES_ENABLED", "true");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("keeps signup OTP on the platform account", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: "wamid.otp" }] }), { status: 200 }),
    );
    const notice = await sendSignupOtpWhatsApp("03001234567", "123456", fetchImpl);
    expect(notice).toMatchObject({ status: "sent" });
    expect(resolveCompanyWhatsAppSendingAccount).not.toHaveBeenCalled();
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toMatchObject({ Authorization: "Bearer platform-token" });
  });

  it("sends a company invite from the company token without the platform invite flag", async () => {
    vi.stubEnv("WHATSAPP_ENABLED", "false");
    vi.stubEnv("WHATSAPP_INVITES_ENABLED", "false");
    resolveCompanyWhatsAppSendingAccount.mockResolvedValue({
      status: "ready",
      source: "own",
      accessToken: "company-token",
      phoneNumberId: "999",
      wabaId: "888",
      tenantId: "tenant-a",
    });
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: "wamid.inv" }] }), { status: 200 }),
    );
    const notice = await sendInviteWhatsApp(
      { phone: "03001234567", companyName: "Acme", role: "staff", token: "tok", tenantId: "tenant-a" },
      fetchImpl,
    );
    expect(notice).toMatchObject({ status: "sent", wamid: "wamid.inv" });
    expect(resolveCompanyWhatsAppSendingAccount).toHaveBeenCalledWith("tenant-a");
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toMatchObject({ Authorization: "Bearer company-token" });
  });

  it("does not call the company resolver for a platform template-test invite", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: "wamid.inv" }] }), { status: 200 }),
    );
    await sendInviteWhatsApp(
      { phone: "03001234567", companyName: "Acme", role: "staff", token: "tok" },
      fetchImpl,
    );
    expect(resolveCompanyWhatsAppSendingAccount).not.toHaveBeenCalled();
  });

  it("skips a welcome send when the company account is not ready", async () => {
    resolveCompanyWhatsAppSendingAccount.mockResolvedValue({ status: "skipped", reason: "company_not_ready" });
    const fetchImpl = vi.fn();
    const notice = await sendWelcomeWhatsApp(
      { phone: "03001234567", name: "Ayesha", companyName: "Acme", tenantId: "tenant-a" },
      fetchImpl,
    );
    expect(notice).toEqual({ status: "skipped", reason: "company_not_ready" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
