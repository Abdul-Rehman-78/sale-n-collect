import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCompanySettings: vi.fn(),
  states: [] as unknown[],
}));

vi.mock("@/lib/email-center/store", () => ({
  createEmailCenterStores: () => ({
    settings: { getCompanySettings: (...args: unknown[]) => mocks.getCompanySettings(...args) },
    connections: { listConnectionStates: async () => mocks.states },
  }),
}));

import { resolveCompanySendIdentity } from "./company-send-identity";

const SETTINGS = {
  tenantId: "tenant-a",
  managementMode: "admin_managed" as const,
  allowGmailOAuth: false,
  allowReadyRouteSelection: false,
  senderName: "Acme Traders",
  senderEmail: "billing@acme.com",
  replyTo: "accounts@acme.com",
  defaultCc: [],
  defaultBcc: [],
  signature: "",
  syncLookbackMinutes: 60,
  syncKeywords: [],
  activeSendKey: "resend_send",
  updatedBy: "",
  updatedAt: "",
};

const OWN_ROUTE = [{ tenantId: "tenant-a", connectionKey: "resend_send", capabilities: ["send"], active: true }];

describe("resolveCompanySendIdentity on managed sending", () => {
  beforeEach(() => {
    mocks.states = [];
  });

  it("replies to the platform From address when the company has no send route of its own", async () => {
    mocks.getCompanySettings.mockResolvedValue({ ...SETTINGS, senderEmail: "", replyTo: "" });
    const identity = await resolveCompanySendIdentity({ tenantId: "tenant-a", companyName: "Acme" });
    expect(identity.replyTo).toBe(identity.from);
  });
});

describe("resolveCompanySendIdentity (Reply-To regression)", () => {
  const originalFrom = process.env.EMAIL_FROM;

  beforeEach(() => {
    mocks.states = OWN_ROUTE;
    mocks.getCompanySettings.mockReset();
    delete process.env.EMAIL_FROM;
  });

  afterEach(() => {
    if (originalFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = originalFrom;
  });

  it("sets Reply-To to the company reply-to, never to the From address", async () => {
    mocks.getCompanySettings.mockResolvedValue(SETTINGS);

    const identity = await resolveCompanySendIdentity({ tenantId: "tenant-a" });

    expect(identity.from).toBe("billing@acme.com");
    expect(identity.replyTo).toBe("accounts@acme.com");
    expect(identity.replyTo).not.toBe(identity.from);
  });

  it("falls back to the company sender address for Reply-To when no reply-to is set", async () => {
    mocks.getCompanySettings.mockResolvedValue({ ...SETTINGS, replyTo: "" });

    const identity = await resolveCompanySendIdentity({ tenantId: "tenant-a" });

    expect(identity.from).toBe("billing@acme.com");
    expect(identity.replyTo).not.toBe(identity.from);
  });

  it("uses the platform From for a public mail sender and keeps the company reply-to", async () => {
    process.env.EMAIL_FROM = "Amekit Sales and Collect <hi@moizdev.tech>";
    mocks.getCompanySettings.mockResolvedValue({ ...SETTINGS, senderEmail: "owner@gmail.com" });

    const identity = await resolveCompanySendIdentity({ tenantId: "tenant-a" });

    expect(identity.from).toBe("hi@moizdev.tech");
    expect(identity.replyTo).toBe("accounts@acme.com");
  });

  it("builds the display line the preview shows from the same identity", async () => {
    mocks.getCompanySettings.mockResolvedValue(SETTINGS);

    const identity = await resolveCompanySendIdentity({ tenantId: "tenant-a", companyName: "Acme" });

    expect(identity.fromName).toBe("Acme Traders");
    expect(identity.fromLine).toBe("Acme Traders <billing@acme.com>");
  });

  it("applies a teammate From override and still keeps Reply-To off the From address", async () => {
    mocks.getCompanySettings.mockResolvedValue(SETTINGS);

    const identity = await resolveCompanySendIdentity({
      tenantId: "tenant-a",
      fromOverride: "ali@acme.com",
    });

    expect(identity.from).toBe("ali@acme.com");
    expect(identity.replyTo).not.toBe(identity.from);
  });

  it("falls back to the platform identity when the settings read fails, and never uses the From as Reply-To", async () => {
    mocks.getCompanySettings.mockRejectedValue(new Error("db down"));

    const identity = await resolveCompanySendIdentity({ tenantId: "tenant-a" });

    expect(identity.from).toBe("hi@moizdev.tech");
    expect(identity.replyTo).toBe("support@salesandcollect.com");
    expect(identity.replyTo).not.toBe(identity.from);
  });

  it("reads the company settings row of the requested tenant only", async () => {
    mocks.getCompanySettings.mockResolvedValue(SETTINGS);

    await resolveCompanySendIdentity({ tenantId: "tenant-b" });

    expect(mocks.getCompanySettings).toHaveBeenCalledWith("tenant-b");
  });
});
