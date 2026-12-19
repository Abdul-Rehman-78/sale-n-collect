import { beforeEach, describe, expect, it, vi } from "vitest";

const recordBusinessSend = vi.hoisted(() => vi.fn(async (_args: { text: string }) => undefined));

vi.mock("next/server", () => ({
  // No request scope in tests: makes sendBillingPartyDocument record inline, so the test can read the call.
  after: () => {
    throw new Error("no request scope");
  },
}));
vi.mock("@/lib/whatsapp/upload-media", () => ({
  uploadWhatsAppDocument: vi.fn(async () => ({ ok: true, mediaId: "media-1" })),
}));
vi.mock("@/lib/whatsapp/inbox/record-outbound", () => ({ recordBusinessSend }));
vi.mock("@/lib/collections/whatsapp-billing/template-send", () => ({
  billingTemplatePlaceholderError: () => null,
  resolveBillingTemplateSend: vi.fn(),
}));
vi.mock("@/lib/collections/whatsapp-billing/provider", () => ({
  billingDryRunActive: () => false,
  providerTransportFailure: (err: unknown) => ({ ok: false, error: String(err), retryable: true }),
}));

import { sendBillingPartyDocument } from "@/lib/collections/whatsapp-billing/party-send";

/** Approved erp_party_document body as Meta returns it (bold markers and all). */
const APPROVED_BODY =
  "Please see the attached *{{document_label}}* *{{document_number}}* \n\nFrom *{{company_name}}*. \n\nTotal: *{{total_amount}}*. \n\nThank you for your business.\n\nJadeedX Document Delivery";

beforeEach(() => {
  recordBusinessSend.mockClear();
  delete process.env.WHATSAPP_BILLING_DRY_RUN;
});

describe("sendBillingPartyDocument inbox preview", () => {
  it("records the text that was sent, not a placeholder fallback", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: "wamid.platform-1" }] }), { status: 200 }),
    ) as unknown as typeof fetch;

    const result = await sendBillingPartyDocument({
      tenantId: "tenant-a",
      toE164: "+923003330504",
      pdf: Buffer.from("%PDF"),
      filename: "REIT -201226_Orient.pdf",
      templateName: "erp_party_document",
      templateBody: APPROVED_BODY,
      account: {
        status: "ready",
        source: "platform",
        accessToken: "tok",
        phoneNumberId: "pn-1",
        wabaId: null,
        tenantId: "tenant-a",
      },
      fetchImpl,
      values: {
        partyName: "ORIENT",
        partyKind: "customer",
        noticeType: "Document notice",
        documentLabel: "Backup generation bill",
        documentNumber: "REIT -201226",
        documentDate: "11 Dec 2026",
        companyName: "LAKE CITY MALL ISLAMIC RENTAL REIT",
        totalAmount: "Rs 71,123",
        dueDate: "Not available",
        balanceAmount: "Rs 71,123",
      },
    });

    expect(result).toEqual({ ok: true, providerMessageId: "wamid.platform-1" });
    expect(recordBusinessSend).toHaveBeenCalledTimes(1);
    const { text } = recordBusinessSend.mock.calls[0]![0];
    expect(text).toBe(
      "Please see the attached *Backup generation bill* *REIT -201226* \n\nFrom *LAKE CITY MALL ISLAMIC RENTAL REIT*. \n\nTotal: *Rs 71,123*. \n\nThank you for your business.\n\nJadeedX Document Delivery",
    );
    expect(text).not.toContain("Not available");
  });
});
