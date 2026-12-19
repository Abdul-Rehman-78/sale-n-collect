import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSessionPermissions: vi.fn(),
  currentTenantId: vi.fn(),
  assertMessageTemplateGrant: vi.fn(),
  getMessageTemplateGrants: vi.fn(async (_tenantId: string) => ["document-followup"] as string[]),
  buildDocumentFollowupEmailPackage: vi.fn(),
  getDocumentByRoute: vi.fn(),
  resolveCompanyForDocument: vi.fn(),
  resolveCompanyForTenant: vi.fn(),
  partyFind: vi.fn(),
  lineFind: vi.fn(),
  documentFindUnique: vi.fn(),
  documentFindMany: vi.fn(),
  receivableFindMany: vi.fn(async (...args: unknown[]) => { void args; return []; }),
  loadTenantEmailSettings: vi.fn(),
  loadCustomTemplates: vi.fn(async () => ({})),
  buildTemplateContext: vi.fn(),
  buildDefaultEmailDraft: vi.fn(),
  sendBrandedDocumentEmailNow: vi.fn(),
  loadDocumentPdfAttachment: vi.fn(),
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
  getMessageTemplateGrants: (tenantId: string) => mocks.getMessageTemplateGrants(tenantId),
}));

vi.mock("@/lib/document-email/followup-shell/build", () => ({
  buildDocumentFollowupEmailPackage: (...args: unknown[]) => mocks.buildDocumentFollowupEmailPackage(...args),
  buildDocumentFollowupPreviewHtml: vi.fn(async () => "<html></html>"),
}));

vi.mock("@/actions/documents", () => ({
  getDocumentByRoute: (...args: unknown[]) => mocks.getDocumentByRoute(...args),
}));

vi.mock("@/lib/company-context", () => ({
  resolveCompanyForDocument: (...args: unknown[]) => mocks.resolveCompanyForDocument(...args),
  resolveCompanyForTenant: (...args: unknown[]) => mocks.resolveCompanyForTenant(...args),
}));

vi.mock("@/lib/db", () => ({
  db: {
    party: { findFirst: (...args: unknown[]) => mocks.partyFind(...args) },
    documentLine: { findMany: (...args: unknown[]) => mocks.lineFind(...args) },
    document: {
      findUnique: (...args: unknown[]) => mocks.documentFindUnique(...args),
      findMany: (...args: unknown[]) => mocks.documentFindMany(...args),
    },
    receivable: { findMany: (...args: unknown[]) => mocks.receivableFindMany(...args) },
  },
}));

vi.mock("@/lib/document-email/settings-store", () => ({
  loadTenantEmailSettings: () => mocks.loadTenantEmailSettings(),
  loadCustomTemplates: () => mocks.loadCustomTemplates(),
}));

vi.mock("@/lib/document-email/context", () => ({
  buildTemplateContext: (...args: unknown[]) => mocks.buildTemplateContext(...args),
}));

vi.mock("@/lib/document-email/send-document-email", () => ({
  buildDefaultEmailDraft: (...args: unknown[]) => mocks.buildDefaultEmailDraft(...args),
  loadDocumentPdfAttachment: (...args: unknown[]) => mocks.loadDocumentPdfAttachment(...args),
  sendBrandedDocumentEmailNow: (...args: unknown[]) => mocks.sendBrandedDocumentEmailNow(...args),
}));

vi.mock("@/lib/email/company-send-identity", () => ({
  resolveCompanySendIdentity: vi.fn(async () => ({
    from: "billing@acme.com",
    fromName: "Acme",
    replyTo: "accounts@acme.com",
    fromLine: "Acme <billing@acme.com>",
  })),
}));

vi.mock("@/lib/resolve-invoice-footer", () => ({
  resolveInvoiceFooter: vi.fn(async () => ({ landline: "", phone: "", address: "", email: "", notes: "" })),
}));

vi.mock("@/lib/app-settings", () => ({
  getAppSetting: vi.fn(async () => null),
  INVOICE_LOGO_KEY: "invoice_logo_url",
}));

vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaTemplateApproval: vi.fn(async () => ({ state: "approved" })),
  getMetaTemplateApprovalForWaba: vi.fn(async () => ({ state: "approved" })),
  getMetaMessageTemplateDefinition: vi.fn(async () => null),
}));

vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: vi.fn(async () => ({ status: "skipped", reason: "platform_disabled" })),
}));

import { getBrandedDocumentSendDraft, sendBrandedDocumentEmail } from "./branded-document-send";

const COMPANY = {
  name: "Acme",
  ntn: "1234567",
  strn: "",
  address: "Lahore",
  province: "Punjab",
  phone: "03001234567",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSessionPermissions.mockResolvedValue({
    user: { id: "user-42" },
    permissions: new Set(["settings.email.send"]),
  });
  mocks.currentTenantId.mockResolvedValue("tenant-a");
  mocks.assertMessageTemplateGrant.mockResolvedValue(undefined);
  mocks.getDocumentByRoute.mockResolvedValue({
    id: "doc-1",
    number: "SI-001",
    partyId: "party-1",
    grandTotal: 1000,
    type: "sale_invoice",
    date: "2026-01-01",
  });
  mocks.documentFindMany.mockResolvedValue([]);
  mocks.documentFindUnique.mockImplementation(async (opts: { where?: { id?: string } }) => {
    if (opts?.where?.id !== "doc-1") return null;
    return {
      id: "doc-1",
      number: "SI-001",
      partyId: "party-1",
      grandTotal: 1000,
      type: "sale_invoice",
      date: "2026-01-01",
      lines: [],
    };
  });
  mocks.resolveCompanyForDocument.mockResolvedValue(COMPANY);
  mocks.resolveCompanyForTenant.mockResolvedValue(COMPANY);
  mocks.partyFind.mockResolvedValue({ name: "Buyer", email: "b@example.com", phone: "03001234567" });
  mocks.lineFind.mockResolvedValue([]);
  mocks.loadTenantEmailSettings.mockResolvedValue({
    senderName: "Acme",
    senderEmail: "billing@acme.com",
    replyTo: "",
    defaultCc: "",
    defaultBcc: "",
    signature: "",
    bankDetails: "",
  });
  mocks.buildTemplateContext.mockReturnValue({ company_name: "Acme", invoice_number: "SI-001" });
  mocks.buildDocumentFollowupEmailPackage.mockResolvedValue({
    subject: "Invoice SI-001",
    html: '<!DOCTYPE html><html><body><img src="cid:jadeedx-services-logo"> Acme</body></html>',
    text: "Hello",
    attachments: [{ filename: "logo.png", content: Buffer.from(""), contentId: "jadeedx-services-logo" }],
  });
  mocks.loadDocumentPdfAttachment.mockResolvedValue({
    filename: "SI-001_Buyer.pdf",
    content: Buffer.from("pdf"),
  });
  mocks.sendBrandedDocumentEmailNow.mockResolvedValue({
    ok: true,
    message: "Email sent with PDF attachment.",
    logId: "log-1",
  });
});

describe("sendBrandedDocumentEmail", () => {
  it("builds HTML package from middleHtml and footer, then delivers email", async () => {
    const result = await sendBrandedDocumentEmail({
      documentType: "sale_invoice",
      documentId: "doc-1",
      clientIdempotencyKey: "client-key-1",
      mode: "html",
      to: "buyer@example.com",
      subject: "Invoice SI-001",
      middleHtml: "<p>Hello buyer</p>",
      footer: {
        name: "Acme",
        ntn: "1234567",
        address: "Lahore",
        province: "Punjab",
        phone: "03001234567",
      },
    });

    expect(mocks.buildDocumentFollowupEmailPackage).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "html",
        middleHtml: "<p>Hello buyer</p>",
        footer: expect.objectContaining({ name: "Acme", ntn: "1234567" }),
      }),
    );
    expect(mocks.sendBrandedDocumentEmailNow).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: "manual:user-42:client-key-1",
        emailPackage: expect.objectContaining({
          html: expect.stringContaining("cid:jadeedx-services-logo"),
        }),
        preload: expect.objectContaining({
          doc: { id: "doc-1", number: "SI-001", partyId: "party-1" },
          partyName: "Buyer",
          pdfAttachment: expect.objectContaining({ filename: "SI-001_Buyer.pdf" }),
        }),
      }),
    );
    expect(result).toEqual({ ok: true, message: "Email sent with PDF attachment." });
  });

  it("rejects ungranted tenants", async () => {
    mocks.getMessageTemplateGrants.mockResolvedValueOnce([]);

    const result = await sendBrandedDocumentEmail({
      documentType: "sale_invoice",
      documentId: "doc-1",
      clientIdempotencyKey: "client-key-2",
      mode: "html",
      to: "buyer@example.com",
      subject: "S",
      middleHtml: "<p>x</p>",
      footer: { name: "Acme", ntn: "1", address: "A", province: "P", phone: "1" },
    });

    expect(result.ok).toBe(false);
    expect(mocks.buildDocumentFollowupEmailPackage).not.toHaveBeenCalled();
  });
});

describe("getBrandedDocumentSendDraft", () => {
  it("loads a uuid document once and does not rebuild the default draft", async () => {
    const documentId = "7e9d6e31-9a03-461b-b69f-1dfb6df61c75";
    mocks.documentFindUnique.mockResolvedValueOnce({
      id: documentId,
      type: "sale_order",
      number: "SO-001",
      partyId: "party-1",
      grandTotal: 2500,
      date: "2026-04-01",
      lines: [{ id: "line-1" }],
    });

    const draft = await getBrandedDocumentSendDraft("sale_order", documentId);

    expect(mocks.documentFindUnique).toHaveBeenCalledTimes(1);
    expect(mocks.documentFindUnique).toHaveBeenCalledWith({
      where: { id: documentId },
      include: { lines: true },
    });
    expect(mocks.documentFindMany).not.toHaveBeenCalled();
    expect(mocks.lineFind).not.toHaveBeenCalled();
    expect(mocks.getDocumentByRoute).not.toHaveBeenCalled();
    expect(mocks.buildDefaultEmailDraft).not.toHaveBeenCalled();
    expect(draft.documentNumber).toBe("SO-001");
    expect(draft.to).toBe("b@example.com");
    expect(draft.previewHtml).toBe("<html></html>");
    expect(draft.footer.name).toBe("Acme");
    expect(draft.whatsapp.previewBody).toContain("This is your Document notice.");
    expect(draft.whatsapp.previewBody).toContain("Sale order number SO-001");
    expect(draft.whatsapp.previewBody).toContain("The due date is Not available.");
    expect(draft.whatsapp.previewBody).not.toContain("{{");
  });
});
