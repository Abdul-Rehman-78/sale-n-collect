import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSessionPermissions: vi.fn(),
  currentTenantId: vi.fn(),
  assertMessageTemplateGrant: vi.fn(),
  getAppSetting: vi.fn(),
  setAppSetting: vi.fn(),
  sendDocumentWhatsApp: vi.fn(),
  createEmailLogRow: vi.fn(),
}));

vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: () => mocks.requireSessionPermissions(),
  guardPermission: vi.fn(),
}));

vi.mock("@/lib/tenant-scope", () => ({
  currentTenantId: () => mocks.currentTenantId(),
}));

vi.mock("@/lib/superadmin/message-template-grants", () => ({
  assertMessageTemplateGrant: (...args: unknown[]) => mocks.assertMessageTemplateGrant(...args),
}));

vi.mock("@/lib/app-settings", () => ({
  getAppSetting: (...args: unknown[]) => mocks.getAppSetting(...args),
  setAppSetting: (...args: unknown[]) => mocks.setAppSetting(...args),
  INVOICE_LOGO_KEY: "invoice_logo_url",
}));

vi.mock("@/lib/whatsapp/send-document", () => ({
  sendDocumentWhatsApp: (...args: unknown[]) => mocks.sendDocumentWhatsApp(...args),
  isDocumentWhatsAppAllowed: () => true,
}));

vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaTemplateApproval: vi.fn(async () => ({ state: "approved" })),
  getMetaTemplateApprovalForWaba: vi.fn(async () => ({ state: "approved" })),
}));

vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: vi.fn(async () => ({ status: "skipped", reason: "platform_disabled" })),
}));

vi.mock("@/lib/document-email/queue", () => ({
  createEmailLogRow: (...args: unknown[]) => mocks.createEmailLogRow(...args),
}));

import { sendDocumentWhatsAppAction } from "./branded-document-send";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSessionPermissions.mockResolvedValue({
    user: { id: "user-42" },
    permissions: new Set(["settings.email.send"]),
  });
  mocks.currentTenantId.mockResolvedValue("tenant-a");
  mocks.assertMessageTemplateGrant.mockResolvedValue(undefined);
  mocks.getAppSetting.mockResolvedValue(null);
});

describe("sendDocumentWhatsAppAction", () => {
  it("returns PDF error without creating an email log row", async () => {
    mocks.sendDocumentWhatsApp.mockResolvedValue({
      ok: false,
      message: "Could not generate the document PDF for WhatsApp.",
    });

    const result = await sendDocumentWhatsAppAction({
      documentType: "sale_invoice",
      documentId: "doc-1",
      clientIdempotencyKey: "wa-key-1",
      phone: "03001234567",
    });

    expect(result.ok).toBe(false);
    expect(result.message).toContain("PDF");
    expect(mocks.createEmailLogRow).not.toHaveBeenCalled();
  });
});
