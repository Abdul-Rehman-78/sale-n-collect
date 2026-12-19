import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendCompanyEmail: vi.fn(),
}));

vi.mock("@/lib/email-center/send", () => ({
  sendCompanyEmail: (...args: unknown[]) => mocks.sendCompanyEmail(...args),
}));
vi.mock("@/lib/email-center/company-defaults", () => ({
  loadCompanyMailDefaults: vi.fn(async () => null),
  withSignatureText: (text: string) => text,
}));
vi.mock("@/lib/collections/pdf", () => ({
  loadCollectionInvoicePdf: vi.fn(async () => ({
    filename: "CI-1.pdf",
    content: Buffer.from("pdf"),
    contentType: "application/pdf",
  })),
}));
vi.mock("@/lib/collections/settings", () => ({
  loadCollectionsSettings: vi.fn(async () => ({
    emailSubjectTemplate: "Invoice",
    emailBodyTemplate: "Please pay",
    whatsappBodyTemplate: "Pay",
  })),
  renderCollectionsPlaceholders: (template: string) => template,
}));
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: vi.fn(async () => ({ name: "Acme" })) }));
vi.mock("@/lib/whatsapp/send-document", () => ({ sendDocumentWhatsAppWithFixturePdf: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    collectionInvoice: {
      findFirst: async () => ({
        id: "inv-1", tenantId: "tenant-a", invoiceNo: "CI-1", status: "final", total: 10, type: "invoice",
        receivableId: "r1", mergedIntoId: null, dueDate: "2026-12-05", issueDate: "2026-12-05",
      }),
    },
    receivable: {
      findFirst: async () => ({
        id: "r1", tenantId: "tenant-a", partyName: "Buyer", referenceNo: "REF", description: "", contactEmail: "b@example.com",
        contactPhone: "", status: "sent", dueDate: "2026-12-05", amountTotal: 10, amountPaid: 0,
      }),
      update: async () => ({}),
    },
    receivableStatusHistory: { create: async () => ({}) },
    collectionDispatchLog: { create: async () => ({ id: "log-1" }) },
    collectionInvoiceLine: { findMany: async () => [] },
  },
}));

vi.mock("@/lib/collections/whatsapp-billing/source-bill-label", () => ({
  liveBillPayableByReceivable: async () => new Map(),
  sourceBillSalesDocumentFor: async () => null,
}));

import { dispatchCollectionInvoice } from "./dispatch";

const OK = { ok: true, messageId: "m1", providerMessageId: "p1" };

beforeEach(() => {
  mocks.sendCompanyEmail.mockReset();
  mocks.sendCompanyEmail.mockResolvedValue(OK);
});

describe("dispatchCollectionInvoice email lane", () => {
  it("stays on the manual lane unless the caller says otherwise", async () => {
    await dispatchCollectionInvoice({ invoiceId: "inv-1", channel: "email", sentBy: { id: "u1", name: "User" } });
    expect(mocks.sendCompanyEmail.mock.calls[0][0].lane).toBe("manual");
  });

  it("uses the automation lane for scheduled sends", async () => {
    await dispatchCollectionInvoice({
      invoiceId: "inv-1",
      channel: "email",
      sentBy: { id: "system:recurring-scheduler", name: "Recurring scheduler" },
      lane: "automation",
    });
    expect(mocks.sendCompanyEmail.mock.calls[0][0]).toMatchObject({ lane: "automation", tenantId: "tenant-a" });
  });
});
