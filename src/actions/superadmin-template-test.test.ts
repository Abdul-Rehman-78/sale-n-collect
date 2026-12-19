import { beforeEach, describe, expect, it, vi } from "vitest";

const requireSuperadmin = vi.fn();
vi.mock("@/lib/auth/session", () => ({ requireSuperadmin: () => requireSuperadmin() }));

const sendSignupOtpEmail = vi.fn();
const sendPasswordResetOtpEmail = vi.fn();
vi.mock("@/lib/email/send-signup-otp", () => ({ sendSignupOtpEmail: (...a: unknown[]) => sendSignupOtpEmail(...a) }));
vi.mock("@/lib/email/send-password-reset", () => ({
  sendPasswordResetOtpEmail: (...a: unknown[]) => sendPasswordResetOtpEmail(...a),
  sendPasswordChangedNotificationEmail: vi.fn(),
}));
vi.mock("@/lib/email/send-invitation", () => ({ sendInvitationEmail: vi.fn() }));
vi.mock("@/lib/email/send-onboarding-welcome", () => ({ sendOnboardingWelcomeEmail: vi.fn() }));

const sendSignupOtpWhatsApp = vi.fn();
const sendWelcomeWhatsApp = vi.fn();
vi.mock("@/lib/whatsapp/client", () => ({
  sendSignupOtpWhatsApp: (...a: unknown[]) => sendSignupOtpWhatsApp(...a),
  sendPasswordResetOtpWhatsApp: vi.fn(),
  sendPasswordChangedWhatsApp: vi.fn(),
  sendInviteWhatsApp: vi.fn(),
  sendWelcomeWhatsApp: (...a: unknown[]) => sendWelcomeWhatsApp(...a),
}));

const lookupCompany = vi.fn();
const resolveTemplate = vi.fn();
const linkMetaAccount = vi.fn();
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: (...args: unknown[]) => lookupCompany(...args) }));
vi.mock("@/lib/templates/service", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/templates/service")>(), resolveEffectiveTemplate: (...args: unknown[]) => resolveTemplate(...args) }));
vi.mock("@/lib/whatsapp/template-account-links", () => ({ linkWhatsAppTemplateAccount: (...args: unknown[]) => linkMetaAccount(...args) }));

const sendCompanyEmail = vi.fn();
vi.mock("@/lib/email-center/send", () => ({ sendCompanyEmail: (...a: unknown[]) => sendCompanyEmail(...a) }));

const parsePkMobile = vi.fn();
vi.mock("@/lib/phone-pk", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/phone-pk")>()),
  parsePkMobile: (...a: unknown[]) => parsePkMobile(...a),
}));

vi.mock("@/lib/document-email/followup-shell/build", () => ({
  buildDocumentFollowupPreviewHtml: vi.fn(async () => "<!DOCTYPE html><html><body>preview</body></html>"),
}));

vi.mock("@/lib/superadmin/document-template-preview", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/superadmin/document-template-preview")>();
  return {
    ...actual,
    buildDocumentFollowupCatalogEmailPreview: vi.fn(async () => ({
      subject: "Invoice SI-0024",
      html: "<!DOCTYPE html><html><body>followup</body></html>",
      text: "Sample",
    })),
  };
});

vi.mock("@/lib/whatsapp/send-document", () => ({
  sendDocumentWhatsAppWithFixturePdf: vi.fn(),
  whatsappDocumentPdfFixtureBytes: vi.fn(() => Buffer.from("pdf")),
}));

const listCompanies = vi.fn();
const listTenantConfigs = vi.fn();
vi.mock("@/lib/db", () => ({ db: { company: { findFirst: async () => null, findMany: (...args: unknown[]) => listCompanies(...args) }, tenantTemplateConfig: { findMany: (...args: unknown[]) => listTenantConfigs(...args) } } }));
vi.mock("@/lib/tenant-scope", () => ({ PLATFORM_TENANT: "platform", runUnscoped: (fn: () => unknown) => fn() }));

import { getTemplateAssignmentCounts, getTemplateCompanyAssignments, linkSuperadminWhatsAppTemplate, listSuperadminTemplateOrganizations, sendTemplateTest } from "./superadmin-template-test";

const SAMPLE = { name: "Moiz", companyName: "Acme", role: "staff" as const };
const DOC_SAMPLE = {
  ...SAMPLE,
  documentNumber: "SI-0024",
  totalFormatted: "PKR 1,250,000",
  partyOrCompanyName: "Acme Traders (Pvt.) Ltd.",
};

describe("sendTemplateTest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireSuperadmin.mockResolvedValue({ id: `user-${Math.random()}` });
    vi.spyOn(console, "info").mockImplementation(() => {});
    parsePkMobile.mockImplementation((raw: string | undefined) => {
      const value = (raw ?? "").replace(/\s/g, "");
      if (!value) return { ok: true, blank: true, e164: "" };
      if (value.startsWith("03") && value.length >= 11) {
        return { ok: true, blank: false, e164: `92${value.slice(1)}` };
      }
      return { ok: false, message: "Enter a valid Pakistan mobile number (03xx)." };
    });
  });

  it("rejects callers that are not superadmins", async () => {
    requireSuperadmin.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(
      sendTemplateTest({ templateId: "email_signup_otp", email: "a@example.com", sample: SAMPLE }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(sendSignupOtpEmail).not.toHaveBeenCalled();
  });

  it("uses the tenant ID, not the company row ID, for the template scope selector", async () => {
    listCompanies.mockResolvedValue([{ id: "company-row", tenantId: "mab-tenant", name: "MAB", ntn: "", strn: "" }]);
    expect(await listSuperadminTemplateOrganizations()).toEqual([expect.objectContaining({ tenantId: "mab-tenant", companyName: "MAB" })]);
  });

  it("uses tenant IDs when displaying company template access", async () => {
    listCompanies.mockResolvedValue([{ id: "company-row", tenantId: "mab-tenant", name: "MAB", ntn: "" }]);
    listTenantConfigs.mockResolvedValue([{ tenantId: "mab-tenant", granted: false, overrideDefinition: null, updatedAt: null }]);
    expect(await getTemplateAssignmentCounts("wa_ai_handoff")).toEqual({ total: 1, granted: 0 });
    expect(await getTemplateCompanyAssignments("wa_ai_handoff")).toEqual([expect.objectContaining({ tenantId: "mab-tenant", granted: false })]);
  });

  it("requires superadmin authorization before linking a company number", async () => {
    requireSuperadmin.mockRejectedValue(new Error("unauthorized"));
    await expect(linkSuperadminWhatsAppTemplate({ templateId: "wa_ai_handoff", tenantId: "mab-tenant" })).rejects.toThrow("unauthorized");
    expect(linkMetaAccount).not.toHaveBeenCalled();
  });

  it("sends the email template through the real sender", async () => {
    sendPasswordResetOtpEmail.mockResolvedValue({ sent: true });
    const result = await sendTemplateTest({
      templateId: "email_password_reset_otp",
      email: "a@example.com",
      sample: SAMPLE,
    });
    expect(result).toMatchObject({ ok: true, channel: "email", status: "sent" });
    expect(sendPasswordResetOtpEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "a@example.com", expiresInMinutes: 10 }),
    );
  });

  it("sends document follow-up email without parsing a phone number", async () => {
    sendCompanyEmail.mockResolvedValue({ ok: true, messageId: "msg-1", providerMessageId: "re_1", rfcMessageId: "<1@x>", transport: "resend", connectionKey: "platform_resend_send", usedPlatformFallback: true });
    parsePkMobile.mockReturnValue({ ok: false, message: "should not run" });
    const result = await sendTemplateTest({
      templateId: "email_document_followup",
      email: "doc@example.com",
      sample: DOC_SAMPLE,
    });
    expect(result).toMatchObject({ ok: true, channel: "email", status: "sent" });
    expect(sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        lane: "system",
        purpose: "superadmin_template_test",
        to: "doc@example.com",
        html: expect.stringContaining("<!DOCTYPE html>"),
      }),
    );
    expect(parsePkMobile).not.toHaveBeenCalled();
  });

  it("requires a recipient email for email templates", async () => {
    const result = await sendTemplateTest({ templateId: "email_signup_otp", email: "", sample: SAMPLE });
    expect(result).toMatchObject({ ok: false, status: "failed" });
    expect(sendSignupOtpEmail).not.toHaveBeenCalled();
  });

  it("reports a skipped WhatsApp send with the reason", async () => {
    sendSignupOtpWhatsApp.mockResolvedValue({ status: "skipped", reason: "disabled" });
    const result = await sendTemplateTest({ templateId: "wa_signup_otp", phone: "03001234567", sample: SAMPLE });
    expect(result).toMatchObject({ ok: false, channel: "whatsapp", status: "skipped" });
    expect(result.message).toContain("turned off");
  });

  it("rejects an invalid WhatsApp number before calling Meta", async () => {
    const result = await sendTemplateTest({ templateId: "wa_signup_otp", phone: "0211111111", sample: SAMPLE });
    expect(result).toMatchObject({ ok: false, status: "failed" });
    expect(sendSignupOtpWhatsApp).not.toHaveBeenCalled();
  });

  it("routes a granted company test through the selected company", async () => {
    lookupCompany.mockResolvedValue({ name: "Acme" });
    resolveTemplate.mockResolvedValue({ granted: true });
    sendWelcomeWhatsApp.mockResolvedValue({ status: "sent" });
    const result = await sendTemplateTest({ templateId: "wa_welcome", tenantId: "tenant-a", phone: "03001234567", sample: SAMPLE });
    expect(result.ok).toBe(true);
    expect(resolveTemplate).toHaveBeenCalledWith("tenant-a", "wa_welcome");
    expect(sendWelcomeWhatsApp).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "tenant-a" }));
  });

  it("blocks company tests without a grant", async () => {
    lookupCompany.mockResolvedValue({ name: "Acme" });
    resolveTemplate.mockResolvedValue({ granted: false });
    const result = await sendTemplateTest({ templateId: "wa_welcome", tenantId: "tenant-b", phone: "03001234567", sample: SAMPLE });
    expect(result.ok).toBe(false);
    expect(sendWelcomeWhatsApp).not.toHaveBeenCalled();
  });

  it("keeps company-selected authentication tests on the platform sender", async () => {
    lookupCompany.mockResolvedValue({ name: "Acme" });
    sendSignupOtpWhatsApp.mockResolvedValue({ status: "sent" });
    const result = await sendTemplateTest({ templateId: "wa_signup_otp", tenantId: "tenant-a", phone: "03001234567", sample: SAMPLE });
    expect(result.ok).toBe(true);
    expect(sendSignupOtpWhatsApp).toHaveBeenCalledWith("923001234567", expect.any(String));
    expect(resolveTemplate).not.toHaveBeenCalled();
  });

  it("limits test sends per superadmin per minute", async () => {
    sendPasswordResetOtpEmail.mockResolvedValue({ sent: true });
    const userId = "limited-user";
    requireSuperadmin.mockResolvedValue({ id: userId });
    const input = { templateId: "email_password_reset_otp" as const, email: "a@example.com", sample: SAMPLE };
    for (let i = 0; i < 10; i += 1) {
      expect((await sendTemplateTest(input)).ok).toBe(true);
    }
    const blocked = await sendTemplateTest(input);
    expect(blocked).toMatchObject({ ok: false, status: "failed" });
    expect(blocked.message).toContain("Too many test sends");
  });
});
