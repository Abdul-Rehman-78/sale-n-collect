import { beforeEach, describe, expect, it, vi } from "vitest";

// Regression: a recurring invoice is created as "invoiced" (Invoice Ready) and must move to "sent" only
// after a successful dispatch, and never regress a receivable that is already further along.

const m = vi.hoisted(() => ({
  collectionInvoice: { findFirst: vi.fn() },
  collectionInvoiceLine: { findMany: vi.fn() },
  receivable: { findFirst: vi.fn(), update: vi.fn() },
  receivableStatusHistory: { create: vi.fn() },
  collectionDispatchLog: { create: vi.fn() },
  sendCompanyEmail: vi.fn(),
  parsePkMobile: vi.fn(),
  sendWhatsApp: vi.fn(),
  sendPartyPdfWithTemplate: vi.fn(),
  loadPdf: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: m }));
vi.mock("@/lib/collections/pdf", () => ({ loadCollectionInvoicePdf: m.loadPdf }));
vi.mock("@/lib/collections/settings", () => ({
  loadCollectionsSettings: async () => ({
    emailSubjectTemplate: "Invoice {{invoice_no}}",
    emailBodyTemplate: "Please pay.",
    whatsappBodyTemplate: "Please pay.",
  }),
  renderCollectionsPlaceholders: (template: string) => template,
}));
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Test Co" }) }));
vi.mock("@/lib/document-email/escape", () => ({ escapeHtml: (s: string) => s }));
vi.mock("@/lib/email-center/send", () => ({ sendCompanyEmail: m.sendCompanyEmail }));
vi.mock("@/lib/email/company-mail", () => ({ toEmailAttachments: (x: unknown) => x }));
vi.mock("@/lib/email-center/company-defaults", () => ({
  loadCompanyMailDefaults: async () => null,
  withSignatureText: (text: string) => text,
}));
vi.mock("@/lib/email/layout", () => ({ wrapEmailHtml: () => "<p>email</p>" }));
vi.mock("@/lib/phone-pk", () => ({ parsePkMobile: m.parsePkMobile }));
vi.mock("@/lib/whatsapp/party-document-rules", () => ({
  formatPartyDocumentDate: (s: string) => s,
  formatPartyDocumentMoney: (n: number) => String(n),
}));
vi.mock("@/lib/whatsapp/party-document-send", () => ({ sendPartyPdfWithTemplate: m.sendPartyPdfWithTemplate }));
vi.mock("@/lib/whatsapp/send-document", () => ({ sendDocumentWhatsAppWithFixturePdf: m.sendWhatsApp }));

vi.mock("@/lib/collections/whatsapp-billing/source-bill-label", () => ({
  liveBillPayableByReceivable: async () => new Map(),
  sourceBillSalesDocumentFor: async () => null,
}));

import { dispatchCollectionInvoice } from "./dispatch";

const sentBy = { id: "user-1", name: "Test User" };

function recurringReceivable(over: Record<string, unknown> = {}) {
  return {
    id: "rec-1",
    tenantId: "tenant-1",
    referenceNo: "REC-0001",
    partyName: "Acme Traders",
    contactEmail: "ap@acme.test",
    contactPhone: "03001234567",
    description: "Monthly ERP support",
    amountTotal: 5000,
    amountPaid: 0,
    dueDate: "2026-12-10",
    status: "invoiced",
    source: "recurring",
    recurringPlanId: "plan-1",
    recurringRunId: "run-1",
    deletedAt: null,
    ...over,
  };
}

let receivables: Record<string, ReturnType<typeof recurringReceivable>>;

beforeEach(() => {
  vi.resetAllMocks();
  receivables = { "rec-1": recurringReceivable() };

  m.collectionInvoice.findFirst.mockResolvedValue({
    id: "inv-1",
    tenantId: "tenant-1",
    invoiceNo: "COL-0001",
    receivableId: "rec-1",
    status: "final",
    type: "invoice",
    total: 5000,
    issueDate: "2026-11-30",
    dueDate: "2026-12-10",
    mergedIntoId: null,
  });
  m.collectionInvoiceLine.findMany.mockResolvedValue([]);
  m.receivable.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) => receivables[where.id] ?? null);
  m.receivable.update.mockResolvedValue({});
  m.receivableStatusHistory.create.mockResolvedValue({});
  m.collectionDispatchLog.create.mockResolvedValue({});
  m.loadPdf.mockResolvedValue({ content: Buffer.from("%PDF"), filename: "COL-0001.pdf" });
  m.sendCompanyEmail.mockResolvedValue({ ok: true, message: "", messageId: "msg-1", providerMessageId: "prov-1" });
  m.parsePkMobile.mockReturnValue({ ok: true, blank: false, e164: "+923001234567" });
  m.sendWhatsApp.mockResolvedValue({ ok: true, message: "sent" });
});

describe("recurring invoice dispatch moves Invoice Ready to Sent", () => {
  it("marks a recurring invoice Sent after a successful email", async () => {
    const res = await dispatchCollectionInvoice({ invoiceId: "inv-1", channel: "email", sentBy });

    expect(res.ok).toBe(true);
    expect(m.receivable.update).toHaveBeenCalledTimes(1);
    expect(m.receivable.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "rec-1" }, data: expect.objectContaining({ status: "sent" }) }),
    );
    expect(m.receivableStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ receivableId: "rec-1", fromStatus: "invoiced", toStatus: "sent", via: "system" }),
    });
  });

  it("marks a recurring invoice Sent after a successful WhatsApp send", async () => {
    const res = await dispatchCollectionInvoice({ invoiceId: "inv-1", channel: "whatsapp", sentBy });

    expect(res.ok).toBe(true);
    expect(m.receivable.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "rec-1" }, data: expect.objectContaining({ status: "sent" }) }),
    );
  });

  it("leaves the status at Invoice Ready when the email fails", async () => {
    m.sendCompanyEmail.mockResolvedValue({ ok: false, message: "Mail provider unavailable", messageId: null });

    const res = await dispatchCollectionInvoice({ invoiceId: "inv-1", channel: "email", sentBy });

    expect(res.ok).toBe(false);
    expect(m.receivable.update).not.toHaveBeenCalled();
    expect(m.receivableStatusHistory.create).not.toHaveBeenCalled();
  });

  it("leaves the status at Invoice Ready when the WhatsApp send fails", async () => {
    m.sendWhatsApp.mockResolvedValue({ ok: false, message: "Provider rejected the message" });

    const res = await dispatchCollectionInvoice({ invoiceId: "inv-1", channel: "whatsapp", sentBy });

    expect(res.ok).toBe(false);
    expect(m.receivable.update).not.toHaveBeenCalled();
  });

  it("does not move a receivable that is already past Sent", async () => {
    receivables["rec-1"] = recurringReceivable({ status: "in_process" });

    const res = await dispatchCollectionInvoice({ invoiceId: "inv-1", channel: "email", sentBy });

    expect(res.ok).toBe(true);
    expect(m.receivable.update).not.toHaveBeenCalled();
  });

  it("advances every receivable a sent statement covers", async () => {
    receivables["rec-2"] = recurringReceivable({ id: "rec-2", referenceNo: "REC-0002", status: "pending" });
    m.collectionInvoiceLine.findMany.mockResolvedValue([{ receivableId: "rec-2" }]);

    const res = await dispatchCollectionInvoice({ invoiceId: "inv-1", channel: "email", sentBy });

    expect(res.ok).toBe(true);
    const updatedIds = m.receivable.update.mock.calls.map((call) => (call[0] as { where: { id: string } }).where.id).sort();
    expect(updatedIds).toEqual(["rec-1", "rec-2"]);
  });
});
