import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDocumentByRoute: vi.fn(),
  loadTenantEmailSettings: vi.fn(),
  sendCompanyEmail: vi.fn(),
  resolveCompanySendIdentity: vi.fn(),
  createEmailLogRow: vi.fn(),
  findEmailLogByEventKey: vi.fn(),
  updateEmailLogStatus: vi.fn(),
  renderInvoicePdfWithChromium: vi.fn(),
  cookies: vi.fn(),
  partyFind: vi.fn(),
  logFind: vi.fn(),
  logFindMany: vi.fn(),
  requireTenantId: vi.fn(),
  resolveEffectiveTemplate: vi.fn(),
}));

vi.mock("@/lib/templates/service", () => ({
  resolveEffectiveTemplate: (...args: unknown[]) => mocks.resolveEffectiveTemplate(...args),
}));

vi.mock("@/actions/documents", () => ({
  getDocumentByRoute: (...args: unknown[]) => mocks.getDocumentByRoute(...args),
}));

vi.mock("@/lib/document-email/settings-store", () => ({
  loadTenantEmailSettings: () => mocks.loadTenantEmailSettings(),
  loadCustomTemplates: vi.fn(async () => ({})),
}));

vi.mock("@/lib/email-center/send", () => ({
  sendCompanyEmail: (...args: unknown[]) => mocks.sendCompanyEmail(...args),
}));

vi.mock("@/lib/email/company-send-identity", () => ({
  resolveCompanySendIdentity: (...args: unknown[]) => mocks.resolveCompanySendIdentity(...args),
}));

vi.mock("@/lib/tenant-scope", () => ({
  requireTenantId: (...args: unknown[]) => mocks.requireTenantId(...args),
}));

vi.mock("@/lib/document-email/queue", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/document-email/queue")>();
  return {
    ...actual,
    createEmailLogRow: (...args: unknown[]) => mocks.createEmailLogRow(...args),
    findEmailLogByEventKey: (...args: unknown[]) => mocks.findEmailLogByEventKey(...args),
    updateEmailLogStatus: (...args: unknown[]) => mocks.updateEmailLogStatus(...args),
  };
});

vi.mock("@/lib/invoice-pdf-chromium", () => ({
  renderInvoicePdfWithChromium: (...args: unknown[]) => mocks.renderInvoicePdfWithChromium(...args),
}));

vi.mock("next/headers", () => ({
  cookies: () => mocks.cookies(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    party: { findFirst: (...args: unknown[]) => mocks.partyFind(...args) },
    documentEmailLog: {
      findFirst: (...args: unknown[]) => mocks.logFind(...args),
      findMany: (...args: unknown[]) => mocks.logFindMany(...args),
    },
    documentLine: { findMany: vi.fn(async () => []) },
  },
}));

vi.mock("@/lib/company-context", () => ({
  resolveCompanyForDocument: vi.fn(async () => ({ name: "Acme Traders" })),
}));

import {
  buildDefaultEmailDraft,
  deliverDocumentEmail,
  documentEmailIdempotencyKey,
  processDocumentEmailQueue,
  retryDocumentEmailLog,
  sendBrandedDocumentEmailNow,
  teammateFromOverride,
} from "@/lib/document-email/send-document-email";

const TENANT = "tenant-a";

const DELIVERED = {
  ok: true,
  messageId: "msg-1",
  providerMessageId: "re_1",
  rfcMessageId: "<1@x>",
  transport: "resend",
  connectionKey: "resend_send",
  usedPlatformFallback: false,
};

const SETTINGS = {
  senderName: "Acme",
  senderEmail: "billing@acme.com",
  smtpHost: "",
  smtpPort: 587,
  smtpSecure: false,
  smtpUsername: "",
  useResendApi: true,
  replyTo: "accounts@acme.com",
  defaultCc: "",
  defaultBcc: "",
  signature: "",
  bankDetails: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireTenantId.mockResolvedValue(TENANT);
  mocks.resolveEffectiveTemplate.mockResolvedValue(null);
  mocks.loadTenantEmailSettings.mockResolvedValue(SETTINGS);
  mocks.resolveCompanySendIdentity.mockResolvedValue({
    from: "billing@acme.com",
    fromName: "Acme",
    replyTo: "accounts@acme.com",
    fromLine: "Acme <billing@acme.com>",
  });
  mocks.getDocumentByRoute.mockResolvedValue({
    id: "doc-1",
    number: "SI-001",
    partyId: "party-1",
  });
  mocks.partyFind.mockResolvedValue({ name: "Buyer Co" });
  mocks.cookies.mockResolvedValue({ get: () => ({ value: "session" }) });
  mocks.renderInvoicePdfWithChromium.mockResolvedValue(Buffer.alloc(2_500, 1));
  mocks.sendCompanyEmail.mockResolvedValue(DELIVERED);
  mocks.createEmailLogRow.mockResolvedValue({
    id: "log-1",
    status: "queued",
    attempts: 0,
    maxAttempts: 5,
    documentType: "sale_invoice",
    documentId: "doc-1",
    recipientTo: "buyer@example.com",
    recipientCc: "",
    recipientBcc: "",
    fromEmail: "billing@acme.com",
    subject: "Invoice",
    errorMessage: "",
  });
  mocks.findEmailLogByEventKey.mockResolvedValue(null);
  mocks.logFindMany.mockResolvedValue([]);
});

describe("sendBrandedDocumentEmailNow", () => {
  it("passes branded HTML with CID attachments to the gateway on the manual lane", async () => {
    const html =
      '<!DOCTYPE html><html><body>Hello <img src="cid:jadeedx-services-logo"> Acme Traders</body></html>';

    await sendBrandedDocumentEmailNow({
      tenantId: TENANT,
      userId: "user-1",
      eventKey: "manual:user-1:key-1",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: "buyer@example.com",
      cc: "",
      bcc: "",
      fromLogEmail: "billing@acme.com",
      emailPackage: {
        subject: "Invoice SI-001",
        html,
        text: "Hello",
        attachments: [
          {
            filename: "jadeedx-services-logo.png",
            content: Buffer.from("logo"),
            contentId: "jadeedx-services-logo",
          },
        ],
      },
    });

    expect(mocks.sendCompanyEmail).toHaveBeenCalledTimes(1);
    const mailArg = mocks.sendCompanyEmail.mock.calls[0][0];
    expect(mailArg.lane).toBe("manual");
    expect(mailArg.tenantId).toBe(TENANT);
    expect(mailArg.sentByUserId).toBe("user-1");
    expect(mailArg.html).toContain("cid:jadeedx-services-logo");
    expect(mailArg.html).toContain("Acme Traders");
    expect(mailArg.attachments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ filename: "jadeedx-services-logo.png", contentId: "jadeedx-services-logo" }),
      ]),
    );
  });

  it("links the send to the document id, not the route reference", async () => {
    await sendBrandedDocumentEmailNow({
      tenantId: TENANT,
      userId: "user-1",
      eventKey: "manual:user-1:link",
      documentType: "sale_invoice",
      documentId: "SI-001",
      to: "buyer@example.com",
      cc: "",
      bcc: "",
      fromLogEmail: "billing@acme.com",
      emailPackage: { subject: "Invoice", html: "<p>Hi</p>", text: "Hi", attachments: [] },
    });

    expect(mocks.sendCompanyEmail.mock.calls[0][0].domain).toEqual({
      domainType: "sale_invoice",
      domainId: "doc-1",
    });
  });

  it("does not double-send when the same idempotency event key is reused", async () => {
    mocks.findEmailLogByEventKey.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: "log-existing",
      status: "sent",
      errorMessage: "",
      attempts: 1,
      maxAttempts: 5,
      documentType: "sale_invoice",
      documentId: "doc-1",
      recipientTo: "buyer@example.com",
      recipientCc: "",
      recipientBcc: "",
      fromEmail: "billing@acme.com",
      subject: "Invoice",
    });
    mocks.createEmailLogRow.mockResolvedValueOnce(null);

    const pkg = {
      subject: "Invoice",
      html: "<!DOCTYPE html><html></html>",
      text: "Hello",
      attachments: [],
    };
    const input = {
      tenantId: TENANT,
      userId: "user-1",
      eventKey: "manual:user-1:same-key",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: "buyer@example.com",
      cc: "",
      bcc: "",
      fromLogEmail: "billing@acme.com",
      emailPackage: pkg,
    };

    await sendBrandedDocumentEmailNow(input);
    const second = await sendBrandedDocumentEmailNow(input);

    expect(mocks.sendCompanyEmail).toHaveBeenCalledTimes(1);
    expect(second.ok).toBe(true);
  });

  it("plain mode sends without a full HTML document", async () => {
    await sendBrandedDocumentEmailNow({
      tenantId: TENANT,
      userId: "user-1",
      eventKey: "manual:user-1:plain-key",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: "buyer@example.com",
      cc: "",
      bcc: "",
      fromLogEmail: "billing@acme.com",
      emailPackage: {
        subject: "Invoice",
        html: "",
        text: "Plain body only",
        attachments: [],
      },
    });

    const mailArg = mocks.sendCompanyEmail.mock.calls[0][0];
    expect(mailArg.html).toBe("");
    expect(mailArg.text).toBe("Plain body only");
    expect(String(mailArg.html).toLowerCase()).not.toContain("<!doctype");
  });
});

describe("Reply-To and From for document email", () => {
  it("never passes a Reply-To override, so the gateway sets the company reply-to", async () => {
    await deliverDocumentEmail({
      tenantId: TENANT,
      lane: "manual",
      logId: "log-1",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: ["buyer@example.com"],
      subject: "Invoice",
      bodyHtml: "<p>Hi</p>",
      bodyText: "Hi",
    });

    const mailArg = mocks.sendCompanyEmail.mock.calls[0][0];
    expect(mailArg).not.toHaveProperty("replyToOverride");
    expect(mailArg).not.toHaveProperty("replyTo");
    expect(mailArg.fromOverride).toBeUndefined();
  });

  it("uses the company identity when no teammate From was picked", () => {
    expect(teammateFromOverride(undefined, "billing@acme.com")).toBeUndefined();
    expect(teammateFromOverride("", "billing@acme.com")).toBeUndefined();
    expect(teammateFromOverride("Billing@Acme.com", "billing@acme.com")).toBeUndefined();
  });

  it("passes a teammate From only when it differs from the company identity", () => {
    expect(teammateFromOverride("ali@acme.com", "billing@acme.com")).toBe("ali@acme.com");
    expect(teammateFromOverride("not-an-address", "billing@acme.com")).toBeUndefined();
  });
});

describe("deliverDocumentEmail", () => {
  it("skips document reload and PDF generation when preloaded", async () => {
    const pdf = { filename: "SO-0001.pdf", content: Buffer.from("pdf") };

    await deliverDocumentEmail({
      tenantId: TENANT,
      lane: "manual",
      logId: "log-1",
      documentType: "sale_order",
      documentId: "doc-1",
      to: ["buyer@example.com"],
      subject: "Order",
      bodyHtml: "<p>Hi</p>",
      bodyText: "Hi",
      doc: { id: "doc-1", number: "SO-0001", partyId: "party-1" },
      partyName: "Buyer Co",
      settings: SETTINGS,
      pdfAttachment: pdf,
    });

    expect(mocks.getDocumentByRoute).not.toHaveBeenCalled();
    expect(mocks.renderInvoicePdfWithChromium).not.toHaveBeenCalled();
    expect(mocks.partyFind).not.toHaveBeenCalled();
    expect(mocks.sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        attachments: expect.arrayContaining([expect.objectContaining({ filename: "SO-0001.pdf" })]),
      }),
    );
  });

  it("renders embed print URL and attaches PDF with content type", async () => {
    mocks.renderInvoicePdfWithChromium.mockResolvedValue(Buffer.alloc(2_500, 1));

    await deliverDocumentEmail({
      tenantId: TENANT,
      lane: "manual",
      logId: "log-1",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: ["buyer@example.com"],
      subject: "Invoice",
      bodyHtml: "<p>Hi</p>",
      bodyText: "Hi",
    });

    expect(mocks.renderInvoicePdfWithChromium).toHaveBeenCalledWith(
      "http://localhost:3000/docs/sale_invoice/SI-001/print?embed=1",
      "session",
      "session",
    );
    expect(mocks.sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        attachments: expect.arrayContaining([
          expect.objectContaining({
            filename: expect.stringMatching(/\.pdf$/),
            contentType: "application/pdf",
          }),
        ]),
      }),
    );
  });

  it("marks the log sent when PDF generation fails", async () => {
    mocks.renderInvoicePdfWithChromium.mockRejectedValue(new Error("pdf fail"));

    const result = await deliverDocumentEmail({
      tenantId: TENANT,
      lane: "manual",
      logId: "log-1",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: ["buyer@example.com"],
      subject: "Invoice",
      bodyHtml: "<p>Hi</p>",
      bodyText: "Hi",
    });

    expect(result.ok).toBe(true);
    expect(mocks.updateEmailLogStatus).toHaveBeenCalledWith(
      "log-1",
      expect.objectContaining({
        status: "sent",
        errorMessage: "Sent without PDF attachment (generation failed).",
      }),
    );
  });

  it("writes the provider id and the ledger id onto the domain log when sent", async () => {
    await deliverDocumentEmail({
      tenantId: TENANT,
      lane: "manual",
      logId: "log-1",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: ["buyer@example.com"],
      subject: "Invoice",
      bodyHtml: "<p>Hi</p>",
      bodyText: "Hi",
    });

    expect(mocks.updateEmailLogStatus).toHaveBeenCalledWith(
      "log-1",
      expect.objectContaining({
        status: "sent",
        emailMessageId: "msg-1",
        providerMessageId: "re_1",
      }),
    );
  });

  it("marks the log failed with the gateway copy and keeps the blocked ledger id", async () => {
    mocks.sendCompanyEmail.mockResolvedValue({
      ok: false,
      messageId: "msg-9",
      code: "EMAIL_QUOTA_BLOCKED",
      message: "The daily email limit for this company has been reached. Try again later.",
      retryable: false,
    });

    const result = await deliverDocumentEmail({
      tenantId: TENANT,
      lane: "manual",
      logId: "log-1",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: ["buyer@example.com"],
      subject: "Invoice",
      bodyHtml: "<p>Hi</p>",
      bodyText: "Hi",
    });

    expect(result).toMatchObject({ ok: false, status: "failed" });
    expect(mocks.updateEmailLogStatus).toHaveBeenCalledWith(
      "log-1",
      expect.objectContaining({
        status: "failed",
        emailMessageId: "msg-9",
        errorMessage: "The daily email limit for this company has been reached. Try again later.",
      }),
    );
  });

  it("uses the manual lane for a user send and carries the document domain", async () => {
    await deliverDocumentEmail({
      tenantId: TENANT,
      lane: "manual",
      sentByUserId: "user-7",
      logId: "log-1",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: ["buyer@example.com"],
      subject: "Invoice",
      bodyHtml: "<p>Hi</p>",
      bodyText: "Hi",
    });

    expect(mocks.sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: TENANT,
        lane: "manual",
        purpose: "document",
        sentByUserId: "user-7",
        domain: { domainType: "sale_invoice", domainId: "doc-1" },
        idempotencyKey: "document-email:log-1:1",
      }),
    );
  });

  it("tells the gateway the CC is final when a dialog chose it", async () => {
    await deliverDocumentEmail({
      tenantId: TENANT,
      lane: "manual",
      logId: "log-2",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: ["buyer@example.com"],
      cc: "boss@acme.com",
      ccExplicit: true,
      subject: "Invoice",
      bodyHtml: "<p>Hi</p>",
      bodyText: "Hi",
    });
    expect(mocks.sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({ cc: ["boss@acme.com"], ccMode: "explicit" }),
    );
  });

  it("leaves the company default CC to the gateway for sends with no dialog", async () => {
    await deliverDocumentEmail({
      tenantId: TENANT,
      lane: "automation",
      logId: "log-3",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: ["buyer@example.com"],
      subject: "Invoice",
      bodyHtml: "<p>Hi</p>",
      bodyText: "Hi",
    });
    expect(mocks.sendCompanyEmail).toHaveBeenCalledWith(expect.objectContaining({ ccMode: "defaults" }));
  });

  it("uses the automation lane for post and fiscalize sends and never falls back", async () => {
    await deliverDocumentEmail({
      tenantId: TENANT,
      lane: "automation",
      logId: "log-auto",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: ["buyer@example.com"],
      subject: "Invoice",
      bodyHtml: "<p>Hi</p>",
      bodyText: "Hi",
    });

    const input = mocks.sendCompanyEmail.mock.calls[0][0];
    expect(input.lane).toBe("automation");
    expect(input.tenantId).toBe(TENANT);
    expect(input.sentByUserId).toBeUndefined();
  });
});

describe("retryDocumentEmailLog", () => {
  const failedLog = {
    id: "log-branded",
    tenantId: TENANT,
    status: "failed",
    attempts: 1,
    maxAttempts: 5,
    documentType: "sale_invoice",
    documentId: "doc-1",
    recipientTo: "buyer@example.com",
    recipientCc: "",
    recipientBcc: "",
    fromEmail: "billing@acme.com",
    subject: "Invoice",
    sentByUserId: "user-3",
    bodyHtml: "<!DOCTYPE html><html><body>Branded snapshot</body></html>",
    bodyText: "Branded snapshot",
  };

  it("resends stored HTML without rebuilding the default draft", async () => {
    mocks.logFind.mockResolvedValue(failedLog);

    await retryDocumentEmailLog("log-branded");

    expect(mocks.sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({ html: failedLog.bodyHtml, text: "Branded snapshot" }),
    );
  });

  it("is a manual send by default and uses a new idempotency key per attempt", async () => {
    mocks.logFind.mockResolvedValue(failedLog);

    await retryDocumentEmailLog("log-branded");

    expect(mocks.sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        lane: "manual",
        tenantId: TENANT,
        sentByUserId: "user-3",
        idempotencyKey: "document-email:log-branded:2",
      }),
    );
  });

  it("keeps the failed ledger row from replaying: a retry key differs from the first attempt", () => {
    expect(documentEmailIdempotencyKey("log-x", 1)).not.toBe(documentEmailIdempotencyKey("log-x", 2));
    expect(documentEmailIdempotencyKey("log-x", 2)).toBe(documentEmailIdempotencyKey("log-x", 2));
  });
});

describe("processDocumentEmailQueue", () => {
  it("retries due failed rows on the automation lane", async () => {
    mocks.logFindMany.mockResolvedValue([
      {
        id: "log-q",
        tenantId: TENANT,
        status: "failed",
        attempts: 1,
        maxAttempts: 5,
        documentType: "sale_invoice",
        documentId: "doc-1",
        recipientTo: "buyer@example.com",
        recipientCc: "",
        recipientBcc: "",
        fromEmail: "billing@acme.com",
        subject: "Invoice",
        sentByUserId: null,
        nextAttemptAt: null,
        bodyHtml: "<p>stored</p>",
        bodyText: "stored",
      },
    ]);
    mocks.logFind.mockResolvedValue({
      id: "log-q",
      tenantId: TENANT,
      status: "failed",
      attempts: 1,
      maxAttempts: 5,
      documentType: "sale_invoice",
      documentId: "doc-1",
      recipientTo: "buyer@example.com",
      recipientCc: "",
      recipientBcc: "",
      fromEmail: "billing@acme.com",
      subject: "Invoice",
      sentByUserId: null,
      bodyHtml: "<p>stored</p>",
      bodyText: "stored",
    });

    const processed = await processDocumentEmailQueue(10);

    expect(processed).toBe(1);
    expect(mocks.sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({ lane: "automation", idempotencyKey: "document-email:log-q:2" }),
    );
  });
});

const ELECTRICITY_TEMPLATE = {
  granted: true,
  template: { name: "Electricity bill (Lake City)" },
  effectiveDefinition: {
    subject: "Electricity bill for {{bill_month}} – Lake City",
    bodyText: "Dear Concern,\n\nPlease Find attached file (Electricity Bill) for the M/O {{bill_month}}.\n\nRegards,\nBilling section",
  },
};

function grantBillTemplate(templateId: string, resolved: unknown) {
  mocks.resolveEffectiveTemplate.mockImplementation(async (_tenant: string, id: string) =>
    id === templateId ? resolved : null,
  );
}

describe("Lake City bill emails", () => {
  const BILL_DOC = {
    id: "doc-1",
    number: "SI-001",
    partyId: "party-1",
    type: "sale_invoice",
    date: "2026-12-05",
    billingPeriod: "2026-11",
    grandTotal: 1000,
    invoiceTemplateId: "inv_fbr_utility_bill",
  };

  describe("buildDefaultEmailDraft", () => {
    it("uses the electricity template with the billing month once it is granted", async () => {
      mocks.getDocumentByRoute.mockResolvedValue(BILL_DOC);
      grantBillTemplate("doc_email_bill_electricity", ELECTRICITY_TEMPLATE);

      const draft = await buildDefaultEmailDraft("sale_invoice", "doc-1", TENANT);

      expect(draft.subject).toBe("Electricity bill for Nov 2026 – Lake City");
      expect(draft.bodyText).toContain("(Electricity Bill) for the M/O Nov 2026.");
      expect(mocks.resolveEffectiveTemplate).toHaveBeenCalledWith(TENANT, "doc_email_bill_electricity");
    });

    it("looks up the rental template for a rental bill", async () => {
      mocks.getDocumentByRoute.mockResolvedValue({ ...BILL_DOC, invoiceTemplateId: "inv_fbr_rental_bill" });
      grantBillTemplate("doc_email_bill_rental", {
        granted: true,
        template: { name: "Rental bill (Lake City)" },
        effectiveDefinition: { subject: "Rental bill for {{bill_month}}", bodyText: "Rent for {{bill_month}}" },
      });

      const draft = await buildDefaultEmailDraft("sale_invoice", "doc-1", TENANT);

      expect(draft.subject).toBe("Rental bill for Nov 2026");
      expect(draft.bodyText).toBe("Rent for Nov 2026");
    });

    it("adds no company-name fallback for {{signature}} on a bill, but keeps it for other invoices", async () => {
      mocks.getDocumentByRoute.mockResolvedValue(BILL_DOC);
      grantBillTemplate("doc_email_bill_electricity", {
        granted: true,
        template: { name: "Electricity bill (Lake City)" },
        effectiveDefinition: { subject: "Bill", bodyText: "Regards\n{{signature}}" },
      });
      expect((await buildDefaultEmailDraft("sale_invoice", "doc-1", TENANT)).bodyText).toBe("Regards");

      mocks.resolveEffectiveTemplate.mockResolvedValue(null);
      expect((await buildDefaultEmailDraft("sale_invoice", "doc-1", TENANT)).bodyText).toContain("Acme Traders");
    });

    it("falls back to the invoice wording when the template is not granted", async () => {
      mocks.getDocumentByRoute.mockResolvedValue(BILL_DOC);
      grantBillTemplate("doc_email_bill_electricity", { ...ELECTRICITY_TEMPLATE, granted: false });

      const draft = await buildDefaultEmailDraft("sale_invoice", "doc-1", TENANT);

      expect(draft.subject).not.toContain("Lake City");
      expect(draft.bodyText).toContain("Please find attached invoice");
    });

    it("gives backup generation bills the electricity email", async () => {
      mocks.getDocumentByRoute.mockResolvedValue({ ...BILL_DOC, invoiceTemplateId: "inv_fbr_backup_generation_bill" });
      grantBillTemplate("doc_email_bill_electricity", ELECTRICITY_TEMPLATE);

      const draft = await buildDefaultEmailDraft("sale_invoice", "doc-1", TENANT);

      expect(draft.templateId).toBe("doc_email_bill_electricity");
    });

    it("leaves standard invoices on the invoice wording", async () => {
      for (const invoiceTemplateId of ["inv_fbr_tax_standard"]) {
        mocks.getDocumentByRoute.mockResolvedValue({ ...BILL_DOC, invoiceTemplateId });
        const draft = await buildDefaultEmailDraft("sale_invoice", "doc-1", TENANT);
        expect(draft.bodyText).toContain("Please find attached invoice");
      }
    });
  });

  describe("buildDefaultEmailDraft template choice", () => {
    it("builds the Lake City HTML with the inline logo for a granted bill", async () => {
      mocks.getDocumentByRoute.mockResolvedValue(BILL_DOC);
      grantBillTemplate("doc_email_bill_electricity", ELECTRICITY_TEMPLATE);

      const draft = await buildDefaultEmailDraft("sale_invoice", "doc-1", TENANT);

      expect(draft.bodyHtml).toContain('src="cid:lake-city-bill-logo"');
      expect(draft.templateId).toBe("doc_email_bill_electricity");
      expect(draft.templateOptions.map((o) => o.id)).toEqual(["doc_email_bill_electricity"]);
    });

    it("uses the standard wording when the dialog picks standard, even for a bill", async () => {
      mocks.getDocumentByRoute.mockResolvedValue(BILL_DOC);
      grantBillTemplate("doc_email_bill_electricity", ELECTRICITY_TEMPLATE);

      const draft = await buildDefaultEmailDraft("sale_invoice", "doc-1", TENANT, "standard");

      expect(draft.templateId).toBe("standard");
      expect(draft.bodyText).toContain("Please find attached invoice");
      expect(draft.bodyHtml).not.toContain("cid:lake-city-bill-logo");
    });

    it("uses another granted bill template when the dialog picks it", async () => {
      mocks.getDocumentByRoute.mockResolvedValue(BILL_DOC);
      mocks.resolveEffectiveTemplate.mockImplementation(async (_t: string, id: string) =>
        id === "doc_email_bill_rental"
          ? { granted: true, template: { name: "Rental bill (Lake City)" }, effectiveDefinition: { subject: "Rental {{bill_month}}", bodyText: "Rent for {{bill_month}}" } }
          : id === "doc_email_bill_electricity"
            ? ELECTRICITY_TEMPLATE
            : null,
      );

      const draft = await buildDefaultEmailDraft("sale_invoice", "doc-1", TENANT, "doc_email_bill_rental");

      expect(draft.subject).toBe("Rental Nov 2026");
      expect(draft.templateOptions).toHaveLength(2);
    });

    it("ignores a template that is not granted", async () => {
      mocks.getDocumentByRoute.mockResolvedValue(BILL_DOC);
      grantBillTemplate("doc_email_bill_rental", { ...ELECTRICITY_TEMPLATE, granted: false });

      const draft = await buildDefaultEmailDraft("sale_invoice", "doc-1", TENANT, "doc_email_bill_rental");

      expect(draft.templateId).toBe("standard");
    });

    it("offers no bill templates on other document types", async () => {
      mocks.getDocumentByRoute.mockResolvedValue({ ...BILL_DOC, type: "sale_order" });
      grantBillTemplate("doc_email_bill_electricity", ELECTRICITY_TEMPLATE);

      const draft = await buildDefaultEmailDraft("sale_order", "doc-1", TENANT);

      expect(draft.templateOptions).toEqual([]);
      expect(draft.templateId).toBe("standard");
    });
  });

  describe("deliverDocumentEmail", () => {
    const base = {
      tenantId: TENANT,
      lane: "manual" as const,
      logId: "log-1",
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: ["tenant@example.com"],
      subject: "Electricity bill for Nov 2026 – Lake City",
      bodyText: "Dear Concern",
      partyName: "Buyer Co",
      settings: SETTINGS,
      pdfAttachment: { filename: "SI-001.pdf", content: Buffer.from("pdf") },
      doc: { id: "doc-1", number: "SI-001", partyId: "party-1" },
    };

    it("attaches the Lake City logo inline when the HTML uses it, and sends the HTML unchanged", async () => {
      const html = '<img src="cid:lake-city-bill-logo" />';
      await deliverDocumentEmail({ ...base, bodyHtml: html });

      const sent = mocks.sendCompanyEmail.mock.calls[0][0];
      expect(sent.html).toBe(html);
      expect(sent.attachments).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ contentId: "lake-city-bill-logo", contentType: "image/png" }),
          expect.objectContaining({ filename: "SI-001.pdf" }),
        ]),
      );
    });

    it("attaches nothing extra for ordinary emails", async () => {
      await deliverDocumentEmail({ ...base, bodyHtml: "<p>plain</p>" });

      expect(mocks.sendCompanyEmail.mock.calls[0][0].attachments).toHaveLength(1);
    });
  });
});
